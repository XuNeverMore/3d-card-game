import { useCallback, useEffect, useRef, useState } from 'react';
import { PanelTabs } from './PanelTabs';
import { StageInspector } from './StageInspector';
import { PropertyInput } from './PropertyInput';
import { NumericSlider } from '../components/NumericSlider';
import { fields, objects, targetKind, targetValue, type Patch } from './animation';
import { CardTransformFields } from './CardTransformFields';
import { LayoutPanel } from './LayoutPanel';
import { hasAnimatedPose } from './layoutReflow';
import type { ApplyLayoutOptions, ApplyLayoutResult, LayoutSnapshot } from './useAnimationEditor';
import { DEFAULT_SIM_TEXT } from './types';
import { TextTemplateApply } from './TextTemplateApply';
import { ImagePickerDialog } from '@/components/images/ImagePickerDialog';
import { FontPicker } from '@/components/fonts/FontPicker';
import { FONT_CATALOG } from '@/lib/fonts/catalog';
import { EFFECTS, EFFECT_META, type Card } from '../core/schema';
import { CARD_FX, isCardFx, type CardFxId } from '../fx/catalog';
import { bindingParams, cardFxBindings, cardFxKind, type CardFxBinding } from '../fx/cardFx';
import { colorParam, formatFxParam, fxParamSpecs } from '../fx/params';
import { useFxDefaults } from '../fx/fxDefaults';
import { hiddenFxIds, loadFxTrash, useFxTrash } from '../fx/fxTrash';
import type {
  SimulatorState, SimStageEnv, SimCamera, SimCard, SimText, SimEffect, SimImageLayer, SimGroundLayer,
} from './types';

const SCALE_PRESETS: { label: string; value: number }[] = [
  { label: '小 0.6', value: 0.6 },
  { label: '中 1.0', value: 1 },
  { label: '大 1.5', value: 1.5 },
  { label: '特大 2.0', value: 2 },
];

function cardEffectGroup(id: CardFxId) {
  return cardFxKind(id) === 'loop' ? '循环' : '单次';
}

type SimulatorControlsProps = {
  state: SimulatorState;
  addManyToLibrary: (cards: Card[]) => void;
  dragToStage: (cardId: string) => void;
  removeFromStage: (id: string) => void;
  /** 用卡牌库里的卡、或舞台上的另一张卡替换这张卡的卡面，位姿/特效/关键帧保留 */
  replaceStageCard: (stageId: string, source: { libraryCardId: string } | { stageCardId: string }) => void;
  setScalePreset: (value: number) => void;
  applyScalePreset: () => void;
  setDragCardId: (id: string | null) => void;
  loadLibrary: () => void;
  importingFromLibrary: boolean;
  libraryDecks: { deckId: string; deckTitle: string; card: Card }[];
  libraryError: string | null;
  addCard: (card: Card) => string;
  setCard: (id: string, patch: Partial<Omit<SimCard, 'id' | 'card' | 'selected'>>) => void;
  selection: string;
  select: (target: string) => void;
  /** 一次选中多张卡（全选）；传空数组=取消全选 */
  selectCards: (ids: string[]) => void;
  /** 批量调间距：以选区中心为锚点按倍数缩放 x/y（含轨道上所有关键帧） */
  spaceCards: (ids: string[], kx: number, ky: number) => void;
  /** 批量统一某个属性（含轨道上所有关键帧） */
  setCardsParam: (ids: string[], property: 's' | 'o' | 'rx' | 'ry' | 'rz', value: number) => void;
  /** 套用排列布局（默认连轨道关键帧一起改） */
  applyLayout: (ids: string[], opts: ApplyLayoutOptions) => ApplyLayoutResult | null;
  /** 按 state.layout 记住的参数一键重排（强制 allKeys） */
  reflowLayout: () => ApplyLayoutResult | null;
  /** 增删卡自动重排开关 */
  setAutoReflow: (value: boolean) => void;
  /** 撤销上一次排列 */
  restoreLayout: (snap: LayoutSnapshot) => void;
  edit: (target: string, patch: Patch) => void;
  showInspector: () => void;
  saveTitle: string;
  setSaveTitle: (value: string) => void;
  setEnv: (patch: Partial<SimStageEnv>) => void;
  setCamera: (patch: Partial<SimCamera>) => void;
  addText: (text: Omit<SimText, 'id'>) => string;
  removeText: (id: string) => void;
  addLayer: (layer: Omit<SimImageLayer, 'id'>) => string;
  removeLayer: (id: string) => void;
  addGround?: (ground: Omit<SimGroundLayer, 'id'>) => string;
  removeGround?: (id: string) => void;
  addEffect: (effect: Omit<SimEffect, 'id'>) => string;
  removeEffect: (id: string) => void;
  setSpeed: (speed: number) => void;
  reset: () => void;
  onReplayCardEffect: (id: string) => void;
};

