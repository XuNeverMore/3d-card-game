/**
 * 卡背预设：全部用画布现画，不依赖任何素材图。
 *
 * 与 inkArt 一样只负责「往 ctx 上画」，不碰 DOM 与 Node 专有 API，
 * 所以浏览器（样式页预览 / 3D 卡背贴图）、服务端导出（lib/card-render.mjs）共用同一份代码。
 *
 * 极地星轨已归类为程序插画（inkArt 的 INK_SERIES 一项），这里保留它的绘制实现与
 * 势力盘叠加工具；卡背的其他代码预设也来自程序插画，绘制统一走 inkArt。
 * 画面结构：深蓝夜空 + 银河斜带 + 低空极光 + 环绕天极的同心情弧 + 雪原剪影，
 * phase 控制星轨绕天极缓慢转动的角度（素材导出时取 0）。
 */

import {
  type BackPresetId,
  MAX_FACTION_CHARS, isHexColor, resolveFactionDisk,
} from '../core/schema';
import { CARD_CORNER_RATIO } from '../core/cardMetrics';

type Ctx = any;

/** 星盘盘色：卡背自己配的色优先，否则用该势力的代表色 */
function diskRgbOf(faction: string | null | undefined, disk?: string | null): [number, number, number] {
  return hexToRgb(isHexColor(disk) ? disk : resolveFactionDisk(faction, null));
}

/* --------------------------------- 颜色工具 --------------------------------- */

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const rgbCss = ([r, g, b]: [number, number, number], a = 1) =>
  a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;

/** 线性混色：t=0 取 a，t=1 取 b */
function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/** 相对亮度（sRGB → 线性），用来判断白字压不压得住这块盘 */
function relLum(rgb: [number, number, number]) {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}

/**
 * 把盘色压到白字能站住的深度：保留色相，只降明度。
 * 势力代表色（吴的青绿、群的银白）本来都很亮，直接当盘面会让白字糊在上面，
 * 所以统一压到亮度 0.22 附近 —— 仍是「魏蓝 / 蜀橙 / 吴青」，只是成了漆盘而不是荧光片。
 */
function deepenForWhite(base: [number, number, number], targetLum = 0.13): [number, number, number] {
  if (relLum(base) <= targetLum) return base;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const c = mixRgb(base, [0, 0, 0], mid);
    if (relLum(c) > targetLum) lo = mid;
    else hi = mid;
  }
  return mixRgb(base, [0, 0, 0], hi);
}

/* --------------------------------- 工具 --------------------------------- */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* ----------------------------- 静态层缓存 ----------------------------- */

/**
 * 天空与前景（雪原 / 徽记 / 边框 / 颗粒）在动画里是不动的，
 * 缓存成离屏画布后每帧只需要画一层贴图 + 转动的星轨。
 * Node 端没有 OffscreenCanvas / document，直接画即可（导出只画一次）。
 */
const layerCache = new Map<string, Ctx>();

function createLayer(W: number, H: number): Ctx | null {
  try {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(W, H);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return c;
    }
  } catch {
    /* 环境不支持离屏画布时退回直画 */
  }
  return null;
}

function cachedLayer(key: string, W: number, H: number, paint: (ctx: Ctx) => void): Ctx | null {
  const hit = layerCache.get(key);
  if (hit) {
    // LRU：命中也挪到队尾，避免常用层被后来的势力字层挤掉
    layerCache.delete(key);
    layerCache.set(key, hit);
    return hit;
  }
  const canvas = createLayer(W, H);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paint(ctx);
  // 上限按「尺寸 × 势力」估算：超了淘汰最久没用的那层。
  // 这里不能全清 —— 动画跑到一半清空会让静态层重画，卡一下。
  if (layerCache.size > 12) {
    const oldest = layerCache.keys().next().value;
    if (oldest) layerCache.delete(oldest);
  }
  layerCache.set(key, canvas);
  return canvas;
}

/* ------------------------------ 极地星轨 ------------------------------ */

const POLE_X = 0.5;
const POLE_Y = 0.235;
/** 星轨绕天极的角速度（弧度 / 秒）：约 19 秒转一圈，接近延时摄影的节奏 */
const TRAIL_SPEED = 0.33;

