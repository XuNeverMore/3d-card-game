/**
 * 卡面绘制（新样式）：**主体是一整张图**，边框作为独立的一层**盖在上面**，
 * 姓名做成一枚竖排朱砂印章，压在右上角内边框内；卡面不放任何图标与副标题，
 * 双击卡片才会运镜放大到屏幕左侧看详情。
 *
 * 这样卡片本身只剩两件事：一张图、一枚名字印。
 * 信息密度降下来，画面才像一张牌而不是一张表格。
 *
 * 本模块只负责"往 ctx 上画"，不碰 DOM 也不碰 Node 专有 API，
 * 所以浏览器（src/three/cardTexture.ts）与服务端（lib/card-render.mjs）共用同一份代码。
 */

export interface CardLike {
  id: string;
  name: string;
  kind: string;
  subtitle?: string;
  era?: string;
  summary?: string;
  details?: string;
  tags?: string[];
  caption?: string;
  color?: string;
  portrait?: string;
  stats?: { label: string; value: string }[];
  frontInk?: InkArtConfig;
  backInk?: InkArtConfig;
}

/** 卡面装饰：正面框（透明开窗图）、右下角装饰物。与 core/schema 的 CardStyle 字段对应 */
export interface CardStyleArt {
  /** 正面框图片（透明开窗，叠在立绘上）；有则不画程序化边框 */
  frame?: unknown | null;
  /** 右下角装饰物图片（透明 PNG，贴右下角） */
  decoration?: unknown | null;
  /** 装饰物宽度占卡宽比例 0.15~0.8 */
  decorationScale?: number;
  /** 装饰物是否显示；关闭时不画装饰物 */
  decorationVisible?: boolean;
  /** 水平偏移：右缘距卡右缘的比例（0=贴右缘） */
  decorationOffsetX?: number;
  /** 垂直偏移：底缘距卡底缘的比例（0=贴底缘） */
  decorationOffsetY?: number;
  /** 姓名印章右缘距内金线右边的留白（卡宽比例） */
  nameSealInsetX?: number;
  /** 姓名印章上缘距内金线上边的留白（卡宽比例） */
  nameSealInsetY?: number;
  /** 印文到印章左右边框的内边距（卡宽比例） */
  nameSealPadX?: number;
  /** 印文到印章上下边框的内边距（卡宽比例） */
  nameSealPadY?: number;
  /** 印文样式：复用文字编辑器「文本」页的属性（无动画） */
  nameSealText?: import('../core/schema').NameSealText;
}

export interface CardArtOptions {
  /** 卡面宽度（像素）。高度按 2:3 推导 */
  width?: number;
  palette?: string;
  /** 传入图片时用它当主视觉；否则用程序化水墨 */
  image?: unknown | null;
  /** 图片装饰样式（正面框 + 右下角装饰物） */
  style?: CardStyleArt;
  /** 程序插画配置；没有 portrait 时用它当主视觉 */
  ink?: InkArtConfig | null;
  /** 动态水墨相位（秒） */
  phase?: number;
}

// 比例与尺寸的全局定义在 core/cardMetrics.ts，这里 re-export 供既有调用方使用
import { CARD_ASPECT, CARD_TEX_W, CARD_TEX_H, CARD_CORNER_RATIO, CARD_INNER_TOP, CARD_INNER_RIGHT, cardSize as computeCardSize } from '../core/cardMetrics';
import {
  DEFAULT_NAME_SEAL_INSET,
  DEFAULT_NAME_SEAL_PAD_X, DEFAULT_NAME_SEAL_PAD_Y, MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD,
  normalizeNameSealText,
  type BackPresetId,
  type InkArtConfig,
} from '../core/schema';
import { parseColor } from '../lib/color/convert';
import { drawInkArt, DEFAULT_INK, INK_SERIES } from './inkArt';
import { paintBackEmblem } from './backArt';

export const CARD_RATIO = CARD_ASPECT;
/** 纹理尺寸（卡面贴图） */
export const TEX_W = CARD_TEX_W;
export const TEX_H = CARD_TEX_H;

/** 卡面尺寸：宽固定，高按全局比例 */
export function cardSize(width = CARD_TEX_W) {
  return computeCardSize(width);
}

const KIND_TINT: Record<string, [string, string]> = {
  person: ['#7c5138', '#22150e'],
  event: ['#9c3f2c', '#25110c'],
  place: ['#3f6152', '#101d18'],
  faction: ['#39485d', '#0f151d'],
  artifact: ['#7d6c3c', '#221c10'],
  concept: ['#5f506f', '#181322'],
};