/**
 * 全选后的批量属性面板（2D 正交排版用）。
 *
 * 间距用「以选区中心为锚点、相对缩放各卡位置」的方式实现：
 * 横向倍数调列距、纵向倍数调行距，中心不动，所以整组不会跑偏。
 * 每次按下滑块重置读数，拖动时只按「上次到这次的比值」施加增量，
 * 这样来回拖不会累积误差，累计效果又正好等于滑块读数。
 */
function MultiCardAttrs({ cards, spaceCards, setCardsParam, remove, onClear }: {
  cards: SimCard[];
  spaceCards: (ids: string[], kx: number, ky: number) => void;
  setCardsParam: (ids: string[], property: 's' | 'o' | 'rx' | 'ry' | 'rz', value: number) => void;
  remove: (id: string) => void;
  onClear: () => void;
}) {
  const ids = cards.map((c) => c.id);
  const [spacing, setSpacing] = useState({ x: 1, y: 1 });
  const spacingRef = useRef({ x: 1, y: 1 });

  function beginSpacing() {
    spacingRef.current = { x: 1, y: 1 };
    setSpacing({ x: 1, y: 1 });
  }

  function applySpacing(axis: 'x' | 'y', k: number) {
    const prev = spacingRef.current;
    const next = { ...prev, [axis]: Math.max(0.1, k) };
    spacingRef.current = next;
    setSpacing(next);
    spaceCards(ids, next.x / prev.x, next.y / prev.y);
  }

  const first = cards[0];
  if (!first) return null;

  /** 各卡该属性一致时显示该值，不一致时留空——避免显示第一张的值造成误解 */
  const shared = (property: 's' | 'o' | 'rz'): number | null => {
    const value = first[property];
    return cards.every((c) => Math.abs(c[property] - value) < 1e-6) ? value : null;
  };

  return (
    <section className="sim-section sim-attr-section sim-bulk-section">
      <div className="sim-bulk-head">
        <span>已选 {cards.length} 张卡牌</span>
        <button className="btn small ghost" onClick={onClear}>取消全选</button>
      </div>

      <div className="sim-field">
        <label>间距</label>
        <div className="sim-bulk-row">
          <span>横向</span>
          <input type="range" aria-label="横向间距倍数" min={0.4} max={2.2} step={0.01}
            value={spacing.x} onPointerDown={beginSpacing}
            onChange={(e) => applySpacing('x', e.currentTarget.valueAsNumber)}/>
          <strong>{spacing.x.toFixed(2)}×</strong>
        </div>
        <div className="sim-bulk-row">
          <span>纵向</span>
          <input type="range" aria-label="纵向间距倍数" min={0.4} max={2.2} step={0.01}
            value={spacing.y} onPointerDown={beginSpacing}
            onChange={(e) => applySpacing('y', e.currentTarget.valueAsNumber)}/>
          <strong>{spacing.y.toFixed(2)}×</strong>
        </div>
        <p className="sim-bulk-hint">以选区中心为基准：大于 1 拉开、小于 1 收拢，整组中心不动。</p>
      </div>

      <div className="sim-field">
        <span>统一缩放</span>
        <PropertyInput target="card" property="s" value={shared('s')} commit={(n) => setCardsParam(ids, 's', Number(n ?? 1))}/>
      </div>
      <div className="sim-field">
        <span>统一旋转 Z</span>
        <PropertyInput target="card" property="rz" value={shared('rz')} commit={(n) => setCardsParam(ids, 'rz', Number(n ?? 0))}/>
      </div>
      <div className="sim-field">
        <span>统一不透明度</span>
        <PropertyInput target="card" property="o" value={shared('o')} commit={(n) => setCardsParam(ids, 'o', Number(n ?? 1))}/>
      </div>

      <div className="sim-field">
        <button className="btn small danger" onClick={() => { for (const c of cards) remove(c.id); onClear(); }}>
          移除选中 {cards.length} 张
        </button>
      </div>
    </section>
  );
}

