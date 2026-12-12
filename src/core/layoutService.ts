/**
 * 排列布局的服务层：resolve / apply 的纯计算（设计文档 §8.2）。
 *
 * 不依赖 Node 与 React：HTTP 路由把 store 里的自定义布局记录传进来即可。
 * 与模拟器内的 `applyLayout` 共用 `cardLayouts.ts` 的内核，所以外部服务
 * 用 resolve 拿到的位姿与界面点「排列」的结果一致。
 */
import {
  layoutFrame, resolveLayout, resolveLayoutParams, orderCards, selectionCenter,
  type FitMode, type LayoutBuilder, type LayoutFrame, type LayoutOrder,
  type LayoutParams, type LayoutPose, type LayoutResolution, type LayoutWarning,
} from './cardLayouts';
import {
  getCatalogEntry, MAX_RESOLVE_COUNT, MAX_SLOTS, type CustomLayout, type LayoutCatalogEntry, type LayoutIssue,
} from './layoutCatalog';
import { aspectRatio } from './aspect';

export interface ServiceError { status: number; error: string; issues?: LayoutIssue[] }
export type ServiceResult<T> = { ok: true; value: T } | { ok: false } & ServiceError;

const POSE_PROPS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 's', 'o'] as const;
const REF_FOV = 33.7;
const REF_DISTANCE = 7.6;
const REF_CENTER: [number, number] = [0, 1.68];

export interface FrameInput {
  aspect?: string | number;
  fov?: number;
  distance?: number;
  center?: [number, number];
}

/** 请求里的 frame → 内核 frame；省略时取模拟器默认镜头（pz 7.6 / fov 33.7 / 16:9） */
export function frameFromInput(input?: FrameInput): { frame: LayoutFrame; center: [number, number] } {
  const aspect = aspectRatio(input?.aspect);
  const fov = input?.fov ?? REF_FOV;
  const distance = input?.distance ?? REF_DISTANCE;
  const center = input?.center ?? REF_CENTER;
  const camera = { px: center[0], py: center[1], pz: distance, tx: center[0], ty: center[1], tz: 0, fov };
  return { frame: layoutFrame(camera, aspect, 0.94), center };
}

/* ------------------------------ 位姿计算（共用内核） ------------------------------ */

export interface PlacementOptions {
  frame: LayoutFrame;
  count: number;
  center: [number, number];
  fit?: FitMode;
  baseScale?: number;
  maxScale?: number;
}
export interface PlacementResult extends LayoutResolution {
  id: string;
  builder: LayoutBuilder;
  order: LayoutOrder;
  /** 已收敛且补齐默认值的完整参数，写进 state.layout.params 的就是它 */
  converged: Record<string, number | boolean | string>;
}

function measure(poses: LayoutPose[], frame: LayoutFrame) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const q of poses) {
    const hw = 0.5 * frame.cardW * q.s * Math.abs(Math.cos(q.rz)) + 0.5 * frame.cardH * q.s * Math.abs(Math.sin(q.rz));
    const hh = 0.5 * frame.cardW * q.s * Math.abs(Math.sin(q.rz)) + 0.5 * frame.cardH * q.s * Math.abs(Math.cos(q.rz));
    minX = Math.min(minX, q.x - hw); maxX = Math.max(maxX, q.x + hw);
    minY = Math.min(minY, q.y - hh); maxY = Math.max(maxY, q.y + hh);
  }
  return { halfW: (maxX - minX) / 2, halfH: (maxY - minY) / 2 };
}

