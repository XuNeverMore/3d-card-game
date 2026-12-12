import { describe, expect, it } from 'vitest';
import {
  ARC_LIGHT_SEC, BURN_CYCLE, DEVOUR_CYCLE, EXIT_DURATIONS, SAND_CYCLE, cardFxDuration,
} from '../src/fx/duration';
import { exitProgress } from '../src/fx/exitStages';
import { createDevourGeometry } from '../src/three/devourGeometry';

describe('卡牌特效自然时长', () => {
  it('沙化按周期计算，速度倍率只缩短特效自身时长', () => {
    expect(SAND_CYCLE).toBeCloseTo(8.4);
    expect(cardFxDuration('sand-sweep')).toBeCloseTo(8.4);
    expect(cardFxDuration('sand-sweep', { speed: 2 })).toBeCloseTo(4.2);
    expect(cardFxDuration('sand-sweep', { speed: 0.5 })).toBeCloseTo(16.8);
  });

  it('烧尽、噬尽、刀光使用各自的基准周期', () => {
    expect(cardFxDuration('burn-away')).toBe(BURN_CYCLE);
    expect(cardFxDuration('burn-away', { speed: 2 })).toBe(BURN_CYCLE / 2);
    expect(cardFxDuration('devour')).toBeCloseTo(DEVOUR_CYCLE);
    expect(cardFxDuration('arc-light')).toBe(ARC_LIGHT_SEC);
    expect(cardFxDuration('arc-light', { speed: 2 })).toBeCloseTo(ARC_LIGHT_SEC / 2);
  });

  it('噬尽几何实现的周期与声明值保持同步', () => {
    const field = createDevourGeometry();
    try {
      expect(field.cycle).toBeCloseTo(DEVOUR_CYCLE, 5);
    } finally {
      field.paper.dispose();
      field.ash.dispose();
    }
  });

  it('退场特效按各阶段参数累计时长', () => {
    for (const [id, seconds] of Object.entries(EXIT_DURATIONS)) {
      expect(cardFxDuration(id as Parameters<typeof cardFxDuration>[0])).toBeCloseTo(seconds);
    }
    expect(cardFxDuration('particle-dissolve', { releaseSpeed: 2, driftSpeed: 2 })).toBeCloseTo(4.6 / 2);
    expect(cardFxDuration('particle-dissolve', { releaseSpeed: 2 })).toBeCloseTo(4.6 * (0.33 + 0.67 / 2));
  });

  it('退场阶段参数在时间推进后确实能提前播完', () => {
    const id = 'particle-dissolve' as const;
    const base = EXIT_DURATIONS[id];
    const params = { releaseSpeed: 2, driftSpeed: 2 };
    expect(exitProgress(id, (base / 2) / base, params)).toBe(1);
    expect(exitProgress(id, (base / 2) / base)).toBeLessThan(1);
  });

  it('循环型特效不参与片尾延长', () => {
    for (const id of ['focus-detail', 'ice-shatter', 'blood-splash', 'blood-flow', 'arrow-pierce', 'float', 'blue-aura'] as const) {
      expect(cardFxDuration(id)).toBe(0);
    }
  });

  it('非法速度回退到 1，避免出现无限时长', () => {
    expect(cardFxDuration('sand-sweep', { speed: 0 })).toBe(SAND_CYCLE);
    expect(cardFxDuration('sand-sweep', { speed: Number.NaN })).toBe(SAND_CYCLE);
  });
});
