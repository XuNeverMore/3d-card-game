/**
 * 生成「卡牌待机浮动 → 弧线汇聚 → 扇形展开 → 待机浮动」动画存档。
 *
 * 用法：node --import tsx scripts/build-converge-fan-save.mjs [--dry]
 *
 * 时间轴（30fps，共 380 帧 / 12.7 秒）：
 *   0–60     正面悬浮阵列，卡牌轻微上下待机浮动，镜头缓推
 *   60–178   每张按「远处先走」的顺序沿同一股漩涡弧线卷入中心，全程不停顿、不翻面
 *   178–278  从中心向外弹出到各自的扇形位，落位时带一点外倾过冲
 *   278–380  扇形阵列上继续保持待机浮动
 *
 * 关键点：所有轨道都按连续函数**烘焙**成密集关键帧、curve 用 linear。
 * 因为 sample() 对 smooth 做的是 smoothstep，每个关键帧处速度都会归零，
 * 稀疏关键帧会形成「一顿一顿」的观感——这正是烘焙成密集线性帧的原因。
 */
import { store } from '../lib/store.mjs';
import { normalizeAnimation, sample } from '../src/simulator/animation.ts';
import { validateSave } from '../src/simulator/saveContract.ts';
import {
  FPS, CY, ASPECT, GRID_S, LANE_GRID_GAIN,
  clamp01, smoother, easeInOutQuad, easeOutQuad, easeOutCubic, easeOutBack, round4,
  buildCards, bob,
} from './lib/card-layout.mjs';

const SAVE_ID = 'wang-zhongsi-cards-fan';
const TITLE = '王忠嗣 · 卡牌汇聚 · 扇形展开';
const FOLDER = '王忠嗣';

const DURATION = 380;             // 12.67 秒

/* 阵列 / 扇形 / 深度车道 / 待机浮动的全部数值都在 scripts/lib/card-layout.mjs，
   与两个可复用分镜存档（网格阵列、扇形阵列）共用同一份。 */

const cards = buildCards();

/* 汇聚顺序：离中心越远越早出发，十张卡几乎同时抵达中心 → 形成一次收束的浪潮 */
const order = [...cards].sort((a, b) => b.r0 - a.r0).map((c) => c.id);
cards.forEach((c) => { c.k = order.indexOf(c.id); });

/* 每张卡的节拍 */
for (const c of cards) {
  const u = (c.fan - 4.5) / 4.5;
  c.tFly = Math.round(60 + c.k * 2.4);              // 出发
  c.D1 = 96;                                        // 漩涡内收
  c.tCore = c.tFly + c.D1;                          // 抵达中心
  c.D2 = Math.round(84 + 16 * Math.abs(u));         // 弹出到扇形位（越靠外飞得越久）
  c.tFan = c.tCore + c.D2;                          // 落位
}

/* 漩涡参数：全部朝同一方向旋转，弧度一致 */
for (const c of cards) {
  const dx = c.gx;
  const dy = c.gy - CY;
  c.th0 = Math.atan2(dy, dx);
  const turn = 1.0;
  const rMin = 0.22;
  c.coreX = Math.cos(c.th0 + turn) * rMin;
  c.coreY = CY + Math.sin(c.th0 + turn) * rMin;
  c.coreZ = c.laneZ;   // 车道由共享模块给出，前后顺序全程不变
  c.turn = turn;
  c.rMin = rMin;
}

/* --------------------------------- 位姿函数 --------------------------------- */

function poseAt(c, f) {
  const lane = c.laneZ;
  const fanZ = c.fanPose.z;
  const p = { x: c.gx, y: c.gy, z: c.gz + lane * LANE_GRID_GAIN, ry: 0, rz: 0, s: GRID_S, o: 1 };

  if (f <= c.tFly) {
    p.y = c.gy + bob(f, c.k) * clamp01((c.tFly - f) / 22);
    return p;
  }

  if (f <= c.tCore) {
    const e = (f - c.tFly) / c.D1;
    // 半径收缩接近匀速，末段才收拢——否则十张卡会在最后几帧突然一起砸到中心
    const er = 0.55 * e + 0.45 * Math.pow(e, 1.7);
    const ea = easeInOutQuad(e);
    const r = (c.r0 + (c.rMin - c.r0) * er) * (1 + 0.055 * Math.sin(Math.PI * e));
    const a = c.th0 + c.turn * ea;
    p.x = Math.cos(a) * r;
    p.y = CY + Math.sin(a) * r;
    const z0 = c.gz + lane * LANE_GRID_GAIN;
    const ez = smoother(Math.min(1, e / 0.35));  // 前三分之一路程内就把深度车道拉开
    p.z = z0 + (lane - z0) * ez;
    p.ry = -0.12 * Math.sin(Math.PI * e);
    p.rz = 0.16 * Math.sin(Math.PI * e);
    return p;
  }

  if (f <= c.tFan) {
    const t = (f - c.tCore) / c.D2;
    const e = 0.6 * easeOutQuad(t) + 0.4 * easeOutCubic(t);
    const fan = c.fanPose;
    p.x = c.coreX + (fan.x - c.coreX) * e;
    p.y = c.coreY + (fan.y - c.coreY) * e + 0.05 * Math.sin(Math.PI * t);
    // 深度车道一直保持到飞出大半程，落位前才各归其位（那时横向已经拉开）
    const kz = smoother(clamp01((e - 0.6) / 0.4));
    p.z = lane + (fanZ - lane) * kz;
    p.ry = 0.10 * Math.sin(Math.PI * t);
    p.rz = fan.rz * easeOutBack(t);
    p.s = GRID_S + (fan.s - GRID_S) * e + 0.02 * Math.sin(Math.PI * t);
    p.o = 1 + (fan.o - 1) * smoother(t);
    return p;
  }

  const env = clamp01((f - c.tFan) / 26);
  p.x = c.fanPose.x;
  p.y = c.fanPose.y + bob(f, c.k) * env;
  p.z = fanZ;
  p.rz = c.fanPose.rz;
  p.s = c.fanPose.s;
  p.o = c.fanPose.o;
  return p;
}

