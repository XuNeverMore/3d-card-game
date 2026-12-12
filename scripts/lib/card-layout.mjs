/**
 * 卡牌布局共享模块。
 *
 * 单一来源：主存档「卡牌汇聚 · 扇形展开」以及从它拆出来的两个可复用分镜存档
 * （网格阵列悬浮 / 扇形阵列）共用同一套阵列坐标、扇形曲线、深度车道与待机浮动。
 * 改这里 → 三个存档一起变，不会再出现两份数值对不上的情况。
 *
 * 设计约束（见 .workbuddy/memory）：
 *   · 深度用「车道」laneZ = (fan - 4.5) * LANE_GAP，全程只做等比缩放，
 *     所有卡的 z 都是自己车道的正系数倍 → 前后顺序不可能互换 → 不会穿模。
 *   · 卡面倾角 ≤0.12rad，单卡 z 占用约 ±0.05，小于车道间距的一半。
 */
import { store } from '../../lib/store.mjs';
import { REF_FRAME, getLayout, resolveLayout } from '../../src/core/cardLayouts.ts';

export const DECK_ID = 'deck-i6vcbo2c';          // 王忠嗣 7 张
export const FACTION_DECK_ID = 'deck-ptzvvdtv';  // 唐代北境势力 3 张（突厥 / 吐谷浑 / 契丹）

export const FPS = 30;

/* ------------------------------- 阵列 ------------------------------- */

export const CY = 1.68;                              // 阵列中心高度（= 基准机位的注视点）
export const GRID_S = 0.484;                         // 阵列卡牌缩放（比 0.44 放大 10%）
export const CARD_COUNT = 10;

/**
 * 网格与扇形不再各写一份数值，直接由布局内核产出：
 *   grid cols5 gapX1.35 gapY1.10 / fan 默认参数，fit=fixed，基准画幅（REF_FRAME）。
 * 这样模拟器里点「网格 / 扇形」得到的就是这三个存档里的同一套位姿。
 */
const GRID = resolveLayout('grid', {
  frame: REF_FRAME, count: CARD_COUNT, center: [0, CY], fit: 'fixed', baseScale: GRID_S,
  params: { cols: 5, gapX: 1.35, gapY: 1.1 },
}).placements;

const FAN = resolveLayout('fan', {
  frame: REF_FRAME, count: CARD_COUNT, center: [0, CY], fit: 'fixed', baseScale: getLayout('fan').baseScale,
}).placements;

/** 网格格位：列优先按 5 列铺开，索引 = row * 5 + col */
export const COLS = [0, 1, 2, 3, 4].map((col) => GRID[col].x);
export const ROWS = [0, 1].map((row) => GRID[row * 5].y);

/* ------------------------------- 扇形 ------------------------------- */

export const FAN_X = Math.max(...FAN.map((q) => q.x));   // 2.55
export const FAN_Z = FAN[0].z;                          // 0.18
export const FAN_STEP = FAN[1].z - FAN[0].z;             // 0.042

/* ----------------------------- 深度车道 ----------------------------- */

export const LANE_GAP = 0.12;
/** 阵列里的车道缩放：开场是平的，只留一点厚度 */
export const LANE_GRID_GAIN = 0.12;
/** 扇形里的车道缩放：整叠牌有前后层次，但相邻仍有 0.042 的间隙 */
export const LANE_FAN_GAIN = 1;

/* ------------------------------ 待机 ------------------------------- */

export const BOB_A = 0.025;   // 浮动振幅（曾为 0.05，按要求减半）
export const BOB_P = 58;      // 浮动周期（帧）
export const BOB_SPREAD = 7.3; // 每张卡的相位错开（帧）

/* ---------------------------- 画幅与卡尺寸 ---------------------------- */

export const CARD_W = 1.56;
export const CARD_H = CARD_W / (2 / 3);
export const ASPECT = 16 / 9;