const PALETTE_TINT: Record<string, [string, string]> = {
  ink: ['#2a2a2f', '#0e0e12'],
  ember: ['#4e2718', '#180b07'],
  jade: ['#1e3b33', '#081512'],
  gold: ['#43351a', '#150f06'],
  slate: ['#27303c', '#0b0e13'],
  violet: ['#302840', '#100c17'],
};

/* --------------------------------- 工具 --------------------------------- */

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

export function shade(hex: string, amt: number) {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(n || '888888', 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const mix = (c: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

export function roundRect(ctx: any, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * 反向圆角矩形（逆时针）。
 * 与 roundRect() 一起构成「环」的两条子路径：外圈顺时针 + 内圈逆时针，
 * 用默认的 nonzero 填充规则就能镂空出边框带。
 *
 * 不要依赖 fill('evenodd')：@napi-rs/canvas 对 arcTo 组成的子路径不按这个规则挖洞，
 * 结果会把整张卡糊成一块（踩过一次）。
 */
export function roundRectReverse(ctx: any, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x, y, x, y + h, rr);
  ctx.arcTo(x, y + h, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x + w, y, rr);
  ctx.arcTo(x + w, y, x, y, rr);
  ctx.closePath();
}

/** 中文按字断行 */
export function wrapLines(ctx: any, text: string, maxW: number, maxLines = 99): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      out.push(line);
      line = '';
      continue;
    }
    if (ctx.measureText(line + ch).width > maxW && line) {
      out.push(line);
      line = ch;
      if (out.length >= maxLines) return out;
    } else {
      line += ch;
    }
  }
  if (line && out.length < maxLines) out.push(line);
  return out;
}

/* --------------------------- 贴片元素的几何 --------------------------- */

const clampNum = (v: number | undefined, lo: number, hi: number, fallback: number) =>
  Math.min(hi, Math.max(lo, v ?? fallback));

/**
 * 姓名印章的几何（贴图坐标系）。
 *
 * drawCard 与「卡面样式」页的拖拽编辑共用这一份计算 —— 页面上画出的
 * 可拖拽框、以及拖动后写回的 insetX/insetY，都与实际渲染位置严格对齐。
 */
export function nameSealLayout(
  W: number,
  H: number,
  style: CardStyleArt | undefined,
  name: string,
  hasFrameImage: boolean,
) {
  const padX = W * clampNum(style?.nameSealPadX, MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD, DEFAULT_NAME_SEAL_PAD_X);
  const padY = W * clampNum(style?.nameSealPadY, MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD, DEFAULT_NAME_SEAL_PAD_Y);
  // 印文样式独立于内边距：padX/padY 只加留白，字号与字距只由 text 决定
  const text = normalizeNameSealText(style?.nameSealText);
  const unit = W / 100; // 卡面短边即卡宽
  const font = Math.max(4, unit * text.size);
  const spacing = unit * text.letterSpacing;
  const chars = [...name];
  const count = Math.max(1, chars.length);
  const vertical = text.direction === 'vertical';
  // 竖排按一列逐字下移，横排按一行逐字右移；卡名没有换行
  const blockW = vertical ? font : Math.max(1, count * font + spacing * (count - 1));
  const blockH = vertical ? Math.max(1, count * font + spacing * (count - 1)) : font * 1.25;
  // 基础框维持旧版默认观感；文字本身变大才撑开，内边距只负责加白边
  const w = Math.max(W * 0.1, blockW + padX * 2);
  const h = Math.max(W * 0.16, blockH + padY * 2);
  // 按内金线定位：留白由样式控制，两值相等时右上留白一致（默认值即相等）
  // 程序化边框的内金线是四边等距的 W*0.028，与素材不同，分开处理
  const innerTop = hasFrameImage ? W * CARD_INNER_TOP : Math.max(6, W * 0.028);
  const innerRight = hasFrameImage ? W * CARD_INNER_RIGHT : Math.max(6, W * 0.028);
  // 印章可以在卡面内容区里任意摆放，留白只按「整枚印章不越出卡面」夹取，
  // 不再受右上角那点范围限制（insetX/insetY 均以卡宽为单位，Y 轴因此可超过 1）
  const maxInsetX = Math.max(0, (W - innerRight - w) / W);
  const maxInsetY = Math.max(0, (H - innerTop - h) / W);
  const insetX = clampNum(style?.nameSealInsetX, 0, maxInsetX, DEFAULT_NAME_SEAL_INSET);
  const insetY = clampNum(style?.nameSealInsetY, 0, maxInsetY, DEFAULT_NAME_SEAL_INSET);
  // 再按像素边界夹一次，避免浮点误差把印章推出卡面（会显示成 -0.0% 这种怪值）
  const x = Math.min(Math.max(0, W - innerRight - W * insetX - w), W - w);
  const y = Math.min(Math.max(0, innerTop + W * insetY), H - h);
  return {
    x,
    y,
    w, h, font, padX, padY, insetX, insetY, innerTop, innerRight, maxInsetX, maxInsetY,
    text, spacing, blockW, blockH,
  };
}

