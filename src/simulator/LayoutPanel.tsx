/**
 * 属性面板的「排列」区。
 *
 * 布局与显示模式无关，2D 正交与 3D 都显示（俯视机位会把正面布局压扁，那是镜头问题）。
 * 缩略图用**同一个布局函数**渲染色块，所以永远与真实结果一致，不维护美术图。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { NumericSlider } from '../components/NumericSlider';
import {
  LAYOUTS, getLayout, resolveLayout,
  type FitMode, type LayoutFrame, type LayoutParams, type LayoutWarning,
} from '../core/cardLayouts';
import type { SimLayoutState } from '../core/layoutState';
import type { ApplyLayoutResult, LayoutSnapshot } from './useAnimationEditor';
import type { SimCard } from './types';

/* 缩略图：60 × 33.75 的 16:9 小格，safeHalfW = 1（半宽 30px） */
const THUMB_W = 60;
const THUMB_H = 33.75;
const THUMB_FRAME: LayoutFrame = {
  safeHalfW: 1, safeHalfH: 9 / 16, cardW: 0.24, cardH: 0.36, aspect: 16 / 9, margin: 1,
};

function LayoutThumb({ layoutId, count }: { layoutId: string; count: number }) {
  const poses = useMemo(() => {
    const n = Math.max(1, Math.min(14, count));
    const r = resolveLayout(layoutId, {
      frame: THUMB_FRAME, count: n, center: [0, 0], fit: 'contain', baseScale: 0.5, maxScale: 0.85,
    });
    return r.placements;
  }, [layoutId, count]);

  return (
    <svg className="sim-layout-thumb" viewBox={`0 0 ${THUMB_W} ${THUMB_H}`} aria-hidden="true">
      {poses.map((q, i) => {
        const w = THUMB_FRAME.cardW * q.s * 30;
        const h = THUMB_FRAME.cardH * q.s * 30;
        const cx = 30 + q.x * 30;
        const cy = THUMB_H / 2 - q.y * 30;
        return (
          <rect key={i} x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={1}
            fill="currentColor" opacity={0.35 + 0.55 * q.o * Math.min(1, q.z + 1.6)} />
        );
      })}
    </svg>
  );
}

const fitOptions: { id: FitMode; label: string }[] = [
  { id: 'contain', label: '适配画面' },
  { id: 'fixed', label: '固定卡大小' },
  { id: 'fill', label: '撑满画幅' },
];