/* ------------------------------- 缓动 ------------------------------- */

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const smoother = (t) => t * t * (3 - 2 * t);
export const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutBack = (t, s = 1.1) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const round4 = (v) => Math.round(v * 1e4) / 1e4;

/** 待机浮动：每张卡按 k 错开相位 */
export const bob = (f, k, period = BOB_P, amp = BOB_A) => amp * Math.sin((2 * Math.PI * (f - k * BOB_SPREAD)) / period);

/* ------------------------------ 扇形位姿 ------------------------------ */

/** 扇形落位：fan ∈ [0, 9]，u ∈ [-1, 1] 从左到右（位姿由布局内核给出） */
export function fanPose(fan) {
  return { ...FAN[fan] };
}

/* ------------------------------ 卡牌清单 ------------------------------ */

/**
 * 十张卡：7 张王忠嗣 + 3 张北境势力。
 * col/row = 开场阵列格位；fan = 扇形从左到右的序号（也决定深度车道的前后顺序）。
 */
export function buildCards() {
  const decks = store.listDecks();
  const wangDeck = decks.find((d) => d.id === DECK_ID);
  const factionDeck = decks.find((d) => d.id === FACTION_DECK_ID);
  if (!wangDeck) throw new Error('找不到牌组：王忠嗣');

  /** 先在王忠嗣牌组里找，再到北境势力牌组里找（势力卡后来并进了主牌组，两种存放都要支持） */
  const card = (id) => {
    const hit = wangDeck.cards.find((c) => c.id === id) ?? factionDeck?.cards.find((c) => c.id === id);
    if (!hit) throw new Error(`找不到卡牌 ${id}`);
    return hit;
  };

  const PLAN = [
    { id: 'actor-haibin',   card: card('wang_haibin'),          col: 0, row: 0, fan: 3 },
    { id: 'actor-young',    card: card('wang_zhongsi_young'),   col: 1, row: 0, fan: 4 },
    { id: 'actor-late',     card: card('wang_zhongsi_late'),    col: 2, row: 0, fan: 8 },
    { id: 'actor-xuanzong', card: card('tang_xuanzong'),        col: 3, row: 0, fan: 5 },
    { id: 'actor-linfu',    card: card('li_linfu'),             col: 4, row: 0, fan: 6 },
    { id: 'actor-tujue',    card: card('faction_tujue'),        col: 0, row: 1, fan: 0 },
    { id: 'actor-tuyuhun',  card: card('faction_tuyuhun'),      col: 1, row: 1, fan: 1 },
    { id: 'actor-wang',     card: card('wang_zhongsi_general'), col: 2, row: 1, fan: 9 },
    { id: 'actor-qidan',    card: card('faction_qidan'),        col: 3, row: 1, fan: 2 },
    { id: 'actor-lushan',   card: card('an_lushan'),            col: 4, row: 1, fan: 7 },
  ];

  return PLAN.map(({ id, card, col, row, fan }) => {
    const gx = COLS[col];
    const gy = ROWS[row];
    return {
      id, card, fan,
      gx, gy,
      gz: 0,   // 开场阵列是平的，深度差异全部由车道提供，避免两者相抵后撞在一起
      laneZ: (fan - 4.5) * LANE_GAP,
      r0: Math.hypot(gx, gy - CY),
      fanPose: fanPose(fan),
    };
  });
}

/* ------------------------------- 烘焙 ------------------------------- */

/**
 * 把连续函数按分段时间表采样成关键帧，curve 用 linear。
 * 原因：sample() 对 smooth 做的是 smoothstep，每个关键帧处速度归零，
 * 稀疏关键帧会一顿一顿；linear + 密集采样才能顺滑。
 */
export function bake(fn, segs) {
  const frames = [];
  for (const [from, to, step] of segs) {
    for (let f = from; f < to; f += step) frames.push(Math.round(f));
  }
  frames.push(Math.round(segs[segs.length - 1][1]));
  const uniq = [...new Set(frames)].sort((a, b) => a - b);
  return uniq.map((f) => ({ frame: f, value: round4(fn(f)), curve: 'linear' }));
}

