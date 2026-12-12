/**
 * `autoReflow`：卡数变化后的自动重排（设计文档 §5.2）。
 *
 * 触发点由 `simulatorReducer` 统一判定（cards 长度变化），这里只做纯计算：
 *   · 只写卡牌基础值 + 把**常量**位姿轨道同步到新值（等价基础值，播放不会跳）；
 *   · 被重排的卡上只要存在**非常量**位姿轨道，就整体暂停，留给手动「重排」确认；
 *   · 剩余卡按原 order 重新排序、序号从 0 连续化，不留空槽；
 *   · 自定义布局定义已删除（内核不认识 id）时不猜测，保持原位。
 */
import {
  getLayout, layoutFrame, orderCards, resolveLayout, selectionCenter,
  type LayoutPose,
} from '../core/cardLayouts';
import { aspectRatio } from './aspect';
import type { SimCard, SimulatorState } from './types';

export const POSE_PROPS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 's', 'o'] as const;

type Track = NonNullable<SimulatorState['animation']>['tracks'][number];

/** 所有关键帧同值 → 等价于基础值，重排时可以一起改 */
function isConstantTrack(t: Track): boolean {
  if (!t.keys.length) return true;
  const first = t.keys[0].value;
  return t.keys.every(k => k.value === first);
}

/** 被重排的卡上是否存在非常量位姿轨道（面板据此提示「需手动确认」） */
export function hasAnimatedPose(state: SimulatorState, ids: string[]): boolean {
  const set = new Set(ids);
  return (state.animation?.tracks ?? []).some(t =>
    t.target.startsWith('card:') && set.has(t.target.slice(5)) &&
    (POSE_PROPS as readonly string[]).includes(t.property) && !isConstantTrack(t));
}

const posePatch = (c: SimCard, q: LayoutPose): SimCard => ({
  ...c, x: q.x, y: q.y, z: q.z, rx: q.rx, ry: q.ry, rz: q.rz, s: q.s, o: q.o,
});

/** 卡数变化后重排；不适用时原样返回（绝不改 state 引用之外的东西） */
export function reflowCards(state: SimulatorState): SimulatorState {
  const layout = state.layout;
  if (!layout || layout.autoReflow === false) return state;

  const all = state.cards;
  const picked = layout.ids ? all.filter(c => layout.ids!.includes(c.id)) : [...all];
  if (picked.length < 2) return state;              // 单卡退化为居中，不做除零、不动原位
  if (hasAnimatedPose(state, picked.map(c => c.id))) return state;

  const def = getLayout(layout.id);
  if (!def) return state;                          // 自定义布局已删除：等阶段 3 resolver

  // hero 指定的主卡被删 → 回退到中间那张（文档 §5.2）
  let nextLayout = layout;
  if (layout.id === 'hero' && layout.anchorId && !picked.some(c => c.id === layout.anchorId)) {
    const params = { ...(layout.params ?? {}), heroIndex: -1 };
    const rest = { ...layout, params };
    delete rest.anchorId;
    nextLayout = rest;
  }

  const aspect = aspectRatio(state.animation?.aspect);
  const frame = layoutFrame(state.camera, aspect, 0.94);
  const isAll = picked.length === all.length;
  const center: [number, number] = isAll
    ? [state.camera.tx, state.camera.ty]
    : selectionCenter(picked);

  const result = resolveLayout(nextLayout.id, {
    params: nextLayout.params, frame, count: picked.length, center,
    fit: nextLayout.fit, baseScale: nextLayout.baseScale,
  });
  const sorted = orderCards(picked, nextLayout.order ?? def.order);
  const byId = new Map(sorted.map((c, i) => [c.id, result.placements[i]]));

  const cards = all.map(c => {
    const q = byId.get(c.id);
    return q ? posePatch(c, q) : c;              // 选区之外的卡一律不动
  });

  const animation = state.animation ? {
    ...state.animation,
    tracks: state.animation.tracks.map(t => {
      if (!t.target.startsWith('card:')) return t;
      const q = byId.get(t.target.slice(5));
      if (!q || !(POSE_PROPS as readonly string[]).includes(t.property)) return t;
      if (!isConstantTrack(t)) return t;
      const value = (q as unknown as Record<string, number>)[t.property];
      if (typeof value !== 'number') return t;
      return { ...t, keys: t.keys.map(k => ({ ...k, value })) };
    }),
  } : state.animation;

  return { ...state, cards, animation, layout: nextLayout };
}
