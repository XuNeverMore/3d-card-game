/**
 * `state.layout` 的数据契约（设计文档 §7.2）。
 *
 * · 只存「用了哪个布局 + 重排依据」，不存卡牌坐标；实际位姿仍在 `SimCard` 上。
 * · 旧存档没有该字段 → 行为完全不变（零迁移）。
 * · 同一份 zod schema 供 `validateSave` / `/api/simulator/schema` 与载入规范化复用，
 *   避免校验器和运行时各写一套规则（文档 §9）。
 */
import { z } from 'zod';
import {
  getLayout, LAYOUT_BUILDERS, LAYOUT_ORDERS,
  type FitMode, type LayoutBuilder, type LayoutOrder,
} from './cardLayouts';

/** 布局 id：内置 id 与外部新增布局共用（文档 §7.1） */
export const LAYOUT_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
/** 硬限制：params ≤ 32 个键（文档 §8.4） */
export const MAX_LAYOUT_PARAMS = 32;
/** 布局作用范围的卡数上限（文档 §8.4：count 1..200） */
export const MAX_LAYOUT_IDS = 200;

const paramValue = z.union([
  z.number().finite(),   // 拒绝 NaN / Infinity（文档 §8.4）
  z.boolean(),
  z.string(),
]);

export const layoutStateSchema = z.object({
  id: z.string().regex(LAYOUT_ID_RE),
  /** 生成器快照：自定义布局被删除后仍能靠它 + params 复现 */
  builder: z.enum(LAYOUT_BUILDERS),
  params: z.record(z.string(), paramValue).optional(),
  order: z.enum(LAYOUT_ORDERS).optional(),
  /** 缺省视为 true（默认开启）；由重排逻辑读取 */
  autoReflow: z.boolean().optional(),
  /**
   * 布局作用的选区（可选）：阶段 2 增删卡重排需要知道是「哪一组卡」被排过。
   * 缺省 = 全部舞台卡（旧存档 / 阶段 1 写入的 layout 都走这个语义）。
   */
  ids: z.array(z.string()).max(MAX_LAYOUT_IDS).optional(),
  /** 布局锚点卡（如 hero 指定的主卡）：被删除后主卡回退到中间那张 */
  anchorId: z.string().optional(),
  /** 重排依据：套用时的取景方式与卡尺寸，缺省用内核默认（contain / 布局默认 s） */
  fit: z.enum(['contain', 'fixed', 'fill']).optional(),
  baseScale: z.number().positive().finite().optional(),
  /** ISO 时间，仅用于面板显示 */
  appliedAt: z.string().optional(),
});

export type SimLayoutState = z.infer<typeof layoutStateSchema>;

/**
 * 载入/迁移：把任意来源的 layout 收敛成合法契约。
 * 非法值一律返回 undefined（当作没有布局），绝不抛错、绝不给旧存档补默认值。
 */
export function normalizeLayout(input: unknown): SimLayoutState | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const raw = input as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !LAYOUT_ID_RE.test(raw.id)) return undefined;
  if (typeof raw.builder !== 'string' || !(LAYOUT_BUILDERS as readonly string[]).includes(raw.builder)) return undefined;

  const params: Record<string, number | boolean | string> = {};
  if (raw.params && typeof raw.params === 'object' && !Array.isArray(raw.params)) {
    for (const [k, v] of Object.entries(raw.params)) {
      if (Object.keys(params).length >= MAX_LAYOUT_PARAMS) break;
      if (typeof v === 'number' && Number.isFinite(v)) params[k] = v;
      else if (typeof v === 'boolean' || typeof v === 'string') params[k] = v;
    }
  }

  const out: SimLayoutState = {
    id: raw.id,
    builder: raw.builder as LayoutBuilder,
    ...(Object.keys(params).length ? { params } : {}),
  };
  if (typeof raw.order === 'string' && (LAYOUT_ORDERS as readonly string[]).includes(raw.order)) {
    out.order = raw.order as LayoutOrder;
  } else {
    // 缺省用布局自己的默认顺序，避免同一存档在不同版本里读出不同顺序
    const def = getLayout(raw.id);
    if (def) out.order = def.order;
  }
  if (typeof raw.autoReflow === 'boolean') out.autoReflow = raw.autoReflow;
  if (Array.isArray(raw.ids)) {
    const ids = raw.ids.filter((v): v is string => typeof v === 'string').slice(0, MAX_LAYOUT_IDS);
    if (ids.length) out.ids = ids;
  }
  if (typeof raw.anchorId === 'string') out.anchorId = raw.anchorId;
  if (typeof raw.fit === 'string' && (['contain', 'fixed', 'fill'] as const).includes(raw.fit as FitMode)) {
    out.fit = raw.fit as FitMode;
  }
  if (typeof raw.baseScale === 'number' && Number.isFinite(raw.baseScale) && raw.baseScale > 0) {
    out.baseScale = raw.baseScale;
  }
  if (typeof raw.appliedAt === 'string') out.appliedAt = raw.appliedAt;
  return out;
}

/** 面板用：布局是否还存在于当前目录（自定义布局被删时显示「已删除」） */
export function layoutIsBuiltin(id: string): boolean {
  return Boolean(getLayout(id));
}
