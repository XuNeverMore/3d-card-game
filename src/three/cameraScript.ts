/**
 * 机位编排（纯函数，与渲染器无关）
 *
 * 取景策略：不再手写距离，而是**把卡阵的角点投影到屏幕，迭代缩放到刚好装下**。
 * 这样任何卡数、任何布局、任何倾角都能自动构图，不会出现"卡被切掉"或"卡小成一粒米"。
 */
import * as THREE from 'three';
import { type Beat, type CameraId, type LayoutId } from '../core/schema';
import { computeSlots, CARD_W, CARD_H } from '../core/layout';

export interface CamPose {
  px: number; py: number; pz: number;
  tx: number; ty: number; tz: number;
  fov: number;
}
export interface CamKey { t: number; pose: CamPose; ease: 'smooth' | 'out' | 'linear' }

const ASPECT = 16 / 9;
const ASPECT_V = 9 / 16;
const _cam = new THREE.PerspectiveCamera(34, ASPECT, 0.1, 400);
const _v = new THREE.Vector3();

/** 卡阵在水平面上的包围角点 + 立起后的顶点 */
export function stagePoints(layout: LayoutId, count: number, spacing: number, scale = 1): THREE.Vector3[] {
  const slots = computeSlots(layout, Math.max(count, 1), spacing);
  const hw = (CARD_W / 2) * scale;
  const hh = (CARD_H / 2) * scale;
  const pts: THREE.Vector3[] = [];
  for (const s of slots) {
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    for (const [lx, lz] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      pts.push(new THREE.Vector3(s.x + lx * c + lz * sn, 0, s.z - lx * sn + lz * c));
    }
    // 卡牌立起时的上沿（讲解/砸卡时会出现）
    pts.push(new THREE.Vector3(s.x, 0.45, s.z));
  }
  if (pts.length === 0) pts.push(new THREE.Vector3(0, 0, 0));
  return pts;
}

export interface FitOptions {
  /** 俯角（度）：90 正俯视，45 斜俯视，10 贴地 */
  tilt: number;
  fov: number;
  aspect?: number;
  /** 画面留白：1.0 = 刚好撑满，1.1 = 四周各留 10% */
  margin?: number;
  targetY?: number;
  shiftX?: number;
  minDist?: number;
  maxDist?: number;
}

/** 迭代求"刚好装下这些点"的机位 */
export function fitPose(points: THREE.Vector3[], opts: FitOptions): CamPose {
  const aspect = opts.aspect ?? ASPECT;
  const margin = opts.margin ?? 1.1;
  const tilt = (Math.max(0, Math.min(89.5, opts.tilt)) * Math.PI) / 180;

  // 包围盒中心
  let cx = 0;
  let cz = 0;
  let maxY = 0;
  for (const p of points) {
    cx += p.x;
    cz += p.z;
    maxY = Math.max(maxY, p.y);
  }
  cx /= points.length;
  cz /= points.length;
  const tx = cx + (opts.shiftX ?? 0);
  const ty = Math.max(opts.targetY ?? 0.1, maxY * 0.6);

  let dist = 12;
  _cam.aspect = aspect;
  _cam.fov = opts.fov;
  _cam.updateProjectionMatrix();
  const limitX = 1 / margin;
  const limitY = 1 / margin;

  for (let iter = 0; iter < 7; iter++) {
    _cam.position.set(cx, Math.max(0.2, dist * Math.sin(tilt)) + 0.25, cz + dist * Math.cos(tilt));
    _cam.lookAt(tx, ty, cz);
    _cam.updateMatrixWorld();
    _cam.updateProjectionMatrix();
    let ex = 0;
    let ey = 0;
    for (const p of points) {
      _v.copy(p).project(_cam);
      ex = Math.max(ex, Math.abs(_v.x));
      ey = Math.max(ey, Math.abs(_v.y));
    }
    const need = Math.max(ex / limitX, ey / limitY);
    if (!Number.isFinite(need) || need <= 0) break;
    // 投影大小近似与距离成反比，一步到位后再细调
    dist *= need;
    if (Math.abs(need - 1) < 0.02) break;
  }

  const minD = opts.minDist ?? 2.6;
  const maxD = opts.maxDist ?? 46;
  dist = Math.max(minD, Math.min(maxD, dist));

  return {
    px: cx,
    py: Math.max(0.18, dist * Math.sin(tilt)) + 0.2,
    pz: cz + dist * Math.cos(tilt),
    tx,
    ty,
    tz: cz,
    fov: opts.fov,
  };
}

