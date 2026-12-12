/**
 * 自定义排列布局的契约与目录（设计文档 §7.1 / §8.2 / §8.3）。
 *
 * 纯数据层：不读文件、不依赖 Node。自定义记录由 `lib/store.mjs` 的 layouts[] 传入，
 * 内置目录来自 `cardLayouts.ts` 的 LAYOUTS，两者合并成同一种 catalog 条目，
 * 所以 `/api/simulator/layouts`、capabilities 与手册用的是同一份参数表。
 *
 * 自定义布局不是脚本：只能选白名单 builder + 覆盖参数，或直接给 explicit 槽位。
 */
import { z } from 'zod';
import {
  LAYOUTS, LAYOUT_BUILDERS, LAYOUT_FAMILIES, LAYOUT_FAMILY_BY_ID, getLayout,
  layoutParamSpecs, resolveLayoutParams,
  type LayoutBuilder, type LayoutFamily, type LayoutOrder, type LayoutParamSpec,
} from './cardLayouts';
import { MAX_LAYOUT_PARAMS } from './layoutState';

export const LAYOUT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;
/** 与 lib/store.mjs 的 MAX_CUSTOM_LAYOUTS 保持一致；改配额两边同步（.mjs 不能 import TS） */
export const MAX_CUSTOM_LAYOUTS = 100;
export const MAX_SLOTS = 200;
export const MAX_REQUEST_BYTES = 256 * 1024;
export const MAX_RESOLVE_COUNT = 200;

/** 参数值：有限数值 / 布尔 / 字符串，杜绝 NaN、Infinity、对象与数组 */
const scalar = z.union([z.number().finite(), z.boolean(), z.string()]);
const slot = z.object({
  u: z.number().finite().optional(), v: z.number().finite().optional(),
  x: z.number().finite().optional(), y: z.number().finite().optional(),
  z: z.number().finite().optional(), rz: z.number().finite().optional(),
  s: z.number().finite().optional(), o: z.number().finite().optional(),
}).strict();

export const customLayoutSchema = z.object({
  id: z.string().regex(LAYOUT_ID_PATTERN, 'id 需为 ^[a-z0-9][a-z0-9-]{1,40}$'),
  name: z.string().min(1).max(60),
  family: z.enum(Object.keys(LAYOUT_FAMILIES) as [LayoutFamily, ...LayoutFamily[]]),
  builder: z.enum(LAYOUT_BUILDERS),
  version: z.literal(1).optional(),
  description: z.string().max(300).optional(),
  /** 生成器参数覆盖值（不是参数表）；写入时收敛进 defaults */
  params: z.record(z.string(), scalar).optional(),
  /** builder === 'explicit' 时直接给位姿槽位 */
  slots: z.array(slot).min(1).max(MAX_SLOTS).optional(),
  space: z.enum(['normalized', 'world']).optional(),
}).strict();

export type LayoutSlot = z.infer<typeof slot>;
export type CustomLayout = z.infer<typeof customLayoutSchema>;

export interface LayoutIssue { path: (string | number)[]; message: string; }

/** 校验自定义布局记录，返回可直接落库的紧凑值 + 具体字段路径 */
export function validateCustomLayout(raw: unknown): { value?: CustomLayout; issues: LayoutIssue[] } {
  const parsed = customLayoutSchema.safeParse(raw);
  if (!parsed.success) {
    return { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String), message: i.message })) };
  }
  const v = parsed.data;
  const issues: LayoutIssue[] = [];
  if (Object.keys(v.params ?? {}).length > MAX_LAYOUT_PARAMS) {
    issues.push({ path: ['params'], message: `参数最多 ${MAX_LAYOUT_PARAMS} 个键` });
  }
  if (v.builder === 'explicit' && !v.slots?.length) {
    issues.push({ path: ['slots'], message: 'explicit 布局必须给 slots（1..200 个槽位）' });
  }
  if (v.builder !== 'explicit' && v.slots) {
    issues.push({ path: ['slots'], message: '只有 builder=explicit 才能给 slots' });
  }
  // 参数越界在入库时拒绝（issues 定位到 params.cols 这类字段），不靠内核钳制蒙混过关
  if (v.builder !== 'explicit') {
    const byKey = new Map(layoutParamSpecs(v.builder).map((s) => [s.key, s]));
    for (const [key, val] of Object.entries(v.params ?? {})) {
      const spec = byKey.get(key);
      if (!spec) { issues.push({ path: ['params', key], message: `${v.builder} 没有参数 ${key}` }); continue; }
      if (spec.kind === 'number') {
        if (typeof val !== 'number' || !Number.isFinite(val) || val < (spec.min ?? -Infinity) || val > (spec.max ?? Infinity)) {
          issues.push({ path: ['params', key], message: `需在 ${spec.min ?? '-∞'} 至 ${spec.max ?? '∞'} 之间` });
        }
      } else if (spec.kind === 'select') {
        if (typeof val !== 'string' || !spec.options || !Object.hasOwn(spec.options, val)) {
          issues.push({ path: ['params', key], message: '不是合法选项' });
        }
      } else if (typeof val !== 'boolean') {
        issues.push({ path: ['params', key], message: '需为布尔值' });
      }
    }
  }
  return issues.length ? { issues } : { value: { ...v, version: 1 }, issues: [] };
}

