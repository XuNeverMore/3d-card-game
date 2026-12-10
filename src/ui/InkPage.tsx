'use client';

/** 程序插画系列：选风格/配色 → 看动静态预览 → 应用到牌库正面、卡背、舞台背景 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '../api';
import { PALETTES, PALETTE_META, type InkArtConfig, type PaletteId } from '../core/schema';
import { INK_SERIES, drawInkArt, baseColorOf } from '../cards/inkArt';
import { BrandHome } from './BrandHome';
import { toast, useToast } from './toast';

const PALETTE_LABEL: Record<PaletteId, string> = Object.fromEntries(
  PALETTES.map((p) => [p, PALETTE_META[p]?.label ?? p]),
) as Record<PaletteId, string>;

/** 预览画幅：卡面 2:3、横屏 16:9、竖屏 9:16 */
const FRAMES = [
  { id: 'portrait', label: '卡牌 2:3', w: 300, h: 450 },
  { id: 'wide', label: '横屏 16:9', w: 420, h: 236 },
  { id: 'vertical', label: '竖屏 9:16', w: 200, h: 356 },
] as const;

type Target = 'front' | 'back' | 'backdrop';

const TARGET_LABEL: Record<Target, string> = {
  front: '牌库卡片正面',
  back: '牌库卡片背面',
  backdrop: '3D 舞台背景',
};

