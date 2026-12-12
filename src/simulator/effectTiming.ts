import { FPS, type Animation } from './animation';

/** 当前帧最近一次 cardFx 关键帧；没有轨道时返回 undefined。 */
export function cardFxKeyAt(animation: Animation | undefined, cardId: string, frame: number) {
  const keys = animation?.tracks.find((track) => track.target === 'card:' + cardId && track.property === 'cardFx')?.keys ?? [];
  let start: number | undefined;
  for (const key of keys) {
    if (key.frame > frame) break;
    start = key.frame;
  }
  return start;
}

/**
 * 卡牌特效的起算帧：最近一次 cardFx 关键帧。
 * 没有特效轨道时从第 0 帧起算（基础值里的特效从开场就存在）。
 */
export function cardFxStartFrame(animation: Animation | undefined, cardId: string, frame: number): number {
  return cardFxKeyAt(animation, cardId, frame) ?? 0;
}

/** 时间轴帧 → 卡牌特效自身年龄（秒）。只由特效起点决定，与动画总时长无关。 */
export function cardEffectAge(animation: Animation | undefined, cardId: string, frame: number): number {
  return (frame - cardFxStartFrame(animation, cardId, frame)) / FPS;
}
