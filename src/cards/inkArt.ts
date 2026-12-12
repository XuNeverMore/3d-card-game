/**
 * 程序插画系列：可参数化的程序化水墨。
 *
 * 这里只负责「往 ctx 上画」，不碰 DOM 与 Node 专有 API，
 * 浏览器（卡面贴图 / 舞台背景 / /ink 预览）与服务端（PNG 导出）共用同一份代码。
 *
 * 系列 = 插画主题（水墨山水、战后战场……），每套主题有自己的绘制器；
 * 配色走 PALETTES + 自定义主色，动态走 phase。
 * 后续加主题：在 INK_SERIES 里注册一个带 draw 函数的条目即可。
 */
import { PALETTES, type PaletteId, type InkArtConfig } from '../core/schema';
import { paintPolarArt } from './backArt';

export type { PaletteId, InkArtConfig };
export { PALETTES };

/** 构图参数：同一主题里可继续细分画法（目前每个主题一张） */
export interface InkVariant {
  id: string;
  name: string;
  hint: string;
  /** 日轮位置（画面比例） */
  sun: [number, number];
  /** 日轮半径占画宽 */
  sunR: number;
  /** 云团数量 */
  clouds: number;
  /** 山脊：基线、振幅、透明度、明暗 */
  ridges: { base: number; amp: number; alpha: number; dark: number; seed: number }[];
  /** 雾带位置与浓度 */
  mist: { y: number; h: number; alpha: number };
  /** 水面 / 地平线起始高度 */
  waterY: number;
  /** 纸纹密度系数 */
  grain: number;

}

/** 一个主题 = 若干构图 + 绘制器 */
export interface InkSeries {
  id: string;
  name: string;
  hint: string;
  variants: InkVariant[];
  /**
   * 固定主色：该系列不吃全局配色与自定义主色，各入口（预览 / 卡面 / 卡背 / 舞台）颜色一致。
   * 有值时预览页会把配色控件锁掉。
   */
  fixedColor?: string;
  draw: (ctx: any, cfg: InkArtConfig, o: InkDrawOptions) => void;
}

export interface InkDrawOptions {
  w: number;
  h: number;
  /** 动画相位（秒）；静态传 0 */
  phase?: number;
  /** 随机种子（同一张卡固定） */
  seed?: number;
  /** 卡面用：淡淡的大字水印 */
  glyph?: string;
  /** 卡面用：朱砂小印文字 */
  seal?: string;
  /** 画幅：'card' 走 2:3，其余按 w/h 自动适配 */
  frame?: 'card' | 'scene';
}