export function InkPage() {
  const [seriesId, setSeriesId] = useState(INK_SERIES[0].id);
  const [variantId, setVariantId] = useState(INK_SERIES[0].variants[0].id);
  const [palette, setPalette] = useState<PaletteId>('ink');
  const [customColor, setCustomColor] = useState('');
  const [animated, setAnimated] = useState(true);
  const [busy, setBusy] = useState<Target | 'clear' | null>(null);
  const toasts = useToast((s) => s.items);

  const series = INK_SERIES.find((s) => s.id === seriesId) ?? INK_SERIES[0];
  /** 固定配色的系列（如大漠流沙）不吃全局配色，调色控件置灰 */
  const locked = Boolean(series.fixedColor);
  const config = useMemo<InkArtConfig>(() => ({
    series: series.id,
    variant: variantId,
    palette,
    ...(customColor ? { customColor } : {}),
    animated,
  }), [series.id, variantId, palette, customColor, animated]);

  /** 所有画布统一用同一相位重绘：预览里动的效果与录制时一致 */
  const canvases = useRef<{ canvas: HTMLCanvasElement; w: number; h: number; glyph?: string; seal?: string }[]>([]);
  const register = useCallback((canvas: HTMLCanvasElement | null, w: number, h: number, glyph?: string, seal?: string) => {
    if (!canvas) return;
    const list = canvases.current.filter((x) => x.canvas !== canvas);
    list.push({ canvas, w, h, glyph, seal });
    canvases.current = list;
  }, []);

  const paint = useCallback((phase: number) => {
    for (const item of canvases.current) {
      const ctx = item.canvas.getContext('2d');
      if (!ctx) continue;
      drawInkArt(ctx, config, { w: item.w, h: item.h, phase, frame: 'card', glyph: item.glyph, seal: item.seal });
    }
  }, [config]);

  useEffect(() => {
    paint(0);
    if (!config.animated) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      paint((now - start) / 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paint, config.animated]);

  const apply = async (target: Target, clear = false) => {
    if (busy) return;
    const label = clear ? `清除「${TARGET_LABEL[target]}」上的程序插画` : `把当前程序插画应用到${TARGET_LABEL[target]}？`;
    if (!confirm(`${label}。此操作会更新服务端牌库与项目快照。`)) return;
    setBusy(clear ? 'clear' : target);
    try {
      const r = await api.applyInk(target, clear ? null : config);
      toast(clear
        ? `已清除 ${r.decks} 个牌组 / ${r.cards} 张卡的水墨设置`
        : `已应用：${r.decks} 个牌组 / ${r.cards} 张卡`, 'ok');
    } catch (err) {
      toast(`应用失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="library-page">
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <BrandHome />
          <h1 className="modal-title">程序插画</h1>
          <span className="badge">程序化 · 可换配色 · 可流动</span>
        </div>
      </div>

      <div style={{ padding: '10px 20px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--line-soft)' }}>
        <span className="hint" style={{ marginTop: 0 }}>选风格与配色 → 预览 → 一键应用到牌库</span>
        <div className="spacer" />
        <Link className="btn small" href="/styles">卡面样式</Link>
        <Link className="btn small" href="/library">前往牌库</Link>
      </div>

      <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '230px 1fr', gap: 20 }}>
        {/* 系列 / 变体列表 */}
        <aside style={{ borderRight: '1px solid var(--line-soft)', paddingRight: 14 }}>
          <div className="field-label">系列与画法</div>
          {INK_SERIES.map((s) => (
            <div key={s.id} style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontFamily: 'var(--font-serif)', letterSpacing: 1, marginBottom: 6 }}>{s.name}</div>
              <div className="hint" style={{ margin: '0 0 8px' }}>{s.hint}</div>
              {s.variants.map((v) => {
                const active = s.id === series.id && v.id === variantId;
                return (
                  <button key={v.id} className={`btn small ${active ? 'active' : ''}`}
                    style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 6 }}
                    title={v.hint}
                    onClick={() => { setSeriesId(s.id); setVariantId(v.id); }}>
                    {v.name}
                    <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{v.hint}</div>
                  </button>
                );
              })}
            </div>
          ))}
          <div className="hint">后续新系列只需在注册表加一项，列表会自动出现。</div>
        </aside>

        <section>
          {/* 参数 */}
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-end', paddingBottom: 14, borderBottom: '1px solid var(--line-soft)' }}>
            <div className="field" style={{ minWidth: 150, margin: 0 }}>
              <div className="field-label">配色{locked ? '（固定）' : ''}</div>
              <select
                value={locked ? '__fixed' : palette}
                disabled={locked}
                style={locked ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                onChange={(e) => { setPalette(e.target.value as PaletteId); setCustomColor(''); }}
              >
                {locked
                  ? <option value="__fixed">自带沙漠配色</option>
                  : PALETTES.map((p) => <option key={p} value={p}>{PALETTE_LABEL[p]}</option>)}
              </select>
            </div>
            <div className="field" style={{ minWidth: 150, margin: 0 }}>
              <div className="field-label">自定义主色（可选）</div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="color"
                  value={locked ? series.fixedColor : (customColor || baseColorOf(config))}
                  disabled={locked}
                  style={{ width: 42, height: 32, padding: 2, cursor: locked ? 'not-allowed' : 'pointer', opacity: locked ? 0.55 : 1 }}
                  onChange={(e) => setCustomColor(e.target.value)}
                />
                <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                  {locked ? '该插画配色固定' : customColor || '跟随预设'}
                </span>
                {!locked && customColor && <button className="btn small ghost" onClick={() => setCustomColor('')}>重置</button>}
              </div>
            </div>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, cursor: 'pointer', paddingBottom: 8 }}>
              <input type="checkbox" checked={animated} onChange={(e) => setAnimated(e.target.checked)} />
              动态水墨（云 / 雾 / 水波流动）
            </label>
            <div className="spacer" />
            <span className={`badge ${animated ? 'ok' : ''}`}>{animated ? '逐帧预览中' : '静态帧'}</span>
          </div>

          {/* 预览 */}
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', padding: '18px 0' }}>
            {FRAMES.map((f) => (
              <figure key={f.id} style={{ margin: 0 }}>
                <canvas
                  ref={(el) => register(el, f.w, f.h, f.id === 'portrait' ? '史' : undefined, f.id === 'portrait' ? '印' : undefined)}
                  width={f.w} height={f.h}
                  style={{ display: 'block', border: '1px solid var(--line)', borderRadius: 8 }}
                />
                <figcaption className="hint" style={{ textAlign: 'center' }}>{f.label}</figcaption>
              </figure>
            ))}
          </div>

          {/* 应用 */}
          <div style={{ paddingTop: 14, borderTop: '1px solid var(--line-soft)' }}>
            <div className="field-label">应用到牌库（服务端牌组 + 项目快照）</div>
            <div className="hint" style={{ margin: '0 0 10px' }}>
              正面会盖过原有立绘；卡背会盖过样式卡背图；背景会替换舞台清屏色。动态设置会一并写进卡牌，录制时跟着时间轴流动。
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(Object.keys(TARGET_LABEL) as Target[]).map((target) => (
                <div key={target} style={{ display: 'flex', gap: 4 }}>
                  <button className="btn small primary" disabled={busy !== null} onClick={() => void apply(target)}>
                    {busy === target ? '应用中…' : `应用到${TARGET_LABEL[target]}`}
                  </button>
                  <button className="btn small ghost" disabled={busy !== null} title={`清除${TARGET_LABEL[target]}上的水墨`}
                    onClick={() => void apply(target, true)}>清除</button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </main>
  );
}
