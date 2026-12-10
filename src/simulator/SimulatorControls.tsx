/**
 * 舞台模拟器控制面板 —— 游戏引擎式交互
 *
 * 完全由外部（Simulator）传入 state 与 actions 驱动，不自行维护状态。
 *
 * 交互模式：
 *   - 选中某个卡牌时，顶部显示「对象属性」，可自由调整该卡牌的位置/旋转/缩放/不透明度
 *   - 取消选中任何对象时，顶部显示「舞台属性」，可调整舞台环境/运镜/特效/文字
 *   - 左侧/下方卡牌列表：菜单卡牌库（拖入舞台） + 舞台上的卡牌（可选中、可移除）
 *   - 3D 坐标原点在舞台中央（x=0, z=0）
 */

import { useCallback, useState } from 'react';
import { EFFECT_META, type Card } from '../core/schema';
import type {
  SimulatorState, SimStageEnv, SimCamera, SimCard, SimText, SimEffect,
  TerrainId, WeatherId, TimeOfDay, PaletteId, EffectId,
} from './types';

const TERRAINS: { id: TerrainId; label: string }[] = [
  { id: 'plain', label: '平原' }, { id: 'ridge', label: '山岭' },
  { id: 'river', label: '江岸' }, { id: 'sea', label: '海面' },
  { id: 'desert', label: '沙海' }, { id: 'city', label: '城池' },
];
const WEATHERS: { id: WeatherId; label: string }[] = [
  { id: 'clear', label: '晴空' }, { id: 'rain', label: '落雨' },
  { id: 'storm', label: '风雨' }, { id: 'snow', label: '飞雪' },
  { id: 'fog', label: '浓雾' }, { id: 'sand', label: '沙暴' },
  { id: 'embers', label: '余烬' },
];
const TIMES: { id: TimeOfDay; label: string }[] = [
  { id: 'dawn', label: '拂晓' }, { id: 'day', label: '白昼' },
  { id: 'dusk', label: '黄昏' }, { id: 'night', label: '长夜' },
];
const PALLETTES: { id: PaletteId; label: string }[] = [
  { id: 'ink', label: '水墨' }, { id: 'ember', label: '赤焰' },
  { id: 'jade', label: '青玉' }, { id: 'gold', label: '鎏金' },
  { id: 'slate', label: '玄铁' }, { id: 'violet', label: '紫夜' },
];
const CARD_EFFECTS: EffectId[] = ['fire', 'smoke'];

const EFFECTS: { id: EffectId; label: string }[] = [
  { id: 'rain', label: '雨' }, { id: 'storm', label: '暴风雨' },
  { id: 'snow', label: '雪' }, { id: 'fog', label: '雾' },
  { id: 'fire', label: '战场火焰' }, { id: 'embers', label: '余烬火星' },
  { id: 'smoke', label: '浓烟' }, { id: 'dust', label: '沙尘' },
  { id: 'leaves', label: '落叶' }, { id: 'motes', label: '光尘' },
  { id: 'lightning', label: '闪电' }, { id: 'banners', label: '战旗' },
];

const chip = (id: string, label: string, active: boolean, onClick: () => void) => (
  <button
    className={`chip ${active ? 'on' : ''}`}
    onClick={onClick}
    title={label}
  >
    {label}
  </button>
);

type AttrMode = 'object' | 'stage';
type StageSubTab = 'env' | 'camera' | 'fx' | 'text';

const SCALE_PRESETS: { label: string; value: number }[] = [
  { label: '小 0.6', value: 0.6 },
  { label: '中 1.0', value: 1 },
  { label: '大 1.5', value: 1.5 },
  { label: '特大 2.0', value: 2 },
];

