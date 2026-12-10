/**
 * 六种势力 + 通用卡背的样张，用来核对该势力色是否还认得出来、白盘/黑盘是否咬合。
 * 用法：node --import tsx scripts/render-faction-sheet.mjs
 * 产物：preview/faction-six.png（缩略并排）、preview/faction-six-big.png（魏蜀吴原尺寸）
 */
import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
import { drawBack } from '../src/cards/cardArt.ts';
import { registerFonts, FONT_SERIF } from '../lib/fonts.mjs';

registerFonts();
const W = 1024, H = 1536;
const list = ['魏', '蜀', '吴', '群', '汉', '晋', null];

const tw = 250, th = 375, gap = 20;
const sheet = createCanvas(tw * 4 + gap * 5, th * 2 + gap * 3 + 64);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#0b0a09'; sctx.fillRect(0, 0, sheet.width, sheet.height);

list.forEach((f, i) => {
  const c = createCanvas(W, H);
  drawBack(c.getContext('2d'), W, H, 'ink', null, null, 0, 'polar-star-trails', f);
  const col = i % 4, row = Math.floor(i / 4);
  const x = gap + col * (tw + gap), y = gap + row * (th + gap + 30);
  sctx.drawImage(c, x, y, tw, th);
  sctx.fillStyle = 'rgba(232,210,170,.75)';
  sctx.font = `600 16px "${FONT_SERIF}"`;
  sctx.textAlign = 'center';
  sctx.fillText(f ?? '通用卡背', x + tw / 2, y + th + 22);
});
fs.writeFileSync('preview/faction-six.png', sheet.toBuffer('image/png'));

// 大图：挑魏 / 蜀 / 吴 看色相与小圆
const big = createCanvas(W * 3 + 80, H + 40);
const bctx = big.getContext('2d');
bctx.fillStyle = '#0b0a09'; bctx.fillRect(0, 0, big.width, big.height);
['魏', '蜀', '吴'].forEach((f, i) => {
  const c = createCanvas(W, H);
  drawBack(c.getContext('2d'), W, H, 'ink', null, null, 0, 'polar-star-trails', f);
  bctx.drawImage(c, 20 + i * (W + 20), 20);
});
fs.writeFileSync('preview/faction-six-big.png', big.toBuffer('image/png'));

// 样式页是 24fps 逐帧重画，量一下加了字之后每帧成本
const target = createCanvas(W, H);
const tctx = target.getContext('2d');
const t0 = Date.now();
for (let i = 0; i < 24; i++) drawBack(tctx, W, H, 'ink', null, null, i * 0.04, 'polar-star-trails', '魏');
console.log('24 frames with faction ms:', Date.now() - t0);