/**
 * 立起卡牌的取景：卡阵里的卡在讲解/砸卡时会立起来（±z 面朝向镜头），
 * 平面包围盒算法会算小，导致竖屏把立起的卡切掉。这里按"每张卡的四个世界角点"投影。
 */
export function standingPoints(layout: LayoutId, count: number, spacing: number, scale = 1, lift = 0.08): THREE.Vector3[] {
  const slots = computeSlots(layout, Math.max(count, 1), spacing);
  const hw = (CARD_W / 2) * scale;
  const hh = (CARD_H / 2) * scale;
  const pts: THREE.Vector3[] = [];
  for (const s of slots) {
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    // 平放时的四角
    for (const [lx, lz] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      pts.push(new THREE.Vector3(s.x + lx * c + lz * sn, lift, s.z - lx * sn + lz * c));
    }
    // 立起后的上沿（占据画面高度）
    for (const lx of [-hw, hw]) {
      pts.push(new THREE.Vector3(s.x + lx * c, lift + hh * 2, s.z - lx * sn));
    }
  }
  return pts;
}

/**
 * 通用取景：给定机位性格（俯角/fov/画幅），迭代缩放同时把画面中心对准卡阵中心。
 * 比 fitPose 多一步"居中"——横屏时这不重要，竖屏时差一步就会切边。
 */
export function frameCards(opts: FitOptions & { layout: LayoutId; count: number; spacing: number; scale?: number }): CamPose {
  const { layout, count, spacing, scale = 1, ...fit } = opts;
  const aspect = fit.aspect ?? ASPECT;
  const margin = fit.margin ?? 1.12;
  const tilt = (Math.max(0, Math.min(89.5, fit.tilt)) * Math.PI) / 180;
  const tan = Math.tan((fit.fov * Math.PI) / 360);
  const pts = standingPoints(layout, Math.max(count, 1), spacing, scale);
  const minD = fit.minDist ?? 3;
  // 竖屏 + 满场卡牌时，弧阵横向跨度很大，上限放高一点：宁可卡小，也不能切边
  const maxD = fit.maxDist ?? 110;

  // 以槽位中心为基准（不用角点均值：立起后的上沿会把重心拉偏）
  const slots = computeSlots(layout, Math.max(count, 1), spacing);
  let cx = 0;
  let cz = 0;
  for (const p of slots) { cx += p.x; cz += p.z; }
  cx /= Math.max(1, slots.length);
  cz /= Math.max(1, slots.length);
  const baseY = 0;

  _cam.aspect = aspect;
  _cam.fov = fit.fov;

  let ty = 0.8;
  let dist = 14;

  /** 在给定 (cx, ty, dist) 下量出所有点的最大越界比与横向重心 */
  const measure = () => {
    _cam.position.set(cx, Math.max(0.25, dist * Math.sin(tilt)) + 0.25, cz + dist * Math.cos(tilt));
    _cam.lookAt(cx, ty, cz);
    _cam.updateMatrixWorld();
    _cam.updateProjectionMatrix();
    let ex = 0;
    let ey = 0;
    let sx = 0;
    for (const p of pts) {
      _v.copy(p).project(_cam);
      ex = Math.max(ex, Math.abs(_v.x));
      ey = Math.max(ey, Math.abs(_v.y));
      sx += _v.x;
    }
    return { ex, ey, sx: sx / pts.length };
  };

  for (let round = 0; round < 4; round++) {
    // 1) 距离：二分求"刚好装下"（投影随距离单调收缩，比乘法迭代稳）
    let lo = minD;
    let hi = maxD;
    for (let i = 0; i < 20; i++) {
      dist = (lo + hi) / 2;
      const { ex, ey } = measure();
      if (ex * margin <= 1 && ey * margin <= 1) hi = dist;
      else lo = dist;
    }
    dist = hi;
    // 2) 横向居中：竖屏时包围盒很宽，重心偏一点就会切边
    const m = measure();
    cx += m.sx * (dist * tan * aspect) * 0.85;
    // 3) 纵向：让卡阵中心落在画面 46% 高度（上方留白给标题）
    const m2 = measure();
    const centerNdc = new THREE.Vector3(cx, baseY, cz).project(_cam);
    ty += (centerNdc.y - 0.08) * dist * 2 * tan * 0.8;
    if (Math.abs(m2.ex * margin - 1) < 0.03) break;
  }

  return {
    px: cx,
    py: Math.max(0.25, dist * Math.sin(tilt)) + 0.25,
    pz: cz + dist * Math.cos(tilt),
    tx: cx,
    ty,
    tz: cz,
    fov: fit.fov,
  };
}

