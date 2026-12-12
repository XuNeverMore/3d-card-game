/**
 * 按卡牌 ID 从本地牌库导出完整正面 PNG（包含样式边框、印章和装饰）。
 *
 *   npm run download:card -- wang_zhongsi_general
 *   npm run download:card -- wang_zhongsi_general preview/wang.png
 *   npm run download:card -- wang_zhongsi_general preview/wang.png 1536
 */
import fs from 'node:fs';
import path from 'node:path';
import { store, ROOT } from '../lib/store.mjs';
import { renderCardPng } from '../lib/card-render.mjs';

const [cardId, output, widthArg] = process.argv.slice(2);
if (!cardId) {
  console.error('用法：npm run download:card -- <cardId> [输出路径] [宽度]');
  process.exit(1);
}

const width = Number(widthArg ?? 1024);
if (!Number.isFinite(width) || width < 128 || width > 4096) {
  console.error('宽度必须是 128–4096 之间的数字。');
  process.exit(1);
}

const card = store.listDecks()
  .flatMap((deck) => deck.cards ?? [])
  .find((item) => item.id === cardId);
if (!card) {
  console.error(`卡牌不存在：${cardId}`);
  process.exit(1);
}

const outputPath = path.resolve(ROOT, output ?? `preview/${card.id}.png`);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
const png = await renderCardPng(card, { width });
fs.writeFileSync(outputPath, png);
console.log(`✓ ${card.name} · ${width}px · ${outputPath}`);