/* --------------------------------- 烘焙成关键帧 --------------------------------- */

const tracks = [];

/** 按分段时间表采样，再用 linear 连接——每帧都有值，速度不会在关键帧处归零 */
function bake(fn, segs) {
  const frames = [];
  for (const [from, to, step] of segs) {
    for (let f = from; f < to; f += step) frames.push(Math.round(f));
  }
  frames.push(Math.round(segs[segs.length - 1][1]));
  const uniq = [...new Set(frames)].sort((a, b) => a - b);
  return uniq.map((f) => ({ frame: f, value: round4(fn(f)), curve: 'linear' }));
}

function track(target, property, list) {
  tracks.push({ target, property, keys: list });
}

for (const c of cards) {
  const target = 'card:' + c.id;
  const segs = [
    [0, c.tFly, 9],        // 待机浮动
    [c.tFly, c.tCore, 5],  // 漩涡内收（弧线，采样密一点）
    [c.tCore, c.tFan, 7],  // 径向弹出（接近直线，只需捕捉速度变化）
    [c.tFan, DURATION, 9], // 落位后待机浮动
  ];
  // 姿态参数（位置/倾斜）变化快，采样密；缩放、透明度、转身只有缓慢变化，采样稀
  const soft = segs.map(([a, b]) => [a, b, 16]);
  const pose = (prop) => bake((f) => poseAt(c, f)[prop], segs);
  const slow = (prop) => bake((f) => poseAt(c, f)[prop], soft);
  track(target, 'x', pose('x'));
  track(target, 'y', pose('y'));
  track(target, 'z', pose('z'));
  track(target, 'rz', pose('rz'));
  track(target, 'ry', slow('ry'));
  track(target, 's', slow('s'));
  track(target, 'o', slow('o'));
}

/* 主角：冷色轮廓光 */
track('card:actor-wang', 'cardFx', [{ frame: 0, value: 'blue-aura', curve: 'hold' }]);

/* 镜头：缓推 → 汇聚时贴近 → 展开时后拉 → 落位后轻呼吸 */
function piecewise(f, points) {
  if (f <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [f0, v0] = points[i - 1];
    const [f1, v1] = points[i];
    if (f <= f1) return v0 + (v1 - v0) * easeInOutQuad((f - f0) / (f1 - f0));
  }
  return points[points.length - 1][1];
}
const PZ = [[0, 7.60], [72, 7.35], [168, 6.72], [222, 6.93], [288, 7.60], [DURATION, 7.87]];
const FOV = [[0, 33.7], [168, 32.9], [288, 33.9], [DURATION, 33.9]];
const camSegs = [[0, DURATION, 4]];
track('camera', 'pz', bake((f) => piecewise(f, PZ), camSegs));
track('camera', 'fov', bake((f) => piecewise(f, FOV), camSegs));

/* --------------------------------- 存档对象 --------------------------------- */

const state = {
  cards: cards.map((c) => ({
    id: c.id,
    card: c.card,
    x: c.gx, y: c.gy, z: c.gz,
    rx: 0, ry: 0, rz: 0,
    s: GRID_S, o: 1, selected: false,
  })),
  libraryCards: [],
  animation: { version: 1, duration: DURATION, aspect: '16:9', tracks, excluded: [] },
  env: {
    terrain: 'plain',
    weather: 'clear',
    timeOfDay: 'dusk',
    palette: 'slate',
    stageTexture: 'stage:ink-wash',
    stageTextureMix: 1,
  },
  camera: { px: 0, py: CY, pz: 7.6, tx: 0, ty: CY, tz: 0, fov: 33.7, orbit: false },
  texts: [],
  effects: [],
  playing: false,
  speed: 1,
  selectedCardId: null,
  showControls: true,
  scalePreset: 1,
};

/* --------------------------------- 自检 --------------------------------- */

