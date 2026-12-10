/**
 * 一次性迁移：把卡背从卡面样式里拆出来，按势力各建一份。
 *
 *   · 魏 / 蜀 / 吴 / 群 / 汉 / 晋 —— 极地星轨 + 各自盘色 + 刻势力字
 *   · 通用 —— 同一套星轨，但不铺盘、不刻字（牌堆背面朝上也不泄露势力）
 *
 * 同时给牌库里的人物补上所属势力（只填空值，不覆盖已经填过的）。
 * 可重复执行：已存在的势力卡背会跳过。
 */
import fs from 'node:fs';
import path from 'node:path';
import { store } from '../lib/store.mjs';

const PINYIN = { 魏: 'wei', 蜀: 'shu', 吴: 'wu', 群: 'qun', 汉: 'han', 晋: 'jin' };
const FACTIONS = Object.keys(PINYIN);

const existed = new Set(store.listBackStyles().map((b) => b.faction ?? ''));
let created = 0;

if (!existed.has('')) {
  store.saveBackStyle({
    id: 'back-common',
    name: '通用',
    mode: 'preset',
    preset: 'polar-star-trails',
    showFaction: false,
  });
  created++;
}

for (const f of FACTIONS) {
  if (existed.has(f)) continue;
  store.saveBackStyle({
    id: `back-${PINYIN[f]}`,
    name: f,
    faction: f,
    mode: 'preset',
    preset: 'polar-star-trails',
    showFaction: true,
  });
  created++;
}

/* 人物卡补势力：事件 / 地点卡留空，走通用卡背 */
const CARD_FACTION = {
  caocao: '魏',
  liubei: '蜀',
  zhugeliang: '蜀',
  sunquan: '吴',
  zhouyu: '吴',
  huanggai: '吴',
};

const FILE = path.resolve('data/store.json');
const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
let filled = 0;
for (const deck of data.decks ?? []) {
  for (const card of deck.cards ?? []) {
    const f = CARD_FACTION[card.id];
    if (f && !card.faction) { card.faction = f; filled++; }
  }
}
fs.writeFileSync(FILE, JSON.stringify(data, null, 2));

console.log(`卡背新建 ${created} 份；卡片补势力 ${filled} 张`);
console.log(store.listBackStyles().map((b) => `${b.name}(${b.faction ?? '通用'})`).join(' / '));
