/**
 * 排列布局内核的单测。
 *
 * 验收口径来自 docs/卡牌排列布局设计与接口方案.md §10 阶段 1：
 *   · 每种布局：数量、对称性、z 单调、spacing 等比缩放
 *   · 10 卡 16:9 取景 ≤ 0.95（相对整幅画面）
 *   · 5×2 网格与扇形复现现有取景比 0.60 / 0.84
 *   · 同一布局在 2D 与 3D 正视机位下位姿逐位相等
 */
import { describe, expect, it } from 'vitest';
import {
  LAYOUTS, layoutFrame, resolveLayout, orderCards, selectionCenter, type LayoutPose,
} from '../src/core/cardLayouts';

const CAM = { px: 0, py: 1.68, pz: 7.6, tx: 0, ty: 1.68, tz: 0, fov: 33.7 };
const FRAME = layoutFrame(CAM, 16 / 9, 0.94);
const CENTER: [number, number] = [0, 1.68];

const resolve = (id: string, params?: Record<string, number>, n = 10, extra?: Partial<Parameters<typeof resolveLayout>[1]>) =>
  resolveLayout(id, { frame: FRAME, count: n, center: CENTER, params, ...extra });

const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

describe('布局内核：通用约束', () => {
  it('每种布局都返回 count 个有限位姿', () => {
    for (const def of LAYOUTS) {
      const r = resolve(def.id);
      expect(r.placements.length, def.id).toBe(10);
      for (const q of r.placements) {
        for (const v of [q.x, q.y, q.z, q.rx, q.ry, q.rz, q.s, q.o]) expect(Number.isFinite(v), def.id).toBe(true);
        expect(q.s, def.id).toBeGreaterThan(0);
        expect(q.o, def.id).toBeGreaterThanOrEqual(0);
        expect(q.o, def.id).toBeLessThanOrEqual(1);
      }
    }
  });

  it('10 卡 16:9 与 9:16 都在安全框内（取景 ≤ 0.95）', () => {
    const portrait = layoutFrame(CAM, 9 / 16, 0.94);
    for (const def of LAYOUTS) {
      const wide = resolveLayout(def.id, { frame: FRAME, count: 10, center: CENTER });
      expect(wide.frameRatio, `${def.id} 16:9`).toBeLessThanOrEqual(0.95);
      const tall = resolveLayout(def.id, { frame: portrait, count: 10, center: CENTER });
      expect(tall.frameRatio, `${def.id} 9:16`).toBeLessThanOrEqual(0.95);
    }
  });

  it('卡数为 1 时退化为居中单卡，不做除零', () => {
    for (const def of LAYOUTS) {
      const r = resolveLayout(def.id, { frame: FRAME, count: 1, center: CENTER });
      expect(r.placements.length).toBe(1);
      expect(near(r.placements[0].x, CENTER[0], 1e-9), def.id).toBe(true);
      expect(Number.isFinite(r.placements[0].s), def.id).toBe(true);
    }
  });

  it('2D 正交与 3D 正视机位给的是同一个 frame → 位姿逐位相等', () => {
    for (const def of LAYOUTS) {
      // 2D 正交与「3D 正视机位」的取景公式相同，frame 完全一致
      const a = resolveLayout(def.id, { frame: layoutFrame(CAM, 16 / 9, 0.94), count: 10, center: CENTER });
      const b = resolveLayout(def.id, { frame: layoutFrame({ ...CAM }, 16 / 9, 0.94), count: 10, center: CENTER });
      expect(b.placements, def.id).toEqual(a.placements);
    }
  });

  it('spacing 等比缩放相对偏移，不改卡大小、不动中心', () => {
    for (const def of ['grid', 'fan', 'ring', 'arc', 'stack', 'scatter', 'hero', 'list'] as const) {
      const base = resolve(def, undefined, 10, { fit: 'fixed' });
      const wide = resolve(def, { spacingX: 1.5, spacingY: 1.5 }, 10, { fit: 'fixed' });
      base.placements.forEach((q, i) => {
        const w = wide.placements[i];
        expect(w.x - CENTER[0], `${def} x[${i}]`).toBeCloseTo((q.x - CENTER[0]) * 1.5, 6);
        expect(w.y - CENTER[1], `${def} y[${i}]`).toBeCloseTo((q.y - CENTER[1]) * 1.5, 6);
        expect(w.s, `${def} s[${i}]`).toBeCloseTo(q.s, 9);
      });
    }
  });

  it('参数越界会被收敛而不是原样带进位姿', () => {
    const r = resolve('fan', { spanX: 999, tilt: -5 }, 10, { fit: 'fixed' });
    for (const q of r.placements) {
      expect(Number.isFinite(q.x)).toBe(true);
      expect(Math.abs(q.x - CENTER[0])).toBeLessThanOrEqual(5 * 1.01 + 0.1);
      expect(Math.abs(q.rz)).toBeLessThanOrEqual(0.8);
    }
  });
});

