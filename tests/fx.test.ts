import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/core/schema';
import { CARD_FX, FX_CATALOG, FOCUS_DETAIL_ID, PARTICLE_DISSOLVE_ID, SAND_SWEEP_ID, BURN_AWAY_ID, ICE_SHATTER_ID, BLOOD_SPLASH_ID, BLOOD_FLOW_ID, RAGE_BURST_ID, ARC_LIGHT_ID, findFx, isCardFx, isSceneFx, supportsCardFxSpeed } from '../src/fx/catalog';
import { makeIceFragments } from '../src/fx/iceFragments';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { createBurnGeometry } from '../src/three/burnGeometry';
import { burnRadius } from '../src/fx/burnPattern';
import { createDevourGeometry } from '../src/three/devourGeometry';
import { CARD_WORLD_W, CARD_WORLD_H } from '../src/core/cardMetrics';

it('噬尽的三个孔同时贯穿卡面，脱落的卡片区域同步释放为灰烬', () => {
  const { paper, ash, update, cycle } = createDevourGeometry();
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(paper, Array(6).fill(material));
  const hit = (x: number, y: number, side: number) => new Raycaster(
    new Vector3(x * CARD_WORLD_W, y * CARD_WORLD_H, side), new Vector3(0, 0, -side)
  ).intersectObject(mesh).length > 0;
  const intact = paper.groups[0].count;
  expect(ash.drawRange.count).toBe(0);
  for (const side of [1, -1]) {
    update(0);
    expect(hit(-0.23, 0.24, side)).toBe(true);
    update(0.3);
    expect(hit(-0.23, 0.24, side)).toBe(false);
    expect(hit(0.25, 0.03, side)).toBe(false);
    expect(hit(-0.12, -0.26, side)).toBe(false);
    expect(hit(0, 0, side)).toBe(true);
    expect(ash.drawRange.count).toBe(intact - paper.groups[0].count);
    expect(paper.groups[1].count).toBe(paper.groups[0].count);
  }
  update(cycle - 0.01);
  expect(paper.groups.every((group) => group.count === 0)).toBe(true);
  expect(ash.drawRange.count).toBe(0);
  update(0);
  expect(paper.groups[0].count).toBe(intact);
  paper.dispose();
  ash.dispose();
  material.dispose();
});

it('烧穿区域从两面都能穿透，剩余四角仍可拾取，重播恢复整张卡', () => {
  const paper = createBurnGeometry();
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(paper.geometry, Array(6).fill(material));
  const hit = (x: number, y: number, side: number) => new Raycaster(
    new Vector3(x, y, side * 2), new Vector3(0, 0, -side)
  ).intersectObject(mesh).length > 0;
  for (const side of [1, -1]) {
    paper.update(0);
    expect(hit(0.03, 0.04, side)).toBe(true);
    paper.update(burnRadius(0.45));
    expect(hit(0.03, 0.04, side)).toBe(false);
    expect(hit(0.70, 1.08, side)).toBe(true);
    paper.update(burnRadius(0.85));
    expect(hit(0.70, 1.08, side)).toBe(false);
    paper.update(0);
    expect(hit(0.03, 0.04, side)).toBe(true);
  }
  paper.geometry.dispose();
  material.dispose();
});

describe('特效目录', () => {
  it('收录全部场景特效与放大讲解特效，且没有重复 id', () => {
    const ids = FX_CATALOG.map((fx) => fx.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining([FOCUS_DETAIL_ID, PARTICLE_DISSOLVE_ID, SAND_SWEEP_ID, BURN_AWAY_ID, ICE_SHATTER_ID, BLOOD_SPLASH_ID, BLOOD_FLOW_ID, ARC_LIGHT_ID, ...EFFECTS]));
    expect(FX_CATALOG).toHaveLength(EFFECTS.length + CARD_FX.length);
  });

  it('每个条目都有说明与调用示例，分类可用于筛选', () => {
    for (const fx of FX_CATALOG) {
      expect(fx.label.length).toBeGreaterThan(0);
      expect(fx.detail.length).toBeGreaterThan(0);
      expect(fx.symbolism.trim().length).toBeGreaterThan(0);
      expect(fx.scene.trim().length).toBeGreaterThan(0);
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
    expect(isCardFx(ARC_LIGHT_ID)).toBe(true);
    expect(isSceneFx(ARC_LIGHT_ID)).toBe(false);
    expect(findFx(ARC_LIGHT_ID)?.label).toBe('刀光');
    // 速度倍率目前只对刀光开放，面板据此决定是否显示「特效速度」
    expect(supportsCardFxSpeed(ARC_LIGHT_ID)).toBe(true);
    expect(supportsCardFxSpeed(RAGE_BURST_ID)).toBe(false);
    expect(supportsCardFxSpeed(undefined)).toBe(false);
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
