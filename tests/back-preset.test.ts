import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { drawBack } from '../src/cards/cardArt';
import {
  matchBackStyle, resolveBackSource, resolveBackFace,
  type BackStyle, type CardStyle,
} from '../src/core/schema';

const W = 256;
const H = 384;

const style = (patch: Partial<CardStyle>): CardStyle => ({ id: 's', name: 's', ...patch });

describe('卡背来源判定', () => {
  it('没有设置时走程序化默认卡背', () => {
    expect(resolveBackFace(null)).toEqual({ mode: 'default' });
    expect(resolveBackFace(style({}))).toEqual({ mode: 'default' });
  });

  it('老数据只有图片时按图片渲染', () => {
    expect(resolveBackFace(style({ back: '/api/card-media/x.png' })))
      .toEqual({ mode: 'image', url: '/api/card-media/x.png' });
  });

  it('显式指定预设优先于遗留的图片', () => {
    expect(resolveBackFace(style({
      back: '/api/card-media/x.png', backMode: 'preset', backPreset: 'polar-star-trails',
    }))).toEqual({ mode: 'preset', preset: 'polar-star-trails' });
  });

  it('显式指定图片优先于预设', () => {
    expect(resolveBackFace(style({
      back: '/api/card-media/x.png', backMode: 'image', backPreset: 'polar-star-trails',
    }))).toEqual({ mode: 'image', url: '/api/card-media/x.png' });
  });

  it('指定了图片但图片被移除时退回预设', () => {
    expect(resolveBackFace(style({ backMode: 'image', backPreset: 'polar-star-trails' })))
      .toEqual({ mode: 'preset', preset: 'polar-star-trails' });
  });
});

describe('极地星轨预设绘制', () => {
  const render = (phase: number) => {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    drawBack(ctx, W, H, 'ink', null, null, phase, 'polar-star-trails');
    return ctx.getImageData(0, 0, W, H).data;
  };

  it('画出的是星空而不是空画布', () => {
    const data = render(0);
    const colors = new Set<string>();
    for (let i = 0; i < data.length; i += 4) {
      colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    }
    // 渐变 + 星点 + 星轨 + 雪原：颜色层次足够多才算正常
    expect(colors.size).toBeGreaterThan(400);
  });

  it('星轨随 phase 转动', () => {
    const a = render(0);
    const b = render(4);
    let diff = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) > 6) diff++;
    }
    // 星空与雪原不动，只有星轨在转：差异应当存在但远小于全画面
    expect(diff).toBeGreaterThan(W * H * 0.002);
    expect(diff).toBeLessThan(W * H * 0.25);
  });

  it('雪原剪影不透明：底部不会漏出星轨', () => {
    const data = render(0);
    // 取近脊靠下的一排像素（避开圆角处的金色描边），应当是一片接近纯黑的剪影
    const y = Math.round(H * 0.985);
    for (let x = Math.round(W * 0.15); x < Math.round(W * 0.85); x += 5) {
      const i = (y * W + x) * 4;
      expect(data[i] + data[i + 1] + data[i + 2]).toBeLessThan(90);
    }
  });
});