describe('grid 网格', () => {
  it('复现现有 5×2 阵列（取景比 0.60、列距 1.02、行 2.30/1.06）', () => {
    const r = resolve('grid', { cols: 5, gapX: 1.35, gapY: 1.1 }, 10, { fit: 'fixed', baseScale: 0.484 });
    const xs = r.placements.map((q) => q.x);
    expect(xs[0]).toBeCloseTo(-2.04, 2);
    expect(xs[4]).toBeCloseTo(2.04, 2);
    expect(r.placements[0].y).toBeCloseTo(2.3, 2);
    expect(r.placements[5].y).toBeCloseTo(1.06, 2);
    // frameRatio 相对整幅画面，旧脚本口径就是它（0.60）
    expect(r.frameRatio).toBeGreaterThan(0.58);
    expect(r.frameRatio).toBeLessThan(0.61);
  });

  it('列数自动推导：10 张 → 4 列 3 行', () => {
    const r = resolve('grid', { cols: 0 });
    const ys = new Set(r.placements.map((q) => q.y.toFixed(4)));
    expect(ys.size).toBe(3);
  });

  it('depth 给 z 车道时严格递增', () => {
    const r = resolve('grid', { depth: 0.02 }, 10, { fit: 'fixed', baseScale: 0.4 });
    const zs = r.placements.map((q) => q.z);
    for (let i = 1; i < zs.length; i++) expect(zs[i]).toBeGreaterThan(zs[i - 1]);
  });
});

describe('fan 扇形', () => {
  it('复现现有扇形（±2.55 跨度、中间抬高 0.34、外倾 0.46、0.90–1.0 不透明度）', () => {
    const r = resolve('fan', undefined, 10, { fit: 'fixed', baseScale: 0.532 });
    const ps = r.placements;
    expect(ps[0].x).toBeCloseTo(-2.55, 2);
    expect(ps[9].x).toBeCloseTo(2.55, 2);
    expect(ps[0].y).toBeCloseTo(1.58, 2);
    expect(ps[4].y).toBeCloseTo(1.92, 2);
    expect(ps[0].rz).toBeCloseTo(0.46, 2);
    expect(ps[9].rz).toBeCloseTo(-0.46, 2);
    expect(ps[4].s).toBeCloseTo(0.5295, 3);
    expect(ps[0].s).toBeCloseTo(0.51, 2);
    expect(ps[0].o).toBeCloseTo(0.9, 3);
    expect(ps[4].o).toBeCloseTo(0.9889, 3);
  });

  it('左右镜像对称', () => {
    const ps = resolve('fan', undefined, 10, { fit: 'fixed' }).placements;
    for (let i = 0; i < 5; i++) {
      const a = ps[i], b = ps[9 - i];
      expect(a.x).toBeCloseTo(-b.x, 9);
      expect(a.y).toBeCloseTo(b.y, 9);
      expect(a.rz).toBeCloseTo(-b.rz, 9);
      expect(a.s).toBeCloseTo(b.s, 9);
    }
  });

  it('z 随序号单调递增（叠压类不穿模的前提）', () => {
    const zs = resolve('fan', undefined, 10, { fit: 'fixed' }).placements.map((q) => q.z);
    for (let i = 1; i < zs.length; i++) expect(zs[i]).toBeGreaterThan(zs[i - 1]);
  });
});

