'use client';

/**
 * 卡面样式管理：只负责「正面」——正面框、右下角装饰物、姓名印章。
 *
 * 卡背已经从卡面样式里拆出去，成为独立的 BackStyle：一套卡背归属一个势力，
 * 卡片按自己的所属势力自动匹配（见 /backs 页）。所以这里不再有背面 Tab，
 * 也没有「应用到牌库全部卡片」——卡面由每张卡自己选样式。
 */

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import Link from 'next/link';
import type { Card, CardStyle } from '../core/schema';
import {
  DEFAULT_NAME_SEAL_INSET,
  DEFAULT_NAME_SEAL_PAD_X, DEFAULT_NAME_SEAL_PAD_Y, MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD,
  DEFAULT_NAME_SEAL_TEXT, normalizeNameSealText,
} from '../core/schema';
import { api } from '../api';
import {
  drawCard, TEX_W, TEX_H, cardSize,
  nameSealLayout, decorationLayout, type CardStyleArt,
} from '../cards/cardArt';
import { BrandHome } from './BrandHome';
import { TextStyleFields } from '@/components/text-editor/TextStyleFields';
import { ensureFont } from '../lib/fonts/ensure-font';
import { toast, useToast } from './toast';

type Slot = 'frontFrame' | 'back' | 'decoration';

/** 画布上可拖拽的元素 */
type DragTarget = 'seal' | 'decoration';

/** 预览宽度（CSS 像素） */
const PREVIEW_W = 300;
/** 位置最小粒度：卡宽/卡高的 0.5% */
const POS_STEP = 0.005;
const snapPos = (v: number) => Math.round(v / POS_STEP) * POS_STEP;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 取样式上的姓名印章配置，缺省值与其他渲染链路保持一致 */
const nameSealOf = (s: CardStyle) => ({
  insetX: s.nameSeal?.insetX ?? DEFAULT_NAME_SEAL_INSET,
  insetY: s.nameSeal?.insetY ?? DEFAULT_NAME_SEAL_INSET,
  padX: s.nameSeal?.padX ?? DEFAULT_NAME_SEAL_PAD_X,
  padY: s.nameSeal?.padY ?? DEFAULT_NAME_SEAL_PAD_Y,
  text: normalizeNameSealText(s.nameSeal?.text),
});

/** 把样式里的数值项摊平成绘制/布局用的参数（不含图片） */
const artMetricsOf = (s: CardStyle): CardStyleArt => ({
  decorationScale: s.decoration?.scale,
  decorationVisible: s.decoration?.visible,
  decorationOffsetX: s.decoration?.offsetX,
  decorationOffsetY: s.decoration?.offsetY,
  nameSealInsetX: s.nameSeal?.insetX,
  nameSealInsetY: s.nameSeal?.insetY,
  nameSealPadX: s.nameSeal?.padX,
  nameSealPadY: s.nameSeal?.padY,
  nameSealText: s.nameSeal?.text,
});

