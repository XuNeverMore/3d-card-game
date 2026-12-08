import { useCallback, useEffect, useRef, useState } from 'react';
import { useStudio } from '../store';
import { focusBus } from './bus';
import { CARD_KIND_META, KIND_GLYPH, KIND_META } from '../ui/kindMeta';
import { resolveCardArt, subscribeDeckStyles } from './cardTexture';

/**
 * 卡牌详情面板（屏幕右侧）。
 *
 * 交互链路：卡面右下角 ⓘ → 镜头把这张卡推到画面**左半边** → 这块面板从右侧滑入，
 * 展开卡面上一句话（summary）与完整简介（details）。退出方式：再点一次卡上的 ⓘ、
 * 点面板右上角 ✕、按 Esc，或者在面板外点一下。
 *
 * 这里只用 DOM 画字，不经过 3D 贴图——中文在 3D 里怎么调都不如 DOM 清晰。
 */
export function InfoPanel({ portrait }: { portrait?: boolean }) {
  const [cardId, setCardId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const rafRef = useRef(0);
  const scrollRaf = useRef(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  // 牌库是卡牌数据的唯一真相来源，项目卡只给牌库缺项兜底
  const [, setDeckTick] = useState(0);
  useEffect(() => subscribeDeckStyles(() => setDeckTick((t) => t + 1)), []);
  const rawCard = useStudio((s) => (cardId ? s.project?.deck.cards.find((c) => c.id === cardId) ?? null : null));
  const card = rawCard ? resolveCardArt(rawCard) : null;

  // ⓘ 请求变化 → 换卡；请求清空 → 收起。
  // 面板的入场/退场进度由 3D 侧写进 focusBus.progress，这里只在「有动画要跟」时才读它。
  useEffect(() => {
    const step = () => {
      const next = focusBus.progress;
      setProgress(next);
      rafRef.current = focusBus.request || next > 0 ? requestAnimationFrame(step) : 0;
    };
    const sync = () => {
      setCardId(focusBus.request?.card.id ?? null);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(step);
    };
    sync();
    const off = focusBus.subscribe(sync);
    return () => {
      off();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const close = useCallback(() => {
    focusBus.clear();
    document.body.style.cursor = '';
  }, []);

  useEffect(() => {
    if (!cardId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardId, close]);

  const visible = Boolean(card) && progress > 0.01;

  // 人物介绍过长时自动滚动：放映/录制时让观众能看完完整简介。
  // 面板入场时从顶部开始，在设定时长内滚到底部，滚完后停留（可手动继续拖动）。
  useEffect(() => {
    if (!visible || !card) {
      if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
      return;
    }
    const body = bodyRef.current;
    if (!body) return;
    const textLen = (card.details || card.summary || '').length;
    const durMs = Math.min(10000, Math.max(4000, textLen * 22)); // 每字约 22ms，4~10 秒
    body.scrollTop = 0;
    const end = Math.max(0, body.scrollHeight - body.clientHeight);
    const t0 = performance.now();
    const animate = () => {
      const elapsed = performance.now() - t0;
      const u = Math.min(1, elapsed / durMs);
      body.scrollTop = end * u;
      if (u < 1) scrollRaf.current = requestAnimationFrame(animate);
      else scrollRaf.current = 0;
    };
    scrollRaf.current = requestAnimationFrame(animate);
    return () => {
      if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
    };
  }, [visible, card]);

  if (!visible || !card) return null;

  const kind = KIND_META[card.kind];
  const kindLabel = CARD_KIND_META[card.kind]?.label ?? '人物';
  const place = portrait
    ? { left: '5%', right: '5%', top: '52%', bottom: '3%', transform: `translateY(${(1 - progress) * 26}px)` }
    : { left: 'clamp(320px, 46%, 62%)', right: 'max(3%, 18px)', top: '50%', bottom: 'auto', transform: `translate(${(1 - progress) * 26}px, -50%)` };

  return (
    <>
      {/* 面板外点击 → 退出讲解（但不要挡住卡牌本身） */}
      <div
        className="info-panel-scrim"
        style={{ opacity: progress * 0.55, pointerEvents: progress > 0.6 ? 'auto' : 'none' }}
        onPointerDown={close}
      />
      <aside
        className="info-panel"
        style={{ ...place, opacity: Math.min(1, progress * 1.4) }}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`${card.name} 简介`}
      >
        <button className="info-panel-close" onClick={close} title="收起（Esc）">✕</button>

        <header className="info-panel-head">
          <span className="info-panel-kind" style={{ color: kind?.color ?? 'var(--gold)' }}>
            {KIND_GLYPH[card.kind] ?? '史'} · {kindLabel}
          </span>
          <h2>{card.name}</h2>
          {card.subtitle && <div className="info-panel-subtitle">{card.subtitle}</div>}
          <div className="info-panel-meta">
            {card.era && <span>{card.era}</span>}
            {card.tags?.slice(0, 4).map((t) => (
              <span key={t} className="info-panel-tag">{t}</span>
            ))}
          </div>
        </header>

        <div className="info-panel-rule" />

        {card.summary && <p className="info-panel-summary">{card.summary}</p>}

        <div className="info-panel-body" ref={bodyRef}>
          {(card.details || card.summary || '这张卡还没有写详细简介。')
            .split(/\n{1,}/)
            .filter(Boolean)
            .map((para, i) => <p key={i}>{para}</p>)}
        </div>

        {card.stats?.length ? (
          <div className="info-panel-stats">
            {card.stats.map((s) => (
              <div key={s.label}>
                <div className="label">{s.label}</div>
                <div className="value">{s.value}</div>
              </div>
            ))}
          </div>
        ) : null}

        {card.caption && <div className="info-panel-caption">{card.caption}</div>}
      </aside>
    </>
  );
}