/** 夜空：底色 → 天极冷光 → 银河斜带 → 极光 → 星点 */
function paintSky(ctx: Ctx, W: number, H: number) {
  const px = W * POLE_X;
  const py = H * POLE_Y;

  const sky = ctx.createLinearGradient(W * 0.08, 0, W * 0.72, H);
  sky.addColorStop(0, '#02040a');
  sky.addColorStop(0.3, '#061223');
  sky.addColorStop(0.56, '#0a2337');
  sky.addColorStop(0.76, '#0e3243');
  sky.addColorStop(0.9, '#0a2531');
  sky.addColorStop(1, '#06141f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // 天极附近的冷光：星轨密集处天然更亮
  const poleGlow = ctx.createRadialGradient(px, py, 0, px, py, W * 0.95);
  poleGlow.addColorStop(0, 'rgba(126,186,228,.20)');
  poleGlow.addColorStop(0.35, 'rgba(68,126,176,.10)');
  poleGlow.addColorStop(1, 'rgba(10,30,50,0)');
  ctx.fillStyle = poleGlow;
  ctx.fillRect(0, 0, W, H);

  paintMilkyWay(ctx, W, H);
  paintAurora(ctx, W, H);
  paintStars(ctx, W, H);
}

/** 银河：一条从右下到左上的斜带，由一串极淡的光斑 + 密集微星组成 */
function paintMilkyWay(ctx: Ctx, W: number, H: number) {
  const ax = W * 1.02;
  const ay = H * 0.02;
  const bx = W * 0.02;
  const by = H * 0.9;

  ctx.save();
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const cx = ax + (bx - ax) * t + Math.sin(t * 7.1) * W * 0.035;
    const cy = ay + (by - ay) * t + Math.cos(t * 5.3) * H * 0.018;
    const rad = W * (0.05 + Math.sin(t * Math.PI) * 0.12);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, 'rgba(180,202,236,.070)');
    g.addColorStop(0.45, 'rgba(150,180,220,.030)');
    g.addColorStop(1, 'rgba(120,150,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  // 银河颗粒：紧贴斜带分布，远处星点被"糊"成一层雾
  const rand = rng(0x51ed3f);
  for (let i = 0; i < 620; i++) {
    const t = rand();
    const cx = ax + (bx - ax) * t + Math.sin(t * 7.1) * W * 0.035;
    const cy = ay + (by - ay) * t + Math.cos(t * 5.3) * H * 0.018;
    const spread = W * (0.05 + Math.sin(t * Math.PI) * 0.11);
    const x = cx + (rand() - 0.5) * spread * 2.4;
    const y = cy + (rand() - 0.5) * spread * 2.4;
    ctx.fillStyle = `rgba(228,238,255,${0.08 + rand() * 0.3})`;
    const s = W * (0.0006 + rand() * 0.0012);
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
}

/** 低空极光：几片横向飘带，带内加细竖纹，像被高空风拉长的光幕 */
function paintAurora(ctx: Ctx, W: number, H: number) {
  const ribbons: { y: number; amp: number; height: number; seed: number; color: [number, number, number]; alpha: number }[] = [
    { y: 0.700, amp: 0.026, height: 0.070, seed: 5.1, color: [150, 130, 232], alpha: 0.055 },
    { y: 0.762, amp: 0.028, height: 0.095, seed: 1.2, color: [78, 226, 178], alpha: 0.120 },
    { y: 0.812, amp: 0.018, height: 0.055, seed: 3.7, color: [106, 164, 255], alpha: 0.070 },
  ];

  const rand = rng(0x2f7ba1);
  for (const o of ribbons) {
    const steps = 26;
    const pts: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = -W * 0.06 + t * W * 1.12;
      const wave =
        Math.sin(t * Math.PI * 2 * 1.15 + o.seed) * 0.62 +
        Math.sin(t * Math.PI * 2 * 2.55 + o.seed * 1.9) * 0.38;
      pts.push([x, H * o.y + wave * H * o.amp]);
    }

    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    const [lastX, lastY] = pts[pts.length - 1];
    const drop = H * o.height;
    ctx.lineTo(lastX, lastY + drop);
    for (let i = pts.length - 1; i > 0; i--) {
      const [x1, y1] = pts[i];
      const [x0, y0] = pts[i - 1];
      ctx.quadraticCurveTo(x1, y1 + drop, (x0 + x1) / 2, (y0 + y1) / 2 + drop);
    }
    ctx.closePath();

    const [r, g, b] = o.color;
    const fill = ctx.createLinearGradient(0, H * o.y - H * o.amp, 0, H * (o.y + o.height) + H * o.amp);
    fill.addColorStop(0, `rgba(${r},${g},${b},0)`);
    fill.addColorStop(0.5, `rgba(${r},${g},${b},${o.alpha})`);
    fill.addColorStop(0.78, `rgba(${r},${g},${b},${o.alpha * 0.6})`);
    fill.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = fill;
    ctx.fill();

    // 光幕竖纹：在飘带内部切一刀，只让竖纹落在带子里
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 66; i++) {
      const x = rand() * W;
      const y0 = H * (o.y - o.amp);
      const h = H * (o.height + o.amp * 1.6);
      const w = W * (0.0012 + rand() * 0.0045);
      const a = o.alpha * (0.12 + rand() * 0.5);
      const strip = ctx.createLinearGradient(0, y0, 0, y0 + h);
      strip.addColorStop(0, `rgba(${r},${g},${b},0)`);
      strip.addColorStop(0.55, `rgba(${r},${g},${b},${a})`);
      strip.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = strip;
      ctx.fillRect(x, y0, w, h);
    }
    ctx.restore();

    // 下沿亮边：极光最亮的一线总在贴近地平线的地方
    ctx.save();
    ctx.strokeStyle = `rgba(${r},${g},${b},${(o.alpha * 0.9).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, W * 0.0018);
    ctx.shadowColor = `rgba(${r},${g},${b},${(o.alpha * 0.8).toFixed(3)})`;
    ctx.shadowBlur = W * 0.012;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1] + drop);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      ctx.quadraticCurveTo(x0, y0 + drop, (x0 + x1) / 2, (y0 + y1) / 2 + drop);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/** 星点：满天散星 + 少数带十字光芒的亮星 + 天极星 */
function paintStars(ctx: Ctx, W: number, H: number) {
  const rand = rng(0x7a1f0c);
  const horizon = H * 0.9;

  for (let i = 0; i < 940; i++) {
    // 越靠近地平线星星越稀：大气消光
    const y = Math.pow(rand(), 0.9) * horizon;
    const x = rand() * W;
    const r = W * (0.0007 + Math.pow(rand(), 2.2) * 0.0022);
    const alpha = 0.12 + Math.pow(rand(), 1.6) * 0.72;
    const tint = rand();
    const color = tint > 0.86 ? '255,232,202' : tint > 0.62 ? '198,220,255' : '236,244,255';
    ctx.fillStyle = `rgba(${color},${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // 极少数亮星带一点十字光芒，延时摄影里它们会拉出最长的弧
    if (rand() > 0.985) {
      const arm = r * (3.2 + rand() * 2.4);
      const g = ctx.createLinearGradient(x - arm, y, x + arm, y);
      g.addColorStop(0, `rgba(${color},0)`);
      g.addColorStop(0.5, `rgba(${color},${alpha * 0.55})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(0.6, r * 0.7);
      ctx.beginPath();
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
      ctx.stroke();
    }
  }

  // 天极星：整个星野的转轴，必须有一个明确的亮点
  const px = W * POLE_X;
  const py = H * POLE_Y;
  const halo = ctx.createRadialGradient(px, py, 0, px, py, W * 0.075);
  halo.addColorStop(0, 'rgba(214,232,255,.42)');
  halo.addColorStop(0.35, 'rgba(170,205,245,.12)');
  halo.addColorStop(1, 'rgba(150,190,240,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(px - W * 0.075, py - W * 0.075, W * 0.15, W * 0.15);
  ctx.fillStyle = 'rgba(245,250,255,.95)';
  ctx.beginPath();
  ctx.arc(px, py, W * 0.0042, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220,238,255,.30)';
  ctx.lineWidth = Math.max(0.8, W * 0.0012);
  const arm = W * 0.024;
  ctx.beginPath();
  ctx.moveTo(px - arm, py);
  ctx.lineTo(px + arm, py);
  ctx.moveTo(px, py - arm);
  ctx.lineTo(px, py + arm);
  ctx.stroke();
}

/**
 * 同心星轨：这是这张卡背的"动"的部分。
 *
 * 每条星轨都是绕天极的一段圆弧。这里用「虚线圆环 + 每环不同长短的虚线」来画：
 * 一个 stroke 就能画出整圈几十段弧，密度够、开销极小；转动只需改 lineDashOffset，
 * 等价于所有圆弧绕天极匀速旋转 —— 正是长曝光延时摄影里星野转动的样子。
 */
function paintTrails(ctx: Ctx, W: number, H: number, phase: number) {
  const px = W * POLE_X;
  const py = H * POLE_Y;
  const rot = phase * TRAIL_SPEED;
  const rand = rng(0x4c9d21);
  const rings = 78;
  const scale = W / 1024;

  ctx.save();
  ctx.lineCap = 'round';

  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const rr = W * (0.045 + Math.pow(t, 0.92) * 1.238);
    // 越靠外越亮：星轨长度随半径增长，累积曝光更足
    const bias = 0.35 + Math.pow(t, 1.3) * 0.65;

    // 1. 极淡的整圈底纹：让同心弧的"环"结构先立住
    const ringAlpha = (0.016 + rand() * 0.03) * bias;
    ctx.setLineDash([]);
    ctx.strokeStyle = `rgba(206,226,255,${ringAlpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(0.6, 1.1 * scale);
    ctx.beginPath();
    ctx.arc(px, py, rr, 0, Math.PI * 2);
    ctx.stroke();

    // 2. 主星轨：一圈里随机长短的若干段，长短差别正来自恒星亮度
    const dashMain: number[] = [];
    const segCount = 5 + Math.floor(rand() * 5);
    for (let k = 0; k < segCount; k++) {
      const arcLen = rr * (0.035 + Math.pow(rand(), 1.8) * 0.34);
      const gap = rr * (0.03 + rand() * 0.32);
      dashMain.push(Math.max(0.8, arcLen), Math.max(1.2, gap));
    }
    ctx.setLineDash(dashMain);
    ctx.lineDashOffset = -rot * rr;
    ctx.strokeStyle = `rgba(222,236,255,${(0.09 + rand() * 0.16) * bias})`;
    ctx.lineWidth = Math.max(0.7, (0.8 + rand() * 0.9) * scale);
    ctx.beginPath();
    ctx.arc(px, py, rr, 0, Math.PI * 2);
    ctx.stroke();

    // 3. 亮星的长弧：稀疏几段，带一点点辉光，星轨照片里最抓眼的就是它们
    const bright = Math.pow(rand(), 2.2) * bias;
    if (bright > 0.16) {
      const dashBright: number[] = [];
      const brightCount = 2 + Math.floor(rand() * 3);
      for (let k = 0; k < brightCount; k++) {
        const arcLen = rr * (0.18 + rand() * 0.5);
        const gap = rr * (0.6 + rand() * 1.4);
        dashBright.push(arcLen, gap);
      }
      const warm = rand() > 0.82;
      ctx.setLineDash(dashBright);
      ctx.lineDashOffset = -rot * rr - rr * rand();
      ctx.strokeStyle = warm
        ? `rgba(255,234,206,${(0.16 + bright * 0.5).toFixed(3)})`
        : `rgba(238,246,255,${(0.14 + bright * 0.46).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.9, (1.1 + bright * 2.4) * scale);
      ctx.shadowColor = warm ? 'rgba(255,226,190,.5)' : 'rgba(214,234,255,.5)';
      ctx.shadowBlur = 5 * scale * (0.5 + bright);
      ctx.beginPath();
      ctx.arc(px, py, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  ctx.setLineDash([]);
  ctx.restore();
}

/** 前景：雪原剪影 + 星盘徽记 + 卡边 + 暗角 + 颗粒（+ 势力字） */
function paintLand(
  ctx: Ctx, W: number, H: number, faction?: string | null, disk?: string | null,
) {
  paintSnowfield(ctx, W, H);
  paintBackEmblem(ctx, W, H, faction, disk);
  paintBorder(ctx, W, H);
  paintVignette(ctx, W, H);
  paintGrain(ctx, W, H);
}

/** 程序插画作为卡背时叠的势力盘：星盘徽记 + 势力字（旧卡背绘制也复用它） */
export function paintBackEmblem(
  ctx: Ctx, W: number, H: number, faction?: string | null, disk?: string | null,
) {
  paintEmblem(ctx, W, H, faction, disk);
  // 字压在颗粒之上：白漆面本来就比纸背光滑，不该有纸纹
  if (faction && faction.trim()) {
    paintFaction(ctx, W, H, faction, deepenForWhite(diskRgbOf(faction, disk)));
  }
}

/** 极地星轨的「画」部分，不含势力盘：供程序插画系列注册后复用 */
export function paintPolarArt(ctx: Ctx, W: number, H: number, phase = 0) {
  const sky = cachedLayer(`polar:sky:${W}x${H}`, W, H, (c) => paintSky(c, W, H));
  const land = cachedLayer(`polar:land:plain:${W}x${H}`, W, H, (c) => {
    paintSnowfield(c, W, H);
    paintBorder(c, W, H);
    paintVignette(c, W, H);
    paintGrain(c, W, H);
  });
  ctx.save();
  roundRectPath(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
  ctx.clip();
  if (sky) ctx.drawImage(sky, 0, 0);
  else paintSky(ctx, W, H);
  paintTrails(ctx, W, H, phase);
  if (land) ctx.drawImage(land, 0, 0);
  else {
    paintSnowfield(ctx, W, H);
    paintBorder(ctx, W, H);
    paintVignette(ctx, W, H);
    paintGrain(ctx, W, H);
  }
  ctx.restore();
}

function paintSnowfield(ctx: Ctx, W: number, H: number) {
  const ridge = (baseY: number, amp: number, fill: string, rim?: string, seed = 1) => {
    const rand = rng(seed);
    const steps = 26;
    const pts: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const x = -W * 0.04 + (i / steps) * W * 1.08;
      const noise =
        Math.sin(i * 1.27 + seed) * 0.35 +
        Math.sin(i * 0.44 + seed * 2.1) * 0.42 +
        (rand() - 0.5) * 0.3;
      // 山脊顶必须留在画布内：越界的话底部会露出天空，星轨从山体下面漏出来
      const y = Math.min(H - W * 0.006, baseY - (0.35 + noise) * H * amp);
      pts.push([x, y]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], H);
    ctx.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    const [lastX, lastY] = pts[pts.length - 1];
    ctx.quadraticCurveTo(lastX, lastY, lastX, lastY);
    ctx.lineTo(W * 1.04, H);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    if (rim) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      }
      ctx.strokeStyle = rim;
      ctx.lineWidth = Math.max(1, W * 0.0016);
      ctx.stroke();
    }
  };

  // 远脊：略亮的雪线，撑住画面的下沿（必须不透明，否则星轨会从山体里透出来）
  ridge(H * 0.915, 0.055, '#08141d', 'rgba(186,226,250,.16)', 2.4);
  // 近脊：几乎纯剪影
  ridge(H * 0.965, 0.032, '#030a10', 'rgba(160,210,240,.06)', 6.1);

  // 雪面反光：贴近地平线的一层冷光，避免下半张卡死黑
  const glow = ctx.createLinearGradient(0, H * 0.9, 0, H);
  glow.addColorStop(0, 'rgba(120,180,214,0)');
  glow.addColorStop(0.55, 'rgba(120,180,214,.05)');
  glow.addColorStop(1, 'rgba(90,150,190,.02)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, H * 0.9, W, H * 0.1);
}

/* ------------------------------ 势力色 ------------------------------ */

/**
 * 势力字：星盘中央的白字（1~4 字自动排印，字号保证落在内盘里）。
 * 颜色统一为白 —— 势力靠「盘面颜色」区分，字保持同一套工艺：
 * 白漆字 + 黑色投影，落在各自的彩色漆盘上。
 */
function paintFaction(ctx: Ctx, W: number, H: number, text: string, disk: [number, number, number]) {
  const chars = [...text.trim()].slice(0, MAX_FACTION_CHARS);
  if (!chars.length) return;
  const n = chars.length;
  const size = n === 1 ? W * 0.30 : n === 2 ? W * 0.205 : n === 3 ? W * 0.148 : W * 0.100;
  const gap = size * 0.06;
  const totalW = size * n + gap * (n - 1);
  const x0 = W * 0.5 - totalW / 2 + size / 2;
  const cy = H * 0.525;
  const ty = cy + size * 0.014;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${size}px "Noto Serif SC", "Songti SC", serif`;

  // 0) 白字落在彩色漆盘上：字腔由盘面自己封住（盘不透明），
  //    所以这里不需要任何填腔手段，也不描边 —— 大字描边会在字腔里画出多余的框。
  //    厚度全靠投影：先一层大范围柔影，再压一层近距硬影。
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,.58)';
  ctx.shadowBlur = W * 0.024;
  ctx.shadowOffsetY = W * 0.004;
  ctx.fillStyle = '#ffffff';
  chars.forEach((ch, i) => ctx.fillText(ch, x0 + i * (size + gap), ty));
  // 近距硬影：边缘压实，白字才不至于像浮在盘上的贴纸
  ctx.shadowColor = 'rgba(0,0,0,.46)';
  ctx.shadowBlur = W * 0.006;
  ctx.shadowOffsetY = W * 0.002;
  chars.forEach((ch, i) => ctx.fillText(ch, x0 + i * (size + gap), ty));

  // 1) 白面：顶亮、下沿带一点点暖灰，避免整块纯平涂
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const grad = ctx.createLinearGradient(0, ty - size * 0.5, 0, ty + size * 0.5);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.62, '#f8f5ef');
  grad.addColorStop(1, '#e2dbd0');
  ctx.fillStyle = grad;
  chars.forEach((ch, i) => ctx.fillText(ch, x0 + i * (size + gap), ty));
  ctx.restore();
}

/**
 * 星盘徽记：同心环 + 刻度；内盘是势力字所在的盘口，盘色随势力走。
 * 盘色由 `factionDisk` 覆盖（样式里可逐势力改），缺省取势力代表色。
 */
function paintEmblem(
  ctx: Ctx, W: number, H: number, faction?: string | null, disk?: string | null,
) {
  // 盘面只为承载势力字而存在：没有字的通用卡背保持通透的星空
  const hasFaction = Boolean(faction && faction.trim());
  // 势力代表色都很亮（吴的青绿、群的银白），直接当盘底白字会糊在上面，
  // 统一压到亮度 0.20 附近 —— 仍是「魏蓝 / 蜀橙 / 吴青」，但成了漆盘
  const diskRgb = deepenForWhite(diskRgbOf(faction, disk));
  const [tr, tg, tb] = hasFaction ? [255, 255, 255] : [222, 194, 136];
  const cx = W * 0.5;
  const cy = H * 0.525;
  const rOuter = W * 0.30;
  // 内盘就是势力字那一圈；盘面直接铺满到环上，不留缝
  const rInner = rOuter * 0.755;

  ctx.save();

  // 内环里的盘面：一块不透明的势力色漆盘。星轨与天极的光都不再透进盘内，
  // 字腔里看到的就是漆底，白字才立得住。
  // 光从左上来，中心偏亮、盘沿转深，读成一块上过釉的漆面而不是一块色纸。
  const diskR = rInner;
  if (hasFaction) {
    const disk = ctx.createRadialGradient(
      cx - diskR * 0.22, cy - diskR * 0.28, diskR * 0.05,
      cx, cy, diskR,
    );
    disk.addColorStop(0, rgbCss(mixRgb(diskRgb, [255, 255, 255], 0.18)));
    disk.addColorStop(0.55, rgbCss(diskRgb));
    disk.addColorStop(1, rgbCss(mixRgb(diskRgb, [0, 0, 0], 0.34)));
    ctx.fillStyle = disk;
    ctx.beginPath();
    ctx.arc(cx, cy, diskR, 0, Math.PI * 2);
    ctx.fill();

    // 釉面上沿的一道窄反光：盘顶受光最强，往下很快淡掉。
    // 只铺上半圆，读成「弧度」而不是「一块更亮的面」。
    const sheen = ctx.createLinearGradient(0, cy - diskR, 0, cy - diskR * 0.42);
    sheen.addColorStop(0, 'rgba(255,255,255,.13)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, diskR, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = sheen;
    ctx.fillRect(cx - diskR, cy - diskR, diskR * 2, diskR);
    ctx.restore();

    // 盘沿：压一圈盘色深影，读成釉面边缘的收口；不掺白字色，免得出现一周亮边
    const rimInk = mixRgb(diskRgb, [0, 0, 0], 0.74);
    const rim = ctx.createRadialGradient(cx, cy, diskR * 0.72, cx, cy, diskR);
    rim.addColorStop(0, rgbCss(rimInk, 0));
    rim.addColorStop(0.86, rgbCss(rimInk, 0.18));
    rim.addColorStop(1, rgbCss(rimInk, 0.46));
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(cx, cy, diskR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineWidth = Math.max(1, W * 0.0015);
  ctx.strokeStyle = 'rgba(222,194,136,.20)';
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(222,194,136,.10)';
  ctx.lineWidth = Math.max(0.8, W * 0.001);
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter * 0.955, 0, Math.PI * 2);
  ctx.stroke();

  // 内盘：势力字就刻在这一圈里，是整张卡背的视觉中心，所以这一圈是纯白实环、比别的线粗。
  // 没有势力字的通用卡背则收回淡环 —— 中心空着时，环太重会显得像缺了东西。
  ctx.strokeStyle = `rgba(${tr},${tg},${tb},${hasFaction ? .95 : .20})`;
  ctx.lineWidth = hasFaction ? Math.max(3, W * 0.0046) : Math.max(1.2, W * 0.0019);
  // 一点白色微光：缩略到 300px 时，环上有一层薄光才不至于缩成一根发丝
  if (hasFaction) {
    ctx.shadowColor = 'rgba(255,255,255,.5)';
    ctx.shadowBlur = Math.max(2, W * 0.005);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // 环外贴一道极淡的白：读成盘口的壁厚，而不是一圈孤线（通用卡背不画）
  if (hasFaction) {
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = Math.max(1, W * 0.0011);
    ctx.beginPath();
    ctx.arc(cx, cy, rInner * 1.022, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 刻度：每 6° 一格，逢 30° 加长
  ctx.lineCap = 'butt';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const long = i % 5 === 0;
    const r1 = rOuter * (long ? 0.9 : 0.925);
    const r2 = rOuter * 0.955;
    ctx.strokeStyle = `rgba(222,194,136,${long ? 0.24 : 0.12})`;
    ctx.lineWidth = Math.max(0.9, W * (long ? 0.0016 : 0.0011));
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.stroke();
  }

  // 四向小菱形，像星盘上的定位点
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const x = cx + Math.cos(a) * rOuter * 0.845;
    const y = cy + Math.sin(a) * rOuter * 0.845;
    const s = W * 0.006;
    ctx.fillStyle = 'rgba(232,204,148,.28)';
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s, y);
    ctx.closePath();
    ctx.fill();
  }

  // 中心星芒：不做文字水印 —— 小尺寸下字会糊成一块脏斑
  ctx.strokeStyle = 'rgba(232,204,148,.30)';
  ctx.lineWidth = Math.max(0.9, W * 0.0012);
  const core = W * 0.018;
  ctx.beginPath();
  ctx.moveTo(cx - core, cy);
  ctx.lineTo(cx + core, cy);
  ctx.moveTo(cx, cy - core);
  ctx.lineTo(cx, cy + core);
  ctx.stroke();
  ctx.beginPath();
  const diag = core * 0.55;
  ctx.moveTo(cx - diag, cy - diag);
  ctx.lineTo(cx + diag, cy + diag);
  ctx.moveTo(cx + diag, cy - diag);
  ctx.lineTo(cx - diag, cy + diag);
  ctx.stroke();
  ctx.fillStyle = 'rgba(240,220,170,.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, W * 0.0035, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintBorder(ctx: Ctx, W: number, H: number) {
  const r = W * CARD_CORNER_RATIO;
  ctx.save();
  roundRectPath(ctx, W * 0.014, W * 0.014, W * 0.972, H - W * 0.028, r * 0.92);
  ctx.strokeStyle = 'rgba(224,196,138,.30)';
  ctx.lineWidth = Math.max(1.2, W * 0.0028);
  ctx.stroke();

  roundRectPath(ctx, W * 0.034, W * 0.034, W * 0.932, H - W * 0.068, r * 0.8);
  ctx.strokeStyle = 'rgba(224,196,138,.12)';
  ctx.lineWidth = Math.max(0.8, W * 0.001);
  ctx.stroke();
  ctx.restore();
}

function paintVignette(ctx: Ctx, W: number, H: number) {
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.46, H * 0.22, W * 0.5, H * 0.5, H * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.72, 'rgba(0,0,0,.16)');
  vig.addColorStop(1, 'rgba(0,2,6,.5)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function paintGrain(ctx: Ctx, W: number, H: number) {
  const rand = rng(0x1b7e55);
  for (let i = 0; i < 340; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(226,238,255,${rand() * 0.045})`
      : `rgba(0,0,0,${rand() * 0.06})`;
    ctx.fillRect(x, y, 1 + rand() * 1.4, 1 + rand() * 1.4);
  }
}

/* ------------------------------ 预设注册表 ------------------------------ */

interface BackPresetDef {
  id: BackPresetId;
  draw: (
    ctx: Ctx, W: number, H: number, phase: number,
    faction?: string | null, disk?: string | null,
  ) => void;
}

const PRESETS: Partial<Record<BackPresetId, BackPresetDef>> = {
  'polar-star-trails': {
    id: 'polar-star-trails',
    draw(ctx, W, H, phase, faction, disk) {
      const sky = cachedLayer(`polar:sky:${W}x${H}`, W, H, (c) => paintSky(c, W, H));
      // 势力字并进前景层：星轨每帧都在转，字却是静的，分两层后每帧只多一次贴图。
      // 缓存 key 必须带上「实际盘色」—— 改了盘色而只改高度/势力名，会拿到上一版的旧层。
      const tint = faction && faction.trim()
        ? (isHexColor(disk) ? disk : resolveFactionDisk(faction, null))
        : '';
      const land = cachedLayer(
        `polar:land:${W}x${H}:${faction ?? ''}:${tint}`,
        W, H,
        (c) => paintLand(c, W, H, faction, disk),
      );

      ctx.save();
      roundRectPath(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
      ctx.clip();
      if (sky) ctx.drawImage(sky, 0, 0);
      else paintSky(ctx, W, H);
      paintTrails(ctx, W, H, phase);
      // 前景盖在星轨上：雪原与徽记都不该被星轨穿过去
      if (land) ctx.drawImage(land, 0, 0);
      else paintLand(ctx, W, H, faction, disk);
      ctx.restore();
    },
  },
};

/**
 * 画一张预设在卡背上。返回 false 表示没有这个预设（调用方据此回退）。
 * phase 单位为秒；静态渲染传 0。faction 为空表示通用卡背（不刻字）。
 */
export function drawBackPreset(
  ctx: Ctx, W: number, H: number, preset: BackPresetId, phase = 0,
  faction?: string | null, disk?: string | null,
): boolean {
  const def = PRESETS[preset];
  if (!def) return false;
  ctx.clearRect(0, 0, W, H);
  def.draw(ctx, W, H, phase, faction, disk);
  return true;
}

/** 预设缩略图：页面上给每个预设画一张静态小图 */
export function paintBackPresetThumb(ctx: Ctx, W: number, H: number, preset: BackPresetId, phase = 0.6) {
  drawBackPreset(ctx, W, H, preset, phase);
}
