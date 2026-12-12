/**
 * 卡牌特效的可调参数表。
 *
 * 这里是「唯一真相」：预览页与模拟器面板都由它渲染控件，渲染组件也按同一份
 * key 取值，因此每个参数的范围（min/max/step）在 UI 与数据两侧同时受限。
 *
 * 约定：
 *   - 参数 key 是稳定标识，会写进存档（SimCard.cardFxParams），不要随意改名；
 *   - 新增特效参数只需在 CARD_FX_PARAMS 里加一条，并在对应渲染组件里读取；
 *   - 未在表里登记的特效没有参数面板。
 */
import { CARD_FX_DEFAULT_COLOR, SAND_SWEEP_ID, type CardFxId, type ExitFxId, type FlameFxId } from './catalog';

import { exitStages } from './exitStages';

export type FxParamValue = number | string;
export type FxParamValues = Record<string, FxParamValue>;

export interface FxRangeParam {
  key: string;
  kind: 'range';
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  /** 显示在数值后的单位，如「×」 */
  unit?: string;
  /** 数值显示的小数位 */
  digits?: number;
}

export interface FxColorParam {
  key: string;
  kind: 'color';
  label: string;
  default: string;
}

export type FxParamSpec = FxRangeParam | FxColorParam;

/** 倍率型参数：默认 1，步进 0.05，带「×」后缀 */
const rate = (key: string, label: string, min: number, max: number, def = 1): FxRangeParam => ({
  key, kind: 'range', label, min, max, step: 0.05, default: def, unit: '×', digits: 2,
});

const speed = (label: string, min = 0.3, max = 2.5) => rate('speed', label, min, max);

const FLAME_IDS: FlameFxId[] = [
  'blue-aura', 'rage-burst', 'black-blue-flame', 'green-cyan-flame', 'purple-red-flame', 'white-gray-flame',
];
/** 走 CardFxAura 的粒子光环类特效（不含火焰与替换本体的特效） */
const PARTICLE_AURA_IDS: CardFxId[] = [
  'focus-detail', 'ice-shatter', 'blood-splash', 'blood-flow', 'arrow-pierce',
];

const table: Partial<Record<CardFxId, FxParamSpec[]>> = {
  // 上下浮动：幅度用世界单位（与卡牌的 x/y/z 同一套坐标），速率是相对基准节奏的倍率
  float: [
    { key: 'amplitude', kind: 'range', label: '浮动幅度', min: 0.02, max: 0.8, step: 0.01, default: 0.12, digits: 2 },
    rate('speed', '浮动速率', 0.2, 3),
  ],
  'sand-sweep': [
    speed('侵蚀速度'),
    rate('wind', '风力', 0.4, 2),
    rate('density', '沙粒密度', 0.3, 1.6),
    rate('size', '沙粒大小', 0.5, 2),
    { key: 'color', kind: 'color', label: '沙粒颜色', default: CARD_FX_DEFAULT_COLOR[SAND_SWEEP_ID] },
  ],
  'burn-away': [speed('燃烧速度')],
  devour: [speed('侵蚀速度')],
  'arc-light': [rate('speed', '挥刀速度', 0.25, 6)],
};
for (const id of Object.keys(exitStages) as ExitFxId[]) {
  table[id] = exitStages[id].flatMap(({ key, label }) => key && label ? [rate(key, label, 0.3, 2.5)] : []);
}
/** 斩断要能压到 0.5s（base 3.0s → 6×），比其它退场特效放得更开 */
table['blade-cut'] = [rate('cutSpeed', '斩开速度', 0.3, 6), rate('fallSpeed', '断片抛落速度', 0.3, 6)];
for (const id of FLAME_IDS) table[id] = [speed('火焰速度', 0.3, 2), rate('intensity', '火势', 0.5, 1.6)];
for (const id of PARTICLE_AURA_IDS) {
  table[id] = [speed('粒子速度'), rate('size', '粒径', 0.5, 2), rate('density', '密度', 0.4, 1.6)];
}

export const CARD_FX_PARAMS: Partial<Record<CardFxId, FxParamSpec[]>> = table;

export function fxParamSpecs(id: CardFxId | undefined): FxParamSpec[] {
  return (id && CARD_FX_PARAMS[id]) || [];
}

export function hasFxParams(id: CardFxId | undefined): boolean {
  return fxParamSpecs(id).length > 0;
}

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** 把任意输入收敛到声明范围内：UI 之外（存档、地址栏）也拿不到越界值。 */
export function clampFxParam(spec: FxParamSpec, value: FxParamValue | undefined): FxParamValue {
  if (spec.kind === 'color') {
    return typeof value === 'string' && HEX.test(value) ? value : spec.default;
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return spec.default;
  return Math.min(spec.max, Math.max(spec.min, n));
}

/**
 * 合并旧存档的单字段（cardFxSpeed / cardFxColor）与参数包。
 * 参数包里已有的 key 优先，旧字段只做兜底，避免两套写法打架。
 */
export function explicitFxParams(
  params: FxParamValues | undefined,
  legacySpeed?: number,
  legacyColor?: string,
): FxParamValues {
  const explicit: FxParamValues = { ...(params ?? {}) };
  if (explicit.speed === undefined && legacySpeed !== undefined) explicit.speed = legacySpeed;
  if (explicit.color === undefined && legacyColor) explicit.color = legacyColor;
  return explicit;
}

/**
 * 解析某个特效的最终参数：
 * 卡片显式设置 > 用户保存的默认值 > 参数表默认值，逐项按范围收敛。
 */
export function resolveFxParams(
  id: CardFxId | undefined,
  explicit?: FxParamValues,
  saved?: Record<string, FxParamValues>,
): FxParamValues {
  const out: FxParamValues = {};
  if (!id) return out;
  const stored = saved?.[id];
  for (const spec of fxParamSpecs(id)) {
    out[spec.key] = clampFxParam(spec, explicit?.[spec.key] ?? (id in exitStages ? explicit?.speed : undefined)
      ?? stored?.[spec.key] ?? (id in exitStages ? stored?.speed : undefined) ?? spec.default);
  }
  return out;
}

/** 渲染组件读取数值参数（params 已经过 resolve，这里只做兜底）。 */
export function numParam(params: FxParamValues | undefined, key: string, fallback: number): number {
  const value = params?.[key];
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function colorParam(params: FxParamValues | undefined, key: string, fallback: string): string {
  const value = params?.[key];
  return typeof value === 'string' && HEX.test(value) ? value : fallback;
}

export function formatFxParam(spec: FxParamSpec, value: FxParamValue | undefined): string {
  if (spec.kind === 'color') return String(value ?? spec.default);
  const n = typeof value === 'number' ? value : Number(value);
  return `${(Number.isFinite(n) ? n : spec.default).toFixed(spec.digits ?? 2)}${spec.unit ?? ''}`;
}
