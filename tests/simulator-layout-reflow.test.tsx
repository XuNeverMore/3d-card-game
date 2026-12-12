// @vitest-environment jsdom
/**
 * 阶段 2 后半：`autoReflow` 增删卡自动重排（设计文档 §5.2）。
 *
 *   · 卡数变化 → 按 state.layout 重新占位，序号连续化，不留空槽
 *   · 只写基础值 + 同步常量轨道；非常量位姿轨道存在时整体暂停
 *   · autoReflow=false / 旧存档无 layout / LOAD_STATE 都不重排
 *   · 选区外的卡不动；hero 主卡被删回退到中间那张
 */
import { createElement } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { hasAnimatedPose, reflowCards } from '../src/simulator/layoutReflow';
import { simulatorReducer, useSimulator } from '../src/simulator/useSimulator';
import { useAnimationEditor, type AnimationEditor } from '../src/simulator/useAnimationEditor';
import { validateSave } from '../src/simulator/saveContract';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';

afterEach(cleanup);

const CAM = { px: 0, py: 1.68, pz: 7.6, tx: 0, ty: 1.68, tz: 0, fov: 33.7, orbit: false };
const card = (id: string, x: number, y = 1.68): SimCard => ({
  id, card: { id: 'k-' + id, name: id, kind: 'person' },
  x, y, z: 0, rx: 0, ry: 0, rz: 0, s: 0.5, o: 1, selected: false,
});
const three = () => [card('a', -1), card('b', 0), card('c', 1)];
const base = (over: Partial<SimulatorState> = {}): SimulatorState => ({
  ...DEFAULT_SIM_STATE, camera: CAM, cards: three(), ...over,
});

/* ---------------------- Host：同时拿到 editor 与 sim ---------------------- */
type Sim = ReturnType<typeof useSimulator>;
function Host({ state, onReady }: { state: SimulatorState; onReady: (s: Sim, e: AnimationEditor) => void }) {
  const sim = useSimulator(state);
  const editor = useAnimationEditor(sim);
  onReady(sim, editor);
  return null;
}
function renderSim(state: SimulatorState) {
  let sim: Sim | null = null;
  let editor: AnimationEditor | null = null;
  render(createElement(Host, { state, onReady: (s, e) => { sim = s; editor = e; } }));
  return { sim: () => sim!, editor: () => editor!, state: () => sim!.state };
}

const layout = (id: string, params?: Record<string, number | boolean | string>) => ({
  id, builder: id as 'grid', params, order: 'stage' as const, fit: 'fixed' as const,
});

/** 给状态挂一条轨道 */
function withTrack(state: SimulatorState, id: string, values: number[]): SimulatorState {
  return {
    ...state,
    animation: {
      ...(state.animation ?? { version: 1 as const, duration: 100, aspect: '16:9' as const, excluded: [], tracks: [] }),
      tracks: [{ target: 'card:' + id, property: 'x', keys: values.map((v, i) => ({ frame: i * 50, value: v, curve: 'linear' as const })) }],
    },
  };
}

/* ------------------------------ 加卡 ------------------------------ */

it('加卡后自动重排：全部卡按新张数重新占位，且 layout 仍是全选语义', () => {
  const r = renderSim(base());
  act(() => { r.editor().applyLayout(['a', 'b', 'c'], { layoutId: 'grid', params: { cols: 3 }, fit: 'fixed', baseScale: 0.5 }); });
  const before = r.state().cards.map(c => c.x);

  act(() => { r.sim().addCard({ id: 'k-d', name: 'd', kind: 'person' }, { x: 9, y: 3, s: 1 }); });

  const cards = r.state().cards;
  expect(cards.length).toBe(4);
  expect(cards.map(c => c.x)).not.toEqual([...before, 9]);  // 新卡没有留在 x=9
  expect(Math.min(...cards.map(c => c.x))).toBeCloseTo(-Math.max(...cards.map(c => c.x)), 6);
  expect(r.state().layout?.ids).toBeUndefined();            // 全选不固定 ids
  expect(r.state().layout?.fit).toBe('fixed');
  expect(r.state().layout?.baseScale).toBe(0.5);
  expect(validateSave({ state: r.state() })).toEqual([]);
});

it('无 layout / autoReflow=false 时不重排', () => {
  const plain = renderSim(base());
  act(() => { plain.sim().addCard({ id: 'k-d', name: 'd', kind: 'person' }, { x: 9, y: 3 }); });
  expect(plain.state().cards[3].x).toBe(9);

  const off = renderSim(base({ layout: { ...layout('grid'), autoReflow: false } }));
  act(() => { off.sim().addCard({ id: 'k-d', name: 'd', kind: 'person' }, { x: 9, y: 3 }); });
  expect(off.state().cards[3].x).toBe(9);
});

