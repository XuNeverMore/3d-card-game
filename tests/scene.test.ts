/**
 * 场景外观的数值断言（把「看起来亮不亮 / 雾厚不厚 / 发光会不会糊脸」钉成回归测试）。
 *
 * 这几条都是为了修用户提的问题：
 *   · 场景太暗 —— 自然光强度、天光、雾密度都得在「看得清」的区间
 *   · 放大后发灰 —— 卡面自发光不能把整张卡蒙白
 *   · 边上一块浅色方块 —— 荧光只能用「贴着轮廓的边带」，不能用铺满的方块背光
 */
import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { GLOW_BAND, drawGlowEdge, glowCanvasSize } from '../src/three/glowEdge';
import { TERRAIN_COLORS, terrainHeight, terrainFaceColor, riverCenter } from '../src/three/terrain';

describe('舞台用光（自然光，不是夜里点蜡烛）', () => {
  it('白昼/黄昏/拂晓的主光强度足够照亮沙盘', async () => {
    const mod = await import('../src/three/lighting');
    const { TIME_LIGHT } = mod;
    expect(TIME_LIGHT.day.intensity).toBeGreaterThan(3);
    expect(TIME_LIGHT.dusk.intensity).toBeGreaterThan(2.8);
    expect(TIME_LIGHT.night.intensity).toBeGreaterThan(0.8);
  });

  it('天光比环境光更重要：半球光强度 > 环境光，且雾不厚到吃掉地貌', async () => {
    const { TIME_LIGHT, SCENE_AMBIENT } = await import('../src/three/lighting');
    expect(SCENE_AMBIENT).toBeLessThan(0.5);
    for (const t of Object.values(TIME_LIGHT)) {
      expect(t.sky).toBeGreaterThan(0.4);
      expect(t.fogDensity).toBeLessThanOrEqual(0.02);
    }
  });
});

describe('荧光边缘（贴着轮廓的一圈光，不是一块方块）', () => {
  it('光带贴图中间透明、四角透明，只有轮廓附近有颜色', () => {
    const { w, h, pad, cardW, cardH } = glowCanvasSize(256);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    drawGlowEdge(ctx as unknown as CanvasRenderingContext2D, '#ffd37a', 256);
    const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);

    // 卡面正中间：必须几乎全透明（否则就是「铺满整张卡的背光」）
    expect(at(Math.round(w / 2), Math.round(h / 2))[3]).toBeLessThan(12);
    // 最外一圈画布角：也必须是透明的，不能有硬边
    expect(at(1, 1)[3]).toBeLessThan(10);
    // 贴着卡牌左边框的位置：应该有明显的荧光像素
    const edge = at(Math.max(0, pad - 1), Math.round(h / 2));
    expect(edge[3]).toBeGreaterThan(30);
    // 平面尺寸 = 卡牌 + 两侧光带
    expect(w).toBe(cardW + pad * 2);
    expect(h).toBe(cardH + pad * 2);
    expect(GLOW_BAND).toBeLessThan(0.06); // 光带很窄，才像「边缘」
  });
});

describe('低多边形地形（山脉 / 河流 / 平原）', () => {
  it('平原与山岭的起伏都真实存在，且边缘会收平（不会顶出台面）', () => {
    for (const kind of ['plain', 'ridge', 'river', 'desert', 'sea', 'city'] as const) {
      let min = Infinity;
      let max = -Infinity;
      for (let x = -12; x <= 12; x += 0.75) {
        for (let z = -12; z <= 12; z += 0.75) {
          if (Math.hypot(x, z) > 8.4) continue; // 只断言卡片活动区
          const y = terrainHeight(kind, x, z, 11);
          min = Math.min(min, y);
          max = Math.max(max, y);
          expect(Number.isFinite(y)).toBe(true);
        }
      }
      if (kind === 'ridge') expect(max).toBeGreaterThan(1.6); // 有山
      else if (kind === 'plain') expect(max).toBeGreaterThan(0.45); // 有缓坡土丘
      else if (kind === 'river') expect(min).toBeLessThan(-0.6); // 有下切的河道
      expect(max - min).toBeGreaterThan(0.3); // 不是一块平板
    }
  });

  it('河道沿着中心线切下去：中心比两岸低', () => {
    for (const z of [-6, -2, 1.5, 5]) {
      const centerX = riverCenter(z);
      const inRiver = terrainHeight('river', centerX, z, 11);
      const onBank = terrainHeight('river', centerX + 4.2, z, 11);
      expect(inRiver).toBeLessThan(onBank - 0.5);
    }
  });

  it('逐面着色：高处偏岩石色、低处偏草色/深色', () => {
    const low = terrainFaceColor('plain', 0.02, 0.3);
    const high = terrainFaceColor('ridge', 2.6, 0.3);
    // 山脊高处应更亮更冷（灰白），谷地更深更绿
    expect(high.r + high.g + high.b).toBeGreaterThan(low.r + low.g + low.b);
    expect(low.g).toBeGreaterThan(low.b);
  });

  it('配色是「白天」的亮度，不是夜里的黑土', () => {
    for (const kind of ['plain', 'ridge', 'river', 'sea', 'desert', 'city'] as const) {
      const c = TERRAIN_COLORS[kind];
      const hex = c.ground.replace('#', '');
      const lum = parseInt(hex.slice(0, 2), 16) * 0.3 + parseInt(hex.slice(2, 4), 16) * 0.59 + parseInt(hex.slice(4, 6), 16) * 0.11;
      expect(lum).toBeGreaterThan(70);
    }
  });
});

describe('地形分区（水面 / 滩涂 / 陆地）', () => {
  it('江岸：只在水面附近有滩涂，水面之上一律是陆地', async () => {
    const { terrainSurface, WATER_LEVEL } = await import('../src/three/terrain');
    expect(terrainSurface('river', WATER_LEVEL.river - 0.2)).toBe('water');
    expect(terrainSurface('river', WATER_LEVEL.river + 0.1)).toBe('bank');
    expect(terrainSurface('river', WATER_LEVEL.river + 0.6)).toBe('land');
    expect(terrainSurface('plain', 0)).toBe('land');
  });

  it('水面下的河床用暗色，陆地不会被染成沙色', async () => {
    const { terrainFaceColor, WATER_LEVEL } = await import('../src/three/terrain');
    const bed = terrainFaceColor('river', WATER_LEVEL.river - 0.3, 0.5, 'water');
    const land = terrainFaceColor('river', 0.6, 0.5, 'land');
    expect(bed.r + bed.g + bed.b).toBeLessThan(land.r + land.g + land.b);
  });
});
