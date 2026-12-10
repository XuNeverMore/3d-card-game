/**
 * 浏览器端的卡面贴图：只负责「画布 + 缓存 + 图片预加载」，
 * 真正的绘制逻辑全部在 `src/cards/cardArt.ts`（服务端出 PNG 也用它，两边一张脸）。
 *
 * 卡面比例跟着 cardArt 的 2:3 走；装饰样式（正面框/卡背/装饰物）由 card.styleId 指向的
 * CardStyle 提供，样式级统一配置装饰物大小与显隐。项目卡片若缺主视觉或样式，会按卡片 id
 * 回查牌库并以牌库为准，保证同一张卡在牌库与项目里是同一张脸、同一套文字。
 */
import type { BackStyle, Card, PaletteId, CardStyle, InkArtConfig } from '../core/schema';
import {
  DEFAULT_NAME_SEAL_INSET, DEFAULT_NAME_SEAL_PAD_X, DEFAULT_NAME_SEAL_PAD_Y,
  matchBackStyle, pickDefaultCardStyleId, resolveBackSource,
} from '../core/schema';
import { CARD_RATIO, TEX_W, TEX_H, drawCard, drawBack, nameSealLayout } from '../cards/cardArt';
import { DEFAULT_NAME_SEAL_TEXT } from '../core/schema';
import { ensureFont } from '../lib/fonts/ensure-font';
import { api } from '../api';

export { CARD_RATIO, TEX_W, TEX_H };

const cache = new Map<string, HTMLCanvasElement>();

/** 样式缓存：id -> style；未命中时从服务端拉取 */
const styleCache = new Map<string, CardStyle | null>();
const styleSubs = new Set<() => void>();

/**
 * 印文字体按需注册到 document.fonts；首次加载完成后清画布缓存并通知订阅者重画，
 * 避免卡面在字体到位前一直用系统兜底字形。
 */
const sealFontKeys = new Set<string>();
function ensureSealFont(style: CardStyle | null | undefined) {
  const t = style?.nameSeal?.text ?? DEFAULT_NAME_SEAL_TEXT;
  const key = `${t.fontId}|${t.weight}|${t.fontVariant}`;
  if (sealFontKeys.has(key)) return;
  sealFontKeys.add(key);
  void ensureFont(t.fontId, t.fontFamily, t.weight, t.fontVariant).then((loaded) => {
    if (!loaded) return;
    cache.clear();
    styleSubs.forEach((fn) => fn());
  });
}

function cacheKey(card: Card, palette: PaletteId, styleId: string | undefined, style: CardStyle | null, width: number, ink?: InkArtConfig | null) {
  return JSON.stringify([
    width,
    card.id, card.name, card.kind, card.subtitle ?? '', card.era ?? '',
    card.summary ?? '', card.details ?? '', card.caption ?? '',
    card.color ?? '', card.portrait ?? '', palette,
    card.tags ?? [], card.stats ?? [], styleId ?? '',
    JSON.stringify(ink ?? card.frontInk ?? null), JSON.stringify(card.backInk ?? null),
    style?.id ?? '', style?.frontFrame ?? '', style?.back ?? '',
    style?.backPreset ?? '', style?.backMode ?? '',
    style?.decoration?.asset ?? '', style?.decoration?.scale ?? 0,
    style?.decoration?.visible ?? false,
    style?.decoration?.offsetX ?? 0, style?.decoration?.offsetY ?? 0,
    style?.nameSeal?.insetX ?? DEFAULT_NAME_SEAL_INSET, style?.nameSeal?.insetY ?? DEFAULT_NAME_SEAL_INSET,
    style?.nameSeal?.padX ?? DEFAULT_NAME_SEAL_PAD_X, style?.nameSeal?.padY ?? DEFAULT_NAME_SEAL_PAD_Y,
    JSON.stringify(style?.nameSeal?.text ?? DEFAULT_NAME_SEAL_TEXT),
  ]);
}

