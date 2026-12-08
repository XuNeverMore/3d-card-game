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

/** 单个机位的取景 */
function shot(layout: LayoutId, count: number, spacing: number, opts: FitOptions, scale = 1): CamPose {
  return fitPose(stagePoints(layout, Math.max(count, 1), spacing, scale), opts);
}

/**
 * 讲解位：固定机位，保证卡牌永远停在画面左侧 1/3、右侧留给文字面板。
 * 数值是按 CARD_W/H 与 FOCUS_CARD 位置反推的，改动其一请同步另一处。
 */
export const FOCUS_CARD = { x: -0.62, y: 1.5, z: 2.35, s: 1.3 };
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

export function poseFor(camera: CameraId, layout: LayoutId, count: number, spacing: number): CamPose {
  return (CAMERA_OFFSETS[camera] ?? CAMERA_OFFSETS.chronicle)(layout, count, spacing);
}

/** 片尾/结论：稍微抬高，露出整张沙盘 */
export function wideFor(layout: LayoutId, count: number, spacing: number): CamPose {
  return shot(layout, count, spacing, { tilt: 58, fov: 36, margin: 1.14 }, 1.12);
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
}

export function buildCameraKeys({ beats, layout, countAt, spacing, baseCamera }: ShotInput): CamKey[] {
  const keys: CamKey[] = [];
  const push = (t: number, pose: CamPose, ease: CamKey['ease'] = 'smooth') => {
    const last = keys[keys.length - 1];
    if (last && Math.abs(last.t - t) < 0.12) {
      keys[keys.length - 1] = { t, pose, ease };
      return;
    }
    keys.push({ t, pose, ease });
  };

  let cur: CameraId = baseCamera;
  let layoutNow: LayoutId = layout;
  push(0, poseFor(baseCamera, layoutNow, countAt(0), spacing));

  for (let i = 0; i < beats.length; i++) {
    const { beat, start } = beats[i];
    const count = countAt(i);
    switch (beat.type) {
      case 'prologue':
        cur = 'crown';
        push(start, poseFor('crown', layoutNow, Math.max(count, 3), spacing));
        break;
      case 'scene':
        cur = beat.camera ?? 'chronicle';
        push(start, poseFor(cur, layoutNow, Math.max(count, 3), spacing));
        break;
      case 'layout':
        layoutNow = beat.preset;
        push(start, poseFor(cur, layoutNow, Math.max(count, 3), spacing));
        break;
      case 'card':
        if (beat.detail || beat.pose === 'focus') {
          push(start + 0.32, FOCUS_POSE, 'smooth');
          // 讲解期间机位必须"锁死"，否则会在 8 秒里缓缓漂走
          push(Math.max(start + 0.9, beats[i].end - 0.2), FOCUS_POSE, 'linear');
          // 讲完拉回全景：否则下一幕会从特写里慢慢爬出来，中间几秒画面是"半张卡"
          const back = poseFor(cur, layoutNow, Math.max(count, 3), spacing);
          push(beats[i].end + 0.55, back, 'smooth');
        } else {
          const cam = beat.camera ?? (beat.pose === 'slam' ? 'hero' : beat.pose === 'stack' ? 'duel' : cur);
          push(start + 0.3, poseFor(cam, layoutNow, Math.max(count, 2), spacing));
          cur = beat.camera ?? cur;
        }
        break;
      case 'effect':
        push(start + 0.45, poseFor(cur, layoutNow, Math.max(count, 3), spacing));
        break;
      case 'caption':
        // 旁白幕也回一次全景，避免镜头在讲解特写里"卡住"
        push(start + 0.6, poseFor(cur, layoutNow, Math.max(count, 3), spacing));
        break;
      case 'outro':
        push(start + 1.3, wideFor(layoutNow, Math.max(count, 3), spacing));
        break;
      default:
        break;
    }
  }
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
