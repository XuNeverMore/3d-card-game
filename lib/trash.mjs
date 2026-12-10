/**
 * 回收站：所有「假删」记录统一落在 data/trash/ 下，一个目录装完。
 *
 * 为什么单独放一个目录：删除只是把条目从界面上摘掉，原件还留着。
 * 之后要彻底清干净，直接删 data/trash 整个目录即可，不用去 store.json 里挑字段。
 * 目前只有特效（effects.json）；以后牌组 / 卡牌 / 样式做软删除时，
 * 各写一个 <type>.json，保持同一层结构，清理方式不变。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store.mjs';

export const TRASH_DIR = path.join(DATA_DIR, 'trash');
const FILES = { effects: path.join(TRASH_DIR, 'effects.json') };

function ensureDir() {
  if (!fs.existsSync(TRASH_DIR)) fs.mkdirSync(TRASH_DIR, { recursive: true });
}

function readList(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    return items.filter((item) => item && typeof item.id === 'string' && item.id);
  } catch {
    return [];
  }
}

function writeList(file, items) {
  ensureDir();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ items }, null, 2));
  fs.renameSync(tmp, file);
  return items;
}

export const trash = {
  /** 已删除的特效（最近删除的排前面） */
  listEffects() {
    return readList(FILES.effects);
  },
  /** 软删除一个特效：重复删同一个只更新时间，不产生第二条 */
  trashEffect(entry) {
    const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
    if (!id) throw new Error('特效 ID 无效');
    const items = readList(FILES.effects).filter((item) => item.id !== id);
    items.unshift({
      id,
      label: typeof entry.label === 'string' && entry.label ? entry.label.slice(0, 40) : id,
      group: typeof entry.group === 'string' ? entry.group.slice(0, 20) : '',
      deletedAt: new Date().toISOString(),
    });
    return writeList(FILES.effects, items);
  },
  /** 从回收站取回 */
  restoreEffect(id) {
    const items = readList(FILES.effects);
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) return { restored: false, items };
    return { restored: true, items: writeList(FILES.effects, next) };
  },
};
