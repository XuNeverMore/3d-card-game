/**
 * 舞台模拟器控制面板
 *
 * 完全由外部（Simulator）传入 state 与 actions 驱动，不自行维护状态。
 * 可独立替换或定制：只需提供同形状的 state/actions 即可。
 */

import { useCallback, useState } from 'react';
import type { Card } from '../core/schema';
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

type SimulatorControlsProps = {
  state: SimulatorState;
  /** 从牌库导入：选中某张卡牌后调用 */
  importFromLibrary: (card: Card) => void;
  /** 加载牌库列表 */
  loadLibrary: () => void;
  /** 牌库加载中标志 */
  importingFromLibrary: boolean;
  /** 已加载的牌库卡牌扁平列表 */
  libraryDecks: { deckId: string; deckTitle: string; card: Card }[];
  /** 牌库加载错误 */
  libraryError: string | null;
  onCardClick?: (cardId: string) => void;
  onCardDoubleClick?: (cardId: string) => void;
  // actions（由 Simulator 通过 useSimulator 提供）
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

export function SimulatorControls({ state, importFromLibrary, loadLibrary, importingFromLibrary, libraryDecks, libraryError, onCardClick, onCardDoubleClick, ...rest }: SimulatorControlsProps) {
  const {
    addCard, removeCard, setCard, selectCard,
    setEnv, setCamera, addText, removeText, setText,
    addEffect, removeEffect, setEffect,
    setPlaying, setSpeed, reset,
  } = rest;

  const [importingImage, setImportingImage] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const handleImportImage = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setImportingImage(true);
    try {
      const url = URL.createObjectURL(file);
      const card: Card = {
        id: `import-${Date.now()}`,
        kind: 'person',
        name: file.name.replace(/\.[^/.]+$/, ''),
        portrait: url,
        summary: '导入的卡牌',
        details: '',
        stats: [],
        tags: [],
      };
      addCard(card);
      selectCard(card.id);
      URL.revokeObjectURL(url);
    } finally {
      setImportingImage(false);
    }
  }, [addCard, selectCard]);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length) await handleImportImage(files[0]);
  }, [handleImportImage]);

  const removeSelectedCard = useCallback(() => {
    if (state.selectedCardId) removeCard(state.selectedCardId);
  }, [state.selectedCardId, removeCard]);

  const selectedCard = state.cards.find((c) => c.id === state.selectedCardId);

  // 牌库按类型分组展示
  const decksById = new Map<string, { deckId: string; deckTitle: string; cards: Card[] }>();
  for (const item of libraryDecks) {
    let g = decksById.get(item.deckId);
    if (!g) { g = { deckId: item.deckId, deckTitle: item.deckTitle, cards: [] }; decksById.set(item.deckId, g); }
    g.cards.push(item.card);
  }

  return (
    <div
      className="sim-controls"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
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

      {/* 卡牌导入：从牌库导入 / 导入本地图片 */}
      <section className="sim-section">
        <div className="sim-section-head">卡牌</div>
        <div className="sim-dropzone" onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-dim)' }}>
              从牌库选一张卡牌加入舞台，或拖拽本地图片直接导入
            </p>
            <button
              className="btn small"
              onClick={() => { setLibraryOpen(true); void loadLibrary(); }}
              disabled={importingFromLibrary}
            >
              {importingFromLibrary ? '加载牌库中…' : '从牌库导入'}
            </button>
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportImage(f);
              }}
            />
            <button
              className="btn small"
              onClick={() => (document.querySelector('input[type=file]') as HTMLInputElement)?.click()}
              disabled={importingImage}
            >
              {importingImage ? '导入中…' : '导入本地图片'}
            </button>
            <button
              className="btn small danger"
              onClick={removeSelectedCard}
              disabled={!state.selectedCardId}
            >
              移除选中卡牌
            </button>
          </div>
        </div>

        {/* 牌库选择弹层 */}
        {libraryOpen && (
          <div className="library-picker">
            <div className="library-picker-header">
              <span>选择牌库卡牌</span>
              <button className="btn small ghost" onClick={() => setLibraryOpen(false)}>关闭</button>
            </div>
            {libraryError && <div className="library-error">{libraryError}</div>}
            <div className="library-deck-list">
              {Array.from(decksById.values()).map((g) => (
                <div key={g.deckId} className="library-deck-group">
                  <div className="library-deck-title">{g.deckTitle}</div>
                  <div className="library-card-grid">
                    {g.cards.map((c) => (
                      <div
                        key={c.id}
                        className="library-card-item"
                        onClick={() => { importFromLibrary(c); setLibraryOpen(false); }}
                        title={c.name}
                      >
                        <div className="library-card-item-thumb">
                          {c.portrait ? (
                            <img src={c.portrait} alt={c.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <span style={{ fontSize: 24, color: 'var(--gold)' }}>〓</span>
                          )}
                        </div>
                        <div className="library-card-item-name">{c.name}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {decksById.size === 0 && <div className="library-empty">牌库暂无卡牌</div>}
            </div>
          </div>
        )}

        <div className="sim-card-list">
          {state.cards.map((c) => (
            <div
              key={c.id}
              className={`sim-card-item ${state.selectedCardId === c.id ? 'sel' : ''}`}
              onClick={() => selectCard(c.id)}
              title={c.card.name}
            >
              <div className="sim-card-item-name">{c.card.name}</div>
              <div className="sim-card-item-pos">
                x:{c.x.toFixed(1)} z:{c.z.toFixed(1)} s:{c.s.toFixed(2)}
              </div>
            </div>
          ))}
          {state.cards.length === 0 && <div className="sim-empty">暂无卡牌，从牌库导入一张开始</div>}
        </div>
      </section>

      {/* 选中卡牌的位移编辑 */}
      {selectedCard && (
        <section className="sim-section">
          <div className="sim-section-head">选中卡牌 · 位移</div>
          <div className="sim-grid-2">
            <div className="sim-field">
              <label>X 位置</label>
              <input
                type="number"
                step="0.1"
                value={selectedCard.x}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v)) {
                    setCard(state.selectedCardId!, { x: v });
                    selectCard(state.selectedCardId!);
                  }
                }}
              />
            </div>
            <div className="sim-field">
              <label>Z 位置</label>
              <input
                type="number"
                step="0.1"
                value={selectedCard.z}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v)) {
                    setCard(state.selectedCardId!, { z: v });
                    selectCard(state.selectedCardId!);
                  }
                }}
              />
            </div>
            <div className="sim-field">
              <label>Y 高度</label>
              <input
                type="number"
                step="0.1"
                value={selectedCard.y}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v)) {
                    setCard(state.selectedCardId!, { y: v });
                    selectCard(state.selectedCardId!);
                  }
                }}
              />
            </div>
            <div className="sim-field">
              <label>缩放</label>
              <input
                type="number"
                step="0.05"
                value={selectedCard.s}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v)) {
                    setCard(state.selectedCardId!, { s: v });
                    selectCard(state.selectedCardId!);
                  }
                }}
              />
            </div>
            <div className="sim-field">
              <label>Y 旋转(°)</label>
              <input
                type="number"
                step="1"
                value={(selectedCard.ry * 180) / Math.PI}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v)) {
                    setCard(state.selectedCardId!, { ry: (v * Math.PI) / 180 });
                    selectCard(state.selectedCardId!);
                  }
                }}
              />
            </div>
            <div className="sim-field">
              <label>不透明度</label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={selectedCard.o}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v)) {
                    setCard(state.selectedCardId!, { o: Math.min(1, Math.max(0, v)) });
                    selectCard(state.selectedCardId!);
                  }
                }}
              />
            </div>
          </div>
        </section>
      )}

      {/* 舞台环境 */}
      <section className="sim-section">
        <div className="sim-section-head">舞台环境</div>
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
          <label>本地图片</label>
          <input
            type="file"
            accept="image/*"
            hidden
          />
          {state.env.stageTexture && (
            <button
              className="btn small danger"
              onClick={() => setEnv({ stageTexture: undefined })}
              title="清除舞台贴图"
            >
              清除
            </button>
          )}
        </div>
        <div className="sim-field">
          <label>贴图混合强度</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={state.env.stageTextureMix}
            onChange={(e) => setEnv({ stageTextureMix: Number(e.target.value) })}
          />
        </div>
      </section>

      {/* 相机运镜 */}
      <section className="sim-section">
        <div className="sim-section-head">运镜 / 相机</div>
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
          <label className="sim-checkbox-label">
            <input
              type="checkbox"
              checked={state.camera.orbit}
              onChange={(e) => setCamera({ orbit: e.target.checked })}
            />
            启用轨道控制（鼠标左键旋转 / 右键平移 / 滚轮缩放）
          </label>
        </div>
      </section>

      {/* 特效预览 */}
      <section className="sim-section">
        <div className="sim-section-head">特效预览</div>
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
      </section>

      {/* 文字元素 */}
      <section className="sim-section">
        <div className="sim-section-head">文字元素</div>
        <div className="sim-grid-2">
          <div className="sim-field">
            <label>文字内容</label>
            <input
              type="text"
              placeholder="输入舞台文字"
              onChange={(e) => {
                (window as any).__simPendingText = e.target.value;
              }}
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
      </section>
    </div>
  );
}
