import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/core/schema';
import { CARD_FX, FX_CATALOG, FOCUS_DETAIL_ID, PARTICLE_DISSOLVE_ID, SAND_SWEEP_ID, BURN_AWAY_ID, ICE_SHATTER_ID, BLOOD_SPLASH_ID, BLOOD_FLOW_ID, findFx, isCardFx, isSceneFx } from '../src/fx/catalog';
import { makeIceFragments } from '../src/fx/iceFragments';

describe('特效目录', () => {
  it('收录全部场景特效与放大讲解特效，且没有重复 id', () => {
    const ids = FX_CATALOG.map((fx) => fx.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining([FOCUS_DETAIL_ID, PARTICLE_DISSOLVE_ID, SAND_SWEEP_ID, BURN_AWAY_ID, ICE_SHATTER_ID, BLOOD_SPLASH_ID, BLOOD_FLOW_ID, ...EFFECTS]));
    expect(FX_CATALOG).toHaveLength(EFFECTS.length + CARD_FX.length);
  });

  it('每个条目都有说明与调用示例，分类可用于筛选', () => {
    for (const fx of FX_CATALOG) {
      expect(fx.label.length).toBeGreaterThan(0);
      expect(fx.detail.length).toBeGreaterThan(0);
      expect(fx.usage.length).toBeGreaterThan(0);
      expect(findFx(fx.id)).toBe(fx);
    }
    expect(isCardFx(FOCUS_DETAIL_ID)).toBe(true);
    expect(isCardFx(PARTICLE_DISSOLVE_ID)).toBe(true);
    expect(isCardFx(SAND_SWEEP_ID)).toBe(true);
    expect(isCardFx(BURN_AWAY_ID)).toBe(true);
    expect(isCardFx(ICE_SHATTER_ID)).toBe(true);
    expect(isCardFx(BLOOD_SPLASH_ID)).toBe(true);
    expect(isSceneFx(BLOOD_SPLASH_ID)).toBe(false);
    expect(isCardFx(BLOOD_FLOW_ID)).toBe(true);
    expect(isSceneFx(BLOOD_FLOW_ID)).toBe(false);
    expect(isSceneFx(ICE_SHATTER_ID)).toBe(false);
    expect(isSceneFx(BURN_AWAY_ID)).toBe(false);
    expect(isSceneFx(PARTICLE_DISSOLVE_ID)).toBe(false);
    expect(isSceneFx(SAND_SWEEP_ID)).toBe(false);
    expect(isSceneFx(FOCUS_DETAIL_ID)).toBe(false);
    expect(isSceneFx('rain')).toBe(true);
    expect(isCardFx('rain')).toBe(false);
  });
});

describe('冰块卡面分割', () => {
  it('多边形完整覆盖 2×3 卡面，顶点 UV 均在原卡面范围内', () => {
    const fragments = makeIceFragments();
    expect(fragments).toHaveLength(48);
    let area = 0;
    for (const { polygon } of fragments) {
      expect(polygon.length).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        area += (a.x * b.y - b.x * a.y) / 2;
        expect((a.x + 1) / 2).toBeGreaterThanOrEqual(-1e-10);
        expect((a.x + 1) / 2).toBeLessThanOrEqual(1 + 1e-10);
        expect((a.y + 1.5) / 3).toBeGreaterThanOrEqual(-1e-10);
        expect((a.y + 1.5) / 3).toBeLessThanOrEqual(1 + 1e-10);
      }
    }
    expect(area).toBeCloseTo(6, 10);
  });

  it('原卡面采样点恰好归属一个碎片，避免重叠和漏裁', () => {
    const fragments = makeIceFragments();
    for (let row = 0; row < 23; row++) {
      for (let col = 0; col < 17; col++) {
        const x = -1 + (col + 0.371) / 17 * 2;
        const y = -1.5 + (row + 0.239) / 23 * 3;
        const owners = fragments.filter(({ polygon }) => polygon.every((a, index) => {
          const b = polygon[(index + 1) % polygon.length];
          return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= -1e-10;
        }));
        expect(owners).toHaveLength(1);
      }
    }
  });
});