/** 单个机位的取景 */
function shot(layout: LayoutId, count: number, spacing: number, opts: FitOptions, scale = 1): CamPose {
  return fitPose(stagePoints(layout, Math.max(count, 1), spacing, scale), opts);
}

/**
 * 讲解位：固定机位，保证卡牌永远停在**画面左半边**、右侧整块留给简介文字。
 * 数值是按 CARD_W/H 与 FOCUS_CARD 位置反推的，改动其一请同步另一处。
 */
export const FOCUS_CARD = { x: -1.34, y: 1.5, z: 2.35, s: 1.26 };

/**
 * 讲解时卡牌中心要落在画面的哪个位置（NDC，x: -1 左 / +1 右，y: -1 下 / +1 上）。
 * 横屏：卡在左 1/3 处竖着立起，右侧 60% 是文字面板；
 * 竖屏 / 方图：卡在上半部居中，文字面板落到下面。
 */
export function focusLayout(aspect: number) {
  return aspect < 1.05
    // 竖屏：卡牌占住画面上半部（顶到 6%~50%），下半部整块留给简介
    ? { ndcX: 0, ndcY: 0.44, widthShare: 0.62, heightShare: 0.42 }
    : { ndcX: -0.46, ndcY: 0.04, widthShare: 0.42, heightShare: 0.86 };
}

export const FOCUS_POSE: CamPose = {
  px: 0.58, py: 2.95, pz: 9.55,
  tx: 0.58, ty: 1.46, tz: 2.3,
  fov: 32,
};

/**
 * 讲解时其余卡牌的"停靠区"：在沙盘右侧排成扇形牌阵。
 * 必须落在 12 米沙盘半径内，否则镜头看不到——这里的位置是相对讲解位反推的。
 */
export function parkingSpot(index: number): { x: number; z: number; s: number; o: number; ry: number } {
  const perRow = 6;
  const row = Math.floor(index / perRow);
  const col = index % perRow;
  return {
    x: 1.15 + col * 0.48,
    z: -2.35 + row * 0.62,
    s: 0.44,
    o: 0.38,
    ry: -0.1 + col * 0.035,
  };
}

/** 叠放（stack）时的环绕位：以讲解卡为圆心，在桌面上排成矮弧 */
export function stackSpot(index: number): { x: number; z: number; s: number; o: number; ry: number } {
  const a = -0.85 + index * 0.3;
  const r = 2.05;
  return {
    x: FOCUS_CARD.x + Math.sin(a) * r,
    z: FOCUS_CARD.z + 0.35 + Math.cos(a) * r * 0.5,
    s: 0.6,
    o: 0.8,
    ry: a * 1.4,
  };
}

