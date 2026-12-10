import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');

const EMPTY = { decks: [], projects: [], styles: [], backStyles: [], settings: {}, simulatorSaves: [] };
let cache = null;
/** 缓存对应的文件修改时间：外部（脚本 / 另一个进程）改过 store.json 时能自动重读 */
let cacheMtimeMs = -1;

function fileMtime() {
  try { return fs.statSync(STORE_FILE).mtimeMs; } catch { return 0; }
}

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function read() {
  // 只认 mtime：本进程写完会同步更新 cacheMtimeMs，不会误判
  const mtime = fileMtime();
  if (cache && mtime === cacheMtimeMs) return cache;
  ensureDir();
  try {
    if (mtime > 0) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
      cache = {
        ...EMPTY, ...parsed,
        decks: parsed.decks ?? [], projects: parsed.projects ?? [],
        styles: parsed.styles ?? [], backStyles: parsed.backStyles ?? [],
        simulatorSaves: parsed.simulatorSaves ?? [],
      };
    } else {
      cache = structuredClone(EMPTY);
    }
  } catch {
    cache = structuredClone(EMPTY);
  }
  cacheMtimeMs = mtime;
  return cache;
}

function write(data) {
  ensureDir();
  cache = data;
  const tmp = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, STORE_FILE);
  cacheMtimeMs = fileMtime();
}

const uid = () => Math.random().toString(36).slice(2, 10);