/**
 * 右下角装饰物的几何（贴图坐标系）。
 * @param aspect 装饰物图片的高宽比（h / w）
 */
export function decorationLayout(W: number, H: number, style: CardStyleArt | undefined, aspect: number) {
  const scale = Math.min(0.8, Math.max(0.15, style?.decorationScale ?? 0.42));
  const w = W * scale;
  const h = w * aspect;
  // 偏移以“右缘/底缘距卡边的比例”表示：0 贴边，越大越往左/往上；夹住避免整块被裁掉
  const offsetX = Math.max(0, Math.min(1, style?.decorationOffsetX ?? 0));
  const offsetY = Math.max(0, Math.min(1, style?.decorationOffsetY ?? 0));
  const x = Math.max(0, Math.min(Math.max(0, W - w), W - w - W * offsetX));
  const y = Math.max(0, Math.min(Math.max(0, H - h), H - h - H * offsetY));
  return { x, y, w, h, scale, offsetX, offsetY };
}

/* ------------------------------- 主绘制 ------------------------------- */

/**
 * 画一张卡（正面）：底图 → 压暗 → 边框（盖在上面）→ 名字 → 说明图标
 * 注意绘制顺序：边框是**最后**盖上去的一层，这也是"边框盖在图片上"的字面实现。
 */
