/**
 * 卡背样张：走与线上完全一致的一条链（store 数据 → renderBackPng → matchBackStyle），
 * 确认「卡的势力」真的命中对应势力卡背，而不是只验证绘制函数。
 * 用法：node --import tsx scripts/render-back-styles.mjs
 * 产物：preview/back-styles.png（全部势力并排）、preview/back-common.png（通用卡背）
 */
import fs from 'node:fs';
import { store } from '../lib/store.mjs';
import { renderBackPng } from '../lib/card-render.mjs';
import { createCanvas } from '@napi-rs/canvas';

const backs = store.listBackStyles();
const W = 360, H = 540, gap = 18;
const cols = backs.length;
const sheet = createCanvas(W * cols + gap * (cols + 1), H + gap * 2 + 26);
const ctx = sheet.getContext('2d');
ctx.fillStyle = '#0b0a09'; ctx.fillRect(0, 0, sheet.width, sheet.height);

for (const [i, b] of backs.entries()) {
  const faction = b.faction ?? null;
  const png = await renderBackPng({ width: 1024, backStyles: backs, faction });
  const img = await (await import('@napi-rs/canvas')).loadImage(png);
  const x = gap + i * (W + gap);
  ctx.drawImage(img, x, gap, W, H);
  ctx.fillStyle = 'rgba(232,210,170,.8)';
  ctx.font = '600 16px "Noto Serif SC"';
  ctx.textAlign = 'center';
  ctx.fillText(b.name, x + W / 2, gap + H + 20);
}
fs.writeFileSync('preview/back-styles.png', sheet.toBuffer('image/png'));

// 通用卡背 vs 魏：确认通用不刻字
const none = await renderBackPng({ width: 1024, backStyles: backs, faction: null });
fs.writeFileSync('preview/back-common.png', none);
console.log('backs', backs.map(b => b.name).join(','), 'ok');
