import { create } from 'zustand';
import {
  DEFAULT_STAGE, type Beat, type Card, type Deck, type Project, type Script, type Stage,
} from './core/schema';
import { compileTimeline, type CompiledTimeline } from './core/timeline';
import { defaultDuration, normalizeId } from './core/validate';
import { slugify } from './core/canonical';

export type Mode = 'compose' | 'present';

/** 按项目 id 分存草稿：每个项目独立一份，互不覆盖 */
const LS_PROJECT_PREFIX = 'stagecraft.project.v1.';
const LS_UI = 'stagecraft.ui.v1';

export const projectStorageKey = (id: string) => `${LS_PROJECT_PREFIX}${id}`;

function loadLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** 读取某个项目的本地草稿；无对应草稿时返回 null */
export function readLocalProject(id: string): Project | null {
  const raw = loadLocal<Project>(projectStorageKey(id));
  return raw && raw.id === id ? raw : null;
}

/** 扫描本机所有项目草稿（供首页列出「本地草稿」用） */
export function listLocalDrafts(): Project[] {
  const out: Project[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(LS_PROJECT_PREFIX)) continue;
      const raw = loadLocal<Project>(key);
      if (raw && raw.id) out.push(raw);
    }
  } catch {
    /* localStorage 不可用时返回空 */
  }
  return out.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

/** 删除某个项目的本机草稿（服务端记录需另行处理） */
export function deleteLocalDraft(id: string) {
  try {
    localStorage.removeItem(projectStorageKey(id));
  } catch {
    /* localStorage 不可用时忽略 */
  }
}

export interface UiPrefs {
  inspector: boolean;
  timeline: boolean;
  captions: boolean;
  grain: boolean;
  letterbox: boolean;
}

interface StudioState {
  project: Project | null;
  timeline: CompiledTimeline | null;
  time: number;
  playing: boolean;
  speed: number;
  mode: Mode;
  freeCamera: boolean;
  selectedCardId: string | null;
  selectedBeatId: string | null;
  dirty: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  libraryOpen: boolean;
  exportOpen: boolean;
  agentOpen: boolean;
  shortcutsOpen: boolean;
  recording: boolean;
  ui: UiPrefs;

  setProject: (p: Project, opts?: { keepTime?: boolean }) => void;
  patchDeck: (patch: Partial<Deck>) => void;
  patchStage: (patch: Partial<Stage>) => void;
  patchCard: (id: string, patch: Partial<Card>) => void;
  addCard: (card?: Partial<Card>) => void;
  duplicateCard: (id: string) => void;
  removeCard: (id: string) => void;
  patchScript: (patch: Partial<Script>) => void;
  patchBeat: (id: string, patch: Partial<Beat>) => void;
  addBeat: (afterId?: string, beat?: Partial<Beat>) => void;
  removeBeat: (id: string) => void;
  moveBeat: (id: string, dir: -1 | 1) => void;
  selectCard: (id: string | null) => void;
  selectBeat: (id: string | null) => void;
  setTime: (t: number) => void;
  setPlaying: (v: boolean) => void;
  togglePlay: () => void;
  setSpeed: (v: number) => void;
  setMode: (m: Mode) => void;
  setFreeCamera: (v: boolean) => void;
  setUi: (patch: Partial<UiPrefs>) => void;
  setPanel: (name: 'libraryOpen' | 'exportOpen' | 'agentOpen' | 'shortcutsOpen', v: boolean) => void;
  setRecording: (v: boolean) => void;
  markSaved: (at: string) => void;
  setSaving: (v: boolean) => void;
  jumpToCard: (cardId: string) => void;
  refreshTimeline: () => void;
}

function recompile(project: Project): CompiledTimeline {
  return compileTimeline(project);
}

function persist(project: Project | null) {
  try {
    if (!project) return;
    // 按 id 分存：切换项目不会覆盖其他项目的草稿
    localStorage.setItem(projectStorageKey(project.id), JSON.stringify(project));
  } catch {
    /* 配额超限时忽略 */
  }
}

