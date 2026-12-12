import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT, 'data');
/** 默认写 data/store.json；测试可用 STAGECRAFT_STORE_FILE 指到临时文件，避免碰用户数据 */
const STORE_FILE = process.env.STAGECRAFT_STORE_FILE
  ? path.resolve(process.env.STAGECRAFT_STORE_FILE)
  : path.join(DATA_DIR, 'store.json');

const EMPTY = { decks: [], projects: [], styles: [], backStyles: [], settings: {}, simulatorSaves: [], simulatorSaveFolders: [], layouts: [] };
/** 自定义排列布局配额（设计文档 §7.3 / §8.4） */
export const MAX_CUSTOM_LAYOUTS = 100;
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
        simulatorSaveFolders: parsed.simulatorSaveFolders ?? [],
        layouts: parsed.layouts ?? [],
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

/**
 * 卡面只从「卡面样式」渲染（项目规范）：卡片必须持有 styleId 指向 styles 里的一条 CardStyle。
 * 缺引用时（旧数据 / 脚本直写 JSON / AI 生成的牌组）统一补成默认样式「通用」，
 * 而不是让渲染端退回一套硬编码参数 —— 规则与 src/core/schema.ts 的 pickDefaultCardStyleId 一致。
 */
const DEFAULT_CARD_STYLE_NAME = '通用';

function defaultStyleId(data) {
  const styles = data.styles ?? [];
  if (!styles.length) return undefined;
  return (styles.find((s) => s.name === DEFAULT_CARD_STYLE_NAME) ?? styles[0]).id;
}