/** explicit 槽位：slots 少于卡数时循环复用，多于卡数时忽略多余槽位 */
function explicitPlacements(entry: LayoutCatalogEntry, opts: PlacementOptions): LayoutResolution {
  const { frame, count, center, fit = 'contain' } = opts;
  const slots = entry.slots ?? [];
  const space = entry.space ?? 'normalized';
  const base = opts.baseScale ?? 0.5;
  const scaleX = frame.safeHalfW / frameFromInput().frame.safeHalfW;
  const scaleY = frame.safeHalfH / frameFromInput().frame.safeHalfH;
  let poses: LayoutPose[] = Array.from({ length: count }, (_, i) => {
    const slot = slots[i % Math.max(1, slots.length)] ?? {};
    const x = slot.x != null ? slot.x * (space === 'world' ? scaleX : 1) : (slot.u ?? 0) * frame.safeHalfW;
    const y = slot.y != null ? slot.y * (space === 'world' ? scaleY : 1) : (slot.v ?? 0) * frame.safeHalfH;
    return {
      x: center[0] + x, y: center[1] + y,
      z: slot.z ?? i * 0.03, rx: 0, ry: 0, rz: slot.rz ?? 0,
      s: base * (slot.s ?? 1), o: Math.max(0, Math.min(1, slot.o ?? 1)),
    };
  });
  const box = measure(poses, frame);
  const need = Math.max(box.halfW / frame.safeHalfW, box.halfH / frame.safeHalfH);
  const cover = Math.min(box.halfW / frame.safeHalfW, box.halfH / frame.safeHalfH);
  const k = fit === 'contain' && need > 1e-6 ? Math.min(1 / need, (opts.maxScale ?? 1.2) / base)
    : fit === 'fill' && cover > 1e-6 ? 1 / cover : 1;
  if (k !== 1) poses = poses.map((q) => ({
    ...q, x: center[0] + (q.x - center[0]) * k, y: center[1] + (q.y - center[1]) * k, s: q.s * k,
  }));
  const finalBox = k === 1 ? box : measure(poses, frame);
  const framing = Math.max(finalBox.halfW / frame.safeHalfW, finalBox.halfH / frame.safeHalfH);
  const warnings: LayoutWarning[] = fit !== 'contain' && framing > 1.002
    ? [{ code: 'framing', message: `取景 ${(framing * frame.margin).toFixed(2)}×，有卡牌出画` }] : [];
  return { placements: poses, s: base * k, framing, frameRatio: framing * frame.margin, warnings };
}

/**
 * 按 id 取布局并算位姿。自定义布局 = 白名单 builder + 参数覆盖；
 * explicit 布局 = 直接按 slots 取位。内核不认识的 id 返回 404 语义错误。
 */
export function computePlacements(
  id: string, params: LayoutParams | undefined, custom: CustomLayout[], opts: PlacementOptions,
): ServiceResult<PlacementResult> {
  const entry = getCatalogEntry(id, custom);
  if (!entry) return { ok: false, status: 404, error: `布局不存在：${id}` };

  let resolution: LayoutResolution;
  let converged: Record<string, number | boolean | string>;
  const builder = entry.builder;

  if (builder === 'explicit') {
    resolution = explicitPlacements(entry, opts);
    converged = { ...(params ?? {}) } as Record<string, number | boolean | string>;
  } else {
    const merged: LayoutParams = { ...entry.defaults, ...(params ?? {}) };
    resolution = resolveLayout(builder, {
      params: merged, frame: opts.frame, count: opts.count, center: opts.center,
      fit: opts.fit, baseScale: opts.baseScale, maxScale: opts.maxScale,
    });
    converged = resolveLayoutParams(builder, merged);
  }
  return { ok: true, value: { ...resolution, id, builder, order: entry.order, converged } };
}

/* ------------------------------ POST /resolve ------------------------------ */

export interface ResolveInput {
  layout: { id: string; params?: LayoutParams };
  count: number;
  cards?: string[];
  frame?: FrameInput;
  fit?: FitMode;
  order?: LayoutOrder;
  custom?: CustomLayout[];
}

export interface ResolveOutput {
  ok: true;
  layout: { id: string; builder: LayoutBuilder; params: Record<string, number | boolean | string> };
  placements: (LayoutPose & { id: string; order: number })[];
  fit: { scale: number; ndc: number; fits: boolean };
  warnings: LayoutWarning[];
}