export const store = {
  listDecks() {
    return read().decks.map((d) => ({ ...d }));
  },
  getDeck(id) {
    return read().decks.find((d) => d.id === id) ?? null;
  },
  saveDeck(deck) {
    const data = read();
    const now = new Date().toISOString();
    const record = {
      ...deck,
      id: deck.id || `deck-${uid()}`,
      updatedAt: now,
      createdAt: deck.createdAt || now,
      cardCount: Array.isArray(deck.cards) ? deck.cards.length : 0,
    };
    const idx = data.decks.findIndex((d) => d.id === record.id);
    if (idx >= 0) data.decks[idx] = record;
    else data.decks.unshift(record);
    write(data);
    return record;
  },
  deleteDeck(id) {
    const data = read();
    const before = data.decks.length;
    data.decks = data.decks.filter((d) => d.id !== id);
    write(data);
    return data.decks.length < before;
  },
  listProjects() {
    return read().projects.map((p) => ({
      id: p.id,
      title: p.title,
      updatedAt: p.updatedAt,
      deckTitle: p.deck?.title,
      cardCount: p.deck?.cards?.length ?? 0,
      beatCount: p.script?.beats?.length ?? 0,
      cover: p.cover,
      duration: (p.script?.beats ?? []).reduce((sum, b) => sum + (b.duration || 0), 0),
    }));
  },
  getProject(id) {
    return read().projects.find((p) => p.id === id) ?? null;
  },
  saveProject(project) {
    const data = read();
    const now = new Date().toISOString();
    const record = { ...project, id: project.id || `project-${uid()}`, updatedAt: now, createdAt: project.createdAt || now };
    const idx = data.projects.findIndex((p) => p.id === record.id);
    if (idx >= 0) data.projects[idx] = record;
    else data.projects.unshift(record);
    write(data);
    return record;
  },
  deleteProject(id) {
    const data = read();
    const before = data.projects.length;
    data.projects = data.projects.filter((p) => p.id !== id);
    write(data);
    return data.projects.length < before;
  },
  /* -------------------------- 舞台模拟器 JSON 存档 -------------------------- */
  listSimulatorSaves() {
    return (read().simulatorSaves ?? []).map((save) => ({
      id: save.id,
      title: save.title,
      updatedAt: save.updatedAt,
      cardCount: save.state?.cards?.length ?? 0,
      automatic: Boolean(save.automatic),
    })).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  },
  getSimulatorSave(id) {
    return (read().simulatorSaves ?? []).find((save) => save.id === id) ?? null;
  },
  saveSimulatorSave(save) {
    const data = read();
    const now = new Date().toISOString();
    const saves = data.simulatorSaves ?? (data.simulatorSaves = []);
    const previous = saves.find((item) => item.id === save.id);
    const record = {
      ...save,
      title: save.title || previous?.title || '未命名舞台存档',
      createdAt: previous?.createdAt || now,
      updatedAt: now,
    };
    const idx = saves.findIndex((item) => item.id === record.id);
    if (idx >= 0) saves[idx] = record;
    else saves.unshift(record);
    write(data);
    return record;
  },
  deleteSimulatorSave(id) {
    const data = read();
    const saves = data.simulatorSaves ?? [];
    const before = saves.length;
    data.simulatorSaves = saves.filter((save) => save.id !== id);
    write(data);
    return data.simulatorSaves.length < before;
  },
  /* -------------------------------- 卡背样式 -------------------------------- */
  /* 卡背与卡面彻底分开：一份卡背归属一个势力，卡按自己的 faction 去匹配 */
  listBackStyles() {
    return read().backStyles.map((s) => ({ ...s }));
  },
  getBackStyle(id) {
    return read().backStyles.find((s) => s.id === id) ?? null;
  },
  saveBackStyle(style) {
    const data = read();
    const now = new Date().toISOString();
    const record = {
      ...style,
      id: style.id || `back-${uid()}`,
      createdAt: style.createdAt || now,
      updatedAt: now,
    };
    const idx = data.backStyles.findIndex((s) => s.id === record.id);
    if (idx >= 0) data.backStyles[idx] = record;
    else data.backStyles.unshift(record);
    write(data);
    return record;
  },
  deleteBackStyle(id) {
    const data = read();
    const before = data.backStyles.length;
    data.backStyles = data.backStyles.filter((s) => s.id !== id);
    write(data);
    return data.backStyles.length < before;
  },

  /* ------------------------------ 卡面装饰样式 ------------------------------ */
  listStyles() {
    return read().styles.map((s) => ({ ...s }));
  },
  getStyle(id) {
    return read().styles.find((s) => s.id === id) ?? null;
  },
  saveStyle(style) {
    const data = read();
    const now = new Date().toISOString();
    const record = {
      ...style,
      id: style.id || `style-${uid()}`,
      createdAt: style.createdAt || now,
      updatedAt: now,
    };
    const idx = data.styles.findIndex((s) => s.id === record.id);
    if (idx >= 0) data.styles[idx] = record;
    else data.styles.unshift(record);
    write(data);
    return record;
  },
  deleteStyle(id) {
    const data = read();
    const before = data.styles.length;
    data.styles = data.styles.filter((s) => s.id !== id);
    // 清掉卡片上的引用，避免留下悬空 styleId
    for (const deck of data.decks) {
      if (Array.isArray(deck.cards)) {
        deck.cards = deck.cards.map((c) => c.styleId === id ? { ...c, styleId: undefined } : c);
      }
    }
    write(data);
    return data.styles.length < before;
  },
  /** 把某样式同步到牌库全部卡片；返回受影响的牌组数 */
  applyStyleToAll(id) {
    const data = read();
    if (!data.styles.some((s) => s.id === id)) return { error: '样式不存在', decks: 0, cards: 0 };
    let cards = 0;
    let decks = 0;
    for (const deck of data.decks) {
      if (!Array.isArray(deck.cards) || !deck.cards.length) continue;
      deck.cards = deck.cards.map((c) => ({ ...c, styleId: id }));
      cards += deck.cards.length;
      decks += 1;
    }
    write(data);
    return { decks, cards };
  },
  /** 把程序插画应用到牌库：front/back 写到每张卡，backdrop 写到牌组舞台 */
  applyInk(target, config) {
    const data = read();
    if (!['front', 'back', 'backdrop'].includes(target)) return { error: '目标无效', decks: 0, cards: 0 };
    let cards = 0;
    let decks = 0;
    for (const deck of data.decks) {
      decks += 1;
      if (target === 'backdrop') {
        deck.stage = { ...(deck.stage ?? {}), backdropInk: config || undefined };
        continue;
      }
      if (!Array.isArray(deck.cards) || !deck.cards.length) continue;
      const key = target === 'front' ? 'frontInk' : 'backInk';
      deck.cards = deck.cards.map((c) => {
        const next = { ...c };
        if (config) next[key] = config;
        else delete next[key];
        return next;
      });
      cards += deck.cards.length;
    }
    // 项目是牌组的快照：同步写进去，否则从 /ink 设置完再打开项目看不到
    for (const project of data.projects) {
      if (!project.deck) continue;
      if (target === 'backdrop') {
        project.deck.stage = { ...(project.deck.stage ?? {}), backdropInk: config || undefined };
        continue;
      }
      if (!Array.isArray(project.deck.cards)) continue;
      const key = target === 'front' ? 'frontInk' : 'backInk';
      project.deck.cards = project.deck.cards.map((c) => {
        const next = { ...c };
        if (config) next[key] = config;
        else delete next[key];
        return next;
      });
    }
    write(data);
    return { decks, cards };
  },
  getSettings() {
    return read().settings ?? {};
  },
  saveSettings(patch) {
    const data = read();
    data.settings = { ...(data.settings ?? {}), ...patch };
    write(data);
    return data.settings;
  },
};
