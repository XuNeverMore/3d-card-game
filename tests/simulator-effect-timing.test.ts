import { describe, expect, it } from 'vitest';
import { emptyAnimation, FPS, type Animation } from '../src/simulator/animation';
import { cardEffectAge, cardFxKeyAt, cardFxStartFrame } from '../src/simulator/effectTiming';

function withFxKeys(keys: { frame: number; value: string | null }[]): Animation {
  return {
    ...emptyAnimation(),
    tracks: [{ target: 'card:c1', property: 'cardFx', keys: keys.map((key) => ({ ...key, curve: 'linear' as const })) }],
  };
}

describe('卡牌特效起算时间', () => {
  it('从最近一次 cardFx 关键帧起算，与动画总时长无关', () => {
    const animation = { ...withFxKeys([{ frame: 0, value: null }, { frame: 60, value: 'sand-sweep' }]), duration: 9999 };
    expect(cardFxStartFrame(animation, 'c1', 59)).toBe(0);
    expect(cardFxStartFrame(animation, 'c1', 60)).toBe(60);
    expect(cardEffectAge(animation, 'c1', 90)).toBeCloseTo(30 / FPS);
  });

  it('没有特效轨道时从第 0 帧起算（基础值里的特效从开场存在）', () => {
    expect(cardFxStartFrame(undefined, 'c1', 120)).toBe(0);
    expect(cardEffectAge(emptyAnimation(), 'c1', 120)).toBeCloseTo(120 / FPS);
  });

  it('当前帧恰好在关键帧上时返回该帧', () => {
    const animation = withFxKeys([{ frame: 0, value: 'sand-sweep' }, { frame: 75, value: 'burn-away' }]);
    expect(cardFxKeyAt(animation, 'c1', 75)).toBe(75);
    expect(cardEffectAge(animation, 'c1', 75)).toBe(0);
  });
});
