import { useEffect, useMemo, useState } from 'react';
import { api, type DeckRecord, type ProjectSummary } from '../api';
import { useStudio } from '../store';
import { openProject } from './persist';
import { toast } from './toast';
import { parseProject, extractJson } from '../core/validate';
import type { Card } from '../core/schema';
import { KIND_META } from './kindMeta';

interface Props { onClose: () => void }

type Tab = 'decks' | 'cards' | 'projects';

export function LibraryModal({ onClose }: Props) {
  const [tab, setTab] = useState<Tab>('decks');
  const [decks, setDecks] = useState<DeckRecord[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [offline, setOffline] = useState(false);
  const project = useStudio((s) => s.project);
  const setPanel = useStudio((s) => s.setPanel);

  const refresh = async () => {
    try {
      const [d, p] = await Promise.all([api.listDecks(), api.listProjects()]);
      setDecks(d);
      setProjects(p);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const allCards = useMemo(() => {
    const map = new Map<string, { card: Card; deck: string; deckId: string }>();
    for (const d of decks) {
      for (const c of d.cards ?? []) map.set(`${d.id}::${c.id}`, { card: c, deck: d.title, deckId: d.id });
    }
    return [...map.values()];
  }, [decks]);

  const saveCurrentDeck = async () => {
    if (!project) return;
    try {
      const rec = await api.saveDeck({ ...project.deck, id: undefined });
      toast(`牌组「${rec.title}」已入库`, 'ok');
      void refresh();
    } catch (err) {
      toast(`保存失败：${(err as Error).message}`, 'error');
    }
  };

  const loadDeck = (d: DeckRecord) => {
    const payload = {
      schemaVersion: 1,
      id: `proj-${Date.now().toString(36)}`,
      title: d.title,
      deck: { ...d, id: d.id },
      script: project?.script ?? { title: d.title, beats: [{ id: 'b1', type: 'prologue', title: d.title, duration: 4 }] },
    };
    const res = openProject(payload);
    if (res.ok) {
      toast(`已应用牌组「${d.title}」`, 'ok');
      onClose();
    } else toast(res.issues[0], 'error');
  };

  const addCardToDeck = (card: Card) => {
    const s = useStudio.getState();
    if (!s.project) return;
    const exists = s.project.deck.cards.some((c) => c.id === card.id);
    s.addCard(exists ? { ...card, id: '' } : card);
    toast(`已加入「${card.name}」`, 'ok');
  };

  const importJson = async (file: File) => {
    const text = await file.text();
    const json = extractJson(text) ?? (() => { try { return JSON.parse(text); } catch { return null; } })();
    if (!json) { toast('JSON 解析失败', 'error'); return; }
    const res = openProject(json);
    if (res.ok) {
      toast('导入成功', 'ok');
      onClose();
    } else toast(`导入失败：${res.issues[0]}`, 'error');
  };

  const exportJson = () => {
    if (!project) return;
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${project.deck.title || 'stagecraft'}.json`);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span className="modal-title">牌库</span>
            <div className="seg">
              <button className={tab === 'decks' ? 'on' : ''} onClick={() => setTab('decks')}>牌组 {decks.length}</button>
              <button className={tab === 'cards' ? 'on' : ''} onClick={() => setTab('cards')}>卡牌 {allCards.length}</button>
              <button className={tab === 'projects' ? 'on' : ''} onClick={() => setTab('projects')}>项目 {projects.length}</button>
            </div>
          </div>
          <button className="close-x" onClick={onClose}>×</button>
        </div>

        <div style={{ padding: '10px 20px', display: 'flex', gap: 8, borderBottom: '1px solid var(--line-soft)', alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn small primary" onClick={saveCurrentDeck} disabled={!project}>把当前牌组存入牌库</button>
          <button className="btn small" onClick={() => setPanel('agentOpen', true)}>✦ 用 AI 生成新牌组</button>
          <label className="btn small" style={{ cursor: 'pointer' }}>
            导入 JSON
            <input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
          </label>
          <button className="btn small" onClick={exportJson} disabled={!project}>导出当前 JSON</button>
          <div className="spacer" />
          {offline ? <span className="badge warn">服务端未连接 · 仅本地草稿</span> : <span className="badge ok">已连接</span>}
          <button className="btn small ghost" onClick={() => void refresh()}>刷新</button>
        </div>

        <div className="modal-body">
          {tab === 'decks' && (
            <div className="deck-grid">
              {decks.map((d) => (
                <div key={d.id} className="deck-card">
                  <div
                    className="deck-cover"
                    style={{ background: coverFor(d) }}
                  >
                    <div className="deck-cover-title">{d.title}</div>
                  </div>
                  <div className="deck-meta">
                    <div className="deck-name">{d.title}</div>
                    <div className="deck-sub">{d.subtitle || d.era || '—'} · {d.cardCount ?? d.cards?.length ?? 0} 张</div>
                  </div>
                  <div className="deck-actions">
                    <button className="btn small primary" onClick={() => loadDeck(d)}>应用</button>
                    <button className="btn small" onClick={() => {
                      const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
                      downloadBlob(blob, `${d.title}.json`);
                    }}>导出</button>
                    <button className="btn small danger" onClick={async () => {
                      if (!confirm(`删除牌组「${d.title}」？`)) return;
                      await api.deleteDeck(d.id);
                      void refresh();
                    }}>删除</button>
                  </div>
                </div>
              ))}
              {decks.length === 0 && <div className="empty" style={{ gridColumn: '1/-1', height: 200 }}>牌库还是空的。<br />点上方「把当前牌组存入牌库」，或用 AI 生成。</div>}
            </div>
          )}

          {tab === 'cards' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(178px,1fr))', gap: 10 }}>
              {allCards.map(({ card, deck, deckId }) => (
                <div key={`${deckId}-${card.id}`} style={{ border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden', background: 'var(--panel-2)' }}>
                  <div style={{
                    height: 128,
                    background: `linear-gradient(150deg, ${card.color ?? KIND_META[card.kind].color}, ${KIND_META[card.kind].color2})`,
                    display: 'grid', placeItems: 'center', fontFamily: 'var(--font-serif)', fontSize: 30,
                    color: 'rgba(250,244,232,.92)', position: 'relative', overflow: 'hidden',
                  }}>
                    <img
                      src={`/api/preview/card/${encodeURIComponent(deckId)}/${encodeURIComponent(card.id)}`}
                      alt={card.name}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center', position: 'absolute', inset: 0 }}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    />
                    <span style={{ position: 'relative', opacity: 0.9 }}>{card.name.slice(0, 1)}</span>
                  </div>
                  <div style={{ padding: '8px 10px' }}>
                    <div style={{ fontSize: 12, fontWeight: 500 }}>{card.name}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginTop: 2, height: 28, overflow: 'hidden' }}>{card.summary}</div>
                  </div>
                  <div style={{ padding: '0 8px 8px', display: 'flex', gap: 5 }}>
                    <button className="btn small" style={{ flex: 1 }} onClick={() => addCardToDeck(card)}>取用</button>
                  </div>
                </div>
              ))}
              {allCards.length === 0 && <div className="empty" style={{ gridColumn: '1/-1', height: 200 }}>牌库里还没有卡牌</div>}
            </div>
          )}

          {tab === 'projects' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {projects.map((p) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 12px', border: '1px solid var(--line)', borderRadius: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13 }}>{p.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{p.deckTitle} · {p.cardCount} 卡 · {p.beatCount} 幕 · {Math.round(p.duration)}s</div>
                  </div>
                  <span style={{ fontSize: 10.5, color: 'var(--text-faint)' }}>{new Date(p.updatedAt).toLocaleString('zh-CN')}</span>
                  <button className="btn small" onClick={async () => {
                    try {
                      const full = await fetch(`/api/projects/${p.id}`).then((r) => r.json());
                      const res = openProject(full);
                      if (res.ok) onClose();
                      else toast(res.issues[0], 'error');
                    } catch { toast('载入失败', 'error'); }
                  }}>打开</button>
                  <button className="btn small danger" onClick={async () => {
                    if (!confirm('删除该项目？')) return;
                    await api.deleteProject(p.id);
                    void refresh();
                  }}>删除</button>
                </div>
              ))}
              {projects.length === 0 && <div className="empty" style={{ height: 160 }}>还没有保存的项目</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function coverFor(d: DeckRecord): string {
  const card = d.cards?.find((c) => c.kind === 'person') ?? d.cards?.[0];
  const base = card?.color ?? '#7c5a3a';
  return `linear-gradient(140deg, ${base}, #12100c 72%)`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