function loadImage(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const SAMPLE_CARD: Card = {
  id: 'preview-card', kind: 'person', name: '曹操', subtitle: '汉丞相 · 魏王',
  era: '东汉 · 155—220', portrait: '/api/card-media/68bbe3a57c6bb6ebfbceb62b2820239111bb8364336c',
};

/** 画布上的拖拽热区示意框（纯展示，不接收指针事件） */
function DragBox({ box, label, color, active }: {
  box: { x: number; y: number; w: number; h: number };
  label: string;
  color: string;
  active: boolean;
}) {
  return (
    <div style={{
      position: 'absolute',
      left: `${(box.x / TEX_W) * 100}%`,
      top: `${(box.y / TEX_H) * 100}%`,
      width: `${(box.w / TEX_W) * 100}%`,
      height: `${(box.h / TEX_H) * 100}%`,
      // 用 outline 而不是 border：印章热区与印章本身等大，画在框上会被自身边框盖住
      outline: `1px dashed ${color}`,
      outlineOffset: 2,
      boxShadow: '0 0 0 1px rgba(0,0,0,.45)',
      borderRadius: 4,
      background: active ? 'rgba(201,168,106,.16)' : 'transparent',
      opacity: active ? 1 : 0.85,
      transition: 'opacity .12s, background .12s',
    }}>
      <span style={{
        position: 'absolute', top: -15, left: -1,
        fontSize: 9, lineHeight: '13px', padding: '0 3px', borderRadius: 3,
        color: '#141210', background: color, whiteSpace: 'nowrap',
        opacity: active ? 1 : 0,
      }}>{label}</span>
    </div>
  );
}

export function StylesPage() {
  const [styles, setStyles] = useState<CardStyle[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<CardStyle | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  // 预览底图只用于看效果，不写进样式数据
  const [previewImage, setPreviewImage] = useState<HTMLImageElement | null>(null);
  // 布局用：边框图是否已就绪、装饰物高宽比
  const [frameReady, setFrameReady] = useState(false);
  const [decoAspect, setDecoAspect] = useState<number | null>(null);
  // 拖拽态
  const [dragging, setDragging] = useState<DragTarget | null>(null);
  const [hover, setHover] = useState<DragTarget | null>(null);
  const dragRef = useRef<{
    target: DragTarget;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    scaleX: number;
    scaleY: number;
    startInsetX: number;
    startInsetY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);
  const imgCache = useRef<Map<string, Promise<HTMLImageElement | null>>>(new Map());
  const frontRef = useRef<HTMLCanvasElement>(null);
  const toasts = useToast((s) => s.items);

  const refresh = useCallback(async () => {
    try {
      const list = await api.listStyles();
      setStyles(list);
      setSelectedId((current) => current && list.some((s) => s.id === current) ? current : (list[0]?.id ?? ''));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const selected = styles.find((s) => s.id === selectedId) ?? null;
  const current = draft ?? selected;

  /** 图片按 URL 缓存，拖拽时反复重绘不再重新解码 */
  const loadCached = useCallback((url?: string) => {
    if (!url) return Promise.resolve<HTMLImageElement | null>(null);
    const cache = imgCache.current;
    let p = cache.get(url);
    if (!p) { p = loadImage(url); cache.set(url, p); }
    return p;
  }, []);

  /* ---------------------------- 预览：正面 ---------------------------- */
  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    void (async () => {
      const [portrait, frame, deco] = await Promise.all([
        previewImage ? Promise.resolve(previewImage) : loadCached(SAMPLE_CARD.portrait),
        loadCached(current.frontFrame),
        loadCached(current.decoration?.asset),
      ]);
      if (cancelled) return;
      setFrameReady(!!frame);
      setDecoAspect(deco ? deco.naturalHeight / deco.naturalWidth : null);
      const paint = () => {
        const fc = frontRef.current?.getContext('2d');
        if (fc) drawCard(fc, SAMPLE_CARD, {
          image: portrait,
          style: {
            ...artMetricsOf(current),
            frame, decoration: current.decoration?.visible ? deco : null,
          },
        });
      };
      paint();
      // 印文字体按需加载：首帧先用兜底字形，字体到位后再重画一次
      const sealText = nameSealOf(current).text;
      void ensureFont(sealText.fontId, sealText.fontFamily, sealText.weight, sealText.fontVariant)
        .then((loaded) => { if (loaded && !cancelled) paint(); });
    })();
    return () => { cancelled = true; };
  }, [current, previewImage, loadCached]);


  /* --------------------------- 画布上的拖拽热区 --------------------------- */

  const metrics = current ? artMetricsOf(current) : null;
  const sealBox = metrics ? nameSealLayout(TEX_W, TEX_H, metrics, SAMPLE_CARD.name, frameReady) : null;
  const decoBox = metrics && current?.decoration?.visible && decoAspect
    ? decorationLayout(TEX_W, TEX_H, metrics, decoAspect)
    : null;

  const hitTest = (px: number, py: number): DragTarget | null => {
    // 手指/鼠标落在元素附近也能抓到，容差 1% 卡宽
    const pad = TEX_W * 0.01;
    const inside = (b: { x: number; y: number; w: number; h: number }) =>
      px >= b.x - pad && px <= b.x + b.w + pad && py >= b.y - pad && py <= b.y + b.h + pad;
    const hits: { target: DragTarget; box: { x: number; y: number; w: number; h: number } }[] = [];
    if (decoBox && inside(decoBox)) hits.push({ target: 'decoration', box: decoBox });
    if (sealBox && inside(sealBox)) hits.push({ target: 'seal', box: sealBox });
    if (hits.length <= 1) return hits[0]?.target ?? null;
    // 印章可以拖到装饰物上面：重叠时取中心更近的那个，否则印章被盖住就再也抓不到
    const dist = (b: { x: number; y: number; w: number; h: number }) =>
      Math.hypot(px - (b.x + b.w / 2), py - (b.y + b.h / 2));
    hits.sort((a, b) => dist(a.box) - dist(b.box));
    return hits[0].target;
  };

  const onCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!draft || busy) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = TEX_W / rect.width;
    const sy = TEX_H / rect.height;
    const target = hitTest((e.clientX - rect.left) * sx, (e.clientY - rect.top) * sy);
    if (!target) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      target, pointerId: e.pointerId,
      startClientX: e.clientX, startClientY: e.clientY,
      scaleX: sx, scaleY: sy,
      startInsetX: draft.nameSeal?.insetX ?? DEFAULT_NAME_SEAL_INSET,
      startInsetY: draft.nameSeal?.insetY ?? DEFAULT_NAME_SEAL_INSET,
      startOffsetX: draft.decoration?.offsetX ?? 0,
      startOffsetY: draft.decoration?.offsetY ?? 0,
    };
    setDragging(target);
    setHover(target);
  };

  const onCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      if (!draft) { if (hover) setHover(null); return; }
      const rect = e.currentTarget.getBoundingClientRect();
      const t = hitTest(
        (e.clientX - rect.left) * (TEX_W / rect.width),
        (e.clientY - rect.top) * (TEX_H / rect.height),
      );
      if (t !== hover) setHover(t);
      return;
    }
    const dx = (e.clientX - drag.startClientX) * drag.scaleX; // 贴图像素
    const dy = (e.clientY - drag.startClientY) * drag.scaleY;
    // 可拖范围的上界也压到 0.5% 网格上，保证存下来的位置都是 0.5% 的整数倍
    const gridFloor = (v: number) => Math.max(0, Math.floor(v / POS_STEP) * POS_STEP);
    if (drag.target === 'seal') {
      if (!sealBox) return;
      // 印章可在卡面内容区内任意拖动，只夹在「整枚印章不出卡」的范围内
      const maxInsetX = gridFloor(sealBox.maxInsetX);
      const maxInsetY = gridFloor(sealBox.maxInsetY);
      // 印章从右侧内金线往左量：指针右移 → 留白变小
      const insetX = clamp(snapPos(drag.startInsetX - dx / TEX_W), 0, maxInsetX);
      const insetY = clamp(snapPos(drag.startInsetY + dy / TEX_W), 0, maxInsetY);
      setDraft((d) => d ? { ...d, nameSeal: { ...nameSealOf(d), insetX, insetY } } : d);
    } else {
      if (!decoBox) return;
      const maxOffsetX = gridFloor((TEX_W - decoBox.w) / TEX_W);
      const maxOffsetY = gridFloor((TEX_H - decoBox.h) / TEX_H);
      // 装饰物从右/下边缘往内量：指针右移/下移 → 偏移变小
      const offsetX = clamp(snapPos(drag.startOffsetX - dx / TEX_W), 0, maxOffsetX);
      const offsetY = clamp(snapPos(drag.startOffsetY - dy / TEX_H), 0, maxOffsetY);
      setDraft((d) => d?.decoration ? { ...d, decoration: { ...d.decoration, offsetX, offsetY } } : d);
    }
  };

  const endDrag = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDragging(null);
    if (e.currentTarget.hasPointerCapture(drag.pointerId)) e.currentTarget.releasePointerCapture(drag.pointerId);
  };

  const beginEdit = () => { if (selected) setDraft(JSON.parse(JSON.stringify(selected))); };
  const cancelEdit = () => { setDraft(null); setCreating(false); };

  /** 点素材 / 拖印章会直接开始编辑：先摊开一份草稿，保存时才落盘 */
  const ensureDraft = (): CardStyle | null => {
    if (draft) return draft;
    if (!selected) return null;
    const base = JSON.parse(JSON.stringify(selected)) as CardStyle;
    setDraft(base);
    setCreating(false);
    return base;
  };

  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      if (creating) {
        const { id: _id, createdAt: _c, updatedAt: _u, ...payload } = draft;
        const saved = await api.createStyle(payload);
        await refresh();
        setSelectedId(saved.id);
        toast('样式已创建', 'ok');
      } else {
        const saved = await api.updateStyle(draft.id, draft);
        setStyles((prev) => prev.map((s) => s.id === saved.id ? saved : s));
        toast('样式已保存', 'ok');
      }
      setDraft(null);
      setCreating(false);
    } catch (err) {
      toast(`保存失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File, slot: Slot) => {
    const base = draft ?? ensureDraft();
    if (!base || file.size > 50 * 1024 * 1024) {
      if (file.size > 50 * 1024 * 1024) toast('文件过大', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/card-media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      if (slot === 'decoration') {
        setDraft({ ...base, decoration: {
          asset: result.url,
          scale: base.decoration?.scale ?? 0.42,
          visible: base.decoration?.visible ?? true,
          offsetX: base.decoration?.offsetX ?? 0,
          offsetY: base.decoration?.offsetY ?? 0,
        } });
      } else {
        setDraft({ ...base, frontFrame: result.url });
      }
      toast('素材已上传', 'ok');
    } catch (err) {
      toast(`上传失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  /** 上传一张图当预览底图：只影响当前页面预览，不写进样式 */
  const uploadPreview = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) { toast('文件过大', 'error'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/card-media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      const img = await loadImage(result.url);
      if (!img) throw new Error('图片无法解码');
      setPreviewImage(img);
      toast('预览底图已更新（仅本地预览）', 'ok');
    } catch (err) {
      toast(`上传失败：${(err as Error).message}`, 'error');
    } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!selected || busy) return;
    if (!confirm(`删除样式「${selected.name}」？牌库中引用它的卡会被清除样式。`)) return;
    setBusy(true);
    try {
      await api.deleteStyle(selected.id);
      await refresh();
      toast('样式已删除', 'ok');
    } catch (err) {
      toast(`删除失败：${(err as Error).message}`, 'error');
    } finally { setBusy(false); }
  };

  const previewW = PREVIEW_W;
  const previewH = cardSize(previewW).h;
  const cursor = !draft ? 'default' : dragging ? 'grabbing' : hover ? 'grab' : 'default';
  const sealText = current ? nameSealOf(current).text : null;

  return (
    <main className="library-page styles-page">
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <BrandHome />
          <h1 className="modal-title">卡面样式</h1>
          <span className="badge">正面框 · 装饰物 · 姓名印章</span>
        </div>
      </div>

      <div className="styles-toolbar" style={{ padding: '10px 20px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--line-soft)' }}>
        <button className="btn small primary" disabled={busy || !!draft} onClick={() => {
          setDraft({
            id: '', name: '新样式',
            decoration: { asset: '', scale: 0.42, visible: true, offsetX: 0, offsetY: 0 },
            nameSeal: {
              insetX: DEFAULT_NAME_SEAL_INSET, insetY: DEFAULT_NAME_SEAL_INSET,
              padX: DEFAULT_NAME_SEAL_PAD_X, padY: DEFAULT_NAME_SEAL_PAD_Y,
              text: { ...DEFAULT_NAME_SEAL_TEXT },
            },
          });
          setCreating(true);
        }}>+ 新建样式</button>
        <span className="hint" style={{ marginTop: 0 }}>样式列表在左侧，选中后可在右侧预览与调整</span>
        <div className="spacer" />
        {offline ? <span className="badge warn">服务端未连接</span> : <span className="badge ok">已连接</span>}
        <Link className="btn small" href="/library">前往牌库</Link>
      </div>

      <div className={`modal-body styles-body ${draft ? 'editing' : ''}`} style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 20 }}>
        {/* 样式列表 */}
        <aside className="styles-side" style={{ borderRight: '1px solid var(--line-soft)', paddingRight: 14 }}>
          <div className="field-label">样式列表 ({styles.length})</div>
          {styles.map((s) => (
            <button key={s.id} className={`btn small ${s.id === selectedId ? 'active' : ''}`}
              style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 6 }}
              onClick={() => { setSelectedId(s.id); setDraft(null); setCreating(false); }}>
              {s.name}
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                {s.decoration?.visible ? `装饰 ${Math.round((s.decoration?.scale ?? 0.42) * 100)}%` : '无装饰'}
              </div>
            </button>
          ))}
          {styles.length === 0 && <div className="hint">还没有样式，点「新建样式」开始。</div>}
        </aside>

        {/* 预览 + 编辑 */}
        <section className="styles-main">
          {current ? (
            <>
              {/* 当前样式的操作：跟随样式本身，不再挂到页面顶部 */}
              <div className="styles-heading" style={{
                display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                paddingBottom: 10, marginBottom: 12, borderBottom: '1px solid var(--line-soft)',
              }}>
                <span style={{ fontSize: 14, fontFamily: 'var(--font-serif)', letterSpacing: 1 }}>{current.name}</span>
                {draft && <span className="badge warn">{creating ? '新建中' : '编辑中'}</span>}
                <div className="spacer" />
                <button className="btn small" disabled={busy || !selected || !!draft} onClick={beginEdit}>编辑当前样式</button>
                <label className="btn small" style={{ cursor: 'pointer' }} title="上传一张图看当前样式的卡面效果，仅本地预览">
                  上传预览底图
                  <input type="file" hidden accept="image/png,image/webp,image/jpeg"
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadPreview(f); }} />
                </label>
                {previewImage && <button className="btn small ghost" disabled={busy} onClick={() => setPreviewImage(null)}>恢复默认预览</button>}
              </div>

              <div className="styles-subhead" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <span className="hint" style={{ marginTop: 0 }}>正面框 · 右下角装饰物 · 姓名印章</span>
                <div className="spacer" />
                <Link className="btn small" href="/backs">去编辑卡背</Link>
              </div>

              <div className="styles-edit">
                <div className="styles-preview">
                  <figure style={{ margin: 0 }}>
                    <div style={{ position: 'relative', width: previewW, height: previewH }}>
                      <canvas
                        ref={frontRef} width={TEX_W} height={TEX_H}
                        style={{
                          display: 'block', width: previewW, height: previewH,
                          border: '1px solid var(--line)', borderRadius: 10,
                          cursor, touchAction: 'none',
                        }}
                        onPointerDown={onCanvasPointerDown}
                        onPointerMove={onCanvasPointerMove}
                        onPointerUp={endDrag}
                        onPointerCancel={endDrag}
                        onPointerLeave={() => setHover(null)}
                      />
                      {draft && sealBox && (
                        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                          <DragBox box={sealBox} label="姓名印章" color="var(--gold-bright)"
                            active={dragging === 'seal' || (!dragging && hover === 'seal')} />
                          {decoBox && (
                            <DragBox box={decoBox} label="装饰物" color="var(--jade)"
                              active={dragging === 'decoration' || (!dragging && hover === 'decoration')} />
                          )}
                        </div>
                      )}
                    </div>
                    <figcaption className="hint" style={{ textAlign: 'center' }}>
                      {draft ? '拖动卡面虚线框调整印章 / 装饰物位置' : '正面预览'}
                    </figcaption>
                  </figure>
                </div>

                  <div className="styles-props">
                    <div className="field">
                      <div className="field-label">样式名称</div>
                      {draft
                        ? <input value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                        : <div style={{ fontSize: 14 }}>{current.name}</div>}
                    </div>

                    <div className="field">
                      <div className="field-label">
                        <span>装饰物</span>
                        {draft && current.decoration && (
                          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                            <input type="checkbox" checked={current.decoration.visible}
                              onChange={(e) => setDraft({ ...draft, decoration: { ...current.decoration!, visible: e.target.checked } })} />
                            显示
                          </label>
                        )}
                      </div>
                      {current.decoration ? (
                        <>
                          <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 6 }}>
                            位置：距右缘 {((current.decoration.offsetX ?? 0) * 100).toFixed(1)}% · 距底缘 {((current.decoration.offsetY ?? 0) * 100).toFixed(1)}%
                          </div>
                          <div className="field-label">大小：{Math.round(current.decoration.scale * 100)}% 卡宽</div>
                          {draft
                            ? <input type="range" min={0.15} max={0.8} step={0.01} value={current.decoration.scale}
                                onChange={(e) => setDraft({ ...draft, decoration: { ...current.decoration!, scale: Number(e.target.value) } })} />
                            : <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>点「编辑当前样式」可调整</div>}
                        </>
                      ) : <div className="hint" style={{ marginTop: 0 }}>这套样式还没有装饰物素材。</div>}
                    </div>

                    <div className="field" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }}>
                      <div className="field-label">姓名印章</div>
                      {sealBox && (
                        <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 6 }}>
                          位置：左 {((sealBox.x / TEX_W) * 100).toFixed(1)}% · 上 {((sealBox.y / TEX_H) * 100).toFixed(1)}%（占卡面宽/高）
                        </div>
                      )}
                      {([
                        ['padX', '印文左右内边距', MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD],
                        ['padY', '印文上下内边距', MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD],
                      ] as const).map(([key, label, min, max]) => {
                        const value = nameSealOf(current)[key];
                        return (
                          <div className="field" key={key}>
                            <div className="field-label">{label}：{(value * 100).toFixed(1)}% 卡宽</div>
                            {draft
                              ? <input type="range" min={min} max={max} step={0.001} value={value}
                                  onChange={(e) => setDraft({
                                    ...draft,
                                    nameSeal: { ...nameSealOf(draft), [key]: Number(e.target.value) },
                                  })} />
                              : <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>点「编辑当前样式」可调整</div>}
                          </div>
                        );
                      })}
                      <div className="hint" style={{ marginTop: 2 }}>内边距只改印章留白，不影响字号与字间距。</div>

                      {/* 印文样式：与文字编辑器「文本」页共用同一组属性，这里不提供动画 */}
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }}>
                        <div className="field-label">印文样式（复用文字编辑器 · 无动画）</div>
                        {draft && sealText ? (
                          <TextStyleFields
                            value={sealText}
                            unitLabel="卡面短边"
                            onChange={(patch) => setDraft({
                              ...draft,
                              nameSeal: {
                                ...nameSealOf(draft),
                                text: normalizeNameSealText({ ...sealText, ...patch }),
                              },
                            })}
                          />
                        ) : (
                          <div className="hint" style={{ marginTop: 0 }}>
                            {sealText
                              ? `${sealText.fontFamily} · 字号 卡面短边 ${sealText.size}% · 字间距 ${sealText.letterSpacing}%`
                              : '点「编辑当前样式」可调整印文'}
                          </div>
                        )}
                      </div>

                      {draft && (
                        <button className="btn small ghost" onClick={() => setDraft({
                          ...draft,
                          nameSeal: {
                            insetX: DEFAULT_NAME_SEAL_INSET, insetY: DEFAULT_NAME_SEAL_INSET,
                            padX: DEFAULT_NAME_SEAL_PAD_X, padY: DEFAULT_NAME_SEAL_PAD_Y,
                            text: { ...DEFAULT_NAME_SEAL_TEXT },
                          },
                        })}>恢复默认位置、内边距与印文样式</button>
                      )}
                    </div>

                    {draft && (
                      <div className="field" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }}>
                        <div className="field-label">正面素材</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {([['frontFrame', '正面框（透明开窗 PNG）'], ['decoration', '右下角装饰物（透明 PNG）']] as [Slot, string][]).map(([slot, label]) => (
                            <label key={slot} className="btn small" style={{ cursor: 'pointer', textAlign: 'center' }}>
                              {label}
                              <input type="file" hidden accept="image/png,image/webp,image/jpeg"
                                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f, slot); }} />
                            </label>
                          ))}
                        </div>
                        <div className="hint">素材按 2:3（1024×1536）制作最贴合；正面框与装饰物需为透明 PNG。</div>
                      </div>
                    )}
                  </div>
                </div>

              {!draft && selected && (
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line-soft)' }}>
                  <button className="btn small danger" disabled={busy} onClick={() => void remove()}>删除此样式</button>
                </div>
              )}
            </>
          ) : (
            <div className="empty">选择或新建一个样式</div>
          )}
        </section>
      </div>

      {/* 编辑态操作常驻页面底部，不随右侧属性滚动 */}
      {draft && (
        <div className="styles-footer">
          <button className="btn small primary" disabled={busy} onClick={() => void save()}>{busy ? '保存中…' : '保存'}</button>
          <button className="btn small" disabled={busy} onClick={cancelEdit}>取消</button>
          <span className="hint" style={{ marginTop: 6 }}>改动保存后立即生效</span>
        </div>
      )}

      <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </main>
  );
}