const readUi = (): UiPrefs => ({
  inspector: true,
  timeline: true,
  captions: true,
  grain: true,
  letterbox: false,
  ...(loadLocal<Partial<UiPrefs>>(LS_UI) ?? {}),
});

const touch = (p: Project, patch: Partial<Project>): Project => ({
  ...p,
  ...patch,
  updatedAt: new Date().toISOString(),
});

export const useStudio = create<StudioState>((set, get) => {
  const commit = (next: Project, opts?: { keepTime?: boolean }) => {
    const timeline = recompile(next);
    const time = opts?.keepTime ? Math.min(get().time, timeline.duration) : 0;
    persist(next);
    set({ project: next, timeline, dirty: true, time });
  };

  const mutate = (fn: (p: Project) => Project) => {
    const p = get().project;
    if (!p) return;
    commit(fn(p), { keepTime: true });
  };

  return {
    project: null,
    timeline: null,
    time: 0,
    playing: false,
    speed: 1,
    mode: 'compose',
    freeCamera: false,
    selectedCardId: null,
    selectedBeatId: null,
    dirty: false,
    saving: false,
    lastSavedAt: null,
    libraryOpen: false,
    exportOpen: false,
    agentOpen: false,
    shortcutsOpen: false,
    recording: false,
    ui: readUi(),

    setProject: (p, opts) => {
      const existing = get().project;
      const project = { ...p, updatedAt: p.updatedAt ?? new Date().toISOString() };
      const timeline = recompile(project);
      persist(project);
      set({
        project,
        timeline,
        time: opts?.keepTime ? Math.min(get().time, timeline.duration) : 0,
        playing: false,
        dirty: !existing || existing.id !== project.id,
        lastSavedAt: existing?.id === project.id ? get().lastSavedAt : null,
        selectedCardId: project.deck.cards[0]?.id ?? null,
        selectedBeatId: project.script.beats[0]?.id ?? null,
      });
    },

    patchDeck: (patch) => mutate((p) => touch(p, { deck: { ...p.deck, ...patch } })),
    patchStage: (patch) => mutate((p) => touch(p, { deck: { ...p.deck, stage: { ...DEFAULT_STAGE, ...p.deck.stage, ...patch } } })),

    patchCard: (id, patch) =>
      mutate((p) =>
        touch(p, {
          deck: {
            ...p.deck,
            cards: p.deck.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          },
        }),
      ),

    addCard: (card) => {
      const p = get().project;
      if (!p) return;
      const base: Card = {
        id: '',
        kind: 'person',
        name: '新卡牌',
        subtitle: '',
        summary: '一句话概括这张卡。',
        details: '在这里写放大讲解时显示的详细简介。',
        stats: [],
        tags: [],
        ...card,
      } as Card;
      const id = normalizeId(base.id || slugify(`card-${base.name}-${p.deck.cards.length}`, 'card'), `card-${p.deck.cards.length}`);
      const taken = new Set(p.deck.cards.map((c) => c.id));
      let finalId = id;
      let n = 2;
      while (taken.has(finalId)) finalId = `${id}-${n++}`;
      const next = { ...base, id: finalId };
      commit(touch(p, { deck: { ...p.deck, cards: [...p.deck.cards, next] } }), { keepTime: true });
      set({ selectedCardId: finalId });
    },

    duplicateCard: (id) => {
      const p = get().project;
      if (!p) return;
      const src = p.deck.cards.find((c) => c.id === id);
      if (!src) return;
      let n = 2;
      let newId = `${id}-${n}`;
      const taken = new Set(p.deck.cards.map((c) => c.id));
      while (taken.has(newId)) newId = `${id}-${++n}`;
      const copy = { ...src, id: newId, name: `${src.name} 副本` };
      commit(touch(p, { deck: { ...p.deck, cards: [...p.deck.cards, copy] } }), { keepTime: true });
      set({ selectedCardId: newId });
    },

    removeCard: (id) => {
      const p = get().project;
      if (!p) return;
      const next = {
        ...p,
        deck: { ...p.deck, cards: p.deck.cards.filter((c) => c.id !== id) },
        script: { ...p.script, beats: p.script.beats.filter((b) => (b as { cardId?: string }).cardId !== id) },
      };
      commit(touch(next, {}), { keepTime: true });
      set({ selectedCardId: get().selectedCardId === id ? null : get().selectedCardId });
    },

    patchScript: (patch) => mutate((p) => touch(p, { script: { ...p.script, ...patch } })),

    patchBeat: (id, patch) =>
      mutate((p) =>
        touch(p, {
          script: {
            ...p.script,
            beats: p.script.beats.map((b) => (b.id === id ? ({ ...b, ...patch } as Beat) : b)),
          },
        }),
      ),

    addBeat: (afterId, beat) => {
      const p = get().project;
      if (!p) return;
      const first = p.deck.cards[0]?.id ?? '';
      const nb = {
        id: `b${Date.now().toString(36)}`,
        type: 'card',
        cardId: first,
        pose: 'enter',
        duration: 4,
        transition: 'fade',
        ...beat,
      } as Beat;
      if ('duration' in nb && !nb.duration) nb.duration = defaultDuration(nb);
      const beats = [...p.script.beats];
      const idx = afterId ? beats.findIndex((b) => b.id === afterId) : beats.length - 1;
      beats.splice(idx + 1, 0, nb);
      commit(touch(p, { script: { ...p.script, beats } }), { keepTime: true });
      set({ selectedBeatId: nb.id });
    },

    removeBeat: (id) => {
      const p = get().project;
      if (!p) return;
      const beats = p.script.beats.filter((b) => b.id !== id);
      if (!beats.length) return;
      commit(touch(p, { script: { ...p.script, beats } }), { keepTime: true });
      set({ selectedBeatId: beats[Math.max(0, p.script.beats.findIndex((b) => b.id === id) - 1)]?.id ?? null });
    },

    moveBeat: (id, dir) => {
      const p = get().project;
      if (!p) return;
      const beats = [...p.script.beats];
      const i = beats.findIndex((b) => b.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= beats.length) return;
      [beats[i], beats[j]] = [beats[j], beats[i]];
      commit(touch(p, { script: { ...p.script, beats } }), { keepTime: true });
    },

    selectCard: (id) => set({ selectedCardId: id }),
    selectBeat: (id) => {
      set({ selectedBeatId: id });
      const tl = get().timeline;
      if (tl && id) {
        const slot = tl.beats.find((b) => b.beat.id === id);
        if (slot) set({ time: slot.start + 0.05 });
      }
    },

    setTime: (t) => {
      const tl = get().timeline;
      set({ time: Math.max(0, Math.min(tl?.duration ?? 0, t)) });
    },

    setPlaying: (v) => set({ playing: v }),
    togglePlay: () => set((s) => ({ playing: !s.playing })),
    setSpeed: (v) => set({ speed: v }),
    setMode: (m) => set({ mode: m, playing: false }),
    setFreeCamera: (v) => set({ freeCamera: v }),
    setUi: (patch) => {
      const ui = { ...get().ui, ...patch };
      set({ ui });
      try { localStorage.setItem(LS_UI, JSON.stringify(ui)); } catch { /* ignore */ }
    },
    setPanel: (name, v) => set({ [name]: v } as Partial<StudioState>),
    setRecording: (v) => set({ recording: v }),
    markSaved: (at) => set({ dirty: false, lastSavedAt: at }),
    setSaving: (v) => set({ saving: v }),

    jumpToCard: (cardId) => {
      const tl = get().timeline;
      const p = get().project;
      set({ selectedCardId: cardId });
      if (!tl || !p) return;
      const slot = tl.beats.find((b) => b.beat.type === 'card' && (b.beat as { cardId: string }).cardId === cardId);
      if (slot) {
        set({ time: slot.start + 0.05, selectedBeatId: slot.beat.id });
        const cb = slot.beat as { pose?: string; detail?: boolean };
        if (cb.pose !== 'focus' && !cb.detail) get().patchBeat(slot.beat.id, { pose: 'focus', detail: true } as Partial<Beat>);
      }
    },

    refreshTimeline: () => {
      const p = get().project;
      if (!p) return;
      set({ timeline: recompile(p) });
    },
  };
});

export function currentProject(): Project | null {
  return useStudio.getState().project;
}