it('LOAD_STATE 带 layout 也不在载入瞬间重排', () => {
  const loaded = simulatorReducer(base(), {
    type: 'LOAD_STATE', state: base({ layout: layout('grid', { cols: 3 }), cards: [...three(), card('d', 9)] }),
  });
  expect(loaded.cards[3].x).toBe(9);
  expect(loaded.layout?.id).toBe('grid');
});

/* ------------------------------ 删卡 ------------------------------ */

it('删卡序号连续化、不留空槽；扇形 z 车道仍严格单调', () => {
  const s = base({ layout: layout('fan'), cards: [card('a', -2), card('b', -1), card('c', 0), card('d', 1), card('e', 2)] });
  const after = simulatorReducer(s, { type: 'REMOVE_CARD', id: 'c' });
  const cards = after.cards;
  expect(cards.length).toBe(4);
  const zs = cards.map(c => c.z);
  for (let i = 1; i < zs.length; i++) expect(zs[i]).toBeGreaterThan(zs[i - 1]);
  // 位姿按 4 张重新算，不是原来 5 张里删掉一个洞
  const direct = reflowCards({ ...s, cards: cards });
  expect(cards.map(c => c.x)).toEqual(direct.cards.map(c => c.x));
});

it('删到 1 张时保持原位（单卡退化为居中，不做除零）', () => {
  const s = base({ layout: layout('grid'), cards: [card('a', -1), card('b', 1)] });
  const after = simulatorReducer(s, { type: 'REMOVE_CARD', id: 'a' });
  expect(after.cards.length).toBe(1);
  expect(after.cards[0].x).toBe(1);
});

it('选区外的卡在重排中一律不动', () => {
  const s = base({
    cards: [card('far', 6, 3), card('a', -1), card('b', 1)],
    layout: { ...layout('list', { direction: 'horizontal' }), ids: ['a', 'b'], order: 'x' },
  });
  const after = simulatorReducer(s, { type: 'ADD_CARD', card: card('fresh', 8, 4) });
  expect(after.cards.find(c => c.id === 'far')!.x).toBe(6);
  expect(after.cards.find(c => c.id === 'fresh')!.x).toBe(8);
  expect(after.cards.find(c => c.id === 'a')!.x).toBeLessThan(after.cards.find(c => c.id === 'b')!.x);
});

/* --------------------------- 轨道保护 --------------------------- */

it('非常量位姿轨道存在时暂停自动重排，面板可据 hasAnimatedPose 提示', () => {
  const s = withTrack(base({ layout: layout('grid', { cols: 3 }) }), 'a', [-1, 2]);
  expect(hasAnimatedPose(s, ['a', 'b', 'c'])).toBe(true);
  const after = simulatorReducer(s, { type: 'ADD_CARD', card: card('d', 9) });
  expect(after.cards.map(c => c.x)).toEqual([...s.cards.map(c => c.x), 9]);
  expect(after.animation?.tracks[0].keys.map(k => k.value)).toEqual([-1, 2]);
});

it('常量轨道可以一起改：基础值与轨道所有关键帧同步到新位姿', () => {
  const s = withTrack(base({ layout: layout('grid', { cols: 3 }) }), 'a', [2, 2]);
  expect(hasAnimatedPose(s, ['a', 'b', 'c'])).toBe(false);
  const after = simulatorReducer(s, { type: 'ADD_CARD', card: card('d', 9) });
  const a = after.cards.find(c => c.id === 'a')!;
  const keys = after.animation!.tracks[0].keys;
  expect(keys.every(k => k.value === a.x)).toBe(true);
  expect(a.x).not.toBe(2);  // 重排确实发生了，常量轨道跟着一起改而不是把卡拉回旧值
});

it('非位姿属性轨道（cardFx 等）不阻止重排，也不被改写', () => {
  const s = base({ layout: layout('grid'), animation: {
    version: 1, duration: 100, aspect: '16:9', excluded: [],
    tracks: [{ target: 'card:a', property: 'cardFx', keys: [
      { frame: 0, value: 'embers', curve: 'hold' }, { frame: 50, value: 'none', curve: 'hold' },
    ] }],
  } });
  const after = simulatorReducer(s, { type: 'ADD_CARD', card: card('d', 9) });
  expect(after.cards[3].x).not.toBe(9);
  expect(after.animation!.tracks[0].keys.map(k => k.value)).toEqual(['embers', 'none']);
});

/* --------------------------- hero 特例 --------------------------- */

it('hero 主卡被删 → 参数回退到中间那张，且清掉锚点', () => {
  const s = base({
    layout: { ...layout('hero'), params: { heroIndex: 0 }, anchorId: 'a' },
    cards: [card('a', -2), card('b', -1), card('c', 0), card('d', 1)],
  });
  const after = reflowCards({ ...s, cards: s.cards.filter(c => c.id !== 'a') });
  expect(after.layout?.params?.heroIndex).toBe(-1);
  expect(after.layout?.anchorId).toBeUndefined();
  const hero = after.cards[Math.floor((after.cards.length - 1) / 2)];
  expect(hero.s).toBeGreaterThan(after.cards[0].s);
});