export const CAMERA_OFFSETS: Record<CameraId, (layout: LayoutId, count: number, spacing: number) => CamPose> = {
  chronicle: (l, n, s) => shot(l, n, s, { tilt: 46, fov: 34 }),
  crown: (l, n, s) => shot(l, n, s, { tilt: 62, fov: 36 }),
  overhead: (l, n, s) => shot(l, n, s, { tilt: 87, fov: 40 }),
  duel: (l, n, s) => shot(l, n, s, { tilt: 30, fov: 30, margin: 1.18 }),
  hero: (l, n, s) => {
    const p = shot(l, n, s, { tilt: 14, fov: 46, margin: 1.22 });
    return { ...p, py: 0.55, ty: 1.25 };
  },
  march: (l, n, s) => {
    const p = shot(l, n, s, { tilt: 22, fov: 40, margin: 1.2 });
    const dx = p.pz - p.tz;
    return { ...p, px: p.px + dx * 0.7, pz: p.tz + dx * 0.6, py: 1.35, ty: 0.95 };
  },
};

export function poseFor(camera: CameraId, layout: LayoutId, count: number, spacing: number, aspect: number = ASPECT): CamPose {
  if (Math.abs(aspect - ASPECT) < 0.01) {
    return (CAMERA_OFFSETS[camera] ?? CAMERA_OFFSETS.chronicle)(layout, count, spacing);
  }
  // 非横屏：同一机位性格（俯角 / fov）重新取景，并用"立起角点"保证不切卡
  const tilt = camera === 'overhead' ? 87 : camera === 'hero' ? 18 : camera === 'crown' ? 62 : camera === 'duel' ? 34 : camera === 'march' ? 24 : 48;
  const fov = camera === 'overhead' ? 40 : camera === 'hero' ? 46 : camera === 'duel' ? 32 : 36;
  // 多留一张卡的余量：机位是按"幕"推进的，卡牌入场时可能比计数多一张
  return frameCards({ layout, count: Math.max(count, 1) + 1, spacing, tilt, fov, aspect, margin: 1.16 });
}

/** 片尾/结论：稍微抬高，露出整张沙盘 */
export function wideFor(layout: LayoutId, count: number, spacing: number, aspect: number = ASPECT): CamPose {
  if (Math.abs(aspect - ASPECT) > 0.01) {
    return frameCards({ layout, count: count + 1, spacing, scale: 1.12, tilt: 58, fov: 36, margin: 1.16, aspect });
  }
  return fitPose(stagePoints(layout, count, spacing, 1.12), { tilt: 58, fov: 36, margin: 1.14, aspect });
}

/** 竖屏（9:16）也给出可用构图 —— 供后续版本直接切换 */
export function poseForAspect(camera: CameraId, layout: LayoutId, count: number, spacing: number, aspect: number): CamPose {
  const base = poseFor(camera, layout, count, spacing);
  if (Math.abs(aspect - ASPECT) < 0.01) return base;
  return shot(layout, count, spacing, {
    tilt: camera === 'overhead' ? 87 : camera === 'hero' ? 14 : 46,
    fov: base.fov,
    aspect,
    margin: 1.1,
  });
}

export const VERTICAL_ASPECT = ASPECT_V;

/* ------------------------------ 关键帧 ------------------------------ */

export interface ShotInput {
  beats: { beat: Beat; start: number; end: number }[];
  layout: LayoutId;
  countAt: (index: number) => number;
  spacing: number;
  baseCamera: CameraId;
  aspect?: number;
}

/**
 * 讲解位按画幅取景：
 * - 横屏：固定机位（FOCUS_POSE，经分镜反复校准），卡在左三分之一、右侧留给文字面板；
 * - 竖屏/方图：卡牌宽度占画面 65%，机位保持浅俯角，卡片落在画面上半部，文字面板在下方。
 *
 * 这里不直接用 fitPose——竖屏时"把四角刚好塞进画框"会把相机推到 20 米外，
 * 卡牌小成一枚邮票。讲解位要的是"一张卡占满画面"，所以按卡宽反解距离。
 */
