'use client';

/** 卡面样式管理：浏览样式、预览、调装饰物大小/显隐、新建、应用、删除 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Card, CardStyle } from '../core/schema';
import {
  DEFAULT_NAME_SEAL_INSET, MAX_NAME_SEAL_INSET,
  DEFAULT_NAME_SEAL_PAD_X, DEFAULT_NAME_SEAL_PAD_Y, MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD,
} from '../core/schema';
import { api } from '../api';
import { drawCard, drawBack, TEX_W, TEX_H, cardSize } from '../cards/cardArt';
import { BrandHome } from './BrandHome';
import { toast, useToast } from './toast';

type Slot = 'frontFrame' | 'back' | 'decoration';

/** 取样式上的姓名印章配置，缺省值与其他渲染链路保持一致 */
const nameSealOf = (s: CardStyle) => ({
  insetX: s.nameSeal?.insetX ?? DEFAULT_NAME_SEAL_INSET,
  insetY: s.nameSeal?.insetY ?? DEFAULT_NAME_SEAL_INSET,
  padX: s.nameSeal?.padX ?? DEFAULT_NAME_SEAL_PAD_X,
  padY: s.nameSeal?.padY ?? DEFAULT_NAME_SEAL_PAD_Y,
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

export function StylesPage() {
  const [styles, setStyles] = useState<CardStyle[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<CardStyle | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  // 预览底图只用于看效果，不写进样式数据
  const [previewImage, setPreviewImage] = useState<HTMLImageElement | null>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);
  const backRef = useRef<HTMLCanvasElement>(null);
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

  // 预览：按当前（可能是草稿）样式实时画卡面与卡背
  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    void (async () => {
      const [portrait, frame, deco, back] = await Promise.all([
        previewImage ? Promise.resolve(previewImage) : loadImage(SAMPLE_CARD.portrait),
        loadImage(current.frontFrame),
        loadImage(current.decoration?.asset), loadImage(current.back),
      ]);
      if (cancelled) return;
      const fc = frontRef.current?.getContext('2d');
      if (fc) drawCard(fc, SAMPLE_CARD, {
        image: portrait,
        style: {
          frame, decoration: current.decoration?.visible ? deco : null,
          decorationScale: current.decoration?.scale,
          decorationVisible: current.decoration?.visible,
          decorationOffsetX: current.decoration?.offsetX,
          decorationOffsetY: current.decoration?.offsetY,
          nameSealInsetX: current.nameSeal?.insetX,
          nameSealInsetY: current.nameSeal?.insetY,
          nameSealPadX: current.nameSeal?.padX,
          nameSealPadY: current.nameSeal?.padY,
        },
      });
      const bc = backRef.current?.getContext('2d');
      if (bc) drawBack(bc, TEX_W, TEX_H, 'ink', back);
    })();
    return () => { cancelled = true; };
  }, [current, previewImage]);

  const beginEdit = () => { if (selected) setDraft(JSON.parse(JSON.stringify(selected))); };
  const cancelEdit = () => setDraft(null);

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
    if (!draft || file.size > 50 * 1024 * 1024) { toast('文件过大', 'error'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/card-media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      if (slot === 'decoration') {
        setDraft({ ...draft, decoration: {
          asset: result.url,
          scale: draft.decoration?.scale ?? 0.42,
          visible: draft.decoration?.visible ?? true,
          offsetX: draft.decoration?.offsetX ?? 0,
          offsetY: draft.decoration?.offsetY ?? 0,
        } });
      } else {
        setDraft({ ...draft, [slot]: result.url });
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

  const apply = async () => {
    if (!selected || busy) return;
    if (!confirm(`把「${selected.name}」同步到牌库全部卡片？每张卡会记录对该样式的引用。`)) return;
    setBusy(true);
    try {
      const r = await api.applyStyle(selected.id);
      toast(`已同步 ${r.cards} 张卡（${r.decks} 个牌组）`, 'ok');
    } catch (err) {
      toast(`同步失败：${(err as Error).message}`, 'error');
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

  const previewW = 300;
  const previewH = cardSize(previewW).h;

  return (
    <main className="library-page">
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <BrandHome />
          <h1 className="modal-title">卡面样式</h1>
          <span className="badge">卡背 · 正面框 · 装饰物 · 姓名印章（位置/内边距可调）</span>
        </div>
      </div>

      <div style={{ padding: '10px 20px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--line-soft)' }}>
        <button className="btn small primary" disabled={busy || !!draft} onClick={() => {
          setDraft({
            id: '', name: '新样式',
            decoration: { asset: '', scale: 0.42, visible: true, offsetX: 0, offsetY: 0 },
            nameSeal: {
              insetX: DEFAULT_NAME_SEAL_INSET, insetY: DEFAULT_NAME_SEAL_INSET,
              padX: DEFAULT_NAME_SEAL_PAD_X, padY: DEFAULT_NAME_SEAL_PAD_Y,
            },
          });
          setCreating(true);
        }}>+ 新建样式</button>
        <button className="btn small" disabled={busy || !selected || !!draft} onClick={beginEdit}>编辑当前样式</button>
        <label className="btn small" style={{ cursor: 'pointer' }} title="上传一张图看当前样式的卡面效果，仅本地预览">
          上传预览底图
          <input type="file" hidden accept="image/png,image/webp,image/jpeg"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadPreview(f); }} />
        </label>
        {previewImage && <button className="btn small ghost" disabled={busy} onClick={() => setPreviewImage(null)}>恢复默认预览</button>}
        <button className="btn small primary" disabled={busy || !selected} onClick={() => void apply()}>应用到牌库全部卡片</button>
        <div className="spacer" />
        {offline ? <span className="badge warn">服务端未连接</span> : <span className="badge ok">已连接</span>}
        <Link className="btn small" href="/library">前往牌库</Link>
      </div>

      <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 20 }}>
        {/* 样式列表 */}
        <aside style={{ borderRight: '1px solid var(--line-soft)', paddingRight: 14 }}>
          <div className="field-label">样式列表 ({styles.length})</div>
          {styles.map((s) => (
            <button key={s.id} className={`btn small ${s.id === selectedId ? 'active' : ''}`}
              style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 6 }}
              onClick={() => { setSelectedId(s.id); setDraft(null); }}>
              {s.name}
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{s.decoration?.visible ? `装饰 ${Math.round((s.decoration?.scale ?? 0.42) * 100)}%` : '无装饰'}</div>
            </button>
          ))}
          {styles.length === 0 && <div className="hint">还没有样式，点「新建样式」开始。</div>}
        </aside>

        {/* 预览 + 编辑 */}
        <section>
          {current ? (
            <>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                <figure style={{ margin: 0 }}>
                  <canvas ref={frontRef} width={TEX_W} height={TEX_H} style={{ width: previewW, height: previewH, border: '1px solid var(--line)', borderRadius: 10 }} />
                  <figcaption className="hint" style={{ textAlign: 'center' }}>正面预览</figcaption>
                </figure>
                <figure style={{ margin: 0 }}>
                  <canvas ref={backRef} width={TEX_W} height={TEX_H} style={{ width: previewW, height: previewH, border: '1px solid var(--line)', borderRadius: 10 }} />
                  <figcaption className="hint" style={{ textAlign: 'center' }}>卡背预览</figcaption>
                </figure>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div className="field">
                    <div className="field-label">样式名称</div>
                    {draft
                      ? <input value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                      : <div style={{ fontSize: 14 }}>{current.name}</div>}
                  </div>
                  <div className="field">
                    <div className="field-label">装饰物显示</div>
                    {draft && current.decoration
                      ? <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <input type="checkbox" checked={current.decoration.visible}
                            onChange={(e) => setDraft({ ...draft, decoration: { ...current.decoration!, visible: e.target.checked } })} />
                          显示右下角装饰物（关闭时恢复 ⓘ 入口）
                        </label>
                      : <div style={{ fontSize: 12 }}>{current.decoration?.visible ? '显示' : '隐藏'}</div>}
                  </div>
                  {current.decoration && (
                    <>
                      <div className="field">
                        <div className="field-label">装饰物大小：{Math.round(current.decoration.scale * 100)}% 卡宽</div>
                        {draft
                          ? <input type="range" min={0.15} max={0.8} step={0.01} value={current.decoration.scale}
                              onChange={(e) => setDraft({ ...draft, decoration: { ...current.decoration!, scale: Number(e.target.value) } })} />
                          : <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>点「编辑当前样式」可调整</div>}
                      </div>
                      {([
                        ['offsetX', '水平位置（离右边缘）'],
                        ['offsetY', '垂直位置（离底边缘）'],
                      ] as const).map(([key, label]) => (
                        <div className="field" key={key}>
                          <div className="field-label">{label}：{Math.round((current.decoration?.[key] ?? 0) * 100)}%</div>
                          {draft
                            ? <input type="range" min={0} max={1} step={0.01} value={current.decoration?.[key] ?? 0}
                                onChange={(e) => setDraft({
                                  ...draft,
                                  decoration: { ...current.decoration!, [key]: Number(e.target.value) },
                                })} />
                            : <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>点「编辑当前样式」可调整</div>}
                        </div>
                      ))}
                    </>
                  )}
                  <div className="field" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }}>
                    <div className="field-label">姓名印章 · 位置与内边距</div>
                    {([
                      ['insetX', '距内边框右边', 0, MAX_NAME_SEAL_INSET],
                      ['insetY', '距内边框上边', 0, MAX_NAME_SEAL_INSET],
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
                    {draft && (
                      <button className="btn small ghost" onClick={() => setDraft({
                        ...draft,
                        nameSeal: {
                          insetX: DEFAULT_NAME_SEAL_INSET, insetY: DEFAULT_NAME_SEAL_INSET,
                          padX: DEFAULT_NAME_SEAL_PAD_X, padY: DEFAULT_NAME_SEAL_PAD_Y,
                        },
                      })}>恢复默认位置与内边距</button>
                    )}
                  </div>
                  {draft && (
                    <>
                      <div className="field">
                        <div className="field-label">素材替换</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {([['frontFrame', '正面框（透明开窗 PNG）'], ['back', '卡背（PNG）'], ['decoration', '右下角装饰物（透明 PNG）']] as [Slot, string][]).map(([slot, label]) => (
                            <label key={slot} className="btn small" style={{ cursor: 'pointer', textAlign: 'center' }}>
                              {label}
                              <input type="file" hidden accept="image/png,image/webp,image/jpeg"
                                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f, slot); }} />
                            </label>
                          ))}
                        </div>
                        <div className="hint">素材按 2:3（1024×1536）制作最贴合；正面框与装饰物需为透明 PNG。</div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                        <button className="btn small primary" disabled={busy} onClick={() => void save()}>{busy ? '保存中…' : '保存'}</button>
                        <button className="btn small" disabled={busy} onClick={cancelEdit}>取消</button>
                      </div>
                    </>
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

      <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </main>
  );
}
