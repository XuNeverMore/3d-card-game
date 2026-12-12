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
import { registerFonts, registerFontFamily } from './fonts.mjs';
import { drawCard, drawBack, cardSize } from '../src/cards/cardArt.ts';
import { resolveBackSource, matchBackStyle, pickDefaultCardStyleId } from '../src/core/schema.ts';
import { store } from './store.mjs';
import { resolveCardMedia } from './card-media.mjs';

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
      const uploaded = portrait.startsWith('/api/card-media/')
        ? resolveCardMedia(portrait.split('/').at(-1))
        : null;
      const file = uploaded?.path ?? path.join(ROOT, 'public', portrait);
      if (!fs.existsSync(file)) return null;
      // loadImage 不接受裸路径，必须喂 Buffer
      return await loadImage(fs.readFileSync(file));
    }
    return await loadImage(portrait);
  } catch {
    return null;
  }
}

/**
 * 卡面只从「卡面样式」渲染（项目规范）：调用方没传样式时，按 card.styleId 去牌库样式表取；
 * 连引用都没有就落到默认样式（「通用」）。这里不再有"绕过样式直接画"的分支。
 */
function resolveStyleForRender(card, style) {
  if (style) return style;
  try {
    const styles = store.listStyles();
    if (!styles.length) return null;
    const id = card?.styleId || pickDefaultCardStyleId(styles);
    return styles.find((s) => s.id === id) ?? null;
  } catch {
    return null;
  }
}

/** 渲染单张卡为 PNG Buffer */
export async function renderCardPng(card, opts = {}) {
  const registered = registerFonts();
  const { w, h } = cardSize(opts.width ?? 1024);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const image = await loadPortrait(card.portrait);
  const style = resolveStyleForRender(card, opts.style ?? null);
  const frame = style?.frontFrame ? await loadPortrait(style.frontFrame) : null;
  const decoration = style?.decoration?.visible ? await loadPortrait(style.decoration.asset) : null;
  const sealText = style?.nameSeal?.text ?? null;
  const sealFamily = sealText
    ? registerFontFamily(sealText.fontId, sealText.weight, sealText.fontVariant) : null;
  const fonts = sealFamily ? { ...registered, serif: sealFamily } : registered;
  drawCard(ctx, card, {
    ...opts, width: w,
    ink: opts.ink ?? card.frontInk ?? null,
    phase: opts.phase ?? 0,
    style: style ? {
      frame, decoration,
      decorationScale: style.decoration?.scale,
      decorationVisible: style.decoration?.visible,
      decorationOffsetX: style.decoration?.offsetX,
      decorationOffsetY: style.decoration?.offsetY,
      nameSealInsetX: style.nameSeal?.insetX,
      nameSealInsetY: style.nameSeal?.insetY,
      nameSealPadX: style.nameSeal?.padX,
      nameSealPadY: style.nameSeal?.padY,
      nameSealText: sealText,
    } : undefined,
  }, fonts, image);
  return canvas.toBuffer('image/png');
}

/**
 * 渲染卡背。卡背按势力取：传 `faction` 会先用 `backStyles` 里对应势力的那份，
 * 不传或没有对应势力时用通用卡背（不刻字，避免提前泄露牌面信息）。
 * @param {{ width?: number, palette?: string, backStyles?: any[] | null, faction?: string | null, back?: any | null }} [options]
 */
export async function renderBackPng({
  width = 1024, palette = 'ink', backStyles = null, faction = null, back = null,
} = {}) {
  registerFonts();
  const { w, h } = cardSize(width);
  const canvas = createCanvas(w, h);
  const record = back ?? matchBackStyle(faction, backStyles ?? []);
  const face = resolveBackSource(record);
  const backImage = face.mode === 'image' ? await loadPortrait(face.url) : null;
  drawBack(canvas.getContext('2d'), w, h, palette, backImage, null, 0,
    face.mode === 'preset' ? face.preset : null,
    record && record.showFaction !== false ? faction : null,
    record?.disk ?? null);
  return canvas.toBuffer('image/png');
}
