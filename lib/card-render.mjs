/**
 * 服务端卡面渲染：直接用 src/cards/cardArt.ts（浏览器端也用它），
 * 在 Node 里通过 tsx 的 loader 导入 TS，用 @napi-rs/canvas 输出 PNG。
 *
 *   · 卡牌库缩略图 / 封面图（无需打开浏览器）
 *   · 导出的独立卡面（PNG，可直接发给剪辑）
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerFonts, FONT_SERIF, FONT_SANS } from './fonts.mjs';
import { drawCard, drawBack, cardSize } from '../src/cards/cardArt.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export { TEX_W, TEX_H } from '../src/cards/cardArt.ts';

async function loadPortrait(portrait) {
  if (!portrait || !/^(https?:|data:|\/)/.test(portrait)) return null;
  try {
    if (portrait.startsWith('data:')) {
      const base64 = portrait.split(',')[1] ?? '';
      return await loadImage(Buffer.from(base64, 'base64'));
    }
    if (portrait.startsWith('/')) {
      const file = path.join(ROOT, 'public', portrait);
      if (!fs.existsSync(file)) return null;
      // loadImage 不接受裸路径，必须喂 Buffer
      return await loadImage(fs.readFileSync(file));
    }
    return await loadImage(portrait);
  } catch {
    return null;
  }
}

/** 渲染单张卡为 PNG Buffer */
export async function renderCardPng(card, opts = {}) {
  registerFonts();
  const { w, h } = cardSize(opts.width ?? 1024);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const image = await loadPortrait(card.portrait);
  drawCard(ctx, card, { ...opts, width: w }, { serif: FONT_SERIF, sans: FONT_SANS }, image);
  return canvas.toBuffer('image/png');
}

/** 渲染卡背（用于"还没揭晓"的占位） */
export function renderBackPng({ width = 1024, palette = 'ink' } = {}) {
  registerFonts();
  const { w, h } = cardSize(width);
  const canvas = createCanvas(w, h);
  drawBack(canvas.getContext('2d'), w, h, palette);
  return canvas.toBuffer('image/png');
}