/** 校验 + 计算；错误码遵循 §8.4（400/404/422） */
export function resolveRequest(raw: unknown, custom: CustomLayout[] = []): ServiceResult<ResolveOutput> {
  if (!raw || typeof raw !== 'object') return { ok: false, status: 400, error: '请求体必须是 JSON 对象' };
  const body = raw as Record<string, unknown>;
  if (!body.layout || typeof body.layout !== 'object') return { ok: false, status: 400, error: '缺少 layout' };
  const layout = body.layout as Record<string, unknown>;
  const issues: LayoutIssue[] = [];
  const id = typeof layout.id === 'string' ? layout.id : '';
  if (!id) issues.push({ path: ['layout', 'id'], message: 'layout.id 必填' });
  const count = Number(body.count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_RESOLVE_COUNT) {
    issues.push({ path: ['count'], message: `count 需为 1..${MAX_RESOLVE_COUNT} 的整数` });
  }
  if (layout.params != null) {
    if (typeof layout.params !== 'object' || Array.isArray(layout.params)) {
      issues.push({ path: ['layout', 'params'], message: 'params 必须是对象' });
    } else {
      for (const [k, v] of Object.entries(layout.params as Record<string, unknown>)) {
        if (typeof v === 'number' && !Number.isFinite(v)) issues.push({ path: ['layout', 'params', k], message: '数值必须有限' });
        else if (!['number', 'boolean', 'string'].includes(typeof v)) {
          issues.push({ path: ['layout', 'params', k], message: '只接受有限数值 / 布尔 / 字符串' });
        }
      }
      if (Object.keys(layout.params as object).length > 32) issues.push({ path: ['layout', 'params'], message: '参数最多 32 个键' });
    }
  }
  if (body.cards != null && (!Array.isArray(body.cards) || !body.cards.every((c) => typeof c === 'string'))) {
    issues.push({ path: ['cards'], message: 'cards 必须是字符串数组' });
  }
  if (body.fit != null && !['contain', 'fixed', 'fill'].includes(String(body.fit))) {
    issues.push({ path: ['fit'], message: 'fit 只能是 contain / fixed / fill' });
  }
  if (body.order != null && !['stage', 'x', 'id'].includes(String(body.order))) {
    issues.push({ path: ['order'], message: 'order 只能是 stage / x / id' });
  }
  const frame = body.frame as FrameInput | undefined;
  if (frame != null && (typeof frame !== 'object' || Array.isArray(frame))) {
    issues.push({ path: ['frame'], message: 'frame 必须是对象' });
  } else if (frame) {
    for (const key of ['fov', 'distance'] as const) {
      const v = frame[key];
      if (v != null && (typeof v !== 'number' || !Number.isFinite(v) || v <= 0)) {
        issues.push({ path: ['frame', key], message: '需为正的有限数值' });
      }
    }
    if (frame.center != null && (!Array.isArray(frame.center) || frame.center.length !== 2
      || !frame.center.every((v) => typeof v === 'number' && Number.isFinite(v)))) {
      issues.push({ path: ['frame', 'center'], message: 'center 需为 [x, y] 两个有限数值' });
    }
  }
  if (issues.length) return { ok: false, status: 422, error: '参数校验失败', issues };

  const { frame: computedFrame, center } = frameFromInput(frame);
  const computed = computePlacements(id, layout.params as LayoutParams | undefined, custom, {
    frame: computedFrame, count, center, fit: body.fit as FitMode | undefined,
  });
  if (!computed.ok) return computed;
  const r = computed.value;

  const requested = (body.cards as string[] | undefined) ?? Array.from({ length: count }, (_, i) => `slot-${i}`);
  const ids = orderCards(requested.map((cid, i) => ({ id: cid, x: i })), (body.order as LayoutOrder | undefined) ?? 'stage')
    .map((c) => c.id);
  const placements = r.placements.map((q, i) => ({ ...q, id: ids[i] ?? `slot-${i}`, order: i }));
  return {
    ok: true,
    value: {
      ok: true,
      layout: { id, builder: r.builder, params: r.converged },
      placements,
      fit: { scale: r.s, ndc: Number(r.framing.toFixed(6)), fits: r.framing <= 1.002 },
      warnings: r.warnings,
    },
  };
}

/* ------------------------------ POST /apply ------------------------------ */

export interface ApplyInput {
  saveId: string;
  layout: { id: string; params?: LayoutParams };
  target?: 'all' | string[];
  mode?: 'base' | 'allKeys';
  order?: LayoutOrder;
  fit?: FitMode;
}
export interface ApplyOutput {
  ok: true;
  save: { id: string; updatedAt: string };
  cards: { id: string; x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number; o: number }[];
  warnings: LayoutWarning[];
  layout: Record<string, unknown>;
}