export function pushTrack(tracks, target, property, keys) {
  tracks.push({ target, property, keys });
}

/* ------------------------------ 自检工具 ------------------------------ */

/** 首尾漂移：循环播放时 duration → 0 的跳变量，越接近 0 越无缝 */
export function loopDrift(state, sample) {
  const props = ['x', 'y', 'z', 'ry', 'rz', 's', 'o'];
  let worst = { drift: 0, id: '', prop: '' };
  for (const t of state.animation.tracks) {
    if (!t.target.startsWith('card:')) continue;
    const id = t.target.slice(5);
    const card = state.cards.find((c) => c.id === id);
    if (!card) continue;
    for (const p of props) {
      const tr = state.animation.tracks.find((x) => x.target === t.target && x.property === p);
      if (!tr) continue;
      const a = sample(tr, 0, card[p] ?? 0);
      const b = sample(tr, state.animation.duration, card[p] ?? 0);
      const d = Math.abs(b - a);
      if (d > worst.drift) worst = { drift: d, id, prop: p };
    }
  }
  return worst;
}

/**
 * 取景检查：把每张卡（含 rz 滚转、ry 转身、s 缩放）投到画面，逐帧算最大出框比。
 * >1 表示出画。
 */
export function checkFraming(state, sample, sampleFrames = []) {
  const frameAt = (frame) => {
    const out = new Map();
    for (const t of state.animation.tracks) {
      const base = t.target === 'camera'
        ? state.camera[t.property]
        : state.cards.find((c) => 'card:' + c.id === t.target)?.[t.property];
      const value = sample(t, frame, base);
      if (!out.has(t.target)) out.set(t.target, {});
      out.get(t.target)[t.property] = value;
    }
    return out;
  };

  let worst = { ndc: 0, frame: 0, id: '' };
  const report = [];
  for (let frame = 0; frame <= state.animation.duration; frame++) {
    const p = frameAt(frame);
    const cam = { ...state.camera, ...(p.get('camera') ?? {}) };
    const tan = Math.tan(((cam.fov ?? 35) * Math.PI) / 180 / 2);
    let maxNdc = 0;
    for (const c of state.cards) {
      const patch = p.get('card:' + c.id) ?? {};
      const x = patch.x ?? c.x, y = patch.y ?? c.y, z = patch.z ?? c.z, s = patch.s ?? c.s;
      const rz = patch.rz ?? c.rz, ry = patch.ry ?? c.ry;
      const halfW = 0.5 * CARD_W * s;
      const halfH = 0.5 * CARD_H * s;
      // 旋转后的屏幕投影半宽/半高（rz 滚转 + ry 转身）
      const hw = (halfW * Math.abs(Math.cos(rz)) + halfH * Math.abs(Math.sin(rz))) * Math.abs(Math.cos(ry));
      const hh = halfW * Math.abs(Math.sin(rz)) + halfH * Math.abs(Math.cos(rz));
      const d = (cam.pz ?? 7) - z;
      const viewH = 2 * d * tan;
      const viewW = viewH * ASPECT;
      const ndcX = Math.abs(x - (cam.px ?? 0)) / (viewW / 2) + hw / (viewW / 2);
      const ndcY = Math.abs(y - (cam.py ?? 0)) / (viewH / 2) + hh / (viewH / 2);
      const ndc = Math.max(ndcX, ndcY);
      if (ndc > worst.ndc) worst = { ndc, frame, id: c.id };
      maxNdc = Math.max(maxNdc, ndc);
    }
    if (sampleFrames.includes(frame)) report.push(`帧 ${String(frame).padStart(3)}  最大出框比 ${maxNdc.toFixed(2)}`);
  }
  return { worst, report };
}
