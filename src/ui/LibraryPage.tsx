import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, type DeckRecord, type ProjectSummary } from '../api';
import { useStudio } from '../store';
import { openProject } from './persist';
import { toast, useToast } from './toast';
import { parseProject, extractJson } from '../core/validate';
import type { Card } from '../core/schema';
import { briefIntro } from '../core/cardText';
import { CardFace, CardMediaField } from './CardMedia';
import { CardViewer } from './CardViewer';
import { BrandHome } from './BrandHome';
import { resolveCardArt } from '../three/cardTexture';
import { downloadBlob } from './download';

type Tab = 'decks' | 'cards' | 'projects';

export function LibraryPage() {
  const router = useRouter();
  const onClose = () => router.push('/');
  const [tab, setTab] = useState<Tab>('decks');
  const [decks, setDecks] = useState<DeckRecord[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [offline, setOffline] = useState(false);
  const project = useStudio((s) => s.project);
  const setPanel = useStudio((s) => s.setPanel);
  const toasts = useToast((s) => s.items);
  const [editing, setEditing] = useState<{ deckId: string; card: Card } | null>(null);
  const [savingMedia, setSavingMedia] = useState(false);
  const [viewing, setViewing] = useState<{ card: Card; back: boolean } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);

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

  useEffect(() => {
    void refresh();
  }, []);

  const saveMedia = async () => {
    if (!editing || savingMedia || uploadingMedia) return;
    setSavingMedia(true);
    const { deckId, card } = editing;
    try {
      const deck = await api.updateCardMedia(deckId, card.id, { portrait: card.portrait, video: card.video });
      setDecks((previous) => previous.map((item) => item.id === deckId ? deck : item));
      setEditing(null);
      toast('卡牌媒体已保存到牌库', 'ok');
    } catch {
      toast('卡牌媒体保存失败，请重试', 'error');
    } finally {
      setSavingMedia(false);
    }
  };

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
      router.push(`/project/${encodeURIComponent(res.project!.id)}`);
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
      router.push(`/project/${encodeURIComponent(res.project!.id)}`);
    } else toast(`导入失败：${res.issues[0]}`, 'error');
  };

  const exportJson = () => {
    if (!project) return;
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${project.deck.title || 'stagecraft'}.json`);
  };

  return (
    <main className="library-page">
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <BrandHome />
            <h1 className="modal-title">牌库</h1>
            <div className="seg">
              <button className={tab === 'decks' ? 'on' : ''} onClick={() => setTab('decks')}>牌组 {decks.length}</button>
              <button className={tab === 'cards' ? 'on' : ''} onClick={() => setTab('cards')}>卡牌 {allCards.length}</button>
              <button className={tab === 'projects' ? 'on' : ''} onClick={() => setTab('projects')}>项目 {projects.length}</button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link className="btn small" href="/styles">卡面样式</Link>
          </div>
        </div>

        <div style={{ padding: '10px 20px', display: 'flex', gap: 8, borderBottom: '1px solid var(--line-soft)', alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn small primary" onClick={saveCurrentDeck} disabled={!project}>把当前牌组存入牌库</button>
          <button className="btn small" onClick={() => { setPanel('agentOpen', true); onClose(); }}>✦ 用 AI 生成新牌组</button>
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
            <div className="library-card-grid">
              {allCards.map(({ card, deck, deckId }) => {
                const info = resolveCardArt(card);
                return (
                <article key={`${deckId}-${card.id}`} className="library-card">
                  <CardFace card={card}
                    onInspect={(back) => setViewing({ card, back })} />
                  <div>
                    <h2>{info.name}</h2>
                    <p>{deck}{info.subtitle ? ` · ${info.subtitle}` : ''}</p>
                    {(info.summary || info.details) && (
                      <p className="library-card-summary">{briefIntro(info.summary || info.details, 1, 36)}</p>
                    )}
                  </div>
                  <div className="card-media-actions">
                    <button className="btn small" onClick={() => setEditing({ deckId, card })}>编辑媒体</button>
                    <button className="btn small" disabled={!project} onClick={() => addCardToDeck(card)}>取用</button>
                  </div>
                </article>
                );
              })}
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
                      if (res.ok) router.push(`/project/${encodeURIComponent(p.id)}`);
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
        {viewing && <CardViewer {...viewing} onClose={() => setViewing(null)} />}
        {editing && (
          <div className="overlay">
            <section className="modal" role="dialog" aria-modal="true" aria-label={`编辑${editing.card.name}的正面媒体`}>
              <header className="modal-head"><h2 className="modal-title">{editing.card.name} · 正面媒体</h2></header>
              <div className="modal-body">
                <CardMediaField key={`${editing.deckId}-${editing.card.id}`} card={editing.card}
                  onUploading={setUploadingMedia}
                  onChange={(patch) => setEditing((current) => current && { ...current, card: { ...current.card, ...patch } })} />
                <div className="card-media-actions">
                  <button className="btn primary" disabled={savingMedia || uploadingMedia} onClick={() => void saveMedia()}>保存到牌库</button>
                  <button className="btn" disabled={savingMedia || uploadingMedia} onClick={() => setEditing(null)}>取消</button>
                </div>
              </div>
            </section>
          </div>
        )}
        <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </main>
  );
}

function coverFor(d: DeckRecord): string {
  const card = d.cards?.find((c) => c.kind === 'person') ?? d.cards?.[0];
  const base = card?.color ?? '#7c5a3a';
  return `linear-gradient(140deg, ${base}, #12100c 72%)`;
}