/** 给一组卡片补齐样式引用；没有默认样式时原样返回，不写空字符串 */
function withCardStyle(cards, fallbackId) {
  if (!Array.isArray(cards) || !fallbackId) return cards;
  return cards.map((card) => (card.styleId ? card : { ...card, styleId: fallbackId }));
}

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
      // 卡面只认样式引用：入库前补齐，避免"没样式的卡"流进牌库
      cards: withCardStyle(deck.cards, defaultStyleId(data)),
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
  /* 模板复用存档集合（kind:'template'），只是多一个可复用标记。
   * 普通自动保存永远不会改写模板原始数据：saveSimulatorSave 遇到模板直接忽略。 */
  _saveSummary(save) {
    return {
      id: save.id,
      title: save.title,
      updatedAt: save.updatedAt,
      cardCount: save.state?.cards?.length ?? 0,
      automatic: Boolean(save.automatic),
      folder: save.folder || '',
      kind: save.kind === 'template' ? 'template' : 'save',
      trashed: Boolean(save.trashed),
      sourceTemplateId: save.sourceTemplateId || '',
      // 存档说明：模拟器顶部点标题弹出的浮层里展示，列表里也当副标题用
      description: save.description || '',
    };
  },
  listSimulatorSaves() {
    return (read().simulatorSaves ?? [])
      .filter((save) => save.kind !== 'template' && !save.trashed)
      .map((save) => store._saveSummary(save))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  },
  listSimulatorTemplates(trashed = false) {
    return (read().simulatorSaves ?? [])
      .filter((save) => save.kind === 'template' && Boolean(save.trashed) === Boolean(trashed))
      .map((save) => store._saveSummary(save))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  },
  getSimulatorSave(id) {
    return (read().simulatorSaves ?? []).find((save) => save.id === id) ?? null;
  },
  saveSimulatorSave(save) {
    const data = read();
    const now = new Date().toISOString();
    const saves = data.simulatorSaves ?? (data.simulatorSaves = []);
    const previous = saves.find((item) => item.id === save.id);
    // 模板是只读母本：模拟器的自动保存 / 手动保存都不能覆盖它
    if (previous?.kind === 'template') return previous;
    const record = {
      ...save,
      kind: 'save',
      trashed: false,
      sourceTemplateId: previous?.sourceTemplateId ?? save.sourceTemplateId ?? '',
      folder: save.folder ?? previous?.folder ?? '',
      title: save.title || previous?.title || '未命名舞台存档',
      // 说明字段没传时保留旧值，避免自动保存把已写好的说明冲掉
      description: save.description ?? previous?.description ?? '',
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
  /* ------------------- 自定义排列布局（data/store.json → layouts[]） ------------------- */
  /** 只存紧凑记录：id/name/family/builder/params(values)/slots/space；参数表由内置生成器提供 */
  listLayouts() {
    return (read().layouts ?? []).map((spec) => ({ ...spec }));
  },
  getLayout(id) {
    return (read().layouts ?? []).find((spec) => spec.id === id) ?? null;
  },
  /** 同 id 即覆盖（与存档 API 一致）；返回 { ok, spec?, reason? }，配额由调用方转成 429 */
  saveLayout(spec) {
    const data = read();
    const layouts = data.layouts ?? (data.layouts = []);
    const now = new Date().toISOString();
    const previous = layouts.find((item) => item.id === spec.id);
    if (!previous && layouts.length >= MAX_CUSTOM_LAYOUTS) return { ok: false, reason: 'quota' };
    const record = {
      ...spec,
      version: 1,
      createdAt: previous?.createdAt || now,
      updatedAt: now,
    };
    const idx = layouts.findIndex((item) => item.id === record.id);
    if (idx >= 0) layouts[idx] = record;
    else layouts.unshift(record);
    write(data);
    return { ok: true, spec: { ...record }, created: !previous };
  },
  deleteLayout(id) {
    const data = read();
    const layouts = data.layouts ?? [];
    const before = layouts.length;
    data.layouts = layouts.filter((spec) => spec.id !== id);
    if (data.layouts.length < before) { write(data); return true; }
    return false;
  },
  /* ------------------------------ 模板（存档的一种） ------------------------------ */
  /** 从一份 state 新建模板；也可由现有存档升级而来（fromSaveId）。 */
  saveSimulatorTemplate(tpl) {
    const data = read();
    const now = new Date().toISOString();
    const saves = data.simulatorSaves ?? (data.simulatorSaves = []);
    const previous = tpl.id ? saves.find((item) => item.id === tpl.id && item.kind === 'template') : null;
    const record = {
      ...(previous || {}),
      ...tpl,
      id: previous?.id || tpl.id || `tpl-${Date.now().toString(36)}-${uid()}`,
      kind: 'template',
      folder: tpl.folder ?? previous?.folder ?? '',
      title: tpl.title || previous?.title || '未命名模板',
      description: tpl.description ?? previous?.description ?? '',
      trashed: tpl.trashed === undefined ? Boolean(previous?.trashed) : Boolean(tpl.trashed),
      createdAt: previous?.createdAt || now,
      updatedAt: now,
    };
    const idx = saves.findIndex((item) => item.id === record.id);
    if (idx >= 0) saves[idx] = record;
    else saves.unshift(record);
    write(data);
    return record;
  },
  /** 把一份普通存档复制成模板（原存档不动）。 */
  createSimulatorTemplateFromSave(saveId, patch = {}) {
    const data = read();
    const save = (data.simulatorSaves ?? []).find((item) => item.id === saveId && item.kind !== 'template');
    if (!save) return null;
    return store.saveSimulatorTemplate({
      title: patch.title || `${save.title} · 模板`,
      description: patch.description ?? save.description ?? '',
      folder: patch.folder ?? save.folder ?? '',
      state: structuredClone(save.state),
    });
  },
  /** 复制模板为一份新的普通存档：深度克隆 state，源模板绝不改写。 */
  copySimulatorTemplate(id, patch = {}) {
    const data = read();
    const saves = data.simulatorSaves ?? (data.simulatorSaves = []);
    const tpl = saves.find((item) => item.id === id && item.kind === 'template' && !item.trashed);
    if (!tpl) return null;
    const now = new Date().toISOString();
    const record = {
      id: `sim-${Date.now().toString(36)}-${uid()}`,
      title: patch.title || `${tpl.title} · 副本`,
      description: tpl.description ?? '',
      automatic: false,
      folder: patch.folder ?? '',
      kind: 'save',
      sourceTemplateId: tpl.id,
      trashed: false,
      state: structuredClone(tpl.state),
      createdAt: now,
      updatedAt: now,
    };
    saves.unshift(record);
    write(data);
    return record;
  },
  trashSimulatorTemplate(id) {
    const data = read();
    const tpl = (data.simulatorSaves ?? []).find((item) => item.id === id && item.kind === 'template');
    if (!tpl) return null;
    tpl.trashed = true;
    tpl.updatedAt = new Date().toISOString();
    write(data);
    return tpl;
  },
  restoreSimulatorTemplate(id) {
    const data = read();
    const tpl = (data.simulatorSaves ?? []).find((item) => item.id === id && item.kind === 'template');
    if (!tpl) return null;
    tpl.trashed = false;
    tpl.updatedAt = new Date().toISOString();
    write(data);
    return tpl;
  },
  /** 彻底删除：只删模板记录，不碰由它复制出来的存档。 */
  purgeSimulatorTemplate(id) {
    const data = read();
    const saves = data.simulatorSaves ?? [];
    const before = saves.length;
    data.simulatorSaves = saves.filter((item) => !(item.id === id && item.kind === 'template'));
    write(data);
    return data.simulatorSaves.length < before;
  },
  listSimulatorSaveFolders() {
    return [...(read().simulatorSaveFolders ?? [])].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  },
  createSimulatorSaveFolder(name) {
    const data = read();
    const folders = data.simulatorSaveFolders ?? (data.simulatorSaveFolders = []);
    if (!folders.includes(name)) folders.push(name);
    write(data);
    return [...folders];
  },
  moveSimulatorSave(id, folder) {
    const data = read();
    const save = (data.simulatorSaves ?? []).find((item) => item.id === id);
    if (!save) return null;
    save.folder = folder || '';
    save.updatedAt = new Date().toISOString();
    write(data);
    return save;
  },
  /** 只改元信息（标题 / 说明 / 文件夹），不碰 state：模拟器顶部浮层与列表整理共用 */
  updateSimulatorSave(id, patch = {}) {
    const data = read();
    const save = (data.simulatorSaves ?? []).find((item) => item.id === id);
    if (!save) return null;
    if (typeof patch.title === 'string') save.title = patch.title.trim() || save.title;
    if (typeof patch.description === 'string') save.description = patch.description;
    if (typeof patch.folder === 'string') save.folder = patch.folder;
    save.updatedAt = new Date().toISOString();
    write(data);
    return save;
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
    // 引用不能悬空：删掉的样式把卡片改指到默认样式（「通用」/ 剩下第一条），
    // 而不是清成 undefined —— 卡面只从卡面样式渲染，没有"无样式"这种状态
    const fallback = defaultStyleId(data);
    for (const deck of data.decks) {
      if (Array.isArray(deck.cards)) {
        deck.cards = deck.cards.map((c) => (c.styleId === id || !c.styleId ? { ...c, styleId: fallback } : c));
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
