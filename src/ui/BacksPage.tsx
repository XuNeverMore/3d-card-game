'use client';

/**
 * 卡背样式管理：卡背与卡面彻底分开，一套卡背归属一个势力。
 *
 * 卡片按自己的「所属势力」自动匹配卡背：魏的牌用「魏」这份，没有势力（或该势力
 * 还没建卡背）的用「通用」那份。所以这里的列表就是「势力 → 卡背」的对照表，
 * 名称直接用势力名，不单独起名 —— 这样牌堆一跳牌，背面自然按势力分开。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { BackStyle, InkArtConfig } from '../core/schema';
import {
  BACK_PRESETS, BACK_PRESET_META,
  FACTION_SUGGESTIONS, MAX_FACTION_CHARS,
  FACTION_COLORS, DEFAULT_FACTION_COLOR, DEFAULT_BACK_NAME,
  resolveFactionDisk,
} from '../core/schema';
import { api } from '../api';
import { drawBack, TEX_W, TEX_H, cardSize } from '../cards/cardArt';
import { INK_SERIES, drawInkThumb } from '../cards/inkArt';
import { BrandHome } from './BrandHome';
import { toast, useToast } from './toast';

const PREVIEW_W = 300;

/** 程序插画缩略图：卡背代码预设直接取自这里 */
function PresetThumb({ preset, width = 132 }: { preset: string; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round((width * TEX_H) / TEX_W);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const series = INK_SERIES.find((s) => s.id === preset);
    if (!series) return;
    const cfg: InkArtConfig = {
      series: series.id,
      variant: series.variants[0]?.id ?? '',
      palette: 'ink',
      animated: false,
    };
    drawInkThumb(ctx, cfg, cv.width, cv.height, 0.9);
  }, [preset]);
  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6, border: '1px solid var(--line-soft)' }}
    />
  );
}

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

/** 卡背名：就是势力名，通用卡背叫「通用」 */
const nameOf = (faction?: string) => (faction?.trim() ? faction.trim() : DEFAULT_BACK_NAME);

