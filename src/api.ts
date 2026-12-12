/** 与本地服务通信；服务端不可用时自动降级为"纯浏览器模式"（仅用 localStorage） */

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'content-type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`${res.status} ${detail.slice(0, 240)}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  async listDecks() {
    return req<DeckRecord[]>('/api/decks');
  },
  async saveDeck(deck: unknown) {
    return req<DeckRecord>('/api/decks', { method: 'POST', body: JSON.stringify(deck) });
  },
  async deleteDeck(id: string) {
    return req<{ ok: boolean }>(`/api/decks/${id}`, { method: 'DELETE' });
  },
  /** 整副牌组的卡面打包（正面 + 去重卡背），后端渲染并压成 zip */
  async exportDeckZip(id: string) {
    const res = await fetch(`/api/decks/${encodeURIComponent(id)}/export`, { cache: 'no-store' });
    if (!res.ok) {
      const detail = await res.json().then((data) => data?.error).catch(() => null);
      throw new Error(detail || `打包失败（HTTP ${res.status}）`);
    }
    return res.blob();
  },
  async updateCardMedia(deckId: string, cardId: string, media: Pick<import('./core/schema').Card, 'portrait' | 'video'>) {
    return req<DeckRecord>(`/api/decks/${encodeURIComponent(deckId)}/cards/${encodeURIComponent(cardId)}`, {
      method: 'PATCH',
      body: JSON.stringify(media),
    });
  },
  /** 按卡牌 ID 改名；同名卡（不同时期）靠 ID 区分，不按名称定位 */
  async renameCard(deckId: string, cardId: string, name: string) {
    return req<DeckRecord>(`/api/decks/${encodeURIComponent(deckId)}/cards/${encodeURIComponent(cardId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  },
  async listProjects() {
    return req<ProjectSummary[]>('/api/projects');
  },
  async getProject(id: string) {
    return req<unknown>(`/api/projects/${encodeURIComponent(id)}`);
  },
  async saveProject(project: unknown) {
    return req<{ id: string }>('/api/projects', { method: 'POST', body: JSON.stringify(project) });
  },
  async deleteProject(id: string) {
    return req<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' });
  },
  async listSimulatorSaves() {
    return req<SimulatorSaveSummary[]>('/api/simulator-saves');
  },
  async listSimulatorSaveFolders() {
    return req<string[]>('/api/simulator-save-folders');
  },
  async createSimulatorSaveFolder(name: string) {
    return req<string[]>('/api/simulator-save-folders', { method: 'POST', body: JSON.stringify({ name }) });
  },
  async moveSimulatorSave(id: string, folder: string) {
    return req<{ id: string; folder: string; updatedAt: string }>(`/api/simulator-saves/${encodeURIComponent(id)}`, {
      method: 'PATCH', body: JSON.stringify({ folder }),
    });
  },
  /** 只改存档元信息（标题 / 说明 / 文件夹），不动舞台 state */
  async updateSimulatorSave(id: string, patch: { title?: string; description?: string; folder?: string }) {
    return req<{ id: string; title: string; description: string; folder: string; updatedAt: string }>(
      `/api/simulator-saves/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
    );
  },
  async getSimulatorSave(id: string) {
    return req<SimulatorSaveRecord>(`/api/simulator-saves/${encodeURIComponent(id)}`);
  },
  async saveSimulatorSave(save: {
    id?: string; title?: string; description?: string; automatic?: boolean; state: unknown;
  }, keepalive = false) {
    return req<{ id: string; title: string; description?: string; updatedAt: string }>('/api/simulator-saves', {
      method: 'POST', body: JSON.stringify(save), keepalive,
    });
  },
  async deleteSimulatorSave(id: string) {
    return req<{ ok: boolean }>(`/api/simulator-saves/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  /* ------------------------------ 模板（存档的一种） ------------------------------ */
  async listTemplates(trashed = false) {
    return req<TemplateSummary[]>(`/api/templates${trashed ? '?trashed=1' : ''}`);
  },
  async getTemplate(id: string) {
    return req<TemplateRecord>(`/api/templates/${encodeURIComponent(id)}`);
  },
  /** 从一份模拟器 state 创建模板，或把已有存档升级为模板 */
  async createTemplate(body: { title?: string; description?: string; state?: unknown; fromSaveId?: string; folder?: string }) {
    return req<{ id: string; title: string; description: string; updatedAt: string }>('/api/templates', {
      method: 'POST', body: JSON.stringify(body),
    });
  },
  async updateTemplate(id: string, patch: { title?: string; description?: string; folder?: string; state?: unknown }) {
    return req<{ id: string; title: string; description: string; updatedAt: string }>(`/api/templates/${encodeURIComponent(id)}`, {
      method: 'PATCH', body: JSON.stringify(patch),
    });
  },
  /** 假删除：移入回收站（可通过 restoreTemplate 还原） */
  async trashTemplate(id: string) {
    return req<{ ok: boolean }>(`/api/templates/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async restoreTemplate(id: string) {
    return req<{ ok: boolean }>(`/api/templates/${encodeURIComponent(id)}/restore`, { method: 'POST' });
  },
  /** 彻底删除（不可恢复） */
  async purgeTemplate(id: string) {
    return req<{ ok: boolean }>(`/api/templates/${encodeURIComponent(id)}/purge`, { method: 'DELETE' });
  },
  /** 复制模板为一份新的普通存档，返回新存档 id（模板本体不变） */
  async copyTemplate(id: string, title?: string) {
    return req<{ id: string; title: string }>(`/api/templates/${encodeURIComponent(id)}/copy`, {
      method: 'POST', body: JSON.stringify({ title }),
    });
  },
  async samples() {
    return req<SampleSummary[]>('/api/samples');
  },
  async sample(id: string) {
    return req<{ id: string; project: unknown; blurb: string }>(`/api/samples/${id}`);
  },
  async agentStatus() {
    return req<AgentStatus>('/api/agent/status');
  },
  async agentGenerate(body: {
    script: string;
    provider?: string;
    catalog?: { id: string; kind: string; name: string; summary?: string }[];
    title?: string;
    rules?: string;
  }) {
    return req<AgentResult>('/api/agent/generate', { method: 'POST', body: JSON.stringify(body) });
  },
  async saveSettings(patch: Record<string, unknown>) {
    return req<Record<string, unknown>>('/api/settings', { method: 'POST', body: JSON.stringify(patch) });
  },
  /* 卡面装饰样式 */
  async listStyles() {
    return req<CardStyle[]>('/api/card-styles');
  },
  async getStyle(id: string) {
    return req<CardStyle>(`/api/card-styles/${encodeURIComponent(id)}`);
  },
  async createStyle(style: Omit<CardStyle, 'id'>) {
    return req<CardStyle>('/api/card-styles', { method: 'POST', body: JSON.stringify(style) });
  },
  async updateStyle(id: string, patch: Partial<CardStyle>) {
    return req<CardStyle>(`/api/card-styles/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
  },
  async deleteStyle(id: string) {
    return req<{ ok: boolean }>(`/api/card-styles/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async applyStyle(id: string) {
    return req<{ decks: number; cards: number }>(`/api/card-styles/${encodeURIComponent(id)}/apply`, { method: 'POST' });
  },
  /* 回收站：软删除（假删）记录统一存 data/trash/ 下 */
  async listTrashEffects() {
    return req<{ items: TrashedFx[] }>('/api/trash/effects');
  },
  async trashFx(entry: { id: string; label?: string; group?: string }) {
    return req<{ items: TrashedFx[] }>('/api/trash/effects', { method: 'POST', body: JSON.stringify(entry) });
  },
  async restoreFx(id: string) {
    return req<{ restored: boolean; items: TrashedFx[] }>(
      `/api/trash/effects?id=${encodeURIComponent(id)}`, { method: 'DELETE' },
    );
  },
  /* 卡背（与卡面样式独立，一套卡背归属一个势力） */
  async listBackStyles() {
    return req<BackStyle[]>('/api/back-styles');
  },
  async createBackStyle(back: Omit<BackStyle, 'id'>) {
    return req<BackStyle>('/api/back-styles', { method: 'POST', body: JSON.stringify(back) });
  },
  async updateBackStyle(id: string, patch: Partial<BackStyle>) {
    return req<BackStyle>(`/api/back-styles/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
  },
  async deleteBackStyle(id: string) {
    return req<{ ok: boolean }>(`/api/back-styles/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  /* 程序插画 */
  async applyInk(target: 'front' | 'back' | 'backdrop', config: unknown) {
    return req<{ decks: number; cards: number }>('/api/ink/apply', {
      method: 'POST', body: JSON.stringify({ target, config }),
    });
  },
};

/** 卡面样式直接用核心数据模型的类型，避免两处定义漂移（卡背预设等字段都在 schema 里） */
export type { CardStyle };
import type { CardStyle, BackStyle } from './core/schema';

/** 回收站里的一条记录（data/trash/effects.json） */
export interface TrashedFx {
  id: string;
  label: string;
  group: string;
  deletedAt: string;
}

export interface DeckRecord {
  id: string;
  title: string;
  subtitle?: string;
  era?: string;
  cards: import('./core/schema').Card[];
  theme?: import('./core/schema').Theme;
  stage?: import('./core/schema').Stage;
  updatedAt?: string;
  createdAt?: string;
  cardCount?: number;
}

export interface ProjectSummary {
  id: string;
  title: string;
  updatedAt: string;
  deckTitle?: string;
  cardCount: number;
  beatCount: number;
  cover?: string;
  duration: number;
}

export interface SampleSummary {
  id: string;
  title: string;
  blurb: string;
  cards: number;
  beats: number;
}

export interface SimulatorSaveSummary {
  id: string;
  title: string;
  updatedAt: string;
  cardCount: number;
  automatic: boolean;
  folder: string;
  /** 'save'（默认）= 普通存档；'template' = 可复用模板 */
  kind?: 'save' | 'template';
  /** 模板是否被假删除（在回收站里） */
  trashed?: boolean;
  /** 从模板复制出的存档记录其来源模板 id */
  sourceTemplateId?: string;
  /** 存档说明：模拟器顶部点标题弹出的浮层展示的就是这段文字 */
  description?: string;
}

export interface SimulatorSaveRecord extends SimulatorSaveSummary {
  state: import('./simulator/types').SimulatorState;
  createdAt: string;
}

/** 模板摘要：与存档共用一份底层记录，只是 kind='template' */
export interface TemplateSummary extends SimulatorSaveSummary {
  kind: 'template';
}

export interface TemplateRecord extends TemplateSummary {
  state: import('./simulator/types').SimulatorState;
  createdAt: string;
}

export interface AgentCandidate {
  id: string;
  label: string;
  available: boolean;
  detail: string;
}

export interface AgentStatus {
  candidates: AgentCandidate[];
  preferred: string;
  rules: string;
}

export interface AgentResult {
  ok: boolean;
  source: string;
  payload: unknown;
  trace: { provider: string; status: string; ms?: number; message?: string }[];
  prompt?: string;
  error?: string;
}