/** 同步取样式（未加载返回 null；调用方应在 onStyleChange 后重画） */
export function getStyleSync(styleId?: string): CardStyle | null {
  return styleId ? (styleCache.get(styleId) ?? null) : null;
}

export function getCardSealRect(name: string, styleId: string | undefined, width: number, height: number) {
  const style = getStyleSync(styleId);
  const seal = style?.nameSeal;
  const frame = style?.frontFrame ? imageCache.get(style.frontFrame) : undefined;
  return nameSealLayout(width, height, {
    nameSealInsetX: seal?.insetX, nameSealInsetY: seal?.insetY,
    nameSealPadX: seal?.padX, nameSealPadY: seal?.padY,
  }, name, Boolean(frame?.naturalWidth));
}

/** 拉取样式并通知重画 */
export async function loadStyle(styleId: string) {
  if (styleCache.has(styleId)) return;
  try {
    const style = await api.getStyle(styleId);
    styleCache.set(styleId, style);
    ensureSealFont(style);
    // 卡背已拆走：这里只预加载正面框与装饰物
    for (const url of [style.frontFrame, style.decoration?.asset]) {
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
/** 默认卡面样式（「通用」）：卡上没有 styleId 时兜到这里，保证卡面永远由样式渲染 */
let defaultStyleId: string | undefined;

/** 拉取牌库并建立索引；并发调用共用一次请求，完成后通知订阅者重画。改名后传 force=true 强制重取 */
export function loadDeckStyles(force = false): Promise<void> {
  if (!force && deckLoadInFlight) return deckLoadInFlight;
  deckLoadInFlight = (async () => {
    try {
      const [decks, styles] = await Promise.all([
        api.listDecks(),
        // 样式表只用来定默认样式；拿不到不算错，牌库索引照常建
        api.listStyles().catch(() => null),
      ]);
      deckStyleIndex.clear();
      deckCardIndex.clear();
      for (const deck of decks) {
        for (const card of deck.cards ?? []) {
          if (!card.id) continue;
          deckCardIndex.set(card.id, card);
          if (card.styleId) deckStyleIndex.set(card.id, card.styleId);
        }
      }
      const picked = pickDefaultCardStyleId(styles);
      if (picked) defaultStyleId = picked;
    } catch {
      // 牌库不可用时保留已有索引，不阻塞项目渲染
    }
    // 通知时 inFlight 仍未清空，订阅者再次调用会复用这次结果
    deckStyleSubs.forEach((fn) => fn());
    deckLoadInFlight = null;
  })();
  return deckLoadInFlight;
}

/** 默认样式的 id（「通用」）；样式表还没到之前为 undefined */
export function getDefaultStyleId(): string | undefined {
  return defaultStyleId;
}

/** 卡片实际使用的样式 id：牌库为准 → 卡片自带 → 默认样式（「通用」） */
export function resolveStyleId(card: { id: string; styleId?: string }): string | undefined {
  return deckStyleIndex.get(card.id) || card.styleId || defaultStyleId;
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
  opts: { palette?: PaletteId; width?: number; ink?: InkArtConfig | null; phase?: number; target?: HTMLCanvasElement } = {},
): HTMLCanvasElement {
  const palette = opts.palette ?? 'ink';
  const width = Math.max(256, Math.round(opts.width ?? TEX_W));
  const height = Math.round(width * TEX_H / TEX_W);
  const source = resolveCardArt(card);
  const styleId = resolveStyleId(source);
  const style = getStyleSync(styleId);
  ensureSealFont(style);
  // 动态水墨：逐帧画到指定画布，不进缓存（否则每帧一张新 canvas）
  if (opts.target) {
    const target = opts.target;
    const ctx = target.getContext('2d');
    if (ctx) {
      const portrait = source.portrait ? portraitCache.get(source.portrait) : undefined;
      drawCard(ctx, source, {
        palette, image: portrait ?? null, width: target.width,
        ink: opts.ink !== undefined ? opts.ink : (source.frontInk ?? null),
        phase: opts.phase ?? 0,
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
          nameSealText: style.nameSeal?.text,
        } : undefined,
      });
    }
    return target;
  }
  const key = cacheKey(source, palette, styleId, style, width, opts.ink);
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
    ink: opts.ink !== undefined ? opts.ink : (source.frontInk ?? null),
    phase: opts.phase ?? 0,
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
      nameSealText: style.nameSeal?.text,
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

/* ------------------------------ 卡背索引 ------------------------------ */

/**
 * 卡背与卡面彻底分开：卡背按势力归属，卡片只用自己的 faction 去匹配。
 * 匹配顺序见 matchBackStyle（精确 → 包含 → 通用）。
 */
const backStyleList: BackStyle[] = [];
let backStylesLoaded = false;
let backLoadInFlight: Promise<void> | null = null;
const backSubs = new Set<() => void>();

export function loadBackStyles(force = false): Promise<void> {
  if (backLoadInFlight) return backLoadInFlight;
  if (backStylesLoaded && !force) return Promise.resolve();
  backLoadInFlight = (async () => {
    try {
      const list = await api.listBackStyles();
      backStyleList.length = 0;
      backStyleList.push(...list);
      backStylesLoaded = true;
      for (const b of list) if (b.image) loadImageAsset(b.image);
    } catch {
      // 服务端不可用时沿用已有卡背，不阻塞渲染
    }
    backSubs.forEach((fn) => fn());
    backLoadInFlight = null;
  })();
  return backLoadInFlight;
}

/** 卡背改过之后清标记并通知重画 */
export function refreshBackStyles() {
  backStylesLoaded = false;
  backSubs.forEach((fn) => fn());
}

export function subscribeBackStyles(fn: () => void) {
  backSubs.add(fn);
  return () => { backSubs.delete(fn); };
}

/** 某张卡用哪张卡背：按它的势力匹配；没有对应势力就用通用卡背 */
export function backStyleFor(faction?: string | null): BackStyle | null {
  return matchBackStyle(faction, backStyleList);
}

/** 某张卡实际要用的卡背（给页面预览用，含未加载时的兜底） */
export function currentBackStyles(): BackStyle[] {
  return backStyleList.slice();
}

/**
 * 取某张卡的卡背画布。
 *
 * `faction` 决定两件事：用哪张卡背、星盘上刻哪个势力的字。
 * 传空 = 通用卡背（牌堆背面朝上、未揭晓的占位）。
 */
export function getBackCanvas(
  palette: PaletteId = 'ink', faction?: string | null, width = TEX_W,
  ink?: InkArtConfig | null, target?: HTMLCanvasElement, phase = 0,
): HTMLCanvasElement {
  const back = backStyleFor(faction);
  const face = resolveBackSource(back);
  const preset = face.mode === 'preset' ? face.preset : null;
  const backUrl = face.mode === 'image' ? face.url : null;
  // 通用卡背不刻字；势力卡背刻卡自己的势力名（「曹魏」就刻曹魏）
  const text = back && back.showFaction !== false ? (faction ?? null) : null;
  const disk = back?.disk ?? null;
  const w = Math.max(256, Math.round(width));
  const h = Math.round(w * TEX_H / TEX_W);

  if (target) {
    const tc = target.getContext('2d');
    if (tc) {
      const backImg = backUrl ? imageCache.get(backUrl) : null;
      drawBack(tc, target.width, target.height, palette, backImg, ink ?? null, phase, preset, text, disk);
    }
    return target;
  }

  const key = `__back_${palette}_${back?.id ?? 'none'}_${face.mode}_${backUrl ?? preset ?? ''}_${text ?? ''}_${disk ?? ''}_${w}_${JSON.stringify(ink ?? null)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const backImg = backUrl ? imageCache.get(backUrl) : null;
    drawBack(ctx, w, h, palette, backImg, ink ?? null, 0, preset, text, disk);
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