/* --------------------------------- 目录 --------------------------------- */

/** 文档 §7.1 的参数表条目：内部 spec（中文单位 / select）→ 对外统一英文单位 / choice */
export interface LayoutParamDef {
  name: string;
  label: string;
  kind: 'number' | 'boolean' | 'choice';
  default: number | boolean | string;
  min?: number; max?: number; step?: number;
  options?: string[];
  unit?: string;
  hint?: string;
}

export interface LayoutCatalogEntry {
  id: string;
  name: string;
  family: LayoutFamily;
  builder: LayoutBuilder;
  builtin: boolean;
  priority?: 'P0' | 'P1';
  /** 默认显示顺序，apply / reflow 复现同一套排序 */
  order: LayoutOrder;
  description: string;
  params: LayoutParamDef[];
  defaults: Record<string, number | boolean | string>;
  slots?: LayoutSlot[];
  space?: 'normalized' | 'world';
}

const UNIT: Record<NonNullable<LayoutParamSpec['unit']>, string> = {
  '世界': 'worldUnits', '倍': 'cardWidths', '度': 'degrees', 'rad': 'radians',
  '比例': 'fraction', '个': 'count', '圈': 'count',
};

export function layoutParamDefs(specs: LayoutParamSpec[]): LayoutParamDef[] {
  return specs.map((s) => ({
    name: s.key, label: s.label,
    kind: s.kind === 'select' ? 'choice' : s.kind,
    default: s.default == null ? '' : s.default,
    ...(s.min !== undefined ? { min: s.min } : {}),
    ...(s.max !== undefined ? { max: s.max } : {}),
    ...(s.step !== undefined ? { step: s.step } : {}),
    ...(s.options ? { options: Object.keys(s.options) } : {}),
    ...(s.unit ? { unit: UNIT[s.unit] } : {}),
    ...(s.hint ? { hint: s.hint } : {}),
  }));
}

const BUILTIN_IDS = new Set<string>(LAYOUTS.map((l) => l.id));
export const isBuiltinLayout = (id: string) => BUILTIN_IDS.has(id);

/** 内置 16 种（P0 8 + P1 8）+ 自定义记录，合并成同一份目录 */
export function layoutCatalog(custom: CustomLayout[] = []): LayoutCatalogEntry[] {
  const builtins: LayoutCatalogEntry[] = LAYOUTS.map((def, i) => ({
    id: def.id,
    name: def.name,
    family: LAYOUT_FAMILY_BY_ID[def.id],
    builder: def.id as LayoutBuilder,
    builtin: true,
    priority: i < 8 ? 'P0' : 'P1',
    order: def.order,
    description: def.hint,
    params: layoutParamDefs(def.params),
    defaults: resolveLayoutParams(def.id),
  }));
  const customs: LayoutCatalogEntry[] = custom.map((c) => {
    const specs = c.builder === 'explicit' ? [] : layoutParamSpecs(c.builder);
    return {
      id: c.id, name: c.name, family: c.family, builder: c.builder, builtin: false,
      order: getLayout(c.builder)?.order ?? 'stage',
      description: c.description ?? '',
      params: layoutParamDefs(specs),
      defaults: c.builder === 'explicit' ? {} : resolveLayoutParams(c.builder, c.params),
      ...(c.slots ? { slots: c.slots } : {}),
      ...(c.space ? { space: c.space } : {}),
    };
  });
  return [...builtins, ...customs];
}

export function getCatalogEntry(id: string, custom: CustomLayout[] = []): LayoutCatalogEntry | undefined {
  return layoutCatalog(custom).find((e) => e.id === id);
}
