/**
 * 浏览器端的卡面贴图：只负责「画布 + 缓存 + 图片预加载」，
 * 真正的绘制逻辑全部在 `src/cards/cardArt.ts`（服务端出 PNG 也用它，两边一张脸）。
 *
 * 卡面比例跟着 cardArt 的 2:3 走；装饰样式（正面框/卡背/装饰物）由 card.styleId 指向的
 * CardStyle 提供，样式级统一配置装饰物大小与显隐。项目卡片若缺主视觉或样式，会按卡片 id
 * 回查牌库并以牌库为准，保证同一张卡在牌库与项目里是同一张脸、同一套文字。
 */
import type { Card, PaletteId, CardStyle } from '../core/schema';
import { DEFAULT_NAME_SEAL_INSET, DEFAULT_NAME_SEAL_PAD_X, DEFAULT_NAME_SEAL_PAD_Y } from '../core/schema';
import { CARD_RATIO, TEX_W, TEX_H, drawCard, drawBack } from '../cards/cardArt';
import { api } from '../api';

export { CARD_RATIO, TEX_W, TEX_H };

const cache = new Map<string, HTMLCanvasElement>();

/** 样式缓存：id -> style；未命中时从服务端拉取 */
const styleCache = new Map<string, CardStyle | null>();
const styleSubs = new Set<() => void>();

function cacheKey(card: Card, palette: PaletteId, styleId: string | undefined, style: CardStyle | null, width: number) {
  return JSON.stringify([
    width,
    card.id, card.name, card.kind, card.subtitle ?? '', card.era ?? '',
    card.summary ?? '', card.details ?? '', card.caption ?? '',
    card.color ?? '', card.portrait ?? '', palette,
    card.tags ?? [], card.stats ?? [], styleId ?? '',
    style?.id ?? '', style?.frontFrame ?? '', style?.back ?? '',
    style?.decoration?.asset ?? '', style?.decoration?.scale ?? 0,
    style?.decoration?.visible ?? false,
    style?.decoration?.offsetX ?? 0, style?.decoration?.offsetY ?? 0,
    style?.nameSeal?.insetX ?? DEFAULT_NAME_SEAL_INSET, style?.nameSeal?.insetY ?? DEFAULT_NAME_SEAL_INSET,
    style?.nameSeal?.padX ?? DEFAULT_NAME_SEAL_PAD_X, style?.nameSeal?.padY ?? DEFAULT_NAME_SEAL_PAD_Y,
  ]);
}

/** 同步取样式（未加载返回 null；调用方应在 onStyleChange 后重画） */
export function getStyleSync(styleId?: string): CardStyle | null {
  return styleId ? (styleCache.get(styleId) ?? null) : null;
}

/** 拉取样式并通知重画 */
export async function loadStyle(styleId: string) {
  if (styleCache.has(styleId)) return;
  try {
    const style = await api.getStyle(styleId);
    styleCache.set(styleId, style);
    for (const url of [style.frontFrame, style.back, style.decoration?.asset]) {
      if (url) loadImageAsset(url);
    }
  } catch {
    styleCache.set(styleId, null);
  }
  styleSubs.forEach((fn) => fn());
}

/** 样式变更后清缓存并刷新 */
export function refreshStyle(styleId?: string) {
  if (styleId) styleCache.delete(styleId);
  else styleCache.clear();
  styleSubs.forEach((fn) => fn());
}

export function subscribeStyles(fn: () => void) {
  styleSubs.add(fn);
  return () => { styleSubs.delete(fn); };
}

/* ------------------------------ 牌库样式索引 ------------------------------ */

/**
 * 卡片 id → 牌库 styleId。项目内的卡（内置样例、脚本生成、空白新片）未必自带 styleId，
 * 渲染时按 id 回查牌库，保证同一张卡在牌库与项目里用同一套样式。
 */
const deckStyleIndex = new Map<string, string>();
/** 卡片 id → 牌库卡片（提供主视觉与视频的兜底来源） */
const deckCardIndex = new Map<string, Card>();
const deckStyleSubs = new Set<() => void>();
let deckLoadInFlight: Promise<void> | null = null;

/** 拉取牌库并建立索引；并发调用共用一次请求，完成后通知订阅者重画 */
export function loadDeckStyles(): Promise<void> {
  if (deckLoadInFlight) return deckLoadInFlight;
  deckLoadInFlight = (async () => {
    try {
      const decks = await api.listDecks();
      deckStyleIndex.clear();
      deckCardIndex.clear();
      for (const deck of decks) {
        for (const card of deck.cards ?? []) {
          if (!card.id) continue;
          deckCardIndex.set(card.id, card);
          if (card.styleId) deckStyleIndex.set(card.id, card.styleId);
        }
      }
    } catch {
      // 牌库不可用时保留已有索引，不阻塞项目渲染
    }
    // 通知时 inFlight 仍未清空，订阅者再次调用会复用这次结果
    deckStyleSubs.forEach((fn) => fn());
    deckLoadInFlight = null;
  })();
  return deckLoadInFlight;
}