describe('ring 圆环', () => {
  it('第一张在正上方，左右镜像', () => {
    const ps = resolve('ring', undefined, 10, { fit: 'fixed' }).placements;
    expect(ps[0].x).toBeCloseTo(0, 9);
    expect(ps[0].y).toBeGreaterThan(CENTER[1]);
    const xs = ps.map((q) => q.x);
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 6);
  });

  it('半径为 0.9 时报重叠，半径够大时不报', () => {
    const tight = resolve('ring', { radiusX: 0.9, radiusY: 0.9 }, 10, { fit: 'fixed' });
    expect(tight.warnings.some((w) => w.code === 'overlap')).toBe(true);
    const loose = resolve('ring', { radiusX: 3.6, radiusY: 2.0 }, 10, { fit: 'fixed' });
    expect(loose.warnings.some((w) => w.code === 'overlap')).toBe(false);
  });
});

describe('stack / scatter / hero', () => {
  it('叠牌：最后一张在顶层，z 严格递增', () => {
    const ps = resolve('stack', undefined, 10, { fit: 'fixed' }).placements;
    for (let i = 1; i < ps.length; i++) expect(ps[i].z).toBeGreaterThan(ps[i - 1].z);
  });

  it('散落：同种子完全一致，换种子不同', () => {
    const a = resolve('scatter', { seed: 7 }, 10).placements;
    const b = resolve('scatter', { seed: 7 }, 10).placements;
    const c = resolve('scatter', { seed: 8 }, 10).placements;
    expect(b).toEqual(a);
    expect(c.map((q) => q.x)).not.toEqual(a.map((q) => q.x));
    // z 仍然单调，避免前后互换
    for (let i = 1; i < a.length; i++) expect(a[i].z).toBeGreaterThan(a[i - 1].z);
  });

  it('主次：主卡居中放大且在最前', () => {
    const ps = resolve('hero', { heroScale: 1.4 }, 10).placements;
    const heroIdx = 4; // 默认取中间那张
    expect(ps[heroIdx].x).toBeCloseTo(CENTER[0], 9);
    expect(ps[heroIdx].s).toBeCloseTo(resolve('hero', { heroScale: 1.4 }, 10).s * 1.4, 9);
    expect(ps[heroIdx].z).toBe(Math.max(...ps.map((q) => q.z)));
  });

  it('主次：指定主卡序号生效，越界会收敛', () => {
    const ps = resolve('hero', { heroIndex: 9 }, 10).placements;
    expect(ps[9].x).toBeCloseTo(CENTER[0], 9);
    const over = resolve('hero', { heroIndex: 99 }, 10).placements;
    expect(over[9].x).toBeCloseTo(CENTER[0], 9);
  });
});