/* ------------------------------- 工具 ------------------------------- */

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 把任意 #rrggbb 主色按 amt 调亮/调暗 */
export function tone(hex: string, amt: number) {
  const h = String(hex || '#3f5c6b').replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(n || '3f5c6b', 16);
  const c = [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  const mix = (v: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `rgb(${mix(c[0])},${mix(c[1])},${mix(c[2])})`;
}

/** 预设色板 → 主色 */
export const PALETTE_BASE: Record<PaletteId, string> = {
  ink: '#3f5c6b',
  ember: '#9c3f2c',
  jade: '#3f6152',
  gold: '#7d6c3c',
  slate: '#39485d',
  violet: '#5f506f',
};

/** 战场暖色：由主色向残阳赤金偏移，保证换配色时火与夕照跟着变 */
export function emberOf(hex: string) {
  const h = String(hex || '#9c3f2c').replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(n || '9c3f2c', 16);
  const r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
  const mix = (v: number, t: number) => Math.round(v * (1 - t) + t * 255);
  return `rgb(${mix(r, 0.68)},${mix(g, 0.3)},${mix(b, 0.08)})`;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export const baseColorOf = (cfg: InkArtConfig) =>
  (cfg.customColor && HEX.test(cfg.customColor) ? cfg.customColor : PALETTE_BASE[cfg.palette] ?? PALETTE_BASE.ink);

const variantOf = (cfg: InkArtConfig, series: InkSeries) =>
  series.variants.find((v) => v.id === cfg.variant) ?? series.variants[0];

/* ---------------------------- 共用：印章 / 纸纹 ---------------------------- */

/** 卡面专用：淡墨大字水印 + 朱砂小印（两个主题共用，卡面观感一致） */
function drawMarks(ctx: any, base: string, w: number, h: number, glyph?: string, seal?: string) {
  if (glyph) {
    const chars = Array.from(glyph);
    const base0 = Math.min(w, h) * 0.6;
    const size = chars.length > 1 ? base0 * 0.64 : base0;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(size)}px "Noto Serif SC", "Songti SC", serif`;
    // 双字水印（势力卡）稍微提一点浓度，否则两字叠在一起更看不清
    ctx.globalAlpha = chars.length > 1 ? 0.17 : 0.13;
    ctx.fillStyle = tone(base, -0.78);
    const step = size * 1.04;
    chars.forEach((ch, i) => ctx.fillText(ch, w * 0.5, h * 0.4 + (i - (chars.length - 1) / 2) * step));
    ctx.restore();
  }
  if (seal) {
    const ss = w * 0.078;
    const x = w * 0.7;
    const y = h * 0.72;
    ctx.save();
    ctx.globalAlpha = 0.62;
    ctx.strokeStyle = 'rgba(176,72,50,.95)';
    ctx.lineWidth = Math.max(1.5, w * 0.003);
    ctx.strokeRect(x, y, ss, ss);
    ctx.fillStyle = 'rgba(176,72,50,.95)';
    ctx.font = `700 ${Math.round(ss * 0.52)}px "Noto Serif SC", "Songti SC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(seal, x + ss / 2, y + ss * 0.54);
    ctx.restore();
  }
}

/** 宣纸颗粒：静态（用固定种子），逐帧不闪 */
function drawGrain(ctx: any, seed: number, w: number, h: number, factor = 1) {
  const gr = rng(seed ^ 0x9e3779b9);
  const count = Math.round((w * h) / 1600 * factor);
  for (let i = 0; i < count; i++) {
    const x = gr() * w;
    const y = gr() * h;
    ctx.fillStyle = gr() > 0.5 ? `rgba(255,250,238,${gr() * 0.05})` : `rgba(10,8,6,${gr() * 0.05})`;
    ctx.fillRect(x, y, 1 + gr() * 1.5, 1 + gr() * 1.5);
  }
}

/** 画幅自适应：竖屏地平线下移，给天空留位置 */
function frameShift(o: InkDrawOptions, w: number, h: number) {
  const aspect = w / h;
  return o.frame === 'card' ? 0 : aspect < 0.85 ? 0.12 : aspect < 1.2 ? 0.06 : 0;
}

/* ---------------------------- 主题一：水墨山水 ---------------------------- */

function drawWash(ctx: any, cfg: InkArtConfig, o: InkDrawOptions) {
  const { w, h, phase = 0, glyph, seal } = o;
  const series = INK_SERIES.find((s) => s.id === 'ink-wash') ?? INK_SERIES[0];
  const v = variantOf(cfg, series);
  const base = baseColorOf(cfg);
  const seed = o.seed ?? hash(`${cfg.series}:${cfg.variant}:${cfg.palette}:${base}`);
  const rand = rng(seed);
  const t = phase;
  const shift = frameShift(o, w, h);
  const land = (y: number) => h * Math.min(0.96, y + shift);

  // 1. 天空
  const sky = ctx.createLinearGradient(0, 0, w * 0.3, h * 0.95);
  sky.addColorStop(0, tone(base, 0.78));
  sky.addColorStop(0.3, tone(base, 0.6));
  sky.addColorStop(0.62, tone(base, 0.34));
  sky.addColorStop(1, tone(base, 0.08));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 2. 淡日 + 光晕（动态时极缓慢地呼吸）
  const sx = w * v.sun[0];
  const sy = h * v.sun[1];
  const sr = w * v.sunR;
  const breath = 1 + Math.sin(t * 0.35) * 0.035;
  const halo = ctx.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 4 * breath);
  halo.addColorStop(0, 'rgba(255,251,240,.5)');
  halo.addColorStop(1, 'rgba(255,251,240,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sx, sy, sr * 4 * breath, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,252,244,.82)';
  ctx.fill();

  // 3. 云气：横向漂移 + 呼吸
  for (let i = 0; i < v.clouds; i++) {
    const drift = Math.sin(t * 0.16 + i * 1.7) * w * 0.035;
    const cx = ((rand() + drift / w) % 1 + 1) % 1 * w;
    const cy = h * (0.1 + rand() * 0.42);
    const r = w * (0.24 + rand() * 0.32);
    const a = (0.16 + rand() * 0.12) * (0.86 + 0.14 * Math.sin(t * 0.55 + i));
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,252,246,${a})`);
    g.addColorStop(1, 'rgba(255,252,246,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // 4. 三重山脊：近山更暗；山形不动，只被雾与水汽衬出层次
  v.ridges.forEach((spec) => {
    const points: [number, number][] = [];
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const x = (-0.08 + (i / steps) * 1.16) * w;
      const noise = Math.sin(i * 1.7 + spec.seed) * 0.34 + Math.sin(i * 0.53 + spec.seed * 2.3) * 0.5 + (rand() - 0.5) * 0.28;
      const y = land(spec.base) - (0.45 + noise) * spec.amp * h;
      points.push([x, y]);
    }
    ctx.beginPath();
    ctx.moveTo(points[0][0], h);
    ctx.lineTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      const [px, py] = points[i - 1];
      const [cx0, cy0] = points[i];
      const mx = (px + cx0) / 2;
      const my = (py + cy0) / 2;
      ctx.quadraticCurveTo(px, py, mx, my);
      if (i === points.length - 1) ctx.quadraticCurveTo(cx0, cy0, cx0, cy0);
    }
    ctx.lineTo(w * 1.08, h);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, land(spec.base) - spec.amp * h, 0, h);
    g.addColorStop(0, tone(base, spec.dark + 0.12));
    g.addColorStop(0.42, tone(base, spec.dark - 0.14));
    g.addColorStop(1, tone(base, spec.dark - 0.38));
    ctx.globalAlpha = spec.alpha;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  // 5. 雾带：透明度缓慢起伏
  const mistY = land(v.mist.y);
  const mistA = v.mist.alpha * (0.82 + 0.18 * Math.sin(t * 0.42));
  const mist = ctx.createLinearGradient(0, mistY, 0, mistY + v.mist.h * h);
  mist.addColorStop(0, 'rgba(248,244,236,0)');
  mist.addColorStop(0.55, `rgba(248,244,236,${mistA})`);
  mist.addColorStop(1, 'rgba(248,244,236,0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, mistY, w, v.mist.h * h);

  // 6. 水面：波纹横向流动
  const waterY = land(v.waterY);
  const water = ctx.createLinearGradient(0, waterY, 0, h);
  water.addColorStop(0, 'rgba(10,8,6,0)');
  water.addColorStop(1, 'rgba(8,6,5,.62)');
  ctx.fillStyle = water;
  ctx.fillRect(0, waterY, w, h - waterY);
  ctx.strokeStyle = 'rgba(252,246,232,.12)';
  ctx.lineWidth = Math.max(1, w * 0.0014);
  for (let i = 0; i < 26; i++) {
    const y = waterY + rand() * (h - waterY);
    const len = w * (0.1 + rand() * 0.36);
    const x0 = (((rand() * 0.7 + t * (0.006 + rand() * 0.004)) % 1) + 1) % 1 * w;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(x0 + len * 0.5, y - h * 0.004, x0 + len, y);
    ctx.stroke();
  }

  drawMarks(ctx, base, w, h, glyph, seal);
  drawGrain(ctx, seed, w, h, v.grain);
}

/* ---------------------------- 主题二：战后战场 ---------------------------- */

function drawBattlefield(ctx: CanvasRenderingContext2D, cfg: InkArtConfig, o: InkDrawOptions) {
  const { w, h } = o;
  const seed = o.seed ?? hash('aftermath');
  const rand = rng(seed);
  const t = cfg.animated ? o.phase ?? 0 : 0;
  const base = baseColorOf(cfg);
  const unit = Math.min(w, h);
  const ink = tone(base, -0.69);
  ctx.save();

  const paper = ctx.createLinearGradient(0, 0, 0, h);
  paper.addColorStop(0, '#e8ddc4');
  paper.addColorStop(0.55, '#f5e8ca');
  paper.addColorStop(1, tone(base, 0.55));
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);

  // 朱砂圆印般的夕阳，以疏密不一的横向飞白切开下缘。
  const sunX = w * 0.32;
  const sunY = h * 0.48;
  const radius = unit * 0.205;
  const sun = ctx.createLinearGradient(0, sunY - radius, 0, sunY + radius);
  sun.addColorStop(0, '#ae392a');
  sun.addColorStop(1, emberOf(base));
  ctx.save();
  ctx.beginPath();
  ctx.arc(sunX, sunY, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = sun;
  ctx.fillRect(sunX - radius, sunY - radius, radius * 2, radius * 2);
  for (let i = 0; i < 65; i++) {
    const y = sunY + radius * (rand() * 1.5 - 0.45);
    ctx.fillStyle = 'rgba(248,230,195,0.48)';
    ctx.fillRect(sunX + radius * (rand() * 2.5 - 1.4) + Math.sin(t * 0.23 + i) * unit * 0.012,
      y, radius * rand() * 0.8, unit * (0.0008 + rand() * 0.003));
  }
  ctx.restore();

  const horizon = h * 0.61;
  const ground = ctx.createLinearGradient(0, horizon, 0, h);
  ground.addColorStop(0, tone(base, 0.43));
  ground.addColorStop(0.45, tone(base, -0.12));
  ground.addColorStop(1, ink);
  ctx.fillStyle = ground;
  ctx.fillRect(0, horizon, w, h - horizon);

  // 平直地平线与贴地干笔，笔触随透视逐渐加宽。
  for (let i = 0; i < 360; i++) {
    const depth = rand();
    const x = rand() * w;
    const y = horizon + depth * (h - horizon);
    ctx.strokeStyle = i % 3 ? 'rgba(30,27,24,0.22)' : 'rgba(236,214,174,0.22)';
    ctx.lineWidth = unit * (0.0008 + depth * 0.003);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + unit * (0.008 + depth * rand() * 0.12), y - unit * rand() * 0.004);
    ctx.stroke();
  }

  // 各簇残火共用风向，远处烟带较薄，近处火舌与余烬清晰。
  const fires = [
    { x: 0.12, y: 0.67, size: 0.045 },
    { x: 0.7, y: 0.65, size: 0.035 },
    { x: 0.48, y: 0.76, size: 0.065 },
    { x: 0.88, y: 0.85, size: 0.085 },
  ];
  for (const [index, fire] of fires.entries()) {
    const x = w * fire.x;
    const y = h * fire.y;
    const size = unit * fire.size;
    for (let k = 0; k < 13; k++) {
      const progress = k / 12;
      const smokeX = x + progress * size * 2.7 + Math.sin(t * 0.35 + k * 0.4 + index) * size * progress * 0.35;
      const smokeY = y - progress * size * 4;
      const radius = size * (0.3 + progress * 1.4);
      const smoke = ctx.createRadialGradient(smokeX, smokeY, 0, smokeX, smokeY, radius);
      smoke.addColorStop(0, `rgba(50,44,39,${0.12 * (1 - progress)})`);
      smoke.addColorStop(1, 'rgba(50,44,39,0)');
      ctx.fillStyle = smoke;
      ctx.fillRect(smokeX - radius, smokeY - radius, radius * 2, radius * 2);
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.3);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2.4);
    glow.addColorStop(0, 'rgba(241,134,53,0.6)');
    glow.addColorStop(1, 'rgba(241,134,53,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-size * 2.4, -size * 2.4, size * 4.8, size * 4.8);
    ctx.restore();
    ctx.strokeStyle = '#302822';
    ctx.lineWidth = Math.max(1, size * 0.14);
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(x - size, y + k);
      ctx.lineTo(x + size * 0.9, y - k);
      ctx.stroke();
    }
    for (let k = 0; k < 5; k++) {
      const offset = (k - 2) * size * 0.32;
      const height = size * (0.6 + 0.5 * Math.sin(t * 3 + index + k * 1.7) ** 2);
      ctx.fillStyle = k % 2 ? '#ed9b4b' : '#c45b30';
      ctx.beginPath();
      ctx.moveTo(x + offset - size * 0.22, y);
      ctx.quadraticCurveTo(x + offset - size * 0.2, y - height * 0.5, x + offset + size * 0.25, y - height);
      ctx.quadraticCurveTo(x + offset + size * 0.45, y - height * 0.3, x + offset + size * 0.22, y);
      ctx.fill();
    }
  }

  // 剑尖埋入土中。剑身、剑格、缠柄和剑首按统一局部比例绘制。
  for (let row = 0; row < 5; row++) {
    const count = 11 - row;
    for (let column = 0; column < count; column++) {
      const depth = (row + 0.5) / 5;
      const x = w * ((column + 0.3 + rand() * 0.4) / count);
      const y = horizon + (h - horizon) * (0.05 + depth ** 1.7 * 0.89);
      const length = unit * (0.028 + depth ** 1.6 * 0.22);
      const angle = (rand() - 0.5) * 0.55;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(length / 100, length / 100);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.lineTo(-4.5, -11);
      ctx.lineTo(-5.5, -69);
      ctx.lineTo(5.5, -69);
      ctx.lineTo(4.5, -11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c0b99f';
      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.lineTo(0, -68);
      ctx.lineTo(4, -68);
      ctx.lineTo(3, -12);
      ctx.fill();
      ctx.fillStyle = '#272c2b';
      ctx.beginPath();
      ctx.moveTo(-15, -68);
      ctx.lineTo(-16, -74);
      ctx.lineTo(-5, -72);
      ctx.lineTo(5, -72);
      ctx.lineTo(16, -74);
      ctx.lineTo(15, -68);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#4b3529';
      ctx.fillRect(-3.5, -94, 7, 22);
      ctx.strokeStyle = '#a48a64';
      ctx.lineWidth = 1.3;
      for (let wrap = 0; wrap < 5; wrap++) {
        ctx.beginPath();
        ctx.moveTo(-3, -91 + wrap * 4);
        ctx.lineTo(3, -89 + wrap * 4);
        ctx.stroke();
      }
      ctx.fillStyle = '#504a3d';
      ctx.beginPath();
      ctx.ellipse(0, -97, 5.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(25,25,22,0.35)';
      ctx.beginPath();
      ctx.ellipse(x, y + unit * 0.002, length * 0.13, length * 0.025, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawMarks(ctx, base, w, h, o.glyph, o.seal);
  drawGrain(ctx, seed, w, h, 2);
  ctx.restore();
}

/* ------------------------------- 注册表 ------------------------------- */

/* ---------------------- 主题四~六：程序插画（画幅自适应） ---------------------- */

/** 幽竹月庭：青玉冷调、圆月白墙、竹影摇曳 */
function drawBambooMoon(ctx: any, cfg: InkArtConfig, o: InkDrawOptions) {
  const { w, h, phase = 0, glyph, seal } = o;
  const base = baseColorOf(cfg);
  const seed = o.seed ?? hash(`${cfg.series}:${cfg.variant}:${cfg.palette}:${base}`);
  const rand = rng(seed);
  const t = phase;

  // 夜空：上深下浅的冷青渐变
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, tone(base, -0.66));
  sky.addColorStop(0.58, tone(base, -0.2));
  sky.addColorStop(1, tone(base, 0.26));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 圆月 + 光晕
  const mx = w * 0.76, my = h * 0.25, mr = w * 0.082;
  const halo = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4.6);
  halo.addColorStop(0, 'rgba(238,246,236,.44)');
  halo.addColorStop(1, 'rgba(238,246,236,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(mx, my, mr * 4.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(246,249,239,.92)'; ctx.fill();

  // 白墙 + 黛瓦檐（横贯下方）
  const wallTop = h * 0.72;
  ctx.fillStyle = tone(base, 0.74);
  ctx.fillRect(0, wallTop, w, h - wallTop);
  ctx.fillStyle = tone(base, -0.6);
  ctx.beginPath(); ctx.moveTo(0, wallTop);
  const tiles = 26;
  for (let i = 0; i <= tiles; i++) {
    const x0 = (i / tiles) * w, x1 = ((i + 1) / tiles) * w;
    ctx.quadraticCurveTo((x0 + x1) / 2, wallTop - h * 0.05, x1, wallTop);
  }
  ctx.lineTo(w, wallTop + h * 0.014); ctx.lineTo(0, wallTop + h * 0.014); ctx.closePath(); ctx.fill();
  // 墙上淡竹影
  ctx.save(); ctx.globalAlpha = 0.1; ctx.fillStyle = tone(base, -0.5);
  ctx.fillRect(w * 0.2, wallTop, w * 0.012, h - wallTop);
  ctx.fillRect(w * 0.24, wallTop, w * 0.008, h - wallTop);
  ctx.restore();

  // 竹竿：近深远浅，随风微摆
  const stalks = [
    { x: 0.08, w: 0.018, top: 0.04, lean: 0.012, dark: -0.62 },
    { x: 0.17, w: 0.012, top: 0.16, lean: -0.008, dark: -0.42 },
    { x: 0.9, w: 0.016, top: 0.08, lean: -0.014, dark: -0.58 },
    { x: 0.83, w: 0.01, top: 0.24, lean: 0.01, dark: -0.38 },
  ];
  stalks.forEach((s, idx) => {
    const sway = Math.sin(t * 0.5 + idx) * w * s.lean * 0.5;
    const bx = w * s.x;
    ctx.strokeStyle = tone(base, s.dark);
    ctx.lineWidth = w * s.w;
    ctx.beginPath();
    ctx.moveTo(bx, h);
    ctx.quadraticCurveTo(bx + sway * 0.5, h * 0.5, bx + sway, h * s.top);
    ctx.stroke();
    // 竹节
    ctx.strokeStyle = tone(base, s.dark + 0.18);
    ctx.lineWidth = Math.max(1, w * 0.002);
    for (let k = 1; k <= 6; k++) {
      const yy = h * (s.top + (1 - s.top) * (k / 7));
      ctx.beginPath(); ctx.moveTo(bx - w * s.w * 0.5, yy); ctx.lineTo(bx + w * s.w * 0.5 + sway, yy); ctx.stroke();
    }
    // 竹叶：三片一组
    ctx.fillStyle = tone(base, s.dark - 0.05);
    for (let g = 0; g < 5; g++) {
      const ly = h * (s.top + 0.06 + rand() * 0.4);
      const dir = rand() > 0.5 ? 1 : -1;
      const len = w * (0.06 + rand() * 0.08);
      for (let j = 0; j < 3; j++) {
        const ang = -0.5 + j * 0.5 + Math.sin(t * 0.6 + g + idx) * 0.06;
        const ox = bx + sway * ((h - ly) / h) + dir * w * 0.005;
        ctx.save(); ctx.translate(ox, ly); ctx.rotate(dir * ang);
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.5, -len * 0.12, len, 0);
        ctx.quadraticCurveTo(len * 0.5, len * 0.1, 0, 0);
        ctx.fill(); ctx.restore();
      }
    }
  });

  // 飘叶：随 phase 缓慢下落
  ctx.fillStyle = tone(base, -0.34);
  for (let i = 0; i < 7; i++) {
    const px = w * (0.28 + rand() * 0.5);
    const span = h * 1.15;
    const py = ((rand() * span + t * h * 0.03) % span) - h * 0.08;
    const len = w * 0.022;
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.sin(t * 0.7 + i) * 0.8 + i);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -len * 0.3, len, 0);
    ctx.quadraticCurveTo(len * 0.5, len * 0.3, 0, 0); ctx.fill(); ctx.restore();
  }

  drawGrain(ctx, seed, w, h, 0.7);
  drawMarks(ctx, base, w, h, glyph, seal);
}

/** 宫阙雪夜：中轴对称宫殿飞檐、宫灯两点暖光、落雪 */
function drawPalaceSnow(ctx: any, cfg: InkArtConfig, o: InkDrawOptions) {
  const { w, h, phase = 0, glyph, seal } = o;
  const base = baseColorOf(cfg);
  const seed = o.seed ?? hash(`${cfg.series}:${cfg.variant}:${cfg.palette}:${base}`);
  const rand = rng(seed);
  const t = phase;

  // 夜空
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, tone(base, -0.72));
  sky.addColorStop(0.6, tone(base, -0.34));
  sky.addColorStop(1, tone(base, -0.08));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

  // 淡月
  const mx = w * 0.5, my = h * 0.17, mr = w * 0.045;
  const halo = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 5);
  halo.addColorStop(0, 'rgba(232,238,250,.4)');
  halo.addColorStop(1, 'rgba(232,238,250,0)');
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(mx, my, mr * 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(240,244,252,.9)'; ctx.fill();

  // 远山剪影
  ctx.fillStyle = tone(base, -0.5);
  ctx.beginPath(); ctx.moveTo(0, h * 0.62);
  for (let i = 0; i <= 12; i++) {
    const x = (i / 12) * w;
    const y = h * (0.55 + Math.sin(i * 1.3 + 2) * 0.05 + rand() * 0.03);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();

  // 宫殿：三层飞檐，中轴对称。
  // 殿身尺寸全部由「宽」推算（宽:高 ≈ 1.9:1），底沿锚在画面下部向上叠飞檐 ——
  // 这样换成 9:16 / 3:4 竖版时宫殿不会被高度拉成细塔。竖版再把殿身放大一档，免得显得过小。
  const cx = w * 0.5;
  const grow = Math.max(1, Math.min(1.5, (h / w) / (16 / 9)));
  const bodyW = w * 0.44 * grow;
  const bodyH = bodyW * 0.53;
  const baseY = h * 0.9;
  const bodyTop = baseY - bodyH;
  ctx.fillStyle = tone(base, -0.86);
  ctx.fillRect(cx - bodyW / 2, bodyTop, bodyW, bodyH);
  // 柱
  ctx.fillStyle = tone(base, -0.7);
  for (let i = 0; i < 5; i++) {
    const px = cx - bodyW / 2 + bodyW * (i / 4);
    ctx.fillRect(px - bodyW * 0.018, bodyTop + bodyH * 0.04, bodyW * 0.036, bodyH * 0.92);
  }
  // 飞檐（三层，越上越窄；半宽、厚度都相对殿身宽算）
  const eaves = [
    { lift: 0, half: 0.73 }, { lift: 0.24, half: 0.59 }, { lift: 0.45, half: 0.46 },
  ];
  eaves.forEach((e) => {
    const ey = bodyTop - bodyH * e.lift, hw = bodyW * e.half;
    ctx.fillStyle = tone(base, -0.94);
    ctx.beginPath();
    ctx.moveTo(cx - hw * 1.12, ey);
    ctx.quadraticCurveTo(cx - hw, ey - bodyH * 0.05, cx - hw * 0.86, ey - bodyH * 0.09);
    ctx.quadraticCurveTo(cx, ey - bodyH * 0.19, cx + hw * 0.86, ey - bodyH * 0.09);
    ctx.quadraticCurveTo(cx + hw, ey - bodyH * 0.05, cx + hw * 1.12, ey);
    ctx.lineTo(cx + hw * 1.02, ey + bodyH * 0.03);
    ctx.lineTo(cx - hw * 1.02, ey + bodyH * 0.03);
    ctx.closePath(); ctx.fill();
  });
  // 脊兽小尖（顶檐屋脊上）
  ctx.fillStyle = tone(base, -0.94);
  const ridgeY = bodyTop - bodyH * 0.62;
  ctx.beginPath(); ctx.moveTo(cx, ridgeY); ctx.lineTo(cx - bodyH * 0.05, ridgeY + bodyH * 0.12);
  ctx.lineTo(cx + bodyH * 0.05, ridgeY + bodyH * 0.12); ctx.closePath(); ctx.fill();

  // 宫灯：两点暖光，缓慢呼吸
  [0.36, 0.64].forEach((fx, i) => {
    const lx = cx + (fx - 0.5) * bodyW * 1.46, ly = bodyTop + bodyH * 0.24;
    const glow = 0.5 + 0.5 * Math.sin(t * 1.1 + i * 2);
    const gr = bodyW * 0.115;
    const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, gr);
    lg.addColorStop(0, `rgba(255,168,86,${0.55 + glow * 0.3})`);
    lg.addColorStop(1, 'rgba(255,168,86,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, ly, gr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,186,110,.95)';
    ctx.beginPath(); ctx.ellipse(lx, ly, bodyW * 0.016, bodyH * 0.032, 0, 0, Math.PI * 2); ctx.fill();
  });

  // 台阶
  ctx.fillStyle = tone(base, -0.8);
  for (let i = 0; i < 4; i++) {
    const sw = bodyW * (0.62 + i * 0.1);
    ctx.fillRect(cx - sw / 2, baseY + bodyH * (0.02 + i * 0.055), sw, bodyH * 0.06);
  }

  // 落雪：确定性雪点循环下落
  for (let i = 0; i < 80; i++) {
    const sx = rand() * w;
    const speed = h * (0.02 + rand() * 0.05);
    const span = h * 1.1;
    const sy = ((rand() * span + t * speed) % span) - h * 0.05;
    const sr = w * (0.0008 + rand() * 0.0016);
    ctx.globalAlpha = 0.35 + rand() * 0.5;
    ctx.fillStyle = '#f4f7ff';
    ctx.beginPath(); ctx.arc(sx + Math.sin(t + i) * 3, sy, sr, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawGrain(ctx, seed, w, h, 0.55);
  drawMarks(ctx, base, w, h, glyph, seal);
}

/** 江畔孤舟：三层远山、横向江面、扁舟渔火 */
function drawRiverBoat(ctx: any, cfg: InkArtConfig, o: InkDrawOptions) {
  const { w, h, phase = 0, glyph, seal } = o;
  const base = baseColorOf(cfg);
  const seed = o.seed ?? hash(`${cfg.series}:${cfg.variant}:${cfg.palette}:${base}`);
  const rand = rng(seed);
  const t = phase;
  const waterY = h * 0.58;

  // 天空
  const sky = ctx.createLinearGradient(0, 0, 0, waterY);
  sky.addColorStop(0, tone(base, 0.5));
  sky.addColorStop(0.6, tone(base, 0.24));
  sky.addColorStop(1, tone(base, 0.02));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, waterY);

  // 淡日 + 光晕
  const sx = w * 0.68, sy = h * 0.3, sr = w * 0.055;
  const halo = ctx.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 4);
  halo.addColorStop(0, 'rgba(255,248,228,.5)');
  halo.addColorStop(1, 'rgba(255,248,228,0)');
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sx, sy, sr * 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,250,236,.85)'; ctx.fill();

  // 三层远山
  const layers = [
    { base: 0.5, amp: 0.1, dark: -0.2, alpha: 0.4 },
    { base: 0.56, amp: 0.08, dark: -0.42, alpha: 0.66 },
    { base: 0.6, amp: 0.05, dark: -0.6, alpha: 0.9 },
  ];
  layers.forEach((L, li) => {
    ctx.globalAlpha = L.alpha;
    ctx.fillStyle = tone(base, L.dark);
    ctx.beginPath(); ctx.moveTo(0, waterY);
    for (let i = 0; i <= 10; i++) {
      const x = (i / 10) * w;
      const y = h * L.base - (Math.sin(i * 1.4 + li * 2) * 0.5 + 0.5 + rand() * 0.3) * L.amp * h;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, waterY); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  });

  // 雾带
  const mist = ctx.createLinearGradient(0, h * 0.46, 0, waterY);
  mist.addColorStop(0, 'rgba(244,240,228,0)');
  mist.addColorStop(0.6, `rgba(244,240,228,${0.3 + Math.sin(t * 0.3) * 0.06})`);
  mist.addColorStop(1, 'rgba(244,240,228,0)');
  ctx.fillStyle = mist; ctx.fillRect(0, h * 0.46, w, waterY - h * 0.46);

  // 江面
  const water = ctx.createLinearGradient(0, waterY, 0, h);
  water.addColorStop(0, tone(base, -0.12));
  water.addColorStop(1, tone(base, -0.55));
  ctx.fillStyle = water; ctx.fillRect(0, waterY, w, h - waterY);
  // 水波：横向流动
  ctx.strokeStyle = 'rgba(250,244,228,.14)';
  ctx.lineWidth = Math.max(1, w * 0.0012);
  for (let i = 0; i < 16; i++) {
    const yy = waterY + (h - waterY) * ((i + 0.5) / 16);
    const drift = ((t * w * 0.012 + rand() * w) % (w * 0.5)) - w * 0.25;
    const len = w * (0.06 + rand() * 0.12);
    ctx.beginPath(); ctx.moveTo(drift, yy); ctx.lineTo(drift + len, yy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(drift - w * 0.3, yy + (h - waterY) / 16); ctx.lineTo(drift - w * 0.3 + len * 0.7, yy + (h - waterY) / 16); ctx.stroke();
  }

  // 孤舟：中央偏左，随波轻晃
  const bx = w * 0.42, by = h * 0.78 + Math.sin(t * 0.8) * h * 0.006;
  ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.sin(t * 0.7) * 0.02);
  ctx.fillStyle = tone(base, -0.82);
  ctx.beginPath();
  ctx.moveTo(-w * 0.05, 0);
  ctx.quadraticCurveTo(-w * 0.03, h * 0.03, w * 0.05, 0);
  ctx.quadraticCurveTo(w * 0.02, h * 0.012, -w * 0.05, 0);
  ctx.fill();
  // 船夫剪影
  ctx.fillRect(-w * 0.006, -h * 0.045, w * 0.012, h * 0.045);
  ctx.beginPath(); ctx.arc(0, -h * 0.05, w * 0.008, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // 渔火 + 水面倒影
  const fx = bx + w * 0.075, fy = by - h * 0.012;
  const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, w * 0.045);
  fg.addColorStop(0, 'rgba(255,184,96,.85)');
  fg.addColorStop(1, 'rgba(255,184,96,0)');
  ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx, fy, w * 0.045, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,196,120,.95)';
  ctx.beginPath(); ctx.arc(fx, fy, w * 0.005, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.28; ctx.fillStyle = '#ffc078';
  for (let i = 0; i < 8; i++) {
    const ry = fy + h * 0.02 + i * h * 0.014;
    const rw = w * 0.006 * (1 - i / 10);
    ctx.fillRect(fx - rw, ry, rw * 2, h * 0.004);
  }
  ctx.globalAlpha = 1;

  // 芦荻（前景两角）
  ctx.strokeStyle = tone(base, -0.7);
  ctx.lineWidth = Math.max(1, w * 0.0018);
  [0.04, 0.09, 0.94, 0.97].forEach((rx, i) => {
    const hgt = h * (0.1 + rand() * 0.08);
    ctx.beginPath(); ctx.moveTo(w * rx, h);
    ctx.quadraticCurveTo(w * rx + Math.sin(t * 0.6 + i) * 4, h - hgt / 2, w * rx + 6, h - hgt); ctx.stroke();
  });

  drawGrain(ctx, seed, w, h, 0.65);
  drawMarks(ctx, base, w, h, glyph, seal);
}

/** 大漠流沙：层叠沙丘、低垂落日、风纹横移与缓行驼队 */
function drawDesertDunes(ctx: any, cfg: InkArtConfig, o: InkDrawOptions) {
  const { w, h, phase = 0, glyph, seal } = o;
  // 固定沙漠配色：不随全局 palette / 自定义主色变化，seed 也一并固定，沙丘形状各入口一致
  const base = INK_SERIES.find((s) => s.id === 'desert-dunes')?.fixedColor ?? PALETTE_BASE.gold;
  const seed = o.seed ?? hash('desert-dunes:default');
  const rand = rng(seed);
  const t = phase;
  const unit = Math.min(w, h);
  // 竖版把地平线往下收（横屏 0.6 → 9:16 的 0.45），否则长画幅里 60% 都是空天，沙丘只剩一条窄带
  const tall = o.frame === 'card' ? 0 : Math.max(0, Math.min(1, (1 - w / h) / 0.4));
  const horizon = h * (o.frame === 'card' ? 0.55 : 0.6 - 0.15 * tall);

  // 1. 天空：顶上偏沉，向地平线渐次熔金
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, tone(base, 0.14));
  sky.addColorStop(0.42, tone(base, 0.44));
  sky.addColorStop(0.8, tone(base, 0.72));
  sky.addColorStop(1, tone(base, 0.86));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon + 1);

  // 2. 地平线以下先铺不透明沙底：半透明沙丘层叠在它上面才不会漏出透明缝
  //    渐变起点就是填充起点（差一点就会漏出一条纯色硬边）
  const bedTop = horizon - h * 0.02;
  const bed = ctx.createLinearGradient(0, bedTop, 0, h);
  bed.addColorStop(0, tone(base, 0.84));   // 与天空底部的熔金色接上，地平线不出现硬边
  bed.addColorStop(0.26, tone(base, 0.28));
  bed.addColorStop(0.62, tone(base, -0.04));
  bed.addColorStop(1, tone(base, -0.42));
  ctx.fillStyle = bed;
  ctx.fillRect(0, bedTop, w, h - bedTop);

  // 2. 落日：贴地平线，光晕随呼吸微胀；日轮下缘被沙尘吃掉一点
  const sx = w * 0.7;
  const sy = horizon - h * 0.05;
  const sr = w * 0.05 * (1 + 0.5 * tall);
  const pulse = 1 + Math.sin(t * 0.5) * 0.06;
  const halo = ctx.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 4.6 * pulse);
  halo.addColorStop(0, 'rgba(255,238,200,.42)');
  halo.addColorStop(0.4, 'rgba(255,208,142,.16)');
  halo.addColorStop(1, 'rgba(255,208,142,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(sx, sy, sr * 4.6 * pulse, 0, Math.PI * 2); ctx.fill();
  const disc = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
  disc.addColorStop(0, 'rgba(255,250,233,.96)');
  disc.addColorStop(0.62, 'rgba(255,226,168,.94)');
  disc.addColorStop(1, emberOf(base));
  ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fillStyle = disc; ctx.fill();

  // 3. 高空沙云：横向拉长的薄霞，缓慢漂移
  for (let i = 0; i < 4; i++) {
    const cy = h * (0.14 + i * 0.1);
    const cx = (((0.12 + i * 0.27 + Math.sin(t * 0.07 + i * 1.4) * 0.03) % 1.1) + 1.1) % 1.1 * w;
    const rx = w * (0.3 + (i % 2) * 0.18);
    const ry = rx * 0.16;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(255,244,220,${0.1 + (i % 3) * 0.016})`);
    g.addColorStop(1, 'rgba(255,244,220,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 4. 贴地热雾：横向缓移，随呼吸起伏，像被晒得晃动的空气
  for (let i = 0; i < 5; i++) {
    const yy = horizon - h * (0.015 + i * 0.05);
    const drift = Math.sin(t * 0.55 + i * 1.3) * w * 0.025;
    const a = (0.034 + (i % 2 === 0 ? 0.016 : 0)) * (0.8 + 0.2 * Math.sin(t * 0.7 + i));
    const g = ctx.createLinearGradient(0, yy - h * 0.025, 0, yy + h * 0.025);
    g.addColorStop(0, 'rgba(255,246,224,0)');
    g.addColorStop(0.5, `rgba(255,246,224,${a})`);
    g.addColorStop(1, 'rgba(255,246,224,0)');
    ctx.fillStyle = g;
    ctx.fillRect(drift - w * 0.06, yy - h * 0.025, w * 1.12, h * 0.05);
  }

  // 5. 三层沙丘：越近越暗、振幅越大；脊线逆光一道极淡亮边。
  //    舞台按「地平线以下的可用高度」排布，竖版沙丘会跟着长高；卡面沿用原来的整幅比例
  const scene = o.frame !== 'card';
  const fg = h - horizon;
  const rows = scene
    ? [{ y: horizon + fg * 0.16, amp: fg * 0.175 },
       { y: horizon + fg * 0.44, amp: fg * 0.23 },
       { y: horizon + fg * 0.76, amp: fg * 0.2875 }]
    : [{ y: h * 0.665, amp: h * 0.07 },
       { y: h * 0.775, amp: h * 0.092 },
       { y: h * 0.905, amp: h * 0.115 }];
  const layers = [
    { top: 0.64, bottom: 0.44, seed: 1.3, alpha: 0.8 },
    { top: 0.4, bottom: 0.02, seed: 3.6, alpha: 0.9 },
    { top: 0.14, bottom: -0.44, seed: 6.2, alpha: 1 },
  ].map((L, i) => ({ ...L, ...rows[i] }));
  layers.forEach((L, li) => {
    const pts: [number, number][] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const x = (-0.08 + (i / steps) * 1.16) * w;
      const nz = Math.sin(i * 0.72 + L.seed) * 0.52 + Math.sin(i * 1.9 + L.seed * 2.1) * 0.24;
      const y = L.y - (0.42 + nz) * L.amp;
      pts.push([x, y]);
    }
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const [px, py] = pts[i - 1];
        const [cx2, cy2] = pts[i];
        ctx.quadraticCurveTo(px, py, (px + cx2) / 2, (py + cy2) / 2);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    };
    ctx.save();
    trace();
    ctx.lineTo(w * 1.08, h * 1.02);
    ctx.lineTo(-w * 0.08, h * 1.02);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, L.y - L.amp, 0, h);
    g.addColorStop(0, tone(base, L.top));
    g.addColorStop(0.5, tone(base, (L.top + L.bottom) / 2));
    g.addColorStop(1, tone(base, L.bottom));
    ctx.globalAlpha = L.alpha;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.globalAlpha = 1;
    trace();
    ctx.strokeStyle = `rgba(255,242,208,${0.2 - li * 0.05})`;
    ctx.lineWidth = Math.max(1, unit * 0.0018);
    ctx.stroke();
    ctx.restore();
  });

  // 6. 落日辉光：压在地平线与沙丘上缘，柔化天空与沙面的交界
  const glowR = w * 0.36;
  const glow = ctx.createRadialGradient(sx, horizon, 0, sx, horizon, glowR);
  glow.addColorStop(0, 'rgba(255,216,154,.2)');
  glow.addColorStop(0.45, 'rgba(255,206,140,.09)');
  glow.addColorStop(1, 'rgba(255,206,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - glowR, horizon - glowR, glowR * 2, glowR * 2);

  // 7. 风纹：迎风面一道道细弧，横向流动，越近越长越粗
  ctx.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const depth = rand();
    const y = scene ? horizon + fg * (0.2 + depth * 0.775) : h * (0.68 + depth * 0.31);
    const len = w * (0.05 + depth * 0.3);
    const speed = w * (0.014 + depth * 0.055);
    const span = w * 1.15;
    const x0 = (((rand() * w * 1.3 + t * speed) % span) + span) % span - w * 0.1;
    const light = i % 3 === 0;
    ctx.strokeStyle = light
      ? `rgba(255,243,214,${0.13 + depth * 0.09})`
      : `rgba(40,26,12,${0.11 + depth * 0.13})`;
    ctx.lineWidth = Math.max(1, unit * (0.0009 + depth * 0.0032));
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(x0 + len * 0.45, y - h * (0.004 + depth * 0.008), x0 + len, y - h * 0.002);
    ctx.stroke();
  }

  // 8. 吹沙：比风纹更快的一层细横线，低处最明显
  for (let i = 0; i < 42; i++) {
    const depth = rand();
    const y = scene ? horizon + fg * (0.1 + depth) : h * (0.64 + depth * 0.4);
    const v = w * (0.1 + depth * 0.2);
    const span = w * 1.2;
    const x = (((rand() * w + t * v) % span) + span) % span - w * 0.1;
    const len = w * (0.012 + depth * 0.06);
    ctx.strokeStyle = `rgba(255,238,206,${0.05 + depth * 0.1})`;
    ctx.lineWidth = Math.max(0.7, unit * (0.0006 + depth * 0.0015));
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y - unit * 0.005);
    ctx.stroke();
  }

  // 9. 驼队：固定在一道沙梁上缓行，四腿对角摆，身随步幅起伏
  const ink = tone(base, -0.78);
  const shadow = 'rgba(44,26,12,.17)';
  const camel = (cx: number, cy: number, s: number, gait: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = shadow;
    ctx.beginPath(); ctx.ellipse(0, s * 0.03, s * 0.5, s * 0.07, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink;
    const legs = [
      { x: -s * 0.3, ph: Math.PI },
      { x: -s * 0.15, ph: 0 },
      { x: s * 0.15, ph: Math.PI },
      { x: s * 0.29, ph: 0 },
    ];
    legs.forEach((leg) => {
      ctx.save();
      ctx.translate(leg.x, s * 0.02);
      ctx.rotate(Math.sin(gait + leg.ph) * 0.22);
      ctx.fillRect(-s * 0.027, 0, s * 0.054, s * 0.36);
      ctx.restore();
    });
    ctx.beginPath(); ctx.ellipse(0, -s * 0.2, s * 0.38, s * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.25, -s * 0.26);
    ctx.quadraticCurveTo(-s * 0.15, -s * 0.57, -s * 0.03, -s * 0.32);
    ctx.quadraticCurveTo(s * 0.09, -s * 0.58, s * 0.2, -s * 0.26);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s * 0.29, -s * 0.26);
    ctx.quadraticCurveTo(s * 0.47, -s * 0.36, s * 0.42, -s * 0.61);
    ctx.lineTo(s * 0.5, -s * 0.63);
    ctx.quadraticCurveTo(s * 0.56, -s * 0.3, s * 0.35, -s * 0.17);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s * 0.5, -s * 0.65, s * 0.075, s * 0.045, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1, s * 0.04);
    ctx.beginPath();
    ctx.moveTo(-s * 0.36, -s * 0.24);
    ctx.quadraticCurveTo(-s * 0.45, -s * 0.1, -s * 0.4, s * 0.03);
    ctx.stroke();
    ctx.restore();
  };
  const caravanY = scene ? horizon + fg * 0.5375 : h * 0.815;
  const gait = t * 2.2;
  [
    { x: 0.135, s: 0.085, ph: 0.6 },
    { x: 0.215, s: 0.1, ph: 2.3 },
    { x: 0.3, s: 0.075, ph: 3.9 },
  ].forEach((c) => {
    const bob = Math.sin(t * 2.2 + c.ph) * unit * 0.002;
    camel(w * c.x, caravanY + bob, unit * c.s, gait + c.ph);
  });

  // 贴地沙尘：把驼队与沙纹一起柔进远景，避免剪影像贴纸
  const hazeTop = caravanY - fg * 0.29, hazeH = fg * 0.55;
  const haze = ctx.createLinearGradient(0, hazeTop, 0, hazeTop + hazeH);
  haze.addColorStop(0, 'rgba(236,220,188,0)');
  haze.addColorStop(0.5, 'rgba(236,220,188,.16)');
  haze.addColorStop(1, 'rgba(236,220,188,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, hazeTop, w, hazeH);

  // 10. 前景沙草：迎风轻摆，压住画面下沿
  const tuft = (x: number, y: number, len: number, i: number) => {
    ctx.strokeStyle = tone(base, -0.74);
    ctx.lineWidth = Math.max(1, unit * 0.0015);
    for (let k = 0; k < 7; k++) {
      const spread = (k - 3) / 3;
      const bl = len * (0.52 + 0.48 * (1 - Math.abs(spread)));
      const sway = Math.sin(t * 1.2 + i + k * 0.6) * unit * 0.012;
      ctx.beginPath();
      ctx.moveTo(x + spread * len * 0.05, y);
      ctx.quadraticCurveTo(
        x + spread * bl * 0.3,
        y - bl * 0.55,
        x + spread * bl * 0.5 + sway,
        y - bl,
      );
      ctx.stroke();
    }
  };
  tuft(w * 0.055, h * 1.02, h * 0.15, 0);
  tuft(w * 0.115, h * 1.0, h * 0.1, 1.7);
  tuft(w * 0.955, h * 1.0, h * 0.12, 3.1);

  ctx.lineCap = 'butt';
  drawGrain(ctx, seed, w, h, 0.75);
  drawMarks(ctx, base, w, h, glyph, seal);
}