type SimulatorControlsProps = {
  state: SimulatorState;
  addManyToLibrary: (cards: Card[]) => void;
  dragToStage: (cardId: string) => void;
  removeFromStage: (id: string) => void;
  setScalePreset: (value: number) => void;
  applyScalePreset: () => void;
  setDragCardId: (id: string | null) => void;
  loadLibrary: () => void;
  importingFromLibrary: boolean;
  libraryDecks: { deckId: string; deckTitle: string; card: Card }[];
  libraryError: string | null;
  onCardClick?: (cardId: string) => void;
  onCardDoubleClick?: (cardId: string) => void;
  addCard: (card: Card) => string;
  removeCard: (id: string) => void;
  setCard: (id: string, patch: Partial<Omit<SimCard, 'id' | 'card' | 'selected'>>) => void;
  selectCard: (id: string | null) => void;
  setEnv: (patch: Partial<SimStageEnv>) => void;
  setCamera: (patch: Partial<SimCamera>) => void;
  addText: (text: Omit<SimText, 'id'>) => void;
  removeText: (id: string) => void;
  setText: (id: string, patch: Partial<SimText>) => void;
  addEffect: (effect: Omit<SimEffect, 'id'>) => void;
  removeEffect: (id: string) => void;
  setEffect: (id: string, patch: Partial<SimEffect>) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
  reset: () => void;
};

