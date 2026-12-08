import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');

const EMPTY = { decks: [], projects: [], settings: {} };
let cache = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function read() {
  if (cache) return cache;
  ensureDir();
  try {
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
      cache = { ...EMPTY, ...parsed, decks: parsed.decks ?? [], projects: parsed.projects ?? [] };
    } else {
      cache = structuredClone(EMPTY);
    }
  } catch {
    cache = structuredClone(EMPTY);
  }
  return cache;
}

function write(data) {
  ensureDir();
  cache = data;
  const tmp = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, STORE_FILE);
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