export const INK_SERIES: InkSeries[] = [
  {
    id: 'ink-wash',
    name: '水墨山水',
    hint: '最初那张：远山、雾带、淡日与水波',
    variants: [
      {
        id: 'distant', name: '远山含黛', hint: '三层远山 + 一轮淡日，卡面原样',
        sun: [0.24, 0.2], sunR: 0.1, clouds: 6, waterY: 0.78,
        mist: { y: 0.46, h: 0.22, alpha: 0.34 }, grain: 1,
        ridges: [
          { base: 0.5, amp: 0.16, alpha: 0.55, dark: -0.24, seed: 1.1 },
          { base: 0.63, amp: 0.14, alpha: 0.82, dark: -0.45, seed: 3.4 },
          { base: 0.78, amp: 0.1, alpha: 0.95, dark: -0.62, seed: 5.8 },
        ],
      },
    ],
    draw: drawWash,
  },
  {
    id: 'ink-battlefield',
    name: '战后战场',
    hint: '残阳、平原剑阵与战后余火',
    variants: [
      {
        id: 'aftermath', name: '残阳断戟', hint: '剑阵入焦土，余火伴残阳',
        sun: [0.32, 0.48], sunR: 0.205, clouds: 0, waterY: 0.62,
        mist: { y: 0, h: 0, alpha: 0 }, grain: 2, ridges: [],
      },
    ],
    draw: drawBattlefield,
  },
  {
    // 原「卡背代码预设」极地星轨：现在属于程序插画，卡背和正反面都能选
    id: 'polar-star-trails',
    name: '极地星轨',
    hint: '极地夜空长曝光：星轨绕天极缓慢转动，雪原与极光压在底部',
    variants: [
      {
        id: 'default', name: '极地星轨', hint: '程序化长曝光星野，不含势力盘',
        sun: [0.5, 0.42], sunR: 0, clouds: 0, waterY: 1,
        mist: { y: 0, h: 0, alpha: 0 }, grain: 1, ridges: [],
      },
    ],
    draw(ctx, _cfg, o) {
      paintPolarArt(ctx, o.w, o.h, o.phase ?? 0);
    },
  },
  {
    // 程序插画：幽竹月庭
    id: 'bamboo-moon',
    name: '幽竹月庭',
    hint: '青玉冷调，圆月白墙与竹影摇曳，适合文戏对话',
    variants: [
      { id: 'default', name: '幽竹月庭', hint: '程序化竹影庭院',
        sun: [0.76, 0.25], sunR: 0.082, clouds: 0, waterY: 1,
        mist: { y: 0, h: 0, alpha: 0 }, grain: 0.7, ridges: [] },
    ],
    draw: drawBambooMoon,
  },
  {
    // 程序插画：宫阙雪夜
    id: 'palace-snow',
    name: '宫阙雪夜',
    hint: '玄铁夜蓝，中轴对称宫殿与宫灯落雪，适合宫廷权谋',
    variants: [
      { id: 'default', name: '宫阙雪夜', hint: '程序化宫殿雪夜',
        sun: [0.5, 0.17], sunR: 0.045, clouds: 0, waterY: 1,
        mist: { y: 0, h: 0, alpha: 0 }, grain: 0.55, ridges: [] },
    ],
    draw: drawPalaceSnow,
  },
  {
    // 程序插画：江畔孤舟
    id: 'river-boat',
    name: '江畔孤舟',
    hint: '青绿江面，远山孤舟与渔火，适合离别独白',
    variants: [
      { id: 'default', name: '江畔孤舟', hint: '程序化江畔孤舟',
        sun: [0.68, 0.3], sunR: 0.055, clouds: 0, waterY: 0.58,
        mist: { y: 0.46, h: 0.12, alpha: 0.3 }, grain: 0.65, ridges: [] },
    ],
    draw: drawRiverBoat,
  },
  {
    // 程序插画：大漠流沙
    id: 'desert-dunes',
    name: '大漠流沙',
    hint: '沙丘层叠、风纹横移与驼队缓行，适合远行与戍边',
    fixedColor: PALETTE_BASE.gold,
    variants: [
      { id: 'default', name: '大漠流沙', hint: '程序化沙丘落日，动态风纹与驼队',
        sun: [0.7, 0.55], sunR: 0.057, clouds: 0, waterY: 1,
        mist: { y: 0, h: 0, alpha: 0 }, grain: 0.75, ridges: [] },
    ],
    draw: drawDesertDunes,
  },
];

/** 默认配置：保持与现有卡面「孙权」那张一致 */
export const DEFAULT_INK: InkArtConfig = {
  series: 'ink-wash',
  variant: 'distant',
  palette: 'ink',
  animated: false,
};

/** 对外统一入口：不存在/未知配置时回落到默认 */
export function drawInkArt(ctx: any, cfg: InkArtConfig | null | undefined, o: InkDrawOptions) {
  const config = cfg ?? DEFAULT_INK;
  const series = INK_SERIES.find((s) => s.id === config.series) ?? INK_SERIES[0];
  series.draw(ctx, config, o);
}

/** 给列表缩略图用：按任意画幅画一帧 */
export function drawInkThumb(ctx: any, cfg: InkArtConfig, w: number, h: number, phase = 0) {
  drawInkArt(ctx, cfg, { w, h, phase, frame: 'scene' });
}
