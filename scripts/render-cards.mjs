/**
 * 离屏渲染卡面预览（PNG）：用于视觉回归 / 对外展示 / 检查卡面排版。
 *
 *   node scripts/render-cards.mjs                 # 渲染内置样例全部卡牌
 *   node scripts/render-cards.mjs out.png caocao  # 指定输出与卡 id
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { renderCardPng } from '../lib/card-render.mjs';
import { samples } from '../lib/samples.mjs';
import { cardSize } from '../src/core/cardMetrics.ts';

const outDir = path.resolve(process.argv[2] || 'preview');
const onlyId = process.argv[3];
fs.mkdirSync(outDir, { recursive: true });

const deck = samples[0].project.deck;
const cards = onlyId ? deck.cards.filter((c) => c.id === onlyId) : deck.cards;

for (const card of cards) {
  const png = await renderCardPng(card, { palette: deck.stage?.palette ?? 'ink' });
  fs.writeFileSync(path.join(outDir, `${card.id}.png`), png);
  const halfW = 512;
  const halfH = cardSize(halfW).h;
  const half = createCanvas(halfW, halfH);
  const img = await loadImage(png);
  half.getContext('2d').drawImage(img, 0, 0, halfW, halfH);
  fs.writeFileSync(path.join(outDir, `thumb-${card.id}.png`), half.toBuffer('image/png'));
  console.log('✓', card.name, `${(png.length / 1024).toFixed(0)}KB`);
}

// 拼一张联络表方便一眼看全部卡面
if (!onlyId) {
  const cols = 4;
  const tw = 300;
  const th = cardSize(300).h; // 卡面比例由 cardMetrics.CARD_ASPECT 统一定义
  const rows = Math.ceil(cards.length / cols);
  const sheet = createCanvas(cols * tw, rows * th);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#0b0a09';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  for (let i = 0; i < cards.length; i++) {
    const img = await loadImage(fs.readFileSync(path.join(outDir, `${cards[i].id}.png`)));
    const x = (i % cols) * tw;
    const y = Math.floor(i / cols) * th;
    ctx.drawImage(img, x + 4, y + 4, tw - 8, th - 8);
  }
  fs.writeFileSync(path.join(outDir, '_contact-sheet.png'), sheet.toBuffer('image/png'));
  console.log('✓ 联络表', path.join(outDir, '_contact-sheet.png'));
}