export function drawCard(
  ctx: any,
  card: CardLike,
  opts: CardArtOptions = {},
  fonts?: { serif: string; sans: string },
  /** 预加载好的主视觉图片（Node 端传入 @napi-rs/canvas 的 Image） */
  image?: unknown,
) {
  const { w: W, h: H } = cardSize(opts.width ?? 1024);
  const serif = fonts?.serif ?? '"Noto Serif SC", "Songti SC", serif';
  const sans = fonts?.sans ?? '"Noto Sans SC", "PingFang SC", sans-serif';
  const rand = rng(hash(card.id + card.name));
  const palette = opts.palette ?? 'ink';
  const [kindA, kindB] = card.color ? [card.color, shade(card.color, -0.62)] : KIND_TINT[card.kind] ?? KIND_TINT.person;
  const [palA, palB] = PALETTE_TINT[palette] ?? PALETTE_TINT.ink;

  ctx.clearRect(0, 0, W, H);

  // 透明区之外先铺底，避免 PNG 边缘出现黑洞
  ctx.fillStyle = '#0a0908';
  roundRect(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
  ctx.fill();

  /* ---------------- 1. 主体：整张图 ---------------- */

  const artX = 0;
  const artY = 0;
  const artW = W;
  const artH = H;

  ctx.save();
  roundRect(ctx, artX, artY, artW, artH, W * CARD_CORNER_RATIO);
  ctx.clip();

  const bg = ctx.createLinearGradient(0, 0, artW * 0.7, artH);
  bg.addColorStop(0, palA);
  bg.addColorStop(0.5, kindB);
  bg.addColorStop(1, palB);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, artW, artH);

  const img = (image ?? opts.image) as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number; videoWidth?: number; videoHeight?: number } | null | undefined;
  const iw = Number(img?.videoWidth ?? img?.naturalWidth ?? img?.width ?? 0);
  const ih = Number(img?.videoHeight ?? img?.naturalHeight ?? img?.height ?? 0);
  // 显式配置的程序插画要盖过立绘 —— 用户在 /ink 里点了「应用到正面」就该看到它
  const explicitInk = opts.ink !== undefined ? opts.ink : (card.frontInk ?? null);
  if (img && iw > 0 && ih > 0 && !explicitInk) {
    // cover：图片铺满整张卡（这就是"主体是图片"）
    const scale = Math.max(artW / iw, artH / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img as never, (artW - dw) / 2, (artH - dh) / 2, dw, dh);
  } else {
    // 主视觉：显式配置 > 卡片自带 > 默认水墨（保持与旧版程序化水墨同一张脸）
    const inkCfg: InkArtConfig = explicitInk ?? {
      ...DEFAULT_INK,
      palette: (opts.palette ?? 'ink') as InkArtConfig['palette'],
      customColor: card.color ?? kindA,
    };
    drawInkArt(ctx, inkCfg, {
      w: artW, h: artH,
      phase: opts.phase ?? 0,
      seed: hash(card.id + card.name),
      glyph: card.name.length <= 2 ? card.name : card.name.slice(0, 1),
      seal: '史',
      frame: 'card',
    });
    if (typeof process !== 'undefined' && process.env?.CARD_DEBUG) {
      const d = ctx.getImageData(artW / 2, artH * 0.3, 1, 1).data;
      console.log('[dbg] after ink', Array.from(d));
    }
  }

  // 底部压暗：姓名已挪到右上角印章，底部不再需要给名牌留暗底。
  // 这里只保留一层很轻的收暗，让画面下沿不至于发飘，同时把主视觉还给图片。
  const bottomShade = ctx.createLinearGradient(0, artH * 0.82, 0, artH);
  bottomShade.addColorStop(0, 'rgba(8,6,4,0)');
  bottomShade.addColorStop(1, 'rgba(8,6,4,.28)');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, artH * 0.82, artW, artH * 0.18);

  // 暗角：只压四边，中间留亮 —— 主视觉得先看得见，才谈得上"主体是图片"
  const vig = ctx.createRadialGradient(artW / 2, artH * 0.42, artH * 0.3, artW / 2, artH * 0.5, artH * 0.86);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.75, 'rgba(0,0,0,.14)');
  vig.addColorStop(1, 'rgba(0,0,0,.46)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, artW, artH);
  ctx.restore();

  /* ---------------- 2. 边框：盖在图片上的一层 ---------------- */

  const style = opts.style;
  const frameImg = (style?.frame ?? null) as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | null;
  const frameW = Number(frameImg?.naturalWidth ?? frameImg?.width ?? 0);
  const frameH = Number(frameImg?.naturalHeight ?? frameImg?.height ?? 0);
  const hasFrameImage = !!frameImg && frameW > 0 && frameH > 0;
  if (hasFrameImage) {
    // 图片边框：透明开窗 PNG 直接铺满卡面（素材按 2:3 生成，与卡面同比例）
    ctx.drawImage(frameImg as never, 0, 0, W, H);
  } else {
    drawFrame(ctx, W, H, kindA, rand);
  }

  /* ---------------- 3. 姓名印章（右上角内边框内，竖排） ---------------- */

  // 姓名不再放底部名牌：改成右上角内边框内的一枚朱砂竖印。
  // 只保留姓名，副标题不画；卡面下半部完整留给画面。
  const seal = nameSealLayout(W, H, style, card.name, hasFrameImage);
  const sealChars = [...card.name];

  ctx.save();
  roundRect(ctx, seal.x, seal.y, seal.w, seal.h, W * 0.008);
  const sealBg = ctx.createLinearGradient(seal.x, seal.y, seal.x, seal.y + seal.h);
  sealBg.addColorStop(0, 'rgba(84,18,14,.88)');
  sealBg.addColorStop(1, 'rgba(48,10,8,.9)');
  ctx.fillStyle = sealBg;
  ctx.fill();

  // 双线朱砂框：外粗内细，像真正盖上去的印
  ctx.strokeStyle = 'rgba(206,74,54,.95)';
  ctx.lineWidth = Math.max(2, W * 0.0055);
  ctx.stroke();
  const innerGap = W * 0.009;
  roundRect(ctx, seal.x + innerGap, seal.y + innerGap, seal.w - innerGap * 2, seal.h - innerGap * 2, W * 0.004);
  ctx.strokeStyle = 'rgba(234,198,150,.55)';
  ctx.lineWidth = Math.max(1, W * 0.002);
  ctx.stroke();

  // 印文：全部属性来自文字编辑器「文本」页，按卡面短边百分比换算；
  // 描边 / 阴影 / 底色与文字编辑器同语义，但这里不带任何动画。
  const t = seal.text;
  const unit = W / 100;
  const fallback = t.fontId === 'noto-serif-sc' ? serif : sans;
  const italic = t.fontVariant === 'italic' ? 'italic ' : '';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${italic}${t.weight} ${seal.font.toFixed(2)}px "${t.fontFamily}", ${fallback}`;

  // 文字块在印章内的落点：竖排 align 表示上/中/下，横排表示左/中/右
  const innerW = Math.max(0, seal.w - seal.padX * 2);
  const innerH = Math.max(0, seal.h - seal.padY * 2);
  const vertical = t.direction === 'vertical';
  const freeX = innerW - seal.blockW;
  const freeY = innerH - seal.blockH;
  const alignOffset = (free: number) => t.align === 'left' ? 0 : t.align === 'right' ? free : free / 2;
  const textX = vertical
    ? seal.x + (seal.w - seal.blockW) / 2
    : seal.x + seal.padX + alignOffset(freeX);
  const textY = vertical
    ? seal.y + seal.padY + alignOffset(freeY)
    : seal.y + (seal.h - seal.blockH) / 2;

  if (t.textBg) {
    const bgPadX = unit * t.textBgPadding;
    const bgPadY = bgPadX * 0.6;
    ctx.fillStyle = t.textBgColor;
    roundRect(ctx, textX - bgPadX, textY - bgPadY,
      seal.blockW + bgPadX * 2, seal.blockH + bgPadY * 2, unit * t.textBgRadius);
    ctx.fill();
  }
  if (t.shadow) {
    const c = parseColor(t.shadowColor);
    const alpha = Math.max(0, Math.min(100, t.shadowOpacity)) / 100;
    ctx.shadowColor = `rgba(${c.r}, ${c.g}, ${c.b}, ${(c.a * alpha).toFixed(2)})`;
    ctx.shadowOffsetX = unit * t.shadowX;
    ctx.shadowOffsetY = unit * t.shadowY;
    ctx.shadowBlur = unit * t.shadowBlur;
  }
  ctx.fillStyle = t.color;
  const hasStroke = t.stroke;
  if (hasStroke) {
    ctx.strokeStyle = t.strokeColor;
    ctx.lineWidth = Math.max(0.1, unit * t.strokeWidth);
    ctx.lineJoin = 'round';
  }
  const step = seal.font + seal.spacing;
  const shadowColor = ctx.shadowColor;
  sealChars.forEach((ch, i) => {
    const x = vertical ? textX + seal.font / 2 : textX + seal.font / 2 + i * step;
    const y = vertical ? textY + seal.font / 2 + i * step : textY + seal.blockH / 2;
    if (hasStroke) {
      ctx.shadowColor = 'transparent';
      ctx.strokeText(ch, x, y);
      ctx.shadowColor = shadowColor;
    }
    ctx.fillText(ch, x, y);
  });
  ctx.restore();

  /* ---------------- 4. 右下角装饰物 ---------------- */

  // 装饰物：透明 PNG，按 scale 定宽；默认贴右下角，可按 offsetX/offsetY 往左/往上挪
  const decoImg = (style?.decoration ?? null) as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | null;
  const decoW = Number(decoImg?.naturalWidth ?? decoImg?.width ?? 0);
  const decoH = Number(decoImg?.naturalHeight ?? decoImg?.height ?? 0);
  const decoVisible = style?.decorationVisible !== false && !!decoImg && decoW > 0 && decoH > 0;
  if (decoVisible) {
    const deco = decorationLayout(W, H, style, decoH / decoW);
    ctx.drawImage(decoImg as never, deco.x, deco.y, deco.w, deco.h);
  }

  // 高光
  const gloss = ctx.createLinearGradient(0, 0, W * 0.65, H * 0.45);
  gloss.addColorStop(0, 'rgba(255,255,255,.09)');
  gloss.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.save();
  roundRect(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
  ctx.clip();
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** 边框：石质 + 金线 + 四角花饰，画在最上层 */
function drawFrame(ctx: any, W: number, H: number, kindA: string, rand: () => number) {
  const bw = Math.max(6, W * 0.028); // 边框厚度
  const r = W * CARD_CORNER_RATIO;

  ctx.save();
  roundRect(ctx, 0, 0, W, H, r);
  ctx.clip();

  // 四条边：从外侧的深色到内侧的金属
  const edge = ctx.createLinearGradient(0, 0, W, H);
  edge.addColorStop(0, shade(kindA, -0.62));
  edge.addColorStop(0.28, '#241d15');
  edge.addColorStop(0.55, shade(kindA, 0.1));
  edge.addColorStop(0.8, '#1d1710');
  edge.addColorStop(1, shade(kindA, -0.5));

  // 外圈实心带：外轮廓顺时针 + 内轮廓逆时针 → 中间自然镂空
  ctx.beginPath();
  roundRect(ctx, 0, 0, W, H, r);
  roundRectReverse(ctx, bw, bw, W - bw * 2, H - bw * 2, r * 0.8);
  ctx.fillStyle = edge;
  ctx.fill();

  // 金属颗粒
  for (let i = 0; i < 900; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const inside = x < bw || y < bw || x > W - bw || y > H - bw;
    if (!inside) continue;
    ctx.fillStyle = `rgba(${210 + rand() * 45},${188 + rand() * 40},${146 + rand() * 35},${rand() * 0.07})`;
    ctx.fillRect(x, y, W * 0.002, W * 0.002);
  }

  ctx.restore();

  // 金色描边：外沿 + 内沿
  roundRect(ctx, W * 0.012, W * 0.012, W * 0.976, H - W * 0.024, r * 0.9);
  ctx.strokeStyle = 'rgba(214,180,120,.42)';
  ctx.lineWidth = Math.max(1.5, W * 0.0035);
  ctx.stroke();

  roundRect(ctx, bw, bw, W - bw * 2, H - bw * 2, r * 0.8);
  ctx.strokeStyle = 'rgba(232,201,138,.65)';
  ctx.lineWidth = Math.max(2, W * 0.0045);
  ctx.stroke();

  // 内沿再压一道细线，增加"框套框"的层次
  roundRect(ctx, bw * 1.9, bw * 1.9, W - bw * 3.8, H - bw * 3.8, r * 0.7);
  ctx.strokeStyle = 'rgba(30,23,16,.55)';
  ctx.lineWidth = Math.max(1, W * 0.002);
  ctx.stroke();

  // 四角花饰
  const corner = W * 0.075;
  const arms: [number, number, number, number][] = [
    [0, 0, 1, 1],
    [W, 0, -1, 1],
    [0, H, 1, -1],
    [W, H, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of arms) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.strokeStyle = 'rgba(226,196,138,.75)';
    ctx.lineWidth = Math.max(1.5, W * 0.0032);
    ctx.beginPath();
    ctx.moveTo(corner * 0.25, corner * 0.62);
    ctx.quadraticCurveTo(corner * 0.3, corner * 0.3, corner * 0.62, corner * 0.25);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(corner * 0.5, corner * 0.5);
    ctx.lineTo(corner * 0.9, corner * 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(corner * 0.32, corner * 0.32, W * 0.008, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(226,196,138,.8)';
    ctx.fill();
    ctx.restore();
  }
}

/**
 * 没有图片时的程序化主视觉：一张「画」出来的水墨山水。
 *
 * 卡片主体必须是图片 —— 没有立绘时不能留一块空渐变，所以这里按远近三层山、
 * 雾带、水面、宣纸颗粒，加上一枚很淡的大字水印，画出一张能当主视觉用的画面。
 */
export function drawInkScene(ctx: any, card: CardLike, color: string, rand: () => number, w: number, h: number, serif: string) {
  // 1. 天空：宣纸色的亮部，往地平线压暖。必须够亮 —— 卡面下半部还会再压暗一次。
  const sky = ctx.createLinearGradient(0, 0, w * 0.3, h * 0.95);
  sky.addColorStop(0, shade(color, 0.78));
  sky.addColorStop(0.3, shade(color, 0.6));
  sky.addColorStop(0.6, shade(color, 0.36));
  sky.addColorStop(1, shade(color, 0.1));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 2. 一轮淡日 + 光晕
  const sunX = w * (0.18 + rand() * 0.12);
  const sunY = h * (0.17 + rand() * 0.06);
  const sunR = w * 0.1;
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.6, sunX, sunY, sunR * 4);
  halo.addColorStop(0, 'rgba(255,251,240,.5)');
  halo.addColorStop(1, 'rgba(255,251,240,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,252,244,.8)';
  ctx.fill();

  // 3. 云气（比天空更亮的横向雾团，给画面空气感）
  for (let i = 0; i < 6; i++) {
    const cx = rand() * w;
    const cy = h * (0.1 + rand() * 0.42);
    const r = w * (0.24 + rand() * 0.32);
    const g2 = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g2.addColorStop(0, `rgba(255,252,246,${0.18 + rand() * 0.14})`);
    g2.addColorStop(1, 'rgba(255,252,246,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // 4. 三重山：越近越暗、越高；山脊用二次曲线画，避免一堆三角形
  const ridge = (baseY: number, amp: number, alpha: number, dark: number, seed: number) => {
    const pts: [number, number][] = [];
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const x = (-0.08 + (i / steps) * 1.16) * w;
      const noise =
        Math.sin(i * 1.7 + seed) * 0.34 +
        Math.sin(i * 0.53 + seed * 2.3) * 0.5 +
        (rand() - 0.5) * 0.28;
      const y = baseY - (0.45 + noise) * amp;
      pts.push([x, y]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], h);
    ctx.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [px, py] = pts[i - 1];
      const [cx0, cy0] = pts[i];
      const mx = (px + cx0) / 2;
      const my = (py + cy0) / 2;
      ctx.quadraticCurveTo(px, py, mx, my);
      if (i === pts.length - 1) ctx.quadraticCurveTo(cx0, cy0, cx0, cy0);
    }
    ctx.lineTo(w * 1.08, h);
    ctx.closePath();
    const g3 = ctx.createLinearGradient(0, baseY - amp, 0, h);
    g3.addColorStop(0, shade(color, dark + 0.12));
    g3.addColorStop(0.42, shade(color, dark - 0.14));
    g3.addColorStop(1, shade(color, dark - 0.38));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g3;
    ctx.fill();
    ctx.globalAlpha = 1;
    return pts;
  };

  // 远山
  ridge(h * 0.5, h * 0.16, 0.55, -0.24, 1.1);
  // 层间雾
  const mist1 = ctx.createLinearGradient(0, h * 0.46, 0, h * 0.66);
  mist1.addColorStop(0, 'rgba(248,244,236,0)');
  mist1.addColorStop(0.55, 'rgba(248,244,236,.34)');
  mist1.addColorStop(1, 'rgba(248,244,236,0)');
  ctx.fillStyle = mist1;
  ctx.fillRect(0, h * 0.46, w, h * 0.22);

  // 中山
  const mid = ridge(h * 0.63, h * 0.14, 0.82, -0.45, 3.4);
  // 山脊高光：一道淡金的亮线
  ctx.beginPath();
  ctx.moveTo(mid[0][0], mid[0][1]);
  for (let i = 1; i < mid.length; i++) {
    const [px, py] = mid[i - 1];
    const [cx0, cy0] = mid[i];
    ctx.quadraticCurveTo(px, py, (px + cx0) / 2, (py + cy0) / 2);
  }
  ctx.strokeStyle = 'rgba(255,250,236,.35)';
  ctx.lineWidth = Math.max(1, w * 0.0018);
  ctx.stroke();

  // 近山（更暗，几乎剪影）
  ridge(h * 0.78, h * 0.1, 0.95, -0.62, 5.8);

  // 5. 水面：下半部的横向波纹
  const water = ctx.createLinearGradient(0, h * 0.78, 0, h);
  water.addColorStop(0, 'rgba(10,8,6,0)');
  water.addColorStop(1, 'rgba(8,6,5,.62)');
  ctx.fillStyle = water;
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
  ctx.strokeStyle = 'rgba(252,246,232,.12)';
  ctx.lineWidth = Math.max(1, w * 0.0014);
  for (let i = 0; i < 26; i++) {
    const y = h * (0.8 + rand() * 0.19);
    const x0 = rand() * w * 0.7;
    const len = w * (0.1 + rand() * 0.36);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(x0 + len * 0.5, y - h * 0.004, x0 + len, y);
    ctx.stroke();
  }

  // 6. 大字水印：没有立绘的卡，靠这一笔认出是谁（只用填充，不做描边）
  const glyph = card.name.slice(0, 1);
  const cx = w * 0.5;
  const cy = h * 0.4;
  const size = Math.min(w, h) * 0.6;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(size)}px ${serif}`;
  // 用浓墨而不是白字：白字压在亮天空上会变成一块方方的色块，像残留的矩形
  ctx.globalAlpha = 0.13;
  ctx.fillStyle = shade(color, -0.78);
  ctx.fillText(glyph, cx, cy);
  ctx.restore();

  // 7. 朱砂小印：压在山脊与水面之间
  const sealSize = w * 0.078;
  const sx = cx + w * 0.2;
  const sy = h * 0.72;
  ctx.save();
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = 'rgba(176,72,50,.95)';
  ctx.lineWidth = Math.max(1.5, w * 0.003);
  roundRect(ctx, sx, sy, sealSize, sealSize, sealSize * 0.12);
  ctx.stroke();
  ctx.fillStyle = 'rgba(176,72,50,.95)';
  ctx.font = `700 ${Math.round(sealSize * 0.52)}px ${serif}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('史', sx + sealSize / 2, sy + sealSize * 0.54);
  ctx.restore();

  // 8. 宣纸颗粒
  const grain = Math.round((w * h) / 1600);
  for (let i = 0; i < grain; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(255,250,238,${rand() * 0.05})`
      : `rgba(10,8,6,${rand() * 0.05})`;
    ctx.fillRect(x, y, 1 + rand() * 1.5, 1 + rand() * 1.5);
  }
}