/** 把布局写进一份存档 state（返回新对象 + 精简响应），模板只读由调用方拦截 */
export function applyLayoutToState(
  state: Record<string, any>, raw: ApplyInput, custom: CustomLayout[],
): ServiceResult<{ output: ApplyOutput; state: Record<string, any> }> {
  const cards: any[] = Array.isArray(state?.cards) ? state.cards : [];
  const id = raw.layout?.id;
  if (!id) return { ok: false, status: 400, error: '缺少 layout.id' };
  const target = raw.target === 'all' || raw.target == null
    ? cards.map((c) => String(c.id))
    : raw.target;
  if (!Array.isArray(target)) return { ok: false, status: 422, error: 'target 只能是 "all" 或卡牌 id 数组', issues: [{ path: ['target'], message: 'target 只能是 "all" 或卡牌 id 数组' }] };
  const picked = cards.filter((c) => target.includes(String(c.id)));
  if (!picked.length) return { ok: false, status: 422, error: 'target 没有匹配到舞台卡牌', issues: [{ path: ['target'], message: '没有匹配到卡牌' }] };
  if (picked.length > MAX_RESOLVE_COUNT) {
    return { ok: false, status: 422, error: `卡数不能超过 ${MAX_RESOLVE_COUNT}`, issues: [{ path: ['target'], message: '卡数超限' }] };
  }

  const aspect = aspectRatio(state?.animation?.aspect);
  const cam = state?.camera ?? {};
  const camera = {
    px: Number(cam.px) || 0, py: Number(cam.py) || 1.68, pz: Number(cam.pz) || 7.6,
    tx: Number(cam.tx) || 0, ty: Number(cam.ty) || 1.68, tz: Number(cam.tz) || 0,
    fov: Number(cam.fov) || REF_FOV,
  };
  const frame = layoutFrame(camera, aspect, 0.94);
  const isAll = picked.length === cards.length;
  const center: [number, number] = isAll ? [camera.tx, camera.ty] : selectionCenter(picked);

  const computed = computePlacements(id, raw.layout.params, custom, {
    frame, count: picked.length, center, fit: raw.fit,
  });
  if (!computed.ok) return computed;
  const r = computed.value;
  const order = raw.order ?? r.order;
  const sorted = orderCards(picked, order);
  const byId = new Map(sorted.map((c, i) => [String(c.id), r.placements[i]]));

  const nextCards = cards.map((c) => {
    const q = byId.get(String(c.id));
    if (!q) return c;
    return { ...c, x: q.x, y: q.y, z: q.z, rx: q.rx, ry: q.ry, rz: q.rz, s: q.s, o: q.o };
  });
  const mode = raw.mode ?? 'allKeys';
  const animation = state?.animation && typeof state.animation === 'object' ? { ...state.animation } : null;
  if (animation && Array.isArray(animation.tracks) && mode === 'allKeys') {
    animation.tracks = animation.tracks.map((t: any) => {
      if (typeof t?.target !== 'string' || !t.target.startsWith('card:')) return t;
      const q = byId.get(t.target.slice(5));
      if (!q || !(POSE_PROPS as readonly string[]).includes(t.property)) return t;
      const value = (q as unknown as Record<string, number>)[t.property];
      if (typeof value !== 'number' || !Array.isArray(t.keys)) return t;
      return { ...t, keys: t.keys.map((k: any) => ({ ...k, value })) };
    });
  }
  const layoutState: Record<string, unknown> = {
    id, builder: r.builder, params: r.converged, order,
    appliedAt: new Date().toISOString(),
    ...(isAll ? {} : { ids: sorted.map((c) => String(c.id)) }),
  };
  const nextState = { ...state, cards: nextCards, ...(animation ? { animation } : {}), layout: layoutState };
  return {
    ok: true,
    value: {
      output: {
        ok: true,
        save: { id: String(raw.saveId), updatedAt: '' },
        cards: nextCards.map((c) => ({ id: String(c.id), x: c.x, y: c.y, z: c.z, rx: c.rx, ry: c.ry, rz: c.rz, s: c.s, o: c.o })),
        warnings: r.warnings,
        layout: layoutState,
      },
      state: nextState,
    },
  };
}

export const MAX_EXPLICIT_SLOTS = MAX_SLOTS;
