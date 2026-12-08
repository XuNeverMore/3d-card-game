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
  async listProjects() {
    return req<ProjectSummary[]>('/api/projects');
  },
  async saveProject(project: unknown) {
    return req<{ id: string }>('/api/projects', { method: 'POST', body: JSON.stringify(project) });
  },
  async deleteProject(id: string) {
    return req<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' });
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
};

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