export function focusPose(aspect: number = ASPECT): CamPose {
  // 横屏的经典机位已经过反复校准，但卡心仍要按 focusLayout 精确落到左半边，
  // 所以这里统一用「按画幅反解距离」的算法，只是横屏沿用它熟悉的 11.6° 浅俯角。
  const fov = 32;
  const tan = Math.tan((fov * Math.PI) / 360);
  const tilt = (11.6 * Math.PI) / 180; // 与 FOCUS_POSE 相同的浅俯角
  const w = CARD_W * FOCUS_CARD.s;
  const h = CARD_H * FOCUS_CARD.s;
  const cx = FOCUS_CARD.x;
  const cz = FOCUS_CARD.z;
  const cy = FOCUS_CARD.y; // 卡片网格的中心高度（group.position.y）

  const layout = focusLayout(aspect);
  // 横向占 widthShare、纵向占 heightShare 两个约束，取更远的那个（方图/竖屏都不会切边）
  const dist = Math.max(w / layout.widthShare / (2 * tan * aspect), h / layout.heightShare / (2 * tan));

  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 400);
  const center = new THREE.Vector3(cx, cy, cz);
  // 迭代求「注视点」：让卡牌中心恰好落在 focusLayout 指定的 NDC 位置。
  // 先横向：相机沿 X 平移 → 卡牌在画面里反向移动；再纵向：抬高视线 → 卡牌下移。
  let aimX = cx;
  let aimY = cy;
  for (let i = 0; i < 6; i++) {
    cam.position.set(aimX, cy + dist * Math.sin(tilt), cz + dist * Math.cos(tilt));
    cam.lookAt(aimX, aimY, cz);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    const ndc = center.clone().project(cam);
    // 画面半宽（米）≈ dist · tan · aspect：NDC 误差 → 世界位移
    aimX += (ndc.x - layout.ndcX) * dist * tan * aspect;
    aimY += (ndc.y - layout.ndcY) * dist * tan;
  }

  return {
    px: aimX,
    py: cy + dist * Math.sin(tilt),
    pz: cz + dist * Math.cos(tilt),
    tx: aimX,
    ty: aimY,
    tz: cz,
    fov,
  };
}

