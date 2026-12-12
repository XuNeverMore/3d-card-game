import { describe, expect, it } from 'vitest';
import { FLOAT_BASE_RATE, createFloatPhase, floatOffset, floatPhaseAt } from '../src/fx/float';

describe('上下浮动 · 相位推进', () => {
  it('1× 速率下相位按基准角速度推进', () => {
    const state = { ...createFloatPhase(), time: 0 };
    expect(floatPhaseAt(state, 1, 1)).toBeCloseTo(FLOAT_BASE_RATE, 6);
    expect(floatPhaseAt({ phase: 0, time: 2 }, 2.5, 1)).toBeCloseTo(FLOAT_BASE_RATE * 0.5, 6);
  });

  it('改速率不跳相：从旧相位继续按新速率累加', () => {
    const state = { phase: 1.6, time: 1 };
    expect(floatPhaseAt(state, 1.5, 2)).toBeCloseTo(1.6 + 0.5 * FLOAT_BASE_RATE * 2, 6);
  });

  it('时间轴跳转（前进过大或回退）时按绝对时间重建相位', () => {
    const forward = floatPhaseAt({ phase: 99, time: 1 }, 10, 1);
    expect(forward).toBeCloseTo(10 * FLOAT_BASE_RATE, 6);
    const backward = floatPhaseAt({ phase: 99, time: 5 }, 2, 1.5);
    expect(backward).toBeCloseTo(2 * FLOAT_BASE_RATE * 1.5, 6);
  });

  it('速率为零或非法时相位不动', () => {
    expect(floatPhaseAt({ phase: 2, time: 1 }, 2, 0)).toBeCloseTo(2, 6);
    expect(floatPhaseAt({ phase: 2, time: 1 }, 2, Number.NaN)).toBeCloseTo(2, 6);
  });

  it('同一时间点重复求值结果一致（可复现）', () => {
    const first = floatPhaseAt({ phase: 0, time: 0 }, 1.2, 1);
    const second = floatPhaseAt({ phase: 0, time: 0 }, 1.2, 1);
    expect(second).toBe(first);
  });
});

describe('上下浮动 · 偏移量', () => {
  it('峰值等于幅度，权重为零时不偏移', () => {
    expect(floatOffset(Math.PI / 2, 0.3, 1)).toBeCloseTo(0.3, 6);
    expect(floatOffset(Math.PI / 2, 0.3, 0)).toBe(0);
    expect(floatOffset(Math.PI / 2, 0, 1)).toBe(0);
  });

  it('偏移在 ±幅度 之间往复，权重线性缩放', () => {
    const values = [0, 0.5, 1, 1.5, 2].map((p) => floatOffset(p * Math.PI / 2, 0.2, 1));
    for (const value of values) expect(Math.abs(value)).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(floatOffset(Math.PI / 2, 0.2, 0.5)).toBeCloseTo(0.1, 6);
  });
});