export function SimulatorControls({
  state,
  addManyToLibrary, dragToStage, removeFromStage, setScalePreset, applyScalePreset, setDragCardId,
  loadLibrary, importingFromLibrary, libraryDecks, libraryError,
  onCardClick, onCardDoubleClick,
  ...rest
}: SimulatorControlsProps) {
  const {
    addCard, removeCard, setCard, selectCard,
    setEnv, setCamera, addText, removeText, setText,
    addEffect, removeEffect, setEffect,
    setPlaying, setSpeed, reset,
  } = rest;

  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [effectPickerOpen, setEffectPickerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [stageSubTab, setStageSubTab] = useState<StageSubTab>('env');

  const selectedCard = state.cards.find((c) => c.id === state.selectedCardId);
  const hasSelection = !!state.selectedCardId;

  // 当有选中卡牌时，属性模式为 object；否则为 stage
  const attrMode: AttrMode = hasSelection ? 'object' : 'stage';

  // 牌库按类型分组展示
  const decksById = new Map<string, { deckId: string; deckTitle: string; cards: Card[] }>();
  for (const item of libraryDecks) {
    let g = decksById.get(item.deckId);
    if (!g) { g = { deckId: item.deckId, deckTitle: item.deckTitle, cards: [] }; decksById.set(item.deckId, g); }
    g.cards.push(item.card);
  }

  /* ==================== 卡牌列表操作 ==================== */

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleImportWholeDeck = useCallback((cards: Card[]) => {
    addManyToLibrary(cards);
    setLibraryPickerOpen(false);
  }, [addManyToLibrary]);

  const handleImportSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const selectedCards = Array.from(decksById.values())
      .flatMap((g) => g.cards)
      .filter((c) => selectedIds.has(c.id));
    addManyToLibrary(selectedCards);
    setLibraryPickerOpen(false);
  }, [selectedIds, decksById, addManyToLibrary]);

  const handleDragToStage = useCallback((c: SimCard) => {
    dragToStage(c.id);
  }, [dragToStage]);

  const handleRemoveFromStage = useCallback((id: string) => {
    removeFromStage(id);
  }, [removeFromStage]);

  const handleRemoveSelectedCard = useCallback(() => {
    if (state.selectedCardId) removeFromStage(state.selectedCardId);
  }, [state.selectedCardId, removeFromStage]);

  const applyCardEffect = useCallback((effect: EffectId) => {
    if (!selectedCard) return;
    const existing = state.effects.find((item) => item.target === selectedCard.id && item.effect === effect);
    if (existing) setEffect(existing.id, { visible: true, strength: existing.strength || 0.7 });
    else addEffect({ effect, strength: 0.7, target: selectedCard.id, visible: true });
    setEffectPickerOpen(false);
  }, [selectedCard, state.effects, addEffect, setEffect]);

  const libraryCards = state.libraryCards;
  const stageCards = state.cards;

  /* ==================== 对象属性编辑器（选中卡牌时）==================== */

  const renderObjectAttrs = () => {
    if (!selectedCard) return null;
    const c = selectedCard;
    return (
      <section className="sim-section sim-attr-section">
        <div className="sim-section-head">对象属性 · {c.card.name}</div>
        <div className="sim-grid-2">
          <div className="sim-field">
            <label>名称</label>
            <input
              type="text"
              value={c.card.name}
              readOnly
              style={{
                width: '100%', fontSize: 11, padding: '2px 4px',
                background: 'var(--panel-2)', color: 'var(--text-dim)',
                border: '1px solid var(--line)', borderRadius: 3,
              }}
            />
          </div>
          <div className="sim-field">
            <label>X 位置</label>
            <input
              type="number" step="0.1"
              value={c.x}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { x: v }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field">
            <label>Y 位置</label>
            <input
              type="number" step="0.1"
              value={c.y}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { y: v }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field">
            <label>Z 位置</label>
            <input
              type="number" step="0.1"
              value={c.z}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { z: v }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field">
            <label>旋转 X(°)</label>
            <input
              type="number" step="1"
              value={(c.rx * 180) / Math.PI}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { rx: (v * Math.PI) / 180 }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field">
            <label>旋转 Y(°)</label>
            <input
              type="number" step="1"
              value={(c.ry * 180) / Math.PI}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { ry: (v * Math.PI) / 180 }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field">
            <label>旋转 Z(°)</label>
            <input
              type="number" step="1"
              value={(c.rz * 180) / Math.PI}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { rz: (v * Math.PI) / 180 }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field">
            <label>缩放 S</label>
            <input
              type="number" step="0.05"
              value={c.s}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { s: v }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field">
            <label>不透明度 O</label>
            <input
              type="number" step="0.05" min="0" max="1"
              value={c.o}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) { setCard(state.selectedCardId!, { o: Math.min(1, Math.max(0, v)) }); selectCard(state.selectedCardId!); }
              }}
            />
          </div>
          <div className="sim-field" style={{ gridColumn: '1/-1' }}>
            <label>卡牌特效</label>
            <button className="btn small" onClick={() => setEffectPickerOpen(true)}>
              + 添加卡牌特效
            </button>
            {state.effects.filter((effect) => effect.target === c.id).map((effect) => (
              <div key={effect.id} className="sim-effect-item">
                <span>{EFFECT_META[effect.effect].label}</span>
                <input
                  type="range" min="0" max="1" step="0.05"
                  value={effect.strength}
                  onChange={(event) => setEffect(effect.id, { strength: Number(event.target.value) })}
                />
                <button className="btn small danger" onClick={() => removeEffect(effect.id)}>×</button>
              </div>
            ))}
          </div>
          <div className="sim-field" style={{ gridColumn: '1/-1' }}>
            <button
              className="btn small danger"
              onClick={handleRemoveSelectedCard}
              disabled={!state.selectedCardId}
            >
              从舞台移除该卡牌
            </button>
          </div>
        </div>
      </section>
    );
  };

  /* ==================== 舞台属性编辑器（未选中时）==================== */

  const renderStageAttrs = () => (
    <section className="sim-section sim-attr-section">
      <div className="sim-section-head">舞台属性</div>

      {/* 舞台环境 */}
      <div className="sim-attr-group">
        <div className="sim-attr-group-title">环境</div>
        <div className="sim-chip-row">
          {TERRAINS.map((t) => chip(t.id, t.label, state.env.terrain === t.id, () => setEnv({ terrain: t.id })))}
        </div>
        <div className="sim-chip-row">
          {WEATHERS.map((w) => chip(w.id, w.label, state.env.weather === w.id, () => setEnv({ weather: w.id })))}
        </div>
        <div className="sim-chip-row">
          {TIMES.map((t) => chip(t.id, t.label, state.env.timeOfDay === t.id, () => setEnv({ timeOfDay: t.id })))}
        </div>
        <div className="sim-chip-row">
          {PALLETTES.map((pa) => chip(pa.id, pa.label, state.env.palette === pa.id, () => setEnv({ palette: pa.id })))}
        </div>
        <div className="sim-field">
          <label>舞台贴图 URL / Data URI</label>
          <input
            type="text"
            placeholder="https://example.com/stage-bg.jpg 或 data:image/png;base64,..."
            value={state.env.stageTexture ?? ''}
            onChange={(e) => setEnv({ stageTexture: e.target.value || undefined })}
          />
        </div>
        <div className="sim-field">
          <label>贴图混合强度</label>
          <input
            type="range" min="0" max="1" step="0.05"
            value={state.env.stageTextureMix}
            onChange={(e) => setEnv({ stageTextureMix: Number(e.target.value) })}
          />
        </div>
      </div>

      {/* 运镜 / 相机 */}
      <div className="sim-attr-group">
        <div className="sim-attr-group-title">运镜 / 相机</div>
        <div className="sim-grid-2">
          <div className="sim-field">
            <label>相机 X</label>
            <input
              type="number" step="0.1"
              value={state.camera.px}
              onChange={(e) => setCamera({ px: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="sim-field">
            <label>相机 Y</label>
            <input
              type="number" step="0.1"
              value={state.camera.py}
              onChange={(e) => setCamera({ py: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="sim-field">
            <label>相机 Z</label>
            <input
              type="number" step="0.1"
              value={state.camera.pz}
              onChange={(e) => setCamera({ pz: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="sim-field">
            <label>注视 X</label>
            <input
              type="number" step="0.1"
              value={state.camera.tx}
              onChange={(e) => setCamera({ tx: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="sim-field">
            <label>注视 Y</label>
            <input
              type="number" step="0.1"
              value={state.camera.ty}
              onChange={(e) => setCamera({ ty: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="sim-field">
            <label>注视 Z</label>
            <input
              type="number" step="0.1"
              value={state.camera.tz}
              onChange={(e) => setCamera({ tz: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="sim-field">
            <label>视场角 FOV</label>
            <input
              type="number" step="1"
              value={state.camera.fov}
              onChange={(e) => setCamera({ fov: Number(e.target.value) || 34 })}
            />
          </div>
          <div className="sim-field">
            <label>播放速度</label>
            <input
              type="range" min="0" max="3" step="0.1"
              value={state.speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            />
          </div>
          <label className="sim-checkbox-label" style={{ gridColumn: '1/-1' }}>
            <input
              type="checkbox"
              checked={state.camera.orbit}
              onChange={(e) => setCamera({ orbit: e.target.checked })}
            />
            启用轨道控制（鼠标左键旋转 / 右键平移 / 滚轮缩放）
          </label>
        </div>
      </div>

      {/* 特效 */}
      <div className="sim-attr-group">
        <div className="sim-attr-group-title">特效</div>
        <div className="sim-chip-row">
          {EFFECTS.map((ef) => {
            const existing = state.effects.find((e) => e.effect === ef.id && e.visible);
            return chip(ef.id, ef.label, !!existing, () => {
              if (existing) {
                setEffect(existing.id, { visible: false });
              } else {
                addEffect({ effect: ef.id, strength: 0.7, visible: true });
              }
            });
          })}
        </div>
        {state.effects.filter((e) => e.visible).map((e) => (
          <div key={e.id} className="sim-effect-item">
            <span>{EFFECTS.find((x) => x.id === e.effect)?.label ?? e.effect}</span>
            <input
              type="range" min="0" max="1" step="0.05"
              value={e.strength}
              onChange={(ev) => setEffect(e.id, { strength: Number(ev.target.value) })}
            />
            <button className="btn small danger" onClick={() => removeEffect(e.id)}>×</button>
          </div>
        ))}
      </div>

      {/* 文字 */}
      <div className="sim-attr-group">
        <div className="sim-attr-group-title">文字元素</div>
        <div className="sim-grid-2">
          <div className="sim-field">
            <label>文字内容</label>
            <input
              type="text"
              placeholder="输入舞台文字"
              onChange={(e) => { (window as any).__simPendingText = e.target.value; }}
            />
          </div>
          <div className="sim-field">
            <label>X 位置(%)</label>
            <input
              type="number" step="1" min="0" max="100" value={50}
              onChange={(e) => { (window as any).__simPendingX = Number(e.target.value) || 50; }}
            />
          </div>
          <div className="sim-field">
            <label>Y 位置(%)</label>
            <input
              type="number" step="1" min="0" max="100" value={50}
              onChange={(e) => { (window as any).__simPendingY = Number(e.target.value) || 50; }}
            />
          </div>
          <div className="sim-field">
            <label>字体大小(px)</label>
            <input
              type="number" step="1" value="32"
              onChange={(e) => { (window as any).__simPendingSize = Number(e.target.value) || 32; }}
            />
          </div>
          <div className="sim-field">
            <label>文字颜色</label>
            <input
              type="color" value="#efe6d6"
              onChange={(e) => { (window as any).__simPendingColor = e.target.value; }}
            />
          </div>
          <button
            className="btn small primary"
            onClick={() => {
              const txt = (window as any).__simPendingText || '新文字';
              if (!txt) return;
              addText({
                text: txt,
                x: ((window as any).__simPendingX ?? 50) / 100,
                y: ((window as any).__simPendingY ?? 50) / 100,
                fontSize: (window as any).__simPendingSize ?? 32,
                color: (window as any).__simPendingColor ?? '#efe6d6',
                fontFamily: 'Noto Serif SC, serif',
                fontWeight: 'normal',
                align: 'center',
                opacity: 1,
                visible: true,
              });
            }}
          >
            添加文字
          </button>
        </div>
        <div className="sim-text-list">
          {state.texts.map((t) => (
            <div key={t.id} className="sim-text-item">
              <div className="sim-text-item-preview" style={{
                fontSize: t.fontSize,
                color: t.color,
                opacity: t.opacity,
                fontWeight: t.fontWeight,
                background: 'rgba(0,0,0,0.35)',
                padding: '4px 8px',
                borderRadius: 4,
                display: 'inline-block',
                maxWidth: '180px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>
                {t.text}
              </div>
              <div className="sim-text-item-ctrl">
                <input
                  type="number" step="1" value={t.fontSize}
                  onChange={(e) => setText(t.id, { fontSize: Number(e.target.value) || 32 })}
                  title="字号"
                />
                <input
                  type="color" value={t.color}
                  onChange={(e) => setText(t.id, { color: e.target.value })}
                  title="颜色"
                />
                <input
                  type="number" step="0.01" min="0" max="1" value={t.opacity}
                  onChange={(e) => setText(t.id, { opacity: Number(e.target.value) })}
                  title="不透明度"
                />
                <input
                  type="number" step="1" min="0" max="100" value={Math.round(t.x * 100)}
                  onChange={(e) => setText(t.id, { x: Number(e.target.value) / 100 })}
                  title="X 位置"
                />
                <input
                  type="number" step="1" min="0" max="100" value={Math.round(t.y * 100)}
                  onChange={(e) => setText(t.id, { y: Number(e.target.value) / 100 })}
                  title="Y 位置"
                />
                <button className="btn small danger" onClick={() => removeText(t.id)}>×</button>
              </div>
            </div>
          ))}
          {state.texts.length === 0 && <div className="sim-empty">暂无文字</div>}
        </div>
      </div>
    </section>
  );

  return (
    <div className="sim-controls">
      <div className="sim-controls-header">
        <h2 className="sim-controls-title">舞台模拟器</h2>
        <button
          className="btn small ghost"
          onClick={() => setPlaying(!state.playing)}
          title={state.playing ? '暂停' : '播放'}
        >
          {state.playing ? '⏸' : '▶'}
        </button>
        <button className="btn small danger" onClick={reset} title="重置">重置</button>
      </div>

      {/* 顶部属性模式切换：对象属性 / 舞台属性 */}
      {hasSelection && (
        <div className="sim-attr-mode-tabs">
          <button
            className={`sim-attr-tab ${attrMode === 'object' ? 'on' : ''}`}
            onClick={() => {}}
            disabled
          >
            对象属性
          </button>
          <button
            className={`sim-attr-tab ${attrMode === 'stage' ? 'on' : ''}`}
            onClick={() => selectCard(null)}
          >
            舞台属性
          </button>
          <span className="sim-attr-hint">已选中：{selectedCard?.card.name}</span>
        </div>
      )}

      {/* 卡牌列表：菜单库 + 舞台列表 */}
      <section className="sim-section sim-section-cards">
        <div className="sim-section-head">卡牌 · 从牌库导入</div>

        {/* 缩放预设：统一修改舞台卡牌缩放 */}
        <div className="sim-scale-row">
          <span className="sim-scale-label">缩放预设：</span>
          {SCALE_PRESETS.map((p) => (
            <button
              key={p.value}
              className={`sim-scale-btn ${Math.abs(state.scalePreset - p.value) < 1e-4 ? 'on' : ''}`}
              onClick={() => setScalePreset(p.value)}
              title={p.label}
            >
              {p.label}
            </button>
          ))}
          <button
            className="btn small"
            onClick={applyScalePreset}
            title="将当前预设应用到所有舞台卡牌"
          >
            统一缩放
          </button>
        </div>

        {/* 牌库导入按钮：点击弹出覆盖整个面板的浮层 */}
        <div className="sim-library-picker-wrap">
          <button
            className="btn small"
            onClick={() => { setLibraryPickerOpen(true); void loadLibrary(); }}
            disabled={importingFromLibrary}
          >
            {importingFromLibrary ? '加载牌库中…' : '从牌库导入'}
          </button>
        </div>

        <div className="sim-card-columns">
          {/* 左：菜单卡牌库 */}
          <div className="sim-card-panel">
            <div className="sim-panel-title">菜单卡牌库（拖入舞台）</div>
            <div className="sim-library-grid">
              {libraryCards.map((c) => (
                <div
                  key={c.id}
                  className="sim-library-card"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', c.id);
                    setDragCardId(c.id);
                  }}
                  onDragEnd={() => setDragCardId(null)}
                  onClick={() => handleDragToStage(c)}
                  title={c.card.name}
                >
                  <div className="sim-library-card-thumb">
                    {c.card.portrait ? (
                      <img
                        src={c.card.portrait}
                        alt={c.card.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span style={{ fontSize: 22, color: 'var(--gold)' }}>〓</span>
                    )}
                  </div>
                  <div className="sim-library-card-name">{c.card.name}</div>
                </div>
              ))}
              {libraryCards.length === 0 && (
                <div className="sim-empty">菜单暂无卡牌，从上面的牌库挑一张加入</div>
              )}
            </div>
          </div>

          {/* 右：舞台上的卡牌 */}
          <div className="sim-card-panel">
            <div className="sim-panel-title">舞台上的卡牌</div>
            <div className="sim-card-list">
              {stageCards.map((c) => (
                <div
                  key={c.id}
                  className={`sim-card-item ${state.selectedCardId === c.id ? 'sel' : ''}`}
                  onClick={() => selectCard(c.id)}
                  title={c.card.name}
                >
                  <div className="sim-card-item-thumb">
                    {c.card.portrait ? (
                      <img
                        src={c.card.portrait}
                        alt={c.card.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span style={{ fontSize: 18, color: 'var(--gold)' }}>〓</span>
                    )}
                  </div>
                  <div className="sim-card-item-name">{c.card.name}</div>
                  <div className="sim-card-item-pos">
                    s:{c.s.toFixed(2)} z:{c.z.toFixed(1)}
                  </div>
                  <button
                    className="btn small danger"
                    onClick={() => handleRemoveFromStage(c.id)}
                    title="从舞台移除"
                  >
                    移除
                  </button>
                </div>
              ))}
              {stageCards.length === 0 && <div className="sim-empty">舞台暂无卡牌，从左侧菜单拖入一张</div>}
            </div>
            <button
              className="btn small danger"
              onClick={handleRemoveSelectedCard}
              disabled={!state.selectedCardId}
            >
              移除选中卡牌
            </button>
          </div>
        </div>
      </section>

      {/* 属性编辑器 */}
      {attrMode === 'object' ? renderObjectAttrs() : renderStageAttrs()}

      {/* 卡牌特效浮层：在画面中央选择并应用到当前选中卡牌 */}
      {effectPickerOpen && selectedCard && (
        <div className="sim-effect-modal-overlay" onClick={() => setEffectPickerOpen(false)}>
          <div className="sim-effect-modal" onClick={(event) => event.stopPropagation()}>
            <header className="sim-effect-modal-header">
              <div>
                <strong>为「{selectedCard.card.name}」添加特效</strong>
                <p>选择后将特效绑定到当前卡牌，可在对象属性中调整强度。</p>
              </div>
              <button className="btn small ghost" onClick={() => setEffectPickerOpen(false)}>关闭</button>
            </header>
            <div className="sim-effect-choice-grid">
              {CARD_EFFECTS.map((effect) => (
                <button key={effect} className="sim-effect-choice" onClick={() => applyCardEffect(effect)}>
                  <span className="sim-effect-choice-title">{EFFECT_META[effect].label}</span>
                  <span className="sim-effect-choice-kind">{EFFECT_META[effect].kind}</span>
                  <span className="sim-effect-choice-hint">{EFFECT_META[effect].hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 牌库导入浮层（覆盖整个面板） */}
      {libraryPickerOpen && renderLibraryPicker()}
    </div>
  );

  /* ==================== 牌库浮层（按牌组，支持多选）==================== */

  function renderLibraryPicker() {
    return (
      <div className="library-modal-overlay" onClick={() => setLibraryPickerOpen(false)}>
        <div className="library-modal" onClick={(e) => e.stopPropagation()}>
          <div className="library-modal-header">
            <span className="library-modal-title">选择牌库卡牌</span>
            <button className="btn small ghost" onClick={() => setLibraryPickerOpen(false)}>关闭</button>
          </div>
          {libraryError && <div className="library-error">{libraryError}</div>}
          <div className="library-deck-list">
            {Array.from(decksById.values()).map((g) => (
              <div key={g.deckId} className="library-deck-group">
                <div className="deck-header">
                  <span className="deck-title">{g.deckTitle}</span>
                  <button
                    className="btn small primary"
                    onClick={() => handleImportWholeDeck(g.cards)}
                    disabled={importingFromLibrary}
                  >
                    导入整组（{g.cards.length}）
                  </button>
                </div>
                <div className="library-card-grid">
                  {g.cards.map((c) => {
                    const isSelected = selectedIds.has(c.id);
                    return (
                      <div
                        key={c.id}
                        className={`library-card-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => toggleSelect(c.id)}
                        title={c.name}
                      >
                        <div className="library-card-item-thumb">
                          {c.portrait ? (
                            <img
                              src={c.portrait}
                              alt={c.name}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <span style={{ fontSize: 20, color: 'var(--gold)' }}>〓</span>
                          )}
                        </div>
                        <div className="library-card-item-name">{c.name}</div>
                        <input
                          type="checkbox"
                          className="library-card-item-checkbox"
                          checked={isSelected}
                          onChange={(e) => { e.stopPropagation(); toggleSelect(c.id); }}
                          title={isSelected ? '取消选择' : '选择'}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {decksById.size === 0 && <div className="library-empty">牌库暂无卡牌，点击“从牌库导入”加载</div>}
          </div>
          <div className="library-modal-footer">
            <span className="library-selected-count">{selectedIds.size} 张已选中</span>
            <button
              className="btn small primary"
              onClick={handleImportSelected}
              disabled={selectedIds.size === 0 || importingFromLibrary}
            >
              导入选中的 {selectedIds.size} 张
            </button>
          </div>
        </div>
      </div>
    );
  }
}