state.animation = normalizeAnimation(state);
const document = { id: SAVE_ID, title: TITLE, folder: FOLDER, automatic: false, state };
const issues = validateSave(document);
if (issues.length) {
  console.error('存档校验未通过：');
  for (const issue of issues) console.error(' -', issue.path.join('.'), issue.message);
  process.exit(1);
}

/* 取景检查：把每张卡的四角（含旋转）投到画面，逐帧统计出框比 */
function frameAt(frame) {
  const out = new Map();
  for (const t of state.animation.tracks) {
    const value = sample(t, frame, targetBase(t.target, t.property));
    if (!out.has(t.target)) out.set(t.target, {});
    out.get(t.target)[t.property] = value;
  }
  return out;
}
function targetBase(target, property) {
  if (target === 'camera') return state.camera[property];
  const id = target.slice(target.indexOf(':') + 1);
  const card = state.cards.find((c) => c.id === id);
  return card ? card[property] : undefined;
}

const CARD_W = 1.56;
const CARD_H = CARD_W / (2 / 3);
let worst = { ndc: 0, frame: 0, id: '' };
const sampleFrames = [0, 40, 60, 100, 140, 168, 190, 220, 250, 280, 320, 380];
const report = [];
for (let frame = 0; frame <= state.animation.duration; frame++) {
  const p = frameAt(frame);
  const cam = { ...state.camera, ...(p.get('camera') ?? {}) };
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
    const d = cam.pz - z;
    const tan = Math.tan((cam.fov * Math.PI) / 180 / 2);
    const viewH = 2 * d * tan;
    const viewW = viewH * ASPECT;
    const ndcX = Math.abs(x - cam.px) / (viewW / 2) + hw / (viewW / 2);
    const ndcY = Math.abs(y - cam.py) / (viewH / 2) + hh / (viewH / 2);
    const ndc = Math.max(ndcX, ndcY);
    if (ndc > worst.ndc) worst = { ndc, frame, id: c.id };
    maxNdc = Math.max(maxNdc, ndc);
  }
  if (sampleFrames.includes(frame)) report.push(`帧 ${String(frame).padStart(3)}  pz ${cam.pz.toFixed(2)}  fov ${cam.fov.toFixed(1)}  最大出框比 ${maxNdc.toFixed(2)}`);
}
console.log(report.join('\n'));
console.log(`\n最坏取景：帧 ${worst.frame} · ${worst.id} · ${worst.ndc.toFixed(2)}（>1 表示出画）`);

/* 速度连续性检查：相邻帧位移的突变（卡顿的量化指标，跳过起步/急停的加速度段） */
let jump = { ratio: 0, frame: 0, id: '' };
let maxErr = { err: 0, frame: 0, id: '' };
for (const c of cards) {
  let prev = null;
  let prevStep = 0;
  for (let f = 0; f <= state.animation.duration; f++) {
    const q = poseAt(c, f);
    // 烘焙误差：轨道采样值 vs 连续函数
    const p = frameAt(f);
    const patch = p.get('card:' + c.id) ?? {};
    const err = Math.max(
      Math.abs((patch.x ?? 0) - q.x), Math.abs((patch.y ?? 0) - q.y),
      Math.abs((patch.z ?? 0) - q.z), Math.abs((patch.rz ?? 0) - q.rz) * 1.5,
      Math.abs((patch.s ?? 0) - q.s) * 2,
    );
    if (err > maxErr.err) maxErr = { err, frame: f, id: c.id };
    if (prev) {
      const step = Math.hypot(q.x - prev.x, q.y - prev.y, q.z - prev.z);
      if (step > 0.02 && prevStep > 0.006 && step > prevStep * 1.6) {
        if (step / prevStep > jump.ratio) jump = { ratio: step / prevStep, frame: f, id: c.id };
      }
      prevStep = prevStep * 0.5 + step * 0.5;
    }
    prev = q;
  }
}
console.log(`烘焙误差：最大 ${maxErr.err.toFixed(4)}（帧 ${maxErr.frame} · ${maxErr.id}）`);
if (jump.ratio) console.log(`速度突变：帧 ${jump.frame} · ${jump.id} · 相邻帧位移放大 ${jump.ratio.toFixed(2)}×`);
else console.log('速度检查：全程无突兀突变');

const keyCount = state.animation.tracks.reduce((a, t) => a + t.keys.length, 0);
console.log(`\n${state.animation.tracks.length} 条轨道 / ${keyCount} 个关键帧 / ${state.animation.duration} 帧（${(state.animation.duration / FPS).toFixed(1)} 秒）`);
console.log('时间轴：0 待机浮动 | 60 开始汇聚 | 178 聚到中心 | 278 扇形落位 | 380 待机浮动');

if (process.argv.includes('--dry')) {
  console.log('\n[dry] 未写入存档');
} else {
  const record = store.saveSimulatorSave({
    id: SAVE_ID, title: TITLE, folder: FOLDER, automatic: false,
    state: structuredClone(state),
  });
  console.log(`\n已保存：${record.id} · ${record.title} · ${record.state?.cards?.length ?? record.cardCount} 张卡`);
}
