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
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(Math.min(w, h) * 0.6)}px "Noto Serif SC", "Songti SC", serif`;
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = tone(base, -0.78);
    ctx.fillText(glyph, w * 0.5, h * 0.4);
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