describe('卡背势力字', () => {
  const render = (faction: string | null, disk?: string | null) => {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    drawBack(ctx, W, H, 'ink', null, null, 0, 'polar-star-trails', faction, disk ?? null);
    return ctx.getImageData(0, 0, W, H).data;
  };

  const cx = Math.round(W / 2);
  const cy = Math.round(H * 0.525);
  const rInner = W * 0.30 * 0.755;

  /** 盘顶偏一点的位置的平均色：避开白色字和盘沿深影，只取盘面本身 */
  const diskTone = (data: Uint8ClampedArray) => {
    const px = Math.round(cx + rInner * 0.26);
    const py = Math.round(cy - rInner * 0.85);
    let r = 0; let g = 0; let b = 0; let n = 0;
    for (let y = py - 4; y <= py + 4; y++) {
      for (let x = px - 4; x <= px + 4; x++) {
        const i = (y * W + x) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
    }
    return [r / n, g / n, b / n];
  };

  /** 盘内接近纯白的像素数 = 白色字 */
  const whiteIn = (data: Uint8ClampedArray, fromR = 0, toR = rInner * 0.9) => {
    let n = 0;
    const reach = Math.ceil(toR);
    for (let y = cy - reach; y <= cy + reach; y++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2;
        if (d2 < fromR * fromR || d2 > toR * toR) continue;
        const i = (y * W + x) * 4;
        const r = data[i]; const g = data[i + 1]; const b = data[i + 2];
        if (r > 205 && g > 205 && b > 205 && Math.max(r, g, b) - Math.min(r, g, b) < 32) n++;
      }
    }
    return n;
  };

  it('盘面取势力色：魏偏蓝、蜀偏橙', () => {
    const wei = diskTone(render('魏'));
    expect(wei[2] - wei[0]).toBeGreaterThan(18);
    const shu = diskTone(render('蜀'));
    expect(shu[0] - shu[2]).toBeGreaterThan(40);
  });

  it('星盘上的字统一为白色', () => {
    for (const f of ['魏', '蜀', '吴', '晋']) {
      expect(whiteIn(render(f))).toBeGreaterThan(1200);
    }
  });

  it('卡背自带的盘色覆盖势力代表色', () => {
    const custom = diskTone(render('魏', '#00ff00'));
    expect(custom[1] - custom[0]).toBeGreaterThan(25);
    // 不传盘色时仍回到势力代表色
    const fallback = diskTone(render('魏'));
    expect(fallback[2] - fallback[0]).toBeGreaterThan(18);
  });

  it('没有势力时不铺盘、不刻字，中心保持通透星空', () => {
    const none = render(null);
    expect(whiteIn(none)).toBeLessThan(200);
    // 通用卡背应当能看见中心星芒（盘面会把它盖掉）：中心那几个像素比周围亮
    const core = diskTone(none);
    expect(core[2]).toBeGreaterThan(90);
  });

  it('势力字不会溢出内环', () => {
    // 白环画在内环上，从环外 8px 起算，环外的白色像素应当为零
    expect(whiteIn(render('魏'), rInner + 8, W * 0.42)).toBe(0);
    expect(whiteIn(render('蜀汉'), rInner + 8, W * 0.42)).toBe(0);
  });
});

describe('卡背按势力匹配（卡面与卡背解耦）', () => {
  const back = (patch: Partial<BackStyle>): BackStyle => ({
    id: patch.name ?? 'b', name: patch.name ?? 'b', mode: 'preset', preset: 'polar-star-trails', ...patch,
  });

  const list: BackStyle[] = [
    back({ name: '通用', showFaction: false }),
    back({ name: '魏', faction: '魏' }),
    back({ name: '蜀', faction: '蜀', disk: '#7a2b1e' }),
  ];

  it('势力名精确命中同势力卡背', () => {
    expect(matchBackStyle('魏', list)?.name).toBe('魏');
    expect(matchBackStyle('蜀', list)?.name).toBe('蜀');
  });

  it('势力写成「蜀汉」这类长名时按包含关系命中', () => {
    expect(matchBackStyle('蜀汉', list)?.name).toBe('蜀');
  });

  it('没有势力或势力没建卡背时退回通用卡背', () => {
    expect(matchBackStyle(null, list)?.name).toBe('通用');
    expect(matchBackStyle('', list)?.name).toBe('通用');
    expect(matchBackStyle('晋', list)?.name).toBe('通用');
  });

  it('空列表不会炸，返回 null 由绘制层兜底', () => {
    expect(matchBackStyle('魏', [])).toBeNull();
  });

  it('命中的卡背自带盘色会跟着一起走', () => {
    const shu = matchBackStyle('蜀', list)!;
    expect(resolveBackSource(shu)).toEqual({ mode: 'preset', preset: 'polar-star-trails' });
    expect(shu.disk).toBe('#7a2b1e');
  });

  it('跨势力不会互相串（魏剑不会用到蜀卡背）', () => {
    const wei = matchBackStyle('魏', list)!;
    const shu = matchBackStyle('蜀', list)!;
    expect(wei.id).not.toBe(shu.id);
    expect(wei.disk).toBeUndefined();
  });
});
