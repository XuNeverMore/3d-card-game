/**
 * 浏览器端的卡面贴图：只负责「画布 + 缓存 + 立绘预加载」，
 * 真正的绘制逻辑全部在 `src/cards/cardArt.ts`（服务端出 PNG 也用它，两边一张脸）。
 *
 * 卡面比例不再写死 1024×1440，而是跟着 cardArt 的 3:4.2 走。
 */
import type { Card, PaletteId } from '../core/schema';
import { CARD_RATIO, TEX_W, TEX_H, drawCard, drawBack } from '../cards/cardArt';

export { CARD_RATIO, TEX_W, TEX_H };

const cache = new Map<string, HTMLCanvasElement>();

function cacheKey(card: Card, palette: PaletteId) {
  return JSON.stringify([
    card.id, card.name, card.kind, card.subtitle ?? '', card.era ?? '',
    card.summary ?? '', card.details ?? '', card.caption ?? '',
    card.color ?? '', card.portrait ?? '', palette,
    card.tags ?? [], card.stats ?? [],
  ]);
}

export function getCardCanvas(
  card: Card,
  opts: { palette?: PaletteId; showInfoIcon?: boolean } = {},
): HTMLCanvasElement {
  const palette = opts.palette ?? 'ink';
  const key = `${cacheKey(card, palette)}|${opts.showInfoIcon === false ? 'noinfo' : 'info'}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const portrait = card.portrait ? portraitCache.get(card.portrait) : undefined;
  drawCard(ctx, card, { palette, showInfoIcon: opts.showInfoIcon, image: portrait ?? null });
  cache.set(key, canvas);
  if (cache.size > 64) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  return canvas;
}

export function getBackCanvas(palette: PaletteId = 'ink'): HTMLCanvasElement {
  const key = `__back_${palette}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d');
  if (ctx) drawBack(ctx, TEX_W, TEX_H, palette);
  cache.set(key, canvas);
  return canvas;
}

/* ------------------------------ 立绘异步加载 ------------------------------ */

const portraitCache = new Map<string, HTMLImageElement>();
const portraitSubs = new Set<() => void>();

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

/**
 * 卡面上说明图标 ⓘ 的位置（以画布左上角为原点的归一化坐标），点击命中测试用。
 * 与 cardArt.ts 里的 `ix = W*0.86 / iy = H*0.9025 / r = W*0.062` 必须保持一致。
 */
export const INFO_ICON_UV = { u: 0.86, vTop: 0.9025, r: 0.062 };
