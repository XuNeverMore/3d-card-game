/**
 * 卡牌特效的自然时长（秒，speed = 1）。
 *
 * 这是「特效需要播多久」的唯一真相：模拟器自动延长动画片尾时按它计算，
 * 渲染组件也使用同一组常量，避免预览与模拟器各算一套。
 * 返回 0 表示循环型特效（光晕、火焰、浮动等），没有自然结束时间。
 */
import { ARC_LIGHT_ID, BURN_AWAY_ID, DEVOUR_ID, SAND_SWEEP_ID, isExitFx, type CardFxId, type ExitFxId } from './catalog';
import { numParam, type FxParamValues } from './params';
import { exitStages } from './exitStages';

/** 沙化：卡面扫完 + 最后一批沙粒飞尽 + 余量 */
export const SAND_SWEEP_SEC = 5;
export const SAND_MAX_LIFE = 2.9;
export const SAND_CYCLE = SAND_SWEEP_SEC + SAND_MAX_LIFE + 0.5;

/** 烧尽的一轮周期；刀光的一刀时长 */
export const BURN_CYCLE = 8;
export const ARC_LIGHT_SEC = 1.75;

/**
 * 噬尽周期由 devourGeometry 的碎片脱落时间生成，当前算法结果为 7.3736 秒。
 * tests/fx-duration.test.ts 会校验几何实现与这里不会漂移。
 */
export const DEVOUR_CYCLE = 7.373629580924095;

/** 各退场特效的完整时长（秒，speed = 1） */
export const EXIT_DURATIONS: Record<ExitFxId, number> = {
  'particle-dissolve': 4.6,
  'ink-fade': 6.8,
  'lamp-out': 6.2,
  'ebbing-tide': 6.4,
  'falling-star': 5.8,
  'snapped-strings': 5,
  shatter: 4.8,
  'blade-cut': 3,
};

/**
 * 某个卡牌特效从挂上到自然结束所需的秒数。
 * speed 只缩放特效自身时间；循环型特效返回 0，不参与片尾延长。
 */
export function cardFxDuration(id: CardFxId | undefined, params?: FxParamValues): number {
  if (!id) return 0;
  const rawSpeed = numParam(params, 'speed', 1);
  const speed = Number.isFinite(rawSpeed) && rawSpeed > 0 ? rawSpeed : 1;
  if (id === SAND_SWEEP_ID) return SAND_CYCLE / speed;
  if (id === BURN_AWAY_ID) return BURN_CYCLE / speed;
  if (id === DEVOUR_ID) return DEVOUR_CYCLE / speed;
  if (id === ARC_LIGHT_ID) return ARC_LIGHT_SEC / speed;
  if (isExitFx(id)) {
    // 退场特效按各阶段参数累计真实时长；speed 仅兼容旧存档的整体倍率。
    let start = 0;
    let seconds = 0;
    for (const { end, key } of exitStages[id]) {
      const rawRate = key ? numParam(params, key, 1) : 1;
      const rate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 1;
      seconds += (end - start) * EXIT_DURATIONS[id] / rate;
      start = end;
    }
    return seconds / speed;
  }
  return 0;
}