/* ------------------------------- 卡背 ------------------------------- */

/**
 * 画卡背。优先级：程序插画（显式应用）> 上传的卡背图 > 代码预设 > 程序化纹章。
 *
 * `backImage` 传入图片时直接铺满（素材按 2:3 生成）；`preset` 是样式里选的
 * 代码预设（见 cards/backArt.ts），phase 驱动它的动画（星轨转动）。
 */
export function drawBack(
  ctx: any,
  W = TEX_W,
  H = TEX_H,
  palette = 'ink',
  backImage?: unknown | null,
  ink?: InkArtConfig | null,
  phase = 0,
  preset?: BackPresetId | null,
  /** 该卡所属势力；传入后刻在卡背星盘中央，不传就是通用卡背 */
  faction?: string | null,
  /** 星盘盘面色（卡背自带）；不传则用该势力的代表色 */
  disk?: string | null,
) {
  const img = (backImage ?? null) as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | null;
  const iw = Number(img?.naturalWidth ?? img?.width ?? 0);
  const ih = Number(img?.naturalHeight ?? img?.height ?? 0);
  // 显式应用的水墨优先于样式卡背图（与正面「盖过立绘」的语义一致）
  if (!ink && img && iw > 0 && ih > 0) {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    roundRect(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
    ctx.clip();
    ctx.drawImage(img as never, 0, 0, W, H);
    ctx.restore();
    return;
  }
  if (!ink && preset) {
    // 代码预设现在就是程序插画系列：画法统一走 drawInkArt，势力盘单独叠在上面
    const series = INK_SERIES.find((s) => s.id === preset);
    if (series) {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      roundRect(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
      ctx.clip();
      drawInkArt(ctx, {
        series: preset,
        variant: series.variants[0]?.id ?? '',
        palette: 'ink',
        animated: false,
      }, { w: W, h: H, phase, seed: 97, frame: 'card' });
      if (faction && faction.trim()) paintBackEmblem(ctx, W, H, faction, disk);
      ctx.restore();
      return;
    }
  }
  if (ink) {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    roundRect(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
    ctx.clip();
    drawInkArt(ctx, ink, { w: W, h: H, phase, seed: 97, frame: 'card' });
    // 卡背压暗一点，避免正反面在沙盘上一样亮
    const shadeBack = ctx.createLinearGradient(0, 0, W, H);
    shadeBack.addColorStop(0, 'rgba(8,6,4,.08)');
    shadeBack.addColorStop(1, 'rgba(8,6,4,.34)');
    ctx.fillStyle = shadeBack;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }
  const [a, b] = PALETTE_TINT[palette] ?? PALETTE_TINT.ink;
  const rand = rng(97);
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, a);
  g.addColorStop(0.5, b);
  g.addColorStop(1, '#0a0908');
  roundRect(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  roundRect(ctx, 0, 0, W, H, W * CARD_CORNER_RATIO);
  ctx.clip();
  ctx.strokeStyle = 'rgba(226,196,138,.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    ctx.beginPath();
    const a1 = rand() * Math.PI * 2;
    const r1 = W * 0.1 + rand() * W * 0.45;
    ctx.arc(W / 2, H / 2, r1, a1, a1 + 0.4 + rand());
    ctx.stroke();
  }
  ctx.restore();

  drawFrame(ctx, W, H, a, rand);
}