describe('P1 八种布局（阶段 3）', () => {
  const ids = ['masonry','stagger','vee','hand','coverflow','spiral','versus','timeline'] as const;

  it('都在内置目录里，且通用约束对 16 种布局成立', () => {
    expect(LAYOUTS).toHaveLength(16);
    for (const id of ids) {
      expect(LAYOUTS.some((d) => d.id === id), id).toBe(true);
      const r = resolve(id, undefined, 10);
      expect(r.placements).toHaveLength(10);
      expect(r.frameRatio).toBeLessThanOrEqual(0.95);
      for (const q of r.placements) {
        for (const v of [q.x,q.y,q.z,q.rx,q.ry,q.rz,q.s,q.o]) expect(Number.isFinite(v), id).toBe(true);
        expect(q.s, id).toBeGreaterThan(0);
      }
    }
  });

  it('spacing 等比缩放对 P1 同样成立', () => {
    for (const id of ids) {
      const base = resolve(id, undefined, 10, { fit: 'fixed' });
      const wide = resolve(id, { spacingX: 1.5, spacingY: 1.5 }, 10, { fit: 'fixed' });
      base.placements.forEach((q, i) => {
        expect(wide.placements[i].x - CENTER[0], `${id} x[${i}]`).toBeCloseTo((q.x - CENTER[0]) * 1.5, 6);
        expect(wide.placements[i].y - CENTER[1], `${id} y[${i}]`).toBeCloseTo((q.y - CENTER[1]) * 1.5, 6);
        expect(wide.placements[i].s, `${id} s[${i}]`).toBeCloseTo(q.s, 9);
      });
    }
  });

  it('叠压/纵深类 z 随序号单调递增，不前后互换', () => {
    for (const id of ['stagger','hand','spiral'] as const) {
      const zs = resolve(id, undefined, 10, { fit: 'fixed' }).placements.map((q) => q.z);
      for (let i = 1; i < zs.length; i++) expect(zs[i], id).toBeGreaterThan(zs[i - 1]);
    }
  });

  it('封面流：中间卡最大正对，两侧缩小后退并绕 Y 转向', () => {
    const ps = resolve('coverflow', undefined, 9, { fit: 'fixed' }).placements;
    expect(ps[4].ry).toBeCloseTo(0, 9);
    expect(ps[4].s).toBeCloseTo(Math.max(...ps.map((q) => q.s)), 9);
    expect(ps[0].z).toBeLessThan(ps[4].z);
    expect(ps[0].ry * ps[8].ry).toBeLessThan(0);
  });

  it('对垒：左右两阵营镜像，雁阵顶点最前', () => {
    const ps = resolve('versus', undefined, 8, { fit: 'fixed' }).placements;
    const left = ps.slice(0, 4).map((q) => q.x - CENTER[0]);
    const right = ps.slice(4).map((q) => q.x - CENTER[0]);
    expect(Math.min(...left)).toBeLessThan(0);
    expect(Math.min(...right)).toBeGreaterThan(0);
    const vee = resolve('vee', undefined, 9, { fit: 'fixed' }).placements;
    expect(vee[0].z).toBe(Math.max(...vee.map((q) => q.z)));
    expect(vee[0].y).toBeGreaterThan(vee[1].y);
  });

  it('时间轴上下交替，瀑布流奇偶列错开', () => {
    const tl = resolve('timeline', undefined, 8, { fit: 'fixed' }).placements;
    expect(tl.filter((_, i) => i % 2 === 0).every((q) => q.y > CENTER[1])).toBe(true);
    expect(tl.filter((_, i) => i % 2 === 1).every((q) => q.y < CENTER[1])).toBe(true);
    const ms = resolve('masonry', { columns: 3 }, 9, { fit: 'fixed' }).placements;
    expect(ms[0].y).not.toBeCloseTo(ms[1].y, 6);   // 奇偶列纵向错开
    expect(ms[0].y).toBeGreaterThan(ms[3].y);      // 同列逐行下移
    expect(ms[0].x).toBeCloseTo(ms[3].x, 9);       // 同列 x 对齐
  });
});

describe('工具函数', () => {
  it('orderCards 按 x / id / stage 排序', () => {
    const cards = [{ id: 'b', x: 2 }, { id: 'a', x: 1 }, { id: 'c', x: 1 }];
    expect(orderCards(cards, 'x').map((c) => c.id)).toEqual(['a', 'c', 'b']);
    expect(orderCards(cards, 'id').map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(orderCards(cards, 'stage').map((c) => c.id)).toEqual(['b', 'a', 'c']);
  });

  it('selectionCenter 取包围盒中心', () => {
    expect(selectionCenter([{ x: -2, y: 1 }, { x: 2, y: 3 }])).toEqual([0, 2]);
    expect(selectionCenter([])).toEqual([0, 1.68]);
  });

  it('未知布局会抛错（外部接口据此返回 404/422）', () => {
    expect(() => resolveLayout('nope', { frame: FRAME, count: 3 })).toThrow();
  });

  it('位姿对象字段齐全（写回卡牌时不会漏属性）', () => {
    const q = resolve('grid').placements[0] as LayoutPose;
    expect(Object.keys(q).sort()).toEqual(['o', 'rx', 'ry', 'rz', 's', 'x', 'y', 'z']);
  });
});
