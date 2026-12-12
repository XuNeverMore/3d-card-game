import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Card } from '../core/schema';
import { briefIntro } from '../core/cardText';
import { PALETTE_META } from '../core/schema';
import { CARD_ASPECT } from '../core/cardMetrics';
import { api } from '../api';
import { downloadBlob } from './download';
import {
  getBackCanvas, getCardCanvas, loadPortrait, loadStyle,
  subscribePortraits, subscribeStyles, TEX_W,
  loadDeckStyles, resolveStyleId, resolveCardArt, subscribeDeckStyles,
  loadBackStyles, subscribeBackStyles,
} from '../three/cardTexture';

const clampZoom = (zoom: number) => Math.min(2.5, Math.max(0.5, zoom));
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** 卡名里可能带路径分隔符等文件名非法字符，导出前先洗一遍 */
const safeFileName = (name: string) =>
  (name.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '') || 'card').slice(0, 60);

/** 立体查看：正反面都走与项目内 3D 卡面相同的 canvas 渲染，保证牌库看到的是同一张脸 */
export function CardViewer({ card, deckId, onClose, onCardChange }: {
  card: Card;
  deckId: string;
  onClose: () => void;
  onCardChange?: (card: Card) => void;
}) {
  const initial = { x: -5, y: -12, zoom: 1 };
  const [pose, setPose] = useState(initial);
  // 改名后本浮层立即用新名字，不等父层刷新
  const [current, setCurrent] = useState<Card>(card);
  const [draftName, setDraftName] = useState(card.name);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const reverse = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, Point>());
  // 牌库索引异步到位后，介绍文字也要跟着刷新
  const [, setDeckTick] = useState(0);
  useEffect(() => subscribeDeckStyles(() => setDeckTick((t) => t + 1)), []);
  const info = { ...resolveCardArt(current), name: current.name };

  // 父层牌库刷新换掉卡对象时同步；id/name 没变则保留本浮层的编辑态
  useEffect(() => {
    setCurrent(card);
    setDraftName(card.name);
    setEditing(false);
    setError('');
  }, [card.id, card.name]);

  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

  // 放大查看时卡牌在屏幕上最宽约 360px，再放大到 250% 就是 900 CSS px；
  // 1024 宽的卡面贴图在这个尺度下会明显发糊。这里按「实际像素宽度 × 设备像素比」
  // 取一个够用的绘制分辨率（2048 上限），卡面文字与金线近看依然锐利。
  const modelW = Math.min(360, typeof window === 'undefined' ? 360 : window.innerWidth * 0.46);
  const dpr = typeof window === 'undefined' ? 2 : Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const viewW = Math.min(2048, Math.max(TEX_W, Math.round(modelW * 2.5 * dpr / 128) * 128));
  const viewH = Math.round(viewW / CARD_ASPECT);

  // 正反两面统一绘制：立绘 / 样式异步加载完成后重画
  useEffect(() => {
    const draw = () => {
      const source = resolveCardArt(current);
      const face = front.current;
      const back = reverse.current;
      if (!face || !back) return;
      const fctx = face.getContext('2d');
      const bctx = back.getContext('2d');
      if (!fctx || !bctx) return;
      fctx.imageSmoothingQuality = 'high';
      bctx.imageSmoothingQuality = 'high';
      fctx.clearRect(0, 0, face.width, face.height);
      bctx.clearRect(0, 0, back.width, back.height);
      // 直接按查看画布的分辨率绘制卡面：不是把 1024 的位图拉大，而是重新画一遍
      fctx.drawImage(getCardCanvas({ ...source, name: current.name }, { width: face.width }), 0, 0);
      bctx.drawImage(getBackCanvas('ink', source.faction ?? null, back.width), 0, 0);
    };
    draw();
    const source = resolveCardArt(current);
    if (source.portrait) loadPortrait(source.portrait);
    const loadCardStyle = () => {
      const id = resolveStyleId(resolveCardArt(current));
      if (id) void loadStyle(id);
    };
    loadCardStyle();
    void loadDeckStyles();
    void loadBackStyles();
    const offPortrait = subscribePortraits(draw);
    const offStyle = subscribeStyles(draw);
    const offBack = subscribeBackStyles(draw);
    const offDeck = subscribeDeckStyles(() => {
      const rc = resolveCardArt(current);
      if (rc.portrait) loadPortrait(rc.portrait);
      loadCardStyle();
      draw();
    });
    return () => { offPortrait(); offStyle(); offDeck(); offBack(); };
  }, [current, viewW, viewH]);

  useEffect(() => {
    const modal = dialog.current!;
    const surface = stage.current!;
    modal.showModal();
    surface.focus();
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1);
      setPose((p) => ({ ...p, zoom: clampZoom(p.zoom * Math.exp(-delta * 0.0015)) }));
    };
    surface.addEventListener('wheel', wheel, { passive: false });
    return () => {
      surface.removeEventListener('wheel', wheel);
      modal.close();
    };
  }, []);

  function move(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    const last = points.get(event.pointerId);
    if (!last) return;
    const next = { x: event.clientX, y: event.clientY };
    points.set(event.pointerId, next);
    if (points.size === 1) {
      setPose((p) => ({ ...p, x: p.x - (next.y - last.y) * 0.55, y: p.y + (next.x - last.x) * 0.55 }));
    } else if (points.size === 2) {
      const other = [...points.entries()].find(([id]) => id !== event.pointerId)![1];
      const previous = distance(last, other);
      if (previous > 1) setPose((p) => ({ ...p, zoom: clampZoom(p.zoom * distance(next, other) / previous) }));
    }
  }
  const zoomBy = (factor: number) => setPose((p) => ({ ...p, zoom: clampZoom(p.zoom * factor) }));

  const startEdit = () => { setDraftName(current.name); setError(''); setEditing(true); };
  const cancelEdit = () => { setDraftName(current.name); setError(''); setEditing(false); };
  const saveName = async () => {
    const name = draftName.trim();
    if (!name) { setError('名称不能为空'); return; }
    if (name === current.name) { setEditing(false); return; }
    setSaving(true);
    setError('');
    try {
      // 同名卡靠 id 定位，不能按名字找
      const savedDeck = await api.renameCard(deckId, current.id, name);
      const serverCard = savedDeck.cards.find((item) => item.id === current.id);
      const next = serverCard ? { ...current, ...serverCard } : { ...current, name };
      setCurrent(next);
      setDraftName(next.name);
      setEditing(false);
      onCardChange?.(next);
      // 牌库索引存着旧名字，会盖回卡面；强制重取并通知所有预览重画
      await loadDeckStyles(true);
    } catch (err) {
      setError(`保存失败：${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(current.id);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('复制失败，请手动选中 ID 复制');
    }
  };
  // 下载卡牌：直接拿预览画布导 PNG，所见即所得（立绘、边框、装饰、姓名印章都已画在上面）。
  // 画布本身按屏幕像素密度渲染到 1024~2048 宽，比浏览器里看到的卡片清晰得多。
  const downloadCard = async () => {
    const canvas = front.current;
    if (!canvas || downloading) return;
    setDownloading(true);
    setError('');
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('画布导出失败');
      downloadBlob(blob, `${safeFileName(current.name)}.png`);
    } catch (err) {
      setError(`下载失败：${(err as Error).message}`);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <dialog className="card-viewer" ref={dialog} aria-labelledby="viewer-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header>
        <h2 id="viewer-title">{info.name}</h2>
        <div className="viewer-head-actions">
          <button className="btn small" onClick={() => void downloadCard()} disabled={downloading}
            title="把这张卡面导出成 PNG 图片">
            {downloading ? '导出中…' : '⤓ 下载卡牌'}
          </button>
          <button className="btn" onClick={onClose}>关闭</button>
        </div>
      </header>
      <div className="viewer-layout">
        <div className="viewer-primary">
          <div className="viewer-stage" ref={stage} tabIndex={0} aria-label="拖动旋转，滚轮或双指缩放，方向键旋转"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            }}
            onPointerMove={move} onLostPointerCapture={(event) => pointers.current.delete(event.pointerId)}
            onKeyDown={(event) => {
              const turns: Record<string, [number, number]> = { ArrowLeft: [0, -15], ArrowRight: [0, 15], ArrowUp: [15, 0], ArrowDown: [-15, 0] };
              const turn = turns[event.key];
              if (turn) {
                event.preventDefault();
                setPose((p) => ({ ...p, x: p.x + turn[0], y: p.y + turn[1] }));
              }
            }}>
            <div
              className="viewer-model"
              style={{
                transform: `scale(${pose.zoom}) rotateX(${pose.x}deg) rotateY(${pose.y}deg)`,
                // 荧光边缘的颜色跟随调色板的辉光色
                ['--glow' as string]: PALETTE_META.ink.glow,
              }}
            >
              <canvas className="viewer-front" ref={front} width={viewW} height={viewH} aria-label={info.name} />
              <canvas className="viewer-back" ref={reverse} width={viewW} height={viewH} aria-label="统一卡背" />
              {/* 卡牌侧边：一圈贴在卡边的圆角描边，斜看时跟着卡面圆角走，不会在角上戳出直角 */}
              <i className="viewer-rim" aria-hidden />
              {/* 荧光边缘：贴着卡牌轮廓的一圈辉光（贴在卡面上，随卡片一起旋转） */}
              <i className="viewer-glow" aria-hidden />
            </div>
          </div>
          <footer className="viewer-controls">
            <span>拖动旋转 · 滚轮或双指缩放</span>
            <button className="btn small" onClick={() => zoomBy(1 / 1.2)} disabled={pose.zoom <= 0.5}>缩小</button>
            <output>{Math.round(pose.zoom * 100)}%</output>
            <button className="btn small" onClick={() => zoomBy(1.2)} disabled={pose.zoom >= 2.5}>放大</button>
            <button className="btn small" onClick={() => setPose((p) => ({ ...p, y: p.y + 180 }))}>翻面</button>
            <button className="btn small" onClick={() => setPose(initial)}>复位</button>
          </footer>
        </div>
        <section className="viewer-info" aria-label={`${info.name} 介绍`}>
          <div className="viewer-info-head">
            {editing ? (
              <div className="viewer-name-edit">
                <input className="viewer-name-input" autoFocus aria-label="卡牌名称" value={draftName}
                  maxLength={48} disabled={saving}
                  onChange={(event) => setDraftName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') { event.preventDefault(); void saveName(); }
                    else if (event.key === 'Escape') { event.preventDefault(); cancelEdit(); }
                  }} />
                <button className="btn small primary" onClick={() => void saveName()} disabled={saving || !draftName.trim()}>保存</button>
                <button className="btn small" onClick={cancelEdit} disabled={saving}>取消</button>
              </div>
            ) : (
              <>
                <h3>{info.name}</h3>
                <button className="btn small ghost" onClick={startEdit}>编辑名称</button>
              </>
            )}
            {info.subtitle && <span>{info.subtitle}</span>}
          </div>
          {error && <p className="viewer-name-error" role="alert">{error}</p>}
          <div className="viewer-card-id">
            <span>卡牌 ID</span>
            <code title={current.id}>{current.id}</code>
            <button className="btn small ghost" onClick={() => void copyId()}>{copied ? '已复制' : '复制'}</button>
          </div>
          <div className="viewer-info-meta">
            {info.era && <span>{info.era}</span>}
            {info.tags?.slice(0, 6).map((tag) => <span key={tag}>#{tag}</span>)}
          </div>
          {info.summary && <p className="viewer-info-summary">{info.summary}</p>}
          <div className="viewer-info-details">
            <p>{briefIntro(info.details || info.summary) || '这张卡还没有写详细简介。'}</p>
          </div>
          {info.stats?.length ? (
            <div className="viewer-info-stats">
              {info.stats.map((stat) => (
                <div key={stat.label}>
                  <span>{stat.label}</span>
                  <strong>{stat.value}</strong>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </dialog>
  );
}
