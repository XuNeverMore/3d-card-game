import { useMemo, useState } from 'react';
import { useStudio } from '../store';
import { CARD_KIND_META, CARD_KINDS, KIND_META } from './kindMeta';
import { KIND_GLYPH } from './kindMeta';
import { toast } from './toast';

export function CardListPanel() {
  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedCardId);
  const selectCard = useStudio((s) => s.selectCard);
  const jumpToCard = useStudio((s) => s.jumpToCard);
  const addCard = useStudio((s) => s.addCard);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string>('all');

  const cards = project?.deck.cards ?? [];
  const usedIds = useMemo(
    () => new Set((project?.script.beats ?? []).filter((b) => b.type === 'card').map((b) => (b as { cardId: string }).cardId)),
    [project?.script.beats],
  );

  const filtered = cards.filter((c) => {
    if (kind !== 'all' && c.kind !== kind) return false;
    if (!q) return true;
    const hay = `${c.name}${c.subtitle ?? ''}${c.summary ?? ''}${(c.tags ?? []).join('')}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of cards) m[c.kind] = (m[c.kind] ?? 0) + 1;
    return m;
  }, [cards]);

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">牌组 · {cards.length} 张</span>
        <button className="btn small" onClick={() => { addCard(); toast('已新建卡牌', 'ok'); }}>＋ 新卡</button>
      </div>

      <div className="search-row">
        <input placeholder="搜索卡牌…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '4px 10px 8px' }}>
        <button className={`chip ${kind === 'all' ? 'on' : ''}`} onClick={() => setKind('all')}>全部 {cards.length}</button>
        {CARD_KINDS.filter((k) => counts[k]).map((k) => (
          <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(kind === k ? 'all' : k)}>
            <span style={{ opacity: 0.8 }}>{KIND_GLYPH[k]}</span> {CARD_KIND_META[k].label} {counts[k]}
          </button>
        ))}
      </div>

      <div className="panel-body" style={{ paddingTop: 2 }}>
        {filtered.map((card) => {
          const meta = KIND_META[card.kind];
          return (
            <div
              key={card.id}
              className={`card-row ${selectedId === card.id ? 'sel' : ''}`}
              onClick={() => selectCard(card.id)}
              onDoubleClick={() => jumpToCard(card.id)}
              title="单击编辑 · 双击跳到该卡讲解"
            >
              <div className="card-thumb" style={{ background: `linear-gradient(150deg, ${card.color ?? meta.color}, #14100c)` }}>
                {card.name.slice(0, 1)}
              </div>
              <div className="card-row-main">
                <div className="card-row-name">
                  {card.name}
                  {usedIds.has(card.id) ? <span style={{ color: 'var(--jade)', fontSize: 9 }}>●</span> : <span style={{ color: 'var(--text-faint)', fontSize: 9 }}>○</span>}
                </div>
                <div className="card-row-sub">{card.subtitle || card.summary || '—'}</div>
              </div>
              <span className="kind-pill">{CARD_KIND_META[card.kind].label}</span>
            </div>
          );
        })}
        {filtered.length === 0 && <div className="empty">没有匹配的卡牌</div>}
      </div>

      <div style={{ padding: 10, borderTop: '1px solid var(--line-soft)', display: 'flex', gap: 6 }}>
        <button className="btn small" style={{ flex: 1 }} onClick={() => useStudio.getState().setPanel('libraryOpen', true)}>
          从牌库取卡
        </button>
        <button className="btn small" style={{ flex: 1 }} onClick={() => { addCard({ kind: 'event', name: '新事件' }); }}>
          ＋ 事件卡
        </button>
      </div>
    </div>
  );
}