export function LayoutPanel({ cards, isAll, renderMode, currentLayout, reflowBlocked, onApply, onReflow, onAutoReflowChange, onRestore, onFrontView }: {
  cards: SimCard[];
  /** 是否作用于全部舞台卡（true=排全部，false=只排选区） */
  isAll: boolean;
  renderMode?: '2d' | '3d';
  /** 存档里持久化的当前布局（只用于状态标识与高亮，不在载入时自动重排） */
  currentLayout?: SimLayoutState;
  /** 选区里存在非常量位姿轨道：自动重排已暂停，需手动确认 */
  reflowBlocked?: boolean;
  onApply: (layoutId: string, params: LayoutParams, fit: FitMode, mode: 'allKeys' | 'base') => ApplyLayoutResult | null;
  /** 一键重排：按 currentLayout 的参数重新套用（编辑器侧强制 allKeys） */
  onReflow: () => ApplyLayoutResult | null;
  /** 增删卡自动重排开关 */
  onAutoReflowChange: (value: boolean) => void;
  onRestore: (snap: LayoutSnapshot) => void;
  onFrontView: () => void;
}) {
  const [layoutId, setLayoutId] = useState<string | null>(null);
  const [paramsByLayout, setParamsByLayout] = useState<Record<string, LayoutParams>>({});
  const [fit, setFit] = useState<FitMode>('contain');
  const [mode, setMode] = useState<'allKeys' | 'base'>('allKeys');
  const [info, setInfo] = useState<{ s: number; frameRatio: number; warnings: LayoutWarning[] } | null>(null);
  const snapRef = useRef<LayoutSnapshot | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const lastLayoutRef = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ids = cards.map((c) => c.id);
  const params = layoutId ? paramsByLayout[layoutId] ?? {} : {};
  const def = layoutId ? getLayout(layoutId) : null;

  // 参数或布局变化 → 防抖后重排（布局是绝对排布，重复套用是幂等的）
  useEffect(() => {
    if (!layoutId || !ids.length) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const applied = onApply(layoutId, params, fit, mode);
      if (!applied) return;
      setInfo({ s: applied.result.s, frameRatio: applied.result.frameRatio, warnings: applied.result.warnings });
      if (lastLayoutRef.current !== layoutId) {
        // 只在「换布局」时留快照：撤销回到套用之前，而不是回退一次参数微调
        snapRef.current = applied.snapshot;
        setCanUndo(true);
        lastLayoutRef.current = layoutId;
      }
    }, 120);
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutId, JSON.stringify(params), fit, mode, ids.join(',')]);

  function patch(key: string, value: number | boolean | string) {
    if (!layoutId) return;
    setParamsByLayout((prev) => ({ ...prev, [layoutId]: { ...(prev[layoutId] ?? {}), [key]: value } }));
  }

  /** 点缩略图展开参数。载入存档后点当前布局时先回填已保存参数，别用默认值把存档参数覆盖掉 */
  function pickLayout(id: string) {
    if (currentLayout?.id === id && !layoutId) {
      setParamsByLayout((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), ...(currentLayout.params ?? {}) } }));
      if (currentLayout.fit) setFit(currentLayout.fit);
    }
    setLayoutId(id);
  }

  /** 一键重排；有非常量轨道时先确认再按 allKeys 语义执行（文档 §5.2 / §6.2） */
  function handleReflow() {
    if (reflowBlocked && !window.confirm(
      '选区里有非常量位姿轨道。重排会同时改写轨道上的全部关键帧（播放时不会跳回原样），继续？'
    )) return;
    const applied = onReflow();
    if (!applied) return;
    setInfo({ s: applied.result.s, frameRatio: applied.result.frameRatio, warnings: applied.result.warnings });
    // 这次重排整体算一步，撤销回到重排前
    snapRef.current = applied.snapshot;
    setCanUndo(true);
    lastLayoutRef.current = applied.layoutId;
  }

  const target = isAll ? `全部 ${cards.length} 张` : `选中的 ${cards.length} 张`;
  const currentDef = currentLayout ? getLayout(currentLayout.id) : null;
  // 载入存档后高亮已记录的布局，但不展开参数、不触发自动重排（旧存档行为不变）
  const activeId = layoutId ?? currentLayout?.id ?? null;

  return (
    <section className="sim-section sim-attr-section sim-layout-section" aria-label="排列布局">
      <div className="sim-bulk-head">
        <span>排列 · {target}</span>
        {renderMode === '3d' && (
          <button className="btn small ghost" onClick={onFrontView} title="把机位切到正对画面，与 2D 正交等价（俯视机位会把正面布局压扁）">
            正视机位
          </button>
        )}
      </div>

      {currentLayout && (
        <div className="sim-layout-status">
          <p className="sim-bulk-hint">
            布局：{currentDef?.name ?? '自定义布局（已删除）'} · 当前 {cards.length} 张
          </p>
          <div className="sim-field sim-layout-actions">
            <button className="btn small ghost" disabled={!currentDef} onClick={handleReflow}
              title="按存档里记住的参数重新套用当前布局；有动画时先确认再按全部关键帧写入">
              一键重排
            </button>
            {!def && currentDef && (
              <button className="btn small ghost" onClick={() => pickLayout(currentLayout.id)}>
                编辑参数
              </button>
            )}
          </div>
          <label className="sim-field sim-layout-switch">
            增删卡自动重排
            <input aria-label="增删卡自动重排" type="checkbox"
              checked={currentLayout.autoReflow !== false}
              onChange={(e) => onAutoReflowChange(e.currentTarget.checked)} />
          </label>
        </div>
      )}
      {reflowBlocked && (
        <p className="sim-bulk-hint">该卡有动画，重排需手动确认</p>
      )}

      <div className="sim-layout-grid">
        {LAYOUTS.map((l) => (
          <button key={l.id} type="button"
            className={`sim-layout-chip ${activeId === l.id ? 'on' : ''}`}
            aria-pressed={activeId === l.id} title={l.hint}
            onClick={() => pickLayout(l.id)}>
            <LayoutThumb layoutId={l.id} count={cards.length} />
            <span>{l.name}</span>
          </button>
        ))}
      </div>

      {def && (
        <>
          <div className="sim-field">
            <label>缩放方式</label>
            <div className="sim-layout-seg">
              {fitOptions.map((o) => (
                <button key={o.id} type="button" className={fit === o.id ? 'on' : ''}
                  aria-pressed={fit === o.id} onClick={() => setFit(o.id)}>{o.label}</button>
              ))}
            </div>
          </div>

          {info && (
            <p className="sim-bulk-hint">
              实际卡尺寸 {info.s.toFixed(2)} · 取景 {info.frameRatio.toFixed(2)}×
              {fit === 'contain' && '（加间距会让卡变小，这是适配画面的代价）'}
            </p>
          )}

          <div className="sim-layout-params">
            {def.params.map((spec) => {
              if (spec.kind === 'number') {
                return (
                  <div className="sim-field" key={spec.key}>
                    <span>{spec.label}{spec.unit && spec.unit !== '比例' ? `（${spec.unit}）` : ''}</span>
                    <NumericSlider label={spec.label}
                      value={typeof params[spec.key] === 'number' ? params[spec.key] as number : Number(spec.default)}
                      min={spec.min} max={spec.max} rangeMin={spec.min} rangeMax={spec.rangeMax ?? spec.max}
                      step={spec.step ?? 0.01}
                      onChange={(n) => patch(spec.key, n)}/>
                    {spec.hint && <p className="sim-bulk-hint">{spec.hint}</p>}
                  </div>
                );
              }
              if (spec.kind === 'select') {
                return (
                  <div className="sim-field" key={spec.key}>
                    <span>{spec.label}</span>
                    <select aria-label={spec.label} value={String(params[spec.key] ?? spec.default)}
                      onChange={(e) => patch(spec.key, e.currentTarget.value)}>
                      {Object.entries(spec.options ?? {}).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                    </select>
                  </div>
                );
              }
              return (
                <div className="sim-field" key={spec.key}>
                  <label>{spec.label}
                    <input aria-label={spec.label} type="checkbox"
                      checked={Boolean(params[spec.key] ?? spec.default)}
                      onChange={(e) => patch(spec.key, e.currentTarget.checked)}/>
                  </label>
                </div>
              );
            })}
          </div>

          {info?.warnings.length ? (
            <ul className="sim-layout-warn">
              {info.warnings.map((w, i) => <li key={i}>{w.message}</li>)}
            </ul>
          ) : null}

          <div className="sim-field">
            <label>写入范围</label>
            <div className="sim-layout-seg">
              <button type="button" className={mode === 'allKeys' ? 'on' : ''} aria-pressed={mode === 'allKeys'}
                onClick={() => setMode('allKeys')} title="连轨道关键帧一起改，播放中不会跳回原样">全部关键帧</button>
              <button type="button" className={mode === 'base' ? 'on' : ''} aria-pressed={mode === 'base'}
                onClick={() => setMode('base')} title="只改卡牌基础值，已有关键帧的动画保持不变">仅基础值</button>
            </div>
          </div>

          <div className="sim-field sim-layout-actions">
            <button className="btn small ghost" disabled={!canUndo} onClick={() => {
              if (snapRef.current) onRestore(snapRef.current);
              snapRef.current = null; setCanUndo(false); lastLayoutRef.current = null;
            }}>撤销这次排列</button>
            <button className="btn small ghost" onClick={() => {
              setLayoutId(null); setInfo(null); lastLayoutRef.current = null; snapRef.current = null; setCanUndo(false);
            }}>隐藏参数</button>
          </div>
        </>
      )}

      <p className="sim-bulk-hint">布局只写位置、旋转、缩放与透明度；不删卡、不动特效与镜头。俯视机位下正面布局会被压扁，那是镜头问题，可按「正视机位」。</p>
    </section>
  );
}