/** 卡片实际使用的样式 id：牌库为准，牌库缺项时才回退到项目自带 */
export function resolveStyleId(card: { id: string; styleId?: string }): string | undefined {
  return deckStyleIndex.get(card.id) || card.styleId;
}

/**
 * 卡片实际用于展示的数据：牌库卡是最完整的数据结构，同 id 时以牌库为准，
 * 项目卡只作为牌库缺项的兜底。这样卡牌的文字、主视觉、样式都从一处收敛。
 */
export function resolveCardArt(card: Card): Card {
  const lib = deckCardIndex.get(card.id);
  if (!lib) return card;
  const merged = { ...card } as Card;
  let changed = false;
  for (const [key, value] of Object.entries(lib)) {
    if (value === undefined) continue;
    (merged as unknown as Record<string, unknown>)[key] = value;
    if ((card as unknown as Record<string, unknown>)[key] !== value) changed = true;
  }
  return changed ? merged : card;
}

export function subscribeDeckStyles(fn: () => void) {
  deckStyleSubs.add(fn);
  return () => { deckStyleSubs.delete(fn); };
}

/**
 * 取一张卡面画布（带缓存）。
 *
 * `width` 决定分辨率：3D 卡牌平时用 1024，讲解/放大时用 2048（近看才不糊）；
 * 牌库缩略图按实际像素宽度取，避免「1024 画布缩到 160px」那种多余的采样损失。
 */
export function getCardCanvas(
  card: Card,
  opts: { palette?: PaletteId; width?: number } = {},
): HTMLCanvasElement {
  const palette = opts.palette ?? 'ink';
  const width = Math.max(256, Math.round(opts.width ?? TEX_W));
  const height = Math.round(width * TEX_H / TEX_W);
  const source = resolveCardArt(card);
  const styleId = resolveStyleId(source);
  const style = getStyleSync(styleId);
  const key = cacheKey(source, palette, styleId, style, width);
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  // 立绘/边框按目标分辨率重采样，中文与金线在高倍下依然是矢量级的清晰
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const portrait = source.portrait ? portraitCache.get(source.portrait) : undefined;
  drawCard(ctx, source, {
    palette, image: portrait ?? null, width,
    style: style ? {
      frame: style.frontFrame ? imageCache.get(style.frontFrame) : null,
      decoration: style.decoration?.visible ? imageCache.get(style.decoration.asset) : null,
      decorationScale: style.decoration?.scale,
      decorationVisible: style.decoration?.visible,
      decorationOffsetX: style.decoration?.offsetX,
      decorationOffsetY: style.decoration?.offsetY,
      nameSealInsetX: style.nameSeal?.insetX,
      nameSealInsetY: style.nameSeal?.insetY,
      nameSealPadX: style.nameSeal?.padX,
      nameSealPadY: style.nameSeal?.padY,
    } : undefined,
  });
  // 素材都加载完才缓存，避免半成品被复用
  if (!source.portrait || portrait?.complete) cache.set(key, canvas);
  if (cache.size > 96) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  return canvas;
}

export function getBackCanvas(palette: PaletteId = 'ink', styleId?: string, width = TEX_W): HTMLCanvasElement {
  const style = getStyleSync(styleId);
  const w = Math.max(256, Math.round(width));
  const h = Math.round(w * TEX_H / TEX_W);
  const key = `__back_${palette}_${style?.id ?? 'prog'}_${style?.back ?? ''}_${w}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const backImg = style?.back ? imageCache.get(style.back) : null;
    drawBack(ctx, w, h, palette, backImg);
  }
  cache.set(key, canvas);
  return canvas;
}

/* ------------------------------ 图片异步加载 ------------------------------ */

const portraitCache = new Map<string, HTMLImageElement>();
const imageCache = new Map<string, HTMLImageElement>();
const portraitSubs = new Set<() => void>();

/** 通用装饰素材预加载 */
export function loadImageAsset(url: string) {
  if (imageCache.has(url)) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => { imageCache.set(url, img); portraitSubs.forEach((fn) => fn()); };
  img.onerror = () => { /* 失败时保持程序化兜底 */ };
  img.src = url;
  imageCache.set(url, img);
}

/** 预加载一张立绘；加载完成后通知所有订阅者重画卡面 */
export function loadPortrait(url: string) {
  if (portraitCache.has(url)) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  const done = () => {
    portraitCache.set(url, img);
    portraitSubs.forEach((fn) => fn());
  };
  img.onload = done;
  img.onerror = done;
  img.src = url;
  portraitCache.set(url, img);
}

export function subscribePortraits(fn: () => void) {
  portraitSubs.add(fn);
  return () => { portraitSubs.delete(fn); };
}