export function SimulatorControls({
  state,
  addManyToLibrary, dragToStage, removeFromStage, setScalePreset, applyScalePreset, setDragCardId,
  loadLibrary, importingFromLibrary, libraryDecks, libraryError,
  select, selection, edit, showInspector, saveTitle, setSaveTitle, selectCards,
  ...rest
}: SimulatorControlsProps) {
  const {
    addCard, setCard, replaceStageCard,
    setEnv, setCamera, addText, removeText, addLayer, removeLayer, addGround, removeGround,
    addEffect, removeEffect, setSpeed, reset,
    spaceCards, setCardsParam, applyLayout, reflowLayout, setAutoReflow, restoreLayout,
  } = rest;

  const [uploadStatus, setUploadStatus] = useState('');
  const [layerPickerOpen, setLayerPickerOpen] = useState(false);
  const [groundPicker, setGroundPicker] = useState<'new' | string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [menu, setMenu] = useState<'场景' | '卡牌库' | '特效库'>('场景');
  const [effectKind, setEffectKind] = useState<'天气' | '战场' | '环境'>('天气');
  function inspect(target: string) {
    select(target);
    showInspector();
  }
  /** 一键切到「正视机位」：与 2D 正交等价的取景，俯视机位会把正面布局压扁 */
  function frontView() {
    const c = state.camera;
    const distance = Math.hypot(c.px - c.tx, c.py - c.ty, c.pz - c.tz);
    setCamera({ px: c.tx, py: c.ty, pz: c.tz + Math.max(2, distance), fov: 33.7, orbit: false });
  }
  async function importImage(file: File | undefined, background: boolean) {
    if (!file) return;
    setUploading(true);
    setUploadStatus('');
    try {
      const response = await fetch('/api/card-media', {
        method: 'POST', headers: { 'Content-Type': file.type }, body: file,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '图片上传失败');
      if (background) setEnv({ stageTexture: result.url });
      else inspect('card:' + addCard({ id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ''), kind: 'person', portrait: result.url }));
    } catch (error) {
      setUploadStatus(error instanceof Error ? error.message : '图片上传失败');
    } finally {
      setUploading(false);
    }
  }
  const imageInput = (background: boolean) => <label className="btn small">
    {background ? '上传背景图' : '导入卡牌图片'}
    <input type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" disabled={uploading}
      onChange={event => { void importImage(event.target.files?.[0], background); event.target.value = ''; }}/>
  </label>;
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [effectPickerOpen, setEffectPickerOpen] = useState(false);
  /** 正在替换卡面的舞台卡牌 id（打开「替换卡牌」浮层） */
  const [replaceCardId, setReplaceCardId] = useState<string | null>(null);
  const [cardFxGroup, setCardFxGroup] = useState<'循环' | '单次'>('循环');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const items = objects(state);
  const selectedCard = state.cards.find(c => c.id === state.selectedCardId);
  // 多选：2D 正交排版下点「全选」后，属性面板切换成批量编辑
  const multiCards = state.cards.filter(c => c.selected);
  const multiMode = multiCards.length > 1;
  const allCardsSelected = state.cards.length > 0 && state.cards.every(c => c.selected);
  // 有非常量位姿轨道时自动重排会暂停，面板给出提示（手动重排按钮见阶段 2 后半）
  const layoutIds = state.layout?.ids ?? state.cards.map(c => c.id);
  const reflowBlocked = Boolean(state.layout) && state.layout?.autoReflow !== false
    && hasAnimatedPose(state, layoutIds);
  // 参数控件显示「卡片显式值 → 已保存默认值 → 参数表默认值」的最终结果
  const savedFxDefaults = useFxDefaults();
  // 特效回收站：删掉的特效不再出现在「特效库」与「添加卡牌特效」里
  useFxTrash();
  const hiddenFx = hiddenFxIds();
  useEffect(() => { void loadFxTrash(); }, []);
  const target = selectedCard ? 'card:' + selectedCard.id : items.some(o => o.id === selection) ? selection : 'env';
  const kind = targetKind(target);
  const activeLabel = items.find(o => o.id === target)?.label;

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

  const handleRemoveSelectedCard = useCallback(() => {
    if (state.selectedCardId) removeFromStage(state.selectedCardId);
  }, [state.selectedCardId, removeFromStage]);

  const applyCardEffect = useCallback((effect: CardFxId) => {
    if (!selectedCard) return;
    const current = cardFxBindings(selectedCard);
    const loop = cardFxKind(effect) === 'loop';
    const exists = loop ? current.loops.some((binding) => binding.id === effect) : current.single?.id === effect;
    const patch: Partial<SimCard> = loop
      ? { cardLoopFx: exists ? current.loops.filter((binding) => binding.id !== effect) : [...current.loops, { id: effect }] }
      : { cardSingleFx: exists ? undefined : { id: effect, repeat: 1 } };
    edit('card:' + selectedCard.id, { ...patch, cardFx: undefined, cardFxParams: undefined, cardFxSpeed: undefined, cardFxColor: undefined,
      cardFxReplayKey: (selectedCard.cardFxReplayKey ?? 0) + 1 } as unknown as Patch);
    setEffectPickerOpen(false);
  }, [selectedCard, edit]);

  const libraryCards = state.libraryCards;


  /* ==================== 对象属性编辑器（选中卡牌时）==================== */

  const renderObjectAttrs = () => {
    if (!selectedCard) return null;
    const c = selectedCard;
    return (
      <section className="sim-section sim-attr-section">

        <div className="sim-grid-2">
          <div className="sim-field" style={{ gridColumn: '1/-1' }}>
            <label>名称</label>
            <div className="sim-name-row">
              <input
                type="text"
                value={c.card.name}
                readOnly
                style={{
                  fontSize: 11, padding: '2px 4px',
                  background: 'var(--panel-2)', color: 'var(--text-dim)',
                  border: '1px solid var(--line)', borderRadius: 3,
                }}
              />
              <button
                className="btn small"
                onClick={() => setReplaceCardId(c.id)}
                title="从已导入模拟器的卡牌里挑一张，替换这张卡的卡面（位置、旋转、缩放、特效都保留）"
              >
                替换卡牌
              </button>
            </div>
          </div>
          <CardTransformFields value={c} onChange={(patch) => setCard(c.id, patch)} />
          <div className="sim-field" style={{ gridColumn: '1/-1' }}>
            <label>卡牌特效</label>
            <button className="btn small" onClick={() => { setCardFxGroup('循环'); setEffectPickerOpen(true); }}>
              + 添加卡牌特效
            </button>
            {(() => {
              const bound = cardFxBindings(c);
              const writeBinding = (binding: CardFxBinding, loop: boolean) => edit('card:' + c.id, (loop
                ? { cardLoopFx: bound.loops.map((item) => item.id === binding.id ? binding : item) }
                : { cardSingleFx: binding }) as unknown as Patch);
              const removeBinding = (binding: CardFxBinding, loop: boolean) => edit('card:' + c.id, (loop
                ? { cardLoopFx: bound.loops.filter((item) => item.id !== binding.id) }
                : { cardSingleFx: undefined }) as Patch);
              const renderBinding = (binding: CardFxBinding, loop: boolean) => {
                const specs = fxParamSpecs(binding.id);
                const values = bindingParams(binding, savedFxDefaults);
                const writeParam = (key: string, value: number | string) =>
                  writeBinding({ ...binding, params: { ...(binding.params ?? {}), [key]: value } }, loop);
                return <div key={binding.id} className="sim-effect-binding">
                  <div className="sim-effect-item">
                    <span>{CARD_FX.find((effect) => effect.id === binding.id)?.label ?? binding.id} · {loop ? '循环' : '单次'}</span>
                    <button className="btn small" onClick={() => rest.onReplayCardEffect(c.id)}>重播</button>
                    <button className="btn small danger" onClick={() => removeBinding(binding, loop)}>移除</button>
                  </div>
                  {loop ? <label className="sim-fx-param"><span>持续时长（秒）</span>
                    <input type="range" aria-label="持续时长" min={0.5} max={30} step={0.5} value={binding.duration ?? 30}
                      onChange={(e) => writeBinding({ ...binding, duration: Number(e.target.value) }, true)} />
                    <input type="checkbox" aria-label="一直循环" checked={binding.duration === undefined}
                      onChange={(e) => writeBinding({ ...binding, duration: e.target.checked ? undefined : 10 }, true)} />
                    <span>{binding.duration === undefined ? '一直循环' : `${binding.duration}s`}</span>
                  </label> : <label className="sim-fx-param"><span>播放次数</span>
                    <input type="range" aria-label="播放次数" min={1} max={10} step={1} value={binding.repeat ?? 1}
                      onChange={(e) => writeBinding({ ...binding, repeat: Number(e.target.value) }, false)} />
                    <span>{binding.repeat ?? 1} 次</span>
                  </label>}
                  {specs.length > 0 && <div className="sim-field sim-fx-params">
                    <label>特效参数</label>
                    {specs.map((spec) => spec.kind === 'color' ? (
                      <div key={spec.key} className="sim-fx-param"><span>{spec.label}</span>
                        <input type="color" aria-label={spec.label} value={colorParam(values, spec.key, spec.default)}
                          onChange={(e) => writeParam(spec.key, e.target.value)} />
                      </div>
                    ) : (
                      <div key={spec.key} className="sim-fx-param"><span>{spec.label} · {formatFxParam(spec, values[spec.key])}</span>
                        <NumericSlider label={spec.label} min={spec.min} max={spec.max} step={spec.step}
                          value={Number(values[spec.key] ?? spec.default)} onChange={n => writeParam(spec.key, n)} />
                      </div>
                    ))}
                  </div>}
                </div>;
              };
              return <><div className="sim-effect-group-label">循环特效 · 可叠加</div>
                {bound.loops.map((binding) => renderBinding(binding, true))}
                {!bound.loops.length && <p className="sim-effect-empty">尚未添加循环特效</p>}
                <div className="sim-effect-group-label">单次特效 · 最多一个</div>
                {bound.single ? renderBinding(bound.single, false) : <p className="sim-effect-empty">尚未添加单次特效</p>}
              </>;
            })()}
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

  function sceneItem(id: string, label: string) {
    // 全选后列表里所有卡都保持高亮，而不是只有被选作锚点的那一张
    const pressed = multiMode ? multiCards.some(c => 'card:' + c.id === id) : target === id;
    return <button key={id} className="sim-scene-item" aria-pressed={pressed} onClick={() => inspect(id)}>{label}</button>;
  }

  const newText = () => inspect('text:' + addText(DEFAULT_SIM_TEXT));

  return (<>
    <aside className="sim-dock sim-browser" aria-label="场景与素材">
      <PanelTabs label="场景与素材" tabs={['场景', '卡牌库', '特效库'] as const} value={menu} onChange={setMenu} />
      <div className="sim-dock-scroll">
      {menu === '场景' && <>
        <div className="sim-list-group">
          <h3>场景设置</h3>{sceneItem('env', '舞台')}{sceneItem('camera', '镜头')}
        </div>
        <div className="sim-list-group">
          <h3>地面贴图 <span>{(state.grounds ?? []).length}</span>
            <button type="button" aria-label="添加地面贴图" onClick={() => setGroundPicker('new')}>＋</button>
          </h3>
          {(state.grounds ?? []).map(ground => (
            <div key={ground.id} className="sim-layer-row">
              <button className="sim-scene-item" onClick={() => inspect('ground:' + ground.id)}>{ground.name}</button>
              <button className="btn small ghost" aria-label={`移除地面贴图 ${ground.name}`} onClick={() => removeGround?.(ground.id)}>×</button>
            </div>
          ))}
          {(state.grounds ?? []).length === 0 && <div className="sim-empty">把地图等整幅平面图铺到地面上，运镜时会跟着透视</div>}
          <ImagePickerDialog open={groundPicker !== null} title={groundPicker === 'new' ? '添加地面贴图' : '替换地面贴图'}
            onClose={() => setGroundPicker(null)}
            onPick={(image) => {
              if (groundPicker && groundPicker !== 'new') {
                edit('ground:' + groundPicker, { src: image.url, name: image.name });
                setGroundPicker(null);
                return;
              }
              const groundId = addGround?.({
                name: image.name, src: image.url, x: 0, z: 0, width: 14, opacity: 1,
                feather: 0.08, featherMode: 'alpha',
              });
              setGroundPicker(null);
              if (groundId) inspect('ground:' + groundId);
            }} />
        </div>
        <div className="sim-list-group">
          <h3>图片图层 <span>{(state.layers ?? []).length}</span>
            <button type="button" aria-label="添加图片图层" onClick={() => setLayerPickerOpen(true)}>＋</button>
          </h3>
          {(state.layers ?? []).map(layer => (
            <div key={layer.id} className="sim-layer-row">
              <button className="sim-scene-item" onClick={() => inspect('layer:' + layer.id)}>{layer.name}</button>
              <button className="btn small ghost" aria-label={`移除图层 ${layer.name}`} onClick={() => removeLayer(layer.id)}>×</button>
            </div>
          ))}
          {(state.layers ?? []).length === 0 && <div className="sim-empty">从图片库选一张图作为透明图层</div>}
          <ImagePickerDialog open={layerPickerOpen} title="添加图片图层" onClose={() => setLayerPickerOpen(false)}
            onPick={(image) => {
              const layerId = addLayer({
                name: image.name, src: image.url, x: 0, y: 1.2, z: 0, height: 2.4, opacity: 1, groundShadow: false,
              });
              inspect('layer:' + layerId);
            }} />
        </div>
        {(['card', 'text', 'effect'] as const).map(type => {
          const children = items.filter(o => targetKind(o.id) === type);
          const title = { card: '卡牌', text: '文字', effect: '特效' }[type];
          return <div key={type} className="sim-list-group">
            <h3>{title} <span>{children.length}</span>
              {type === 'card' && state.env.renderMode === '2d' && state.cards.length > 1 && (
                <button type="button" className="sim-bulk-all" style={{ marginLeft: 0 }}
                  aria-pressed={allCardsSelected}
                  onClick={() => selectCards(allCardsSelected ? [] : state.cards.map(c => c.id))}
                  title={allCardsSelected ? '取消全选' : '选中舞台上的全部卡牌，批量调间距 / 缩放'}>
                  {allCardsSelected ? '取消' : '全选'}
                </button>
              )}
              <button type="button" aria-label={'添加' + title}
              onClick={() => type === 'text' ? newText() : setMenu(type === 'card' ? '卡牌库' : '特效库')}>＋</button></h3>
            {children.map(o => sceneItem(o.id, o.label))}
          </div>;
        })}
      </>}
      {menu === '特效库' && <>
        <PanelTabs label="特效类型" tabs={['天气', '战场', '环境'] as const} value={effectKind} onChange={setEffectKind} />
        <div className="sim-list-group">{EFFECTS.filter(id => EFFECT_META[id].kind === effectKind && !hiddenFx.has(id)).map(id =>
          <button key={id} className="sim-scene-item" title={EFFECT_META[id].hint}
            onClick={() => inspect('effect:' + addEffect({ effect: id, strength: 0.7, visible: true }))}>
            {EFFECT_META[id].label}<span>＋</span>
          </button>)}</div>
      </>}
      {menu === '卡牌库' && <section className="sim-section">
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
          <NumericSlider label="缩放预设" value={state.scalePreset} min={0} rangeMax={4}
            step={0.05} onChange={setScalePreset}/>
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
          {imageInput(false)}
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
            <div className="sim-panel-title">点击或拖入舞台</div>
            <div className="sim-library-grid">
              {libraryCards.map((c) => (
                <button type="button"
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
                  <span className="sim-library-card-thumb">
                    {c.card.portrait ? (
                      <img
                        src={c.card.portrait}
                        alt={c.card.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span style={{ fontSize: 22, color: 'var(--gold)' }}>〓</span>
                    )}
                  </span>
                  <span className="sim-library-card-name">{c.card.name}</span>
                </button>
              ))}
              {libraryCards.length === 0 && (
                <div className="sim-empty">从牌库导入卡牌后，可在这里选择。</div>
              )}
            </div>
          </div>

        </div>
      </section>}
      </div>
      <footer className="sim-project-settings">
        <label>存档标题<input value={saveTitle} onChange={e => setSaveTitle(e.target.value)} placeholder="可选" /></label>
        <button className="btn small ghost" onClick={reset}>重置</button>
      </footer>
    </aside>

    <aside className="sim-dock sim-inspector" aria-label="属性面板">
      <header className="sim-dock-head"><span>属性</span><strong>{multiMode ? `已选 ${multiCards.length} 张` : activeLabel}</strong></header>
      <div className="sim-dock-scroll">
        {multiMode ? <>
            <LayoutPanel cards={multiCards} isAll={allCardsSelected} renderMode={state.env.renderMode} currentLayout={state.layout} reflowBlocked={reflowBlocked} onReflow={reflowLayout} onAutoReflowChange={setAutoReflow}
              onApply={(layoutId, params, fit, mode) => applyLayout(multiCards.map(c => c.id), { layoutId, params, fit, mode })}
              onRestore={restoreLayout} onFrontView={frontView} />
            <MultiCardAttrs cards={multiCards} spaceCards={spaceCards} setCardsParam={setCardsParam}
              remove={removeFromStage} onClear={() => selectCards([])} />
          </>
          : target === 'env' ? <>
            {state.cards.length > 1 && (
              <LayoutPanel cards={state.cards} isAll renderMode={state.env.renderMode} currentLayout={state.layout} reflowBlocked={reflowBlocked} onReflow={reflowLayout} onAutoReflowChange={setAutoReflow}
                onApply={(layoutId, params, fit, mode) => applyLayout(state.cards.map(c => c.id), { layoutId, params, fit, mode })}
                onRestore={restoreLayout} onFrontView={frontView} />
            )}
            <StageInspector env={state.env} edit={setEnv} upload={imageInput(true)} />
          </>
          : selectedCard ? renderObjectAttrs()
          : <div className="sim-inspector-fields">
            {Object.entries(fields[kind]).flatMap(([property, field]) => {
              // fontFamily 由 fontId 联动，不单独暴露，避免两者不一致
              if (kind === 'text' && property === 'fontFamily') return [];
              // 屏幕空间与场景内文字各用一套位置字段，按当前空间隐藏另一套，面板才不至于一半是废字段
              if (kind === 'text') {
                const space = String(targetValue(state, target, 'space') ?? 'screen');
                const worldOnly = ['wx', 'wy', 'wz', 'wh', 'rotation'];
                const screenOnly = ['x', 'y', 'size', 'z'];
                if (space === 'world' ? screenOnly.includes(property) : worldOnly.includes(property)) return [];
              }
              if (kind === 'text' && property === 'fontId') {
                const current = String(targetValue(state, target, property) ?? 'noto-sans-sc');
                return [<label key={property}>{field.label}
                  <FontPicker value={current} onChange={(fontId) => {
                    const font = FONT_CATALOG.find(f => f.id === fontId);
                    edit(target, { fontId, fontFamily: font?.family ?? fontId, fontVariant: font?.variant ?? 'normal' });
                  }} ariaLabel="文字字体" showPreview previewText="字体预览" />
                </label>];
              }
              return [<div className="sim-inspector-field" key={target + ':' + property}>{field.label}
                <PropertyInput target={target} property={property} value={targetValue(state, target, property)}
                  cards={state.cards} commit={value => {
                    // 切到场景内文字时补一套世界坐标初值，否则会掉到原点、小到看不见
                    if (kind === 'text' && property === 'space' && value === 'world') {
                      const text = state.texts.find(t => 'text:' + t.id === target);
                      edit(target, {
                        space: 'world',
                        wx: text?.wx ?? 0, wy: text?.wy ?? 0.03, wz: text?.wz ?? 0,
                        wh: text?.wh ?? 0.5, rotation: text?.rotation ?? 0,
                      });
                      return;
                    }
                    edit(target, { [property]: value ?? undefined });
                  }} />
              </div>];
            })}
            {kind === 'camera' && <>
              <label>轨道控制<input type="checkbox" disabled={state.env.renderMode === '2d'} checked={state.env.renderMode !== '2d' && state.camera.orbit} onChange={e => setCamera({ orbit: e.target.checked })} /></label>
              <div className="sim-inspector-field">播放速度 (×)<NumericSlider label="播放速度" min={0} rangeMax={4} step={0.05} value={state.speed} onChange={setSpeed}/></div>
            </>}
            {kind === 'text' && (() => {
              const textId = target.slice(target.indexOf(':') + 1);
              const text = state.texts.find(t => t.id === textId);
              return text ? <TextTemplateApply text={text} onPatch={patch => edit(target, patch as unknown as Patch)} /> : null;
            })()}
            {kind === 'ground' && (() => {
              const groundId = target.slice(target.indexOf(':') + 1);
              const ground = state.grounds?.find(g => g.id === groundId);
              if (!ground) return null;
              const mode = ground.featherMode ?? 'alpha';
              return <>
                <label>羽化方式
                  <select aria-label="羽化方式" value={mode} onChange={e => edit(target, { featherMode: e.target.value === 'color' ? 'color' : 'alpha' })}>
                    <option value="alpha">淡出到透明（露出舞台底色）</option>
                    <option value="color">淡到指定颜色</option>
                  </select>
                </label>
                {mode === 'color' && <label>羽化颜色
                  <input type="color" aria-label="羽化颜色" value={(ground.featherColor ?? '#000000').slice(0, 7)}
                    onChange={e => edit(target, { featherColor: e.target.value })} />
                </label>}
                <label>铺在地形之上<input type="checkbox" checked={ground.hideTerrain !== false}
                  onChange={e => edit(target, { hideTerrain: e.target.checked })} /></label>
                <div className="sim-inspector-field">
                  <button className="btn small" type="button" onClick={() => setGroundPicker(groundId)}>替换贴图</button>
                </div>
                <button className="btn small danger" onClick={() => { removeGround?.(groundId); select('env'); }}>移除地面贴图</button>
              </>;
            })()}
            {(kind === 'text' || kind === 'effect') && <button className="btn small danger" onClick={() => {
              const id = target.slice(target.indexOf(':') + 1);
              if (kind === 'text') removeText(id); else removeEffect(id);
              select('env');
            }}>移除{kind === 'text' ? '文字' : '特效'}</button>}
          </div>}
      </div>
    </aside>
    {uploadStatus && <div className="sim-record-error" role="alert">{uploadStatus}<button onClick={() => setUploadStatus('')}>关闭</button></div>}

      {/* 卡牌特效浮层：在画面中央选择并应用到当前选中卡牌 */}
      {effectPickerOpen && selectedCard && (
        <div className="sim-effect-modal-overlay" onClick={() => setEffectPickerOpen(false)}>
          <div className="sim-effect-modal" onClick={(event) => event.stopPropagation()}>
            <header className="sim-effect-modal-header">
              <div>
                <strong>为「{selectedCard.card.name}」添加特效</strong>

              </div>
              <button className="btn small ghost" onClick={() => setEffectPickerOpen(false)}>关闭</button>
            </header>
            <PanelTabs label="卡牌特效类型" tabs={['循环', '单次'] as const} value={cardFxGroup} onChange={setCardFxGroup} />
            <p className="sim-effect-empty">{cardFxGroup === '循环' ? '循环特效可添加多个叠加，并可设置持续时长。' : '单次特效同时只能保留一个，按播放次数重复后结束。'}</p>
            <div className="sim-effect-choice-grid">
              {CARD_FX.filter(fx => isCardFx(fx.id) && cardEffectGroup(fx.id) === cardFxGroup && !hiddenFx.has(fx.id)).map((effect) => (
                <button
                  key={effect.id}
                  className={`sim-effect-choice ${(cardFxGroup === '循环' ? cardFxBindings(selectedCard).loops : [cardFxBindings(selectedCard).single]).some((binding) => binding?.id === effect.id) ? 'active' : ''}`}
                  onClick={() => { if (isCardFx(effect.id)) applyCardEffect(effect.id); }}
                >
                  <span className="sim-effect-choice-title">{effect.label}</span>
                  <span className="sim-effect-choice-kind">{effect.symbolism}</span>
                  <span className="sim-effect-choice-hint">{effect.hint}</span>
                  <span className="sim-effect-choice-hint">适用场景 · {effect.scene}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 牌库导入浮层（覆盖整个面板） */}
      {libraryPickerOpen && renderLibraryPicker()}

      {/* 替换卡牌浮层：从「已导入模拟器的卡牌」（卡牌库 / 舞台上的其他卡）里挑一张换掉当前卡面 */}
      {replaceCardId && (() => {
        const staged = state.cards.find(c => c.id === replaceCardId);
        if (!staged) return null;
        const close = () => setReplaceCardId(null);
        const others = state.cards.filter(c => c.id !== staged.id);
        const choice = (item: SimCard, title: string, pick: () => void) => (
          <button type="button" key={item.id} className="sim-library-card" title={title}
            onClick={() => { pick(); close(); }}>
            <span className="sim-library-card-thumb">
              {item.card.portrait
                ? <img src={item.card.portrait} alt={item.card.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                : <span style={{ fontSize: 20, color: 'var(--gold)' }}>〓</span>}
            </span>
            <span className="sim-library-card-name">{item.card.name}</span>
          </button>
        );
        return (
          <div className="sim-effect-modal-overlay" onClick={close}>
            <div className="sim-effect-modal" role="dialog" aria-modal="true" aria-label="替换卡牌" onClick={event => event.stopPropagation()}>
              <header className="sim-effect-modal-header">
                <div>
                  <strong>替换「{staged.card.name}」</strong>
                  <p>位置、旋转、缩放、不透明度与卡牌特效都留在原位，只换卡面内容。</p>
                </div>
                <button className="btn small ghost" onClick={close}>关闭</button>
              </header>
              <div className="sim-replace-body">
                {libraryCards.length > 0 && <>
                  <p className="sim-replace-hint">卡牌库里已导入的卡牌（{libraryCards.length} 张）：换下来的卡会回到卡牌库，不会丢。</p>
                  <div className="sim-replace-grid">
                    {libraryCards.map(item => choice(item, `用「${item.card.name}」替换`,
                      () => replaceStageCard(staged.id, { libraryCardId: item.id })))}
                  </div>
                </>}
                {others.length > 0 && <>
                  <p className="sim-replace-hint">舞台上已有的卡牌（{others.length} 张）：两张卡的卡面互换，位姿与特效各留各位。</p>
                  <div className="sim-replace-grid">
                    {others.map(item => choice(item, `与「${item.card.name}」互换卡面`,
                      () => replaceStageCard(staged.id, { stageCardId: item.id })))}
                  </div>
                </>}
                {libraryCards.length === 0 && others.length === 0 && <>
                  <p className="sim-replace-hint">卡牌库和舞台上都没有别的卡牌。左侧「卡牌库」里可以从牌库导入，也可以直接导入卡牌图片。</p>
                  <div>
                    <button className="btn small" onClick={() => { close(); setMenu('卡牌库'); void loadLibrary(); }}>
                      去卡牌库导入
                    </button>
                  </div>
                </>}
              </div>
            </div>
          </div>
        );
      })()}
    </>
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