export function BacksPage() {
  const [backs, setBacks] = useState<BackStyle[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<BackStyle | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [imgTick, setImgTick] = useState(0);
  const imgCache = useRef<Map<string, Promise<HTMLImageElement | null>>>(new Map());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const toasts = useToast((s) => s.items);

  const refresh = useCallback(async () => {
    try {
      const list = await api.listBackStyles();
      setBacks(list);
      setSelectedId((current) => current && list.some((b) => b.id === current) ? current : (list[0]?.id ?? ''));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const selected = backs.find((b) => b.id === selectedId) ?? null;
  // 列表按势力顺序排：魏蜀吴群汉晋，通用排最后（它不属于任何一个势力）
  const ordered = [...backs].sort((a, b) => {
    const ia = FACTION_SUGGESTIONS.indexOf((a.faction ?? '') as never);
    const ib = FACTION_SUGGESTIONS.indexOf((b.faction ?? '') as never);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name);
  });
  const current = draft ?? selected;
  const image = current?.mode === 'image' ? current.image : undefined;
  const preset = current?.mode === 'preset' ? current.preset : undefined;
  const faction = current?.faction?.trim() || '';
  const showFaction = current?.showFaction !== false && Boolean(faction);
  const disk = current?.disk
    ?? (current?.faction ? resolveFactionDisk(current.faction, null) : DEFAULT_FACTION_COLOR);

  // 预览只跟画面参数走：改名字/改开关时不必重启动画
  const backKey = current
    ? `${preset ?? ''}:${image ?? ''}:${disk}:${showFaction ? faction : ''}`
    : '';

  /* ------------------------------ 预览 ------------------------------ */
  useEffect(() => {
    if (!current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    let cancelled = false;
    let raf = 0;

    void (async () => {
      let img: HTMLImageElement | null = null;
      if (image) {
        const cache = imgCache.current;
        let p = cache.get(image);
        if (!p) { p = loadImage(image); cache.set(image, p); }
        img = await p;
      }
      if (cancelled || !ctx) return;

      const draw = (phase: number) => {
        drawBack(ctx, TEX_W, TEX_H, 'ink', img, null, phase,
          (preset as never) ?? null, showFaction ? faction : null, disk ?? null);
      };

      const animated = Boolean(preset && BACK_PRESET_META[preset as keyof typeof BACK_PRESET_META]?.animated);
      if (!animated) { draw(0); return; }

      const start = performance.now();
      let last = -Infinity;
      const loop = (now: number) => {
        if (cancelled) return;
        if (now - last >= 1000 / 24) {
          last = now;
          draw((now - start) / 1000);
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    })();

    return () => { cancelled = true; cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backKey, imgTick, current === null]);

  /* ------------------------------ 编辑 ------------------------------ */
  const beginEdit = () => { if (selected) setDraft(JSON.parse(JSON.stringify(selected))); };
  const cancelEdit = () => { setDraft(null); setCreating(false); };
  const ensureDraft = (): BackStyle | null => {
    if (draft) return draft;
    if (!selected) return null;
    const base = JSON.parse(JSON.stringify(selected)) as BackStyle;
    setDraft(base);
    setCreating(false);
    return base;
  };

  const patch = (next: Partial<BackStyle>) => {
    const base = draft ?? ensureDraft();
    if (!base) return;
    setDraft({ ...base, ...next });
  };

  /** 换势力：名称跟着势力走（这是"样式名 = 势力名"的落点），盘色也跟着回默认 */
  const setFaction = (value: string) => {
    const f = value.trim();
    patch({ faction: f || undefined, name: nameOf(f), disk: undefined });
  };

  const newBack = () => {
    setDraft({
      id: '', name: DEFAULT_BACK_NAME, faction: undefined,
      mode: 'preset', preset: BACK_PRESETS[0], showFaction: true,
    });
    setCreating(true);
  };

  const save = async () => {
    if (!draft || busy) return;
    if (draft.mode === 'image' && !draft.image) {
      toast('还没上传卡背图', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: nameOf(draft.faction),
        faction: draft.faction?.trim() || undefined,
        mode: draft.mode,
        preset: draft.mode === 'preset' ? (draft.preset ?? BACK_PRESETS[0]) : undefined,
        image: draft.mode === 'image' ? draft.image : undefined,
        disk: draft.disk,
        showFaction: draft.showFaction !== false,
      };
      if (creating || !draft.id) {
        await api.createBackStyle(payload);
        await refresh();
        toast('卡背已创建', 'ok');
      } else {
        const saved = await api.updateBackStyle(draft.id, payload);
        setBacks((prev) => prev.map((b) => b.id === saved.id ? saved : b));
        toast('卡背已保存', 'ok');
      }
      setDraft(null);
      setCreating(false);
      setImgTick((t) => t + 1);
    } catch (err) {
      toast(`保存失败：${(err as Error).message}`, 'error');
    } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!selected || busy) return;
    if (!confirm(`删除卡背「${selected.name}」？该势力的卡会自动用通用卡背。`)) return;
    setBusy(true);
    try {
      await api.deleteBackStyle(selected.id);
      await refresh();
      toast('卡背已删除', 'ok');
    } catch (err) {
      toast(`删除失败：${(err as Error).message}`, 'error');
    } finally { setBusy(false); }
  };

  const upload = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) { toast('文件过大', 'error'); return; }
    const base = draft ?? ensureDraft();
    if (!base) return;
    setBusy(true);
    try {
      const res = await fetch('/api/card-media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      setDraft({ ...base, mode: 'image', image: result.url });
      setImgTick((t) => t + 1);
      toast('卡背图已上传', 'ok');
    } catch (err) {
      toast(`上传失败：${(err as Error).message}`, 'error');
    } finally { setBusy(false); }
  };

  const previewW = PREVIEW_W;
  const previewH = cardSize(previewW).h;

  return (
    <main className="library-page">
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <BrandHome />
          <h1 className="modal-title">卡背样式</h1>
          <span className="badge">一套卡背归属一个势力 · 卡片按自己的势力自动匹配</span>
        </div>
      </div>

      <div style={{ padding: '10px 20px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--line-soft)' }}>
        <button className="btn small primary" disabled={busy || !!draft} onClick={newBack}>+ 新建卡背</button>
        <span className="hint" style={{ marginTop: 0 }}>势力名即卡背名；没匹配到的卡用「通用」卡背</span>
        <div className="spacer" />
        {offline ? <span className="badge warn">服务端未连接</span> : <span className="badge ok">已连接</span>}
        <Link className="btn small" href="/styles">卡面样式</Link>
        <Link className="btn small" href="/library">前往牌库</Link>
      </div>

      <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 20 }}>
        <aside style={{ borderRight: '1px solid var(--line-soft)', paddingRight: 14 }}>
          <div className="field-label">卡背列表 ({backs.length})</div>
          {ordered.map((b) => (
            <button key={b.id} className={`btn small ${b.id === selectedId ? 'active' : ''}`}
              style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 6 }}
              onClick={() => { setSelectedId(b.id); setDraft(null); setCreating(false); }}>
              {b.name}
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                {b.mode === 'image'
                  ? '上传的卡背图'
                  : `插画 · ${BACK_PRESET_META[b.preset as keyof typeof BACK_PRESET_META]?.label ?? '—'}${b.faction ? '' : '（不刻字）'}`}
              </div>
            </button>
          ))}
          {backs.length === 0 && <div className="hint">还没有卡背，点「新建卡背」开始。</div>}
        </aside>

        <section>
          {current ? (
            <>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                paddingBottom: 10, marginBottom: 12, borderBottom: '1px solid var(--line-soft)',
              }}>
                <span style={{ fontSize: 14, fontFamily: 'var(--font-serif)', letterSpacing: 1 }}>{current.name}</span>
                {draft && <span className="badge warn">{creating || !draft.id ? '新建中' : '编辑中'}</span>}
                <div className="spacer" />
                <button className="btn small" disabled={busy || !selected || !!draft} onClick={beginEdit}>编辑此卡背</button>
              </div>

              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                <figure style={{ margin: 0 }}>
                  <canvas ref={canvasRef} width={TEX_W} height={TEX_H}
                    style={{ display: 'block', width: previewW, height: previewH, border: '1px solid var(--line)', borderRadius: 10 }} />
                  <figcaption className="hint" style={{ textAlign: 'center' }}>
                    卡背预览 · {preset ? `${BACK_PRESET_META[preset as keyof typeof BACK_PRESET_META]?.label ?? ''}${BACK_PRESET_META[preset as keyof typeof BACK_PRESET_META]?.animated ? '（星轨在转）' : ''}` : image ? '上传的图片' : '程序化默认'}
                  </figcaption>
                </figure>

                <div style={{ flex: 1, minWidth: 260 }}>
                  {/* 势力 */}
                  <div className="field">
                    <div className="field-label">
                      <span>归属势力</span>
                      <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>名称直接就是这个势力名</span>
                    </div>
                    <input
                      value={faction}
                      maxLength={MAX_FACTION_CHARS}
                      placeholder="留空 = 通用卡背"
                      onChange={(e) => patch({ faction: e.target.value, name: nameOf(e.target.value) })}
                    />
                    <div className="chip-grid" style={{ marginTop: 6 }}>
                      {FACTION_SUGGESTIONS.map((f) => (
                        <button key={f} className={`chip${faction === f ? ' on' : ''}`}
                          onClick={() => setFaction(faction === f ? '' : f)}>
                          <span className="chip-dot" style={{ background: resolveFactionDisk(f, null) }} />
                          {f}
                        </button>
                      ))}
                      <button className={`chip${!faction ? ' on' : ''}`} onClick={() => setFaction('')}>通用</button>
                    </div>
                  </div>

                  {/* 星盘中央 */}
                  {preset && (
                    <div className="field">
                      <div className="field-label">
                        <span>星盘中央</span>
                        <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>字来自每张卡自己的所属势力</span>
                      </div>
                      <div className="seg" style={{ width: 'fit-content' }}>
                        <button className={showFaction ? 'on' : ''} disabled={busy || !selected}
                          onClick={() => patch({ showFaction: true })}>刻势力字</button>
                        <button className={!showFaction ? 'on' : ''} disabled={busy || !selected}
                          onClick={() => patch({ showFaction: false })}>留空</button>
                      </div>
                      {showFaction && (
                        <>
                          <div className="field-label" style={{ marginTop: 10 }}>
                            <span>星盘盘面色</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <label className="disk-swatch" title="调整这块星盘的盘面色">
                              <input type="color" value={disk}
                                onChange={(e) => patch({ disk: e.target.value })} />
                            </label>
                            <code style={{ fontSize: 11, color: 'var(--text-dim)' }}>{disk}</code>
                            {current.disk && (
                              <button className="btn small ghost" disabled={busy}
                                onClick={() => patch({ disk: undefined })}>恢复默认</button>
                            )}
                          </div>
                          <div className="hint">
                            字统一为白色、带黑投影，势力靠盘面颜色区分；亮色会自动压深到白字站得住的深度。
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* 来源 */}
                  <div className="field">
                    <div className="field-label">卡背来源</div>
                    <div className="seg" style={{ width: 'fit-content' }}>
                      <button className={current.mode === 'preset' ? 'on' : ''} disabled={busy || !selected}
                        onClick={() => patch({ mode: 'preset', preset: current.preset ?? BACK_PRESETS[0] })}>程序插画</button>
                      <button className={current.mode === 'image' ? 'on' : ''} disabled={busy || !selected}
                        onClick={() => patch({ mode: 'image' })}>上传图片</button>
                    </div>
                  </div>

                  {current.mode === 'image' ? (
                    <div className="field">
                      <div className="field-label">卡背图片</div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <label className="btn small" style={{ cursor: 'pointer' }}>
                          {image ? '更换卡背图' : '上传卡背图'}
                          <input type="file" hidden accept="image/png,image/webp,image/jpeg"
                            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
                        </label>
                        {image && (
                          <button className="btn small ghost" disabled={busy}
                            onClick={() => patch({ image: undefined, mode: 'preset' })}>移除图片</button>
                        )}
                      </div>
                      <div className="hint" style={{ marginTop: 8 }}>
                        按 2:3 铺满整张卡（建议 1024×1536）。上传图会盖掉程序插画，切回插画不会丢图。
                      </div>
                    </div>
                  ) : (
                    <div className="field">
                      <div className="field-label">程序插画</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))', gap: 10 }}>
                        {INK_SERIES.map((series) => {
                          const meta = BACK_PRESET_META[series.id as keyof typeof BACK_PRESET_META];
                          const on = current.mode === 'preset' && current.preset === series.id;
                          return (
                            <button key={series.id} onClick={() => patch({ mode: 'preset', preset: series.id as never })} disabled={busy || !selected}
                              style={{
                                display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 8,
                                textAlign: 'left', cursor: 'pointer',
                                border: `1px solid ${on ? 'var(--gold)' : 'var(--line)'}`,
                                background: on ? '#231c12' : 'var(--panel-2)',
                                transition: 'border-color .12s, background .12s',
                              }}>
                              <PresetThumb preset={series.id} />
                              <span style={{ fontSize: 12, color: on ? 'var(--gold-bright)' : 'var(--text)' }}>
                                {series.name}{meta?.animated ? ' · 动态' : ''}
                              </span>
                              <span style={{ fontSize: 10, color: 'var(--text-faint)', lineHeight: 1.45 }}>{series.hint}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="hint">
                        程序插画全部由代码绘制，不占素材；极地星轨的星轨会绕天极缓慢转动，导出图片取其中一帧。
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {draft && (
                <div style={{ display: 'flex', gap: 8, marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }}>
                  <button className="btn small primary" disabled={busy} onClick={() => void save()}>{busy ? '保存中…' : '保存'}</button>
                  <button className="btn small" disabled={busy} onClick={cancelEdit}>取消</button>
                  <span className="hint" style={{ marginTop: 6 }}>保存后，所有该势力的卡背面立即换成这张</span>
                </div>
              )}

              {!draft && selected && (
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line-soft)' }}>
                  <button className="btn small danger" disabled={busy} onClick={() => void remove()}>删除此卡背</button>
                </div>
              )}
            </>
          ) : (
            <div className="empty">选择或新建一张卡背</div>
          )}
        </section>
      </div>

      <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </main>
  );
}
