import { ARC_LIGHT_ID, BURN_AWAY_ID, DEVOUR_ID, FLOAT_ID, SAND_SWEEP_ID, isCardFx, isExitFx, type CardFxId } from './catalog';
import { cardFxDuration } from './duration';
import { explicitFxParams, resolveFxParams, type FxParamValues } from './params';
import type { Defaults } from './fxDefaults';

export type CardFxKind = 'loop' | 'once';
export interface CardFxBinding {
  id: CardFxId;
  params?: FxParamValues;
  /** 循环特效的持续秒数；空 = 一直循环。 */
  duration?: number;
  /** 单次特效播放次数，1..99。 */
  repeat?: number;
}

const LOOP_IDS = new Set<CardFxId>([
  FLOAT_ID, 'focus-detail', 'ice-shatter', 'blood-splash', 'blood-flow', 'arrow-pierce',
  'blue-aura', 'rage-burst', 'black-blue-flame', 'green-cyan-flame', 'purple-red-flame', 'white-gray-flame',
]);
const ONCE_IDS = new Set<CardFxId>([
  SAND_SWEEP_ID, BURN_AWAY_ID, DEVOUR_ID, ARC_LIGHT_ID,
  'particle-dissolve', 'ink-fade', 'lamp-out', 'ebbing-tide', 'falling-star', 'snapped-strings', 'shatter', 'blade-cut',
]);

export function cardFxKind(id: CardFxId): CardFxKind {
  return LOOP_IDS.has(id) ? 'loop' : ONCE_IDS.has(id) || isExitFx(id) ? 'once' : 'loop';
}
export function isLoopCardFx(id: CardFxId) { return cardFxKind(id) === 'loop'; }
export function isOnceCardFx(id: CardFxId) { return cardFxKind(id) === 'once'; }
export function clampFxRepeat(value: number | undefined) {
  return Math.max(1, Math.min(99, Math.round(Number.isFinite(value) ? value! : 1)));
}
export function clampFxDuration(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(value * 100) / 100;
}
export function bindingParams(binding: CardFxBinding, defaults: Defaults = {}): FxParamValues {
  return resolveFxParams(binding.id, binding.params, defaults);
}
export function bindingDuration(binding: CardFxBinding, defaults: Defaults = {}) {
  const seconds = cardFxDuration(binding.id, bindingParams(binding, defaults));
  return isOnceCardFx(binding.id) ? seconds * clampFxRepeat(binding.repeat) : (clampFxDuration(binding.duration) ?? 0);
}
/** 单次特效每一轮的局部时间；循环特效保留连续年龄。 */
export function bindingLocalTime(binding: CardFxBinding, age: number, defaults: Defaults = {}) {
  if (!isOnceCardFx(binding.id)) return age;
  const cycle = cardFxDuration(binding.id, bindingParams(binding, defaults));
  return cycle > 0 ? age % cycle : age;
}
export function bindingActive(binding: CardFxBinding, age: number, defaults: Defaults = {}) {
  const duration = bindingDuration(binding, defaults);
  return duration <= 0 || age < duration;
}
export function isKnownCardFx(id: unknown): id is CardFxId {
  return typeof id === 'string' && isCardFx(id as CardFxId);
}

type LegacyFx = { cardFx?: CardFxId; cardFxParams?: FxParamValues; cardFxSpeed?: number; cardFxColor?: string; cardLoopFx?: CardFxBinding[]; cardSingleFx?: CardFxBinding };
/** 读取时统一兼容旧 cardFx；同一种循环特效只保留一项。 */
export function cardFxBindings(card: LegacyFx) {
  const loops = (card.cardLoopFx ?? []).filter((binding) => isKnownCardFx(binding.id) && isLoopCardFx(binding.id));
  let single = card.cardSingleFx && isKnownCardFx(card.cardSingleFx.id) && isOnceCardFx(card.cardSingleFx.id)
    ? card.cardSingleFx : undefined;
  if (card.cardFx && isKnownCardFx(card.cardFx)) {
    const legacy: CardFxBinding = { id: card.cardFx, params: explicitFxParams(card.cardFxParams, card.cardFxSpeed, card.cardFxColor) };
    if (isLoopCardFx(card.cardFx)) {
      if (!loops.some((binding) => binding.id === card.cardFx)) loops.unshift(legacy);
    } else if (!single) single = legacy;
  }
  return { loops, single };
}