export function buildCameraKeys({ beats, layout, countAt, spacing, baseCamera, aspect = ASPECT }: ShotInput) {
  const pose = (cam: CameraId, lay: LayoutId, n: number) => poseFor(cam, lay, n, spacing, aspect);
  const wide = (lay: LayoutId, n: number) => wideFor(lay, n, spacing, aspect);
  const focus = focusPose(aspect);
  const keys: CamKey[] = [];
  const push = (t: number, pose: CamPose, ease: CamKey['ease'] = 'smooth') => {
    const last = keys[keys.length - 1];
    if (last && Math.abs(last.t - t) < 0.12) {
      keys[keys.length - 1] = { t, pose, ease };
      return;
    }
    keys.push({ t, pose, ease });
  };

  // 与 timeline.ts 的 focusWindows 用同一规则：讲解从该幕开始，持续到下一张出牌幕。
  // 相机若只锁到本幕结束，就会出现「卡还没讲完、镜头已经拉回全景」。
  const focusRanges: { start: number; end: number }[] = [];
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i].beat;
    if (b.type !== 'card' || !(b.pose === 'focus' || b.detail)) continue;
    let end = beats[i].end;
    for (let j = i + 1; j < beats.length; j++) {
      const nb = beats[j].beat;
      if (nb.type === 'card' || nb.type === 'outro' || nb.type === 'prologue') {
        end = beats[j].start;
        break;
      }
    }
    focusRanges.push({ start: beats[i].start, end: Math.max(beats[i].start + 1.4, end) });
  }
  const inFocus = (t: number) => focusRanges.some((r) => t >= r.start - 0.01 && t <= r.end + 0.01);

  let cur: CameraId = baseCamera;
  let layoutNow: LayoutId = layout;
  push(0, pose(baseCamera, layoutNow, countAt(0)));

  for (let i = 0; i < beats.length; i++) {
    const { beat, start } = beats[i];
    const count = countAt(i);
    switch (beat.type) {
      case 'prologue':
        cur = 'crown';
        push(start, pose('crown', layoutNow, Math.max(count, 3)));
        break;
      case 'scene':
        cur = beat.camera ?? 'chronicle';
        // 聚焦窗口里只换环境参数，机位保持特写
        if (!inFocus(start)) push(start, pose(cur, layoutNow, Math.max(count, 3)));
        break;
      case 'layout':
        layoutNow = beat.preset;
        if (!inFocus(start)) push(start, pose(cur, layoutNow, Math.max(count, 3)));
        break;
      case 'card':
        if (beat.detail || beat.pose === 'focus') {
          const range = focusRanges.find((r) => Math.abs(r.start - start) < 0.01) ?? { start, end: beats[i].end };
          push(start + 0.32, focus, 'smooth');
          // 机位锁到讲解窗口末尾，而不是本幕末尾，避免卡还没讲完就回全景
          push(Math.max(start + 0.9, range.end - 0.2), focus, 'linear');
          // 讲完再拉回全景：下一张卡自己的机位关键帧也在这附近，排序后由它接管
          const back = pose(cur, layoutNow, Math.max(count, 3));
          push(range.end + 0.55, back, 'smooth');
        } else {
          const cam = beat.camera ?? (beat.pose === 'slam' ? 'hero' : beat.pose === 'stack' ? 'duel' : cur);
          push(start + 0.3, poseFor(cam, layoutNow, Math.max(count, 2), spacing));
          cur = beat.camera ?? cur;
        }
        break;
      case 'effect':
        if (!inFocus(start + 0.45)) push(start + 0.45, pose(cur, layoutNow, Math.max(count, 3)));
        break;
      case 'caption':
        // 旁白幕通常回一次全景；但若仍在某张卡的讲解窗口里，就别把特写打断
        if (!inFocus(start + 0.6)) push(start + 0.6, pose(cur, layoutNow, Math.max(count, 3)));
        break;
      case 'outro':
        push(start + 1.3, wide(layoutNow, Math.max(count, 3)));
        break;
      default:
        break;
    }
  }
  // 聚焦拉回帧可能晚于下一张卡的关键帧，按时间排序后再采样才不会跳镜头
  keys.sort((a, b) => a.t - b.t);
  return keys;
}

export function easeCam(kind: CamKey['ease'], u: number) {
  if (kind === 'linear') return u;
  if (kind === 'out') return 1 - (1 - u) * (1 - u);
  return u * u * (3 - 2 * u);
}

export function sampleCamera(keys: CamKey[], t: number): CamPose {
  if (keys.length === 0) return FOCUS_POSE;
  if (t <= keys[0].t) return keys[0].pose;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const raw = (t - a.t) / Math.max(0.001, b.t - a.t);
      const u = easeCam(b.ease, raw);
      return {
        px: a.pose.px + (b.pose.px - a.pose.px) * u,
        py: a.pose.py + (b.pose.py - a.pose.py) * u,
        pz: a.pose.pz + (b.pose.pz - a.pose.pz) * u,
        tx: a.pose.tx + (b.pose.tx - a.pose.tx) * u,
        ty: a.pose.ty + (b.pose.ty - a.pose.ty) * u,
        tz: a.pose.tz + (b.pose.tz - a.pose.tz) * u,
        fov: a.pose.fov + (b.pose.fov - a.pose.fov) * u,
      };
    }
  }
  const last = keys[keys.length - 1];
  const over = Math.min(1, (t - last.t) / 24);
  return {
    ...last.pose,
    pz: last.pose.pz - 0.8 * over,
    py: last.pose.py + 0.18 * over,
    fov: last.pose.fov - 1.2 * over,
  };
}
