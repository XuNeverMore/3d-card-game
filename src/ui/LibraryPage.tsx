import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, type DeckRecord, type ProjectSummary } from '../api';
import { useStudio } from '../store';
import { openProject } from './persist';
import { toast, useToast } from './toast';
import { parseProject, extractJson } from '../core/validate';
import { CARD_KIND_META, type Card } from '../core/schema';
import { CardFace } from './CardMedia';
import { CardViewer } from './CardViewer';
import { BrandHome } from './BrandHome';
import { resolveCardArt } from '../three/cardTexture';
import { downloadBlob } from './download';

type Tab = 'cards' | 'projects';

export function LibraryPage() {
  const router = useRouter();
  const onClose = () => router.push('/');
  const [tab, setTab] = useState<Tab>('cards');
  const [decks, setDecks] = useState<DeckRecord[]>([]);
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [offline, setOffline] = useState(false);
  const project = useStudio((s) => s.project);
  const setPanel = useStudio((s) => s.setPanel);
  const toasts = useToast((s) => s.items);
  const [viewing, setViewing] = useState<{ deckId: string; card: Card } | null>(null);
  const [packingDeck, setPackingDeck] = useState<string | null>(null);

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

  const selectedDeck = decks.find((deck) => deck.id === selectedDeckId) ?? decks[0];
  const allCards = useMemo(() => decks.reduce((count, deck) => count + (deck.cards?.length ?? 0), 0), [decks]);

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

  // 下载牌组：卡面在服务端渲染并压成 zip，这里只负责拿走整个文件
  const downloadDeck = async (deck: DeckRecord) => {
    if (packingDeck) return;
    setPackingDeck(deck.id);
    try {
      const blob = await api.exportDeckZip(deck.id);
      downloadBlob(blob, `${deck.title || 'deck'}-卡牌.zip`);
      toast(`牌组「${deck.title}」已打包下载`, 'ok');
    } catch (err) {
      toast(`下载失败：${(err as Error).message}`, 'error');
    } finally {
      setPackingDeck(null);
    }
  };

  return (
    <main className="library-page">
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <BrandHome />
            <h1 className="modal-title">牌库</h1>
            <div className="seg">
              <button className={tab === 'cards' ? 'on' : ''} onClick={() => setTab('cards')}>卡牌 {allCards}</button>
              <button className={tab === 'projects' ? 'on' : ''} onClick={() => setTab('projects')}>项目 {projects.length}</button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link className="btn small" href="/styles">卡面样式</Link>
            <Link className="btn small" href="/backs">卡背</Link>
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
          {tab === 'cards' && (
            <>
              {decks.length > 0 && (
                <div className="library-deck-tabs" role="tablist" aria-label="牌组">
                  {decks.map((deck) => (
                    <button key={deck.id} role="tab" aria-selected={selectedDeck?.id === deck.id}
                      className={selectedDeck?.id === deck.id ? 'on' : ''}
                      onClick={() => setSelectedDeckId(deck.id)}>
                      {deck.title} <span>{deck.cards?.length ?? 0}</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedDeck && (
                <div className="library-deck-toolbar">
                  <span>{selectedDeck.subtitle || selectedDeck.era || selectedDeck.title} · {selectedDeck.cards?.length ?? 0} 张</span>
                  <div className="library-deck-actions">
                    <button className="btn small primary" onClick={() => loadDeck(selectedDeck)}>应用</button>
                    <button className="btn small" onClick={() => {
                      const blob = new Blob([JSON.stringify(selectedDeck, null, 2)], { type: 'application/json' });
                      downloadBlob(blob, `${selectedDeck.title}.json`);
                    }}>导出</button>
                    <button className="btn small" onClick={() => void downloadDeck(selectedDeck)}
                      disabled={packingDeck === selectedDeck.id || !selectedDeck.cards?.length}
                      title="把该牌组所有卡牌的正面与卡背（按势力去重）打成 zip 下载">
                      {packingDeck === selectedDeck.id ? '打包中…' : '下载牌组'}
                    </button>
                    <button className="btn small danger" onClick={async () => {
                      if (!confirm(`删除牌组「${selectedDeck.title}」？`)) return;
                      await api.deleteDeck(selectedDeck.id);
                      void refresh();
                    }}>删除</button>
                  </div>
                </div>
              )}
              <div className="library-card-grid library-cards-main">
                {selectedDeck?.cards?.map((card) => {
                  const info = resolveCardArt(card);
                  const intro = info.summary || info.details || '';
                  return (
                    <article key={`${selectedDeck.id}-${card.id}`} className="library-card">
                      <CardFace card={card} onInspect={() => setViewing({ deckId: selectedDeck.id, card })} />
                      <div className="library-card-meta">
                        <h2>{info.name}{card.kind && <span className="library-card-kind" title={card.kind}>{CARD_KIND_META[card.kind]?.icon ?? '◆'}</span>}</h2>
                        <div className="library-card-subline">
                          <p>{selectedDeck.title}{info.subtitle ? ` · ${info.subtitle}` : ''}</p>
                          {intro && (
                            <button className="library-card-info" type="button" aria-label={`查看「${info.name}」介绍`}
                              onClick={() => setViewing({ deckId: selectedDeck.id, card })}
                            >
                              <span aria-hidden>ⓘ</span>
                              <span className="library-card-info-pop" role="tooltip">{intro}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="card-media-actions">
                        <button className="btn small" disabled={!project} onClick={() => addCardToDeck(card)}>取用</button>
                      </div>
                    </article>
                  );
                })}
                {(!selectedDeck || !selectedDeck.cards?.length) && (
                  <div className="empty" style={{ gridColumn: '1/-1', height: 200 }}>
                    {selectedDeck ? '该牌组还没有卡牌' : '牌库还是空的。点上方「把当前牌组存入牌库」，或用 AI 生成。'}
                  </div>
                )}
              </div>
            </>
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
        {viewing && <CardViewer {...viewing} onClose={() => setViewing(null)} onCardChange={(updated) => {
          const deckId = viewing.deckId;
          setDecks((prev) => prev.map((deck) => deck.id === deckId
            ? { ...deck, cards: deck.cards.map((card) => card.id === updated.id ? updated : card) }
            : deck));
          setViewing((prev) => prev ? { ...prev, card: updated } : prev);
          toast(`卡牌已改名为「${updated.name}」`, 'ok');
        }} />}
        <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </main>
  );
}

