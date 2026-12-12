/**
 * 舞台模拟器状态管理
 *
 * 完全独立于 `src/store`（项目/时间轴 zustand store），只用 React useReducer。
 * 可直接在任意 React 项目中引入 `useSimulator`，无需接入项目体系。
 */

import { useReducer, useCallback } from 'react';
import { emptyAnimation, normalizeAnimation } from './animation';
import { normalizeLayout } from '../core/layoutState';
import { reflowCards } from './layoutReflow';
import type { Card } from '../core/schema';
import type {
  SimulatorState, SimulatorAction, SimCard, SimText, SimEffect,
  SimStageEnv, SimCamera, SimImageLayer, SimGroundLayer, SimLayoutState,
} from './types';
import { DEFAULT_SIM_STATE, DEFAULT_SIM_TEXT } from './types';

let nextId = 0;
function id() { return `sim-${Date.now().toString(36)}-${(++nextId).toString(36)}`; }

/** 旧存档文字迁移：x/y 从 0..1 改到 0..100，字号从 px 改到短边百分比，并补齐新字段 */
function migrateTexts(texts: SimText[]): SimText[] {
  return texts.map((t) => ({
    ...DEFAULT_SIM_TEXT, ...t,
    x: t.x <= 1 ? t.x * 100 : t.x,
    y: t.y <= 1 ? t.y * 100 : t.y,
    size: t.size ?? (typeof t.fontSize === 'number' ? t.fontSize / 10.8 : DEFAULT_SIM_TEXT.size),
    anim: t.anim ?? DEFAULT_SIM_TEXT.anim,
    hold: t.hold ?? DEFAULT_SIM_TEXT.hold,
  }));
}

function newCard(card: Card, overrides?: Partial<Omit<SimCard, 'id' | 'card'>>): SimCard {
  return {
    id: id(),
    card,
    // 初始位置在舞台上方（x=0, y=3, z=0），不与地形/舞台重叠，避免卡片被地形遮挡而看不见
    // 正面朝相机（rx=0），避免平躺导致从俯视相机只看到边面
    // 3D 坐标原点在舞台中央（x=0, z=0）
    x: 0, y: 3, z: 0,
    rx: 0, ry: 0, rz: 0,
    s: 1, o: 1,
    selected: false,
    ...overrides,
  };
}

function reduceScene(state: SimulatorState, action: SimulatorAction): SimulatorState {
  switch (action.type) {
    case 'EDIT_ANIMATION':
      return { ...state, animation: action.update(state.animation ?? emptyAnimation()) };
    case 'ADD_CARD':
      return {
        ...state,
        cards: [...state.cards, action.card],
        selectedCardId: state.cards.length === 0 ? action.card.id : state.selectedCardId,
      };
    case 'REMOVE_CARD':
      return {
        ...state,
        cards: state.cards.filter((c) => c.id !== action.id),
        selectedCardId: state.selectedCardId === action.id ? null : state.selectedCardId,
      };
    case 'SET_LAYER':
      return { ...state, layers: state.layers?.map(layer => layer.id === action.id ? { ...layer, ...action.patch } : layer) };
    case 'ADD_LAYER':
      return { ...state, layers: [...(state.layers ?? []), action.layer] };
    case 'REMOVE_LAYER':
      return { ...state, layers: state.layers?.filter(layer => layer.id !== action.id) };
    case 'SET_GROUND':
      return { ...state, grounds: state.grounds?.map(ground => ground.id === action.id ? { ...ground, ...action.patch } : ground) };
    case 'ADD_GROUND':
      return { ...state, grounds: [...(state.grounds ?? []), action.ground] };
    case 'REMOVE_GROUND':
      return { ...state, grounds: state.grounds?.filter(ground => ground.id !== action.id) };
    case 'SET_CARD':
      return {
        ...state,
        cards: state.cards.map((c) => c.id === action.id ? { ...c, ...action.patch } : c),
      };
    case 'SELECT_CARD':
      return {
        ...state,
        cards: state.cards.map((c) => ({ ...c, selected: c.id === action.id })),
        selectedCardId: action.id,
      };
    /** 多选（2D 正交排版用）：一次点亮若干张卡，selectedCardId 保留为其中一张做面板锚点 */
    case 'SELECT_CARDS': {
      const set = new Set(action.ids);
      const anchor = state.selectedCardId && set.has(state.selectedCardId)
        ? state.selectedCardId
        : action.ids[0] ?? null;
      return {
        ...state,
        cards: state.cards.map((c) => ({ ...c, selected: set.has(c.id) })),
        selectedCardId: anchor,
      };
    }
    /* ---------- 菜单卡牌库 ---------- */
    case 'ADD_TO_LIBRARY':
      return {
        ...state,
        libraryCards: [...state.libraryCards, action.card],
      };
    case 'ADD_MANY_TO_LIBRARY':
      return {
        ...state,
        libraryCards: [...state.libraryCards, ...action.cards],
      };
    case 'DRAG_TO_STAGE': {
      const src = state.libraryCards.find((c) => c.id === action.cardId);
      if (!src) return state;
      const onStage = newCard(src.card, { s: state.scalePreset, selected: true });
      return {
        ...state,
        libraryCards: state.libraryCards.filter((c) => c.id !== action.cardId),
        cards: [...state.cards, onStage],
        selectedCardId: onStage.id,
      };
    }
    case 'REMOVE_FROM_STAGE':
      return {
        ...state,
        cards: state.cards.filter((c) => c.id !== action.id),
        selectedCardId: state.selectedCardId === action.id ? null : state.selectedCardId,
      };
    /**
     * 替换卡牌内容：位姿、不透明度、卡牌特效与轨道关键帧都挂在 SimCard.id 上，
     * 所以这里只换 `card` 数据（同 id 卡槽 = 同一条轨道），动画与排版不会被打断。
     * 来源是卡牌库：被换下来的卡回到库里那条位置（一进一出，既不丢牌也不多一张）；
     * 来源是舞台上的另一张卡：两张卡的卡面互换，各自保留自己的位姿与特效。
     */
    case 'REPLACE_STAGE_CARD': {
      const staged = state.cards.find((c) => c.id === action.id);
      if (!staged) return state;
      if (action.stageCardId) {
        const other = state.cards.find((c) => c.id === action.stageCardId);
        if (!other || other.id === staged.id || other.card.id === staged.card.id) return state;
        return {
          ...state,
          cards: state.cards.map((c) => c.id === staged.id ? { ...c, card: other.card }
            : c.id === other.id ? { ...c, card: staged.card } : c),
        };
      }
      const source = action.libraryCardId
        ? state.libraryCards.find((c) => c.id === action.libraryCardId) : undefined;
      if (!source || source.card.id === staged.card.id) return state;
      return {
        ...state,
        cards: state.cards.map((c) => c.id === staged.id ? { ...c, card: source.card } : c),
        libraryCards: state.libraryCards.map((c) => c.id === source.id ? { ...c, card: staged.card } : c),
      };
    }
    case 'SET_SCALE_PRESET':
      return { ...state, scalePreset: action.value };
    case 'SET_LAYOUT': {
      const layout = normalizeLayout(action.layout);
      const rest = { ...state };
      delete rest.layout;
      return layout ? { ...rest, layout } : rest;
    }
    case 'LOAD_STATE': {
      // 布局契约收敛：非法值一律丢弃；旧存档没有 layout → 完全按原有逻辑，不补默认值
      const layout = normalizeLayout(action.state.layout);
      const loaded = { ...action.state, env:{...DEFAULT_SIM_STATE.env, ...action.state.env}, texts: migrateTexts(action.state.texts ?? []) };
      delete loaded.layout;
      // 多选不跨会话：载入存档后只保留 selectedCardId 那一张的选中态，避免一进来就是批量面板
      const anchor = loaded.selectedCardId ?? null;
      const next = {
        ...loaded,
        cards: loaded.cards.map((c) => ({ ...c, selected: anchor ? c.id === anchor : false })),
        animation: normalizeAnimation(loaded),
      };
      return layout ? { ...next, layout } : next;
    }
    /* ---------- 环境/相机/文字/特效/播放 ---------- */
    case 'SET_ENV':
      return { ...state, env: { ...state.env, ...action.patch } };
    case 'SET_CAMERA':
      return { ...state, camera: { ...state.camera, ...action.patch } };
    case 'ADD_TEXT':
      return { ...state, texts: [...state.texts, { ...action.text, id: action.text.id || id() }] };
    case 'REMOVE_TEXT':
      return { ...state, texts: state.texts.filter((t) => t.id !== action.id) };
    case 'SET_TEXT':
      return {
        ...state,
        texts: state.texts.map((t) => t.id === action.id ? { ...t, ...action.patch } : t),
      };
    case 'ADD_EFFECT':
      return { ...state, effects: [...state.effects, { ...action.effect, id: action.effect.id || id() }] };
    case 'REMOVE_EFFECT':
      return { ...state, effects: state.effects.filter((e) => e.id !== action.id) };
    case 'SET_EFFECT':
      return {
        ...state,
        effects: state.effects.map((e) => e.id === action.id ? { ...e, ...action.patch } : e),
      };
    case 'SET_PLAYING':
      return { ...state, playing: action.playing };
    case 'SET_SPEED':
      return { ...state, speed: action.speed };
    case 'RESET':
      return { ...DEFAULT_SIM_STATE };
    default:
      return state;
  }
}

/** 会改变舞台卡数的动作（载入/重置不算，避免读档时被重排） */
const CARD_COUNT_ACTIONS = ['ADD_CARD', 'REMOVE_CARD', 'DRAG_TO_STAGE', 'REMOVE_FROM_STAGE'];

export function simulatorReducer(state: SimulatorState, action: SimulatorAction): SimulatorState {
  const next = reduceScene(state, action);
  const normalized = ['REMOVE_CARD','REMOVE_FROM_STAGE','REMOVE_TEXT','REMOVE_EFFECT','REMOVE_GROUND'].includes(action.type)
    ? { ...next, animation: normalizeAnimation(next) }
    : next;
  // 卡数变化后按 state.layout 自动重排；删卡先 normalize 掉失效轨道再重排
  if (CARD_COUNT_ACTIONS.includes(action.type) && normalized.cards.length !== state.cards.length) {
    return reflowCards(normalized);
  }
  return normalized;
}

/** 初始 state 也走同一份布局契约收敛，避免非法 layout 被自动存档写盘 */
function createInitialState(initial?: Partial<SimulatorState>): SimulatorState {
  const base = {
    ...DEFAULT_SIM_STATE,
    ...initial,
    env: {...DEFAULT_SIM_STATE.env, ...initial?.env},
  } as SimulatorState;
  const layout = normalizeLayout(initial?.layout);
  if (layout) return { ...base, layout };
  delete base.layout;
  return base;
}

/** 创建模拟器状态 hook。初始 state 可传入，用于外部受控。 */
export function useSimulator(initial?: Partial<SimulatorState>) {
  const [state, dispatch] = useReducer(simulatorReducer, initial, createInitialState);

  /* ---------- 卡牌 ---------- */
  const addCard = useCallback((card: Card, overrides?: Partial<Omit<SimCard, 'id' | 'card' | 'selected'>>) => {
    const c = newCard(card, overrides);
    dispatch({ type: 'ADD_CARD', card: c });
    return c.id;
  }, []);

  const removeCard = useCallback((id: string) => dispatch({ type: 'REMOVE_CARD', id }), []);
  const setCard = useCallback((id: string, patch: Partial<Omit<SimCard, 'id' | 'card' | 'selected'>>) => {
    dispatch({ type: 'SET_CARD', id, patch });
  }, []);
  const selectCard = useCallback((id: string | null) => dispatch({ type: 'SELECT_CARD', id }), []);
  /** 多选：传空数组等于取消所有选中 */
  const selectCards = useCallback((ids: string[]) => dispatch({ type: 'SELECT_CARDS', ids }), []);

  /* ---------- 菜单卡牌库 ---------- */
  const addToLibrary = useCallback((card: Card) => {
    const c = newCard(card);
    dispatch({ type: 'ADD_TO_LIBRARY', card: c });
    return c.id;
  }, []);

  const addManyToLibrary = useCallback((cards: Card[]) => {
    const simCards = cards.map((card) => newCard(card));
    dispatch({ type: 'ADD_MANY_TO_LIBRARY', cards: simCards });
  }, []);

  const dragToStage = useCallback((cardId: string) => {
    dispatch({ type: 'DRAG_TO_STAGE', cardId });
  }, []);

  const removeFromStage = useCallback((id: string) => dispatch({ type: 'REMOVE_FROM_STAGE', id }), []);

  /** 用卡牌库里的卡、或舞台上的另一张卡替换这张卡的卡面（位姿/特效/关键帧保留） */
  const replaceStageCard = useCallback((id: string, source: { libraryCardId: string } | { stageCardId: string }) => {
    dispatch({ type: 'REPLACE_STAGE_CARD', id, ...source });
  }, []);

  const setScalePreset = useCallback((value: number) => dispatch({ type: 'SET_SCALE_PRESET', value }), []);

  /** 记录/清除当前排列布局（写进 state.layout，随存档持久化） */
  const setLayout = useCallback((layout: SimLayoutState | null) => dispatch({ type: 'SET_LAYOUT', layout }), []);

  const applyScalePreset = useCallback(() => {
    // 将当前预设应用到所有舞台卡牌
    state.cards.forEach((c) => {
      if (c.s !== state.scalePreset) {
        setCard(c.id, { s: state.scalePreset });
      }
    });
  }, [state.cards, state.scalePreset, setCard]);

  /** 从存档恢复整个模拟器状态（JSON 导入 / 首页点击存档后调用） */
  const loadState = useCallback((next: SimulatorState) => {
    dispatch({ type: 'LOAD_STATE', state: next });
  }, []);

  /* ---------- 环境 ---------- */
  const setEnv = useCallback((patch: Partial<SimStageEnv>) => dispatch({ type: 'SET_ENV', patch }), []);

  /* ---------- 相机 ---------- */
  const setCamera = useCallback((patch: Partial<SimCamera>) => dispatch({ type: 'SET_CAMERA', patch }), []);

  /* ---------- 文字 ---------- */
  const addText = useCallback((text: Omit<SimText, 'id'>) => {
    const instanceId = id();
    dispatch({ type: 'ADD_TEXT', text: { ...text, id: instanceId } });
    return instanceId;
  }, []);
  const removeText = useCallback((id: string) => dispatch({ type: 'REMOVE_TEXT', id }), []);
  const setText = useCallback((id: string, patch: Partial<SimText>) => dispatch({ type: 'SET_TEXT', id, patch }), []);

  /* ---------- 图片图层（来自图片库） ---------- */
  const addLayer = useCallback((layer: Omit<SimImageLayer, 'id'>) => {
    const instanceId = id();
    dispatch({ type: 'ADD_LAYER', layer: { ...layer, id: instanceId } });
    return instanceId;
  }, []);
  const removeLayer = useCallback((layerId: string) => dispatch({ type: 'REMOVE_LAYER', id: layerId }), []);
  const setLayer = useCallback((layerId: string, patch: Partial<SimImageLayer>) => dispatch({ type: 'SET_LAYER', id: layerId, patch }), []);

  /* ---------- 地面贴图层（地图等平铺在地上的整幅图） ---------- */
  const addGround = useCallback((ground: Omit<SimGroundLayer, 'id'>) => {
    const instanceId = id();
    dispatch({ type: 'ADD_GROUND', ground: { ...ground, id: instanceId } });
    return instanceId;
  }, []);
  const removeGround = useCallback((groundId: string) => dispatch({ type: 'REMOVE_GROUND', id: groundId }), []);
  const setGround = useCallback((groundId: string, patch: Partial<SimGroundLayer>) => dispatch({ type: 'SET_GROUND', id: groundId, patch }), []);

  /* ---------- 特效 ---------- */
  const addEffect = useCallback((effect: Omit<SimEffect, 'id'>) => {
    const instanceId = id();
    dispatch({ type: 'ADD_EFFECT', effect: { ...effect, id: instanceId } });
    return instanceId;
  }, []);
  const removeEffect = useCallback((id: string) => dispatch({ type: 'REMOVE_EFFECT', id }), []);
  const setEffect = useCallback((id: string, patch: Partial<SimEffect>) => dispatch({ type: 'SET_EFFECT', id, patch }), []);

  /* ---------- 播放 ---------- */
  const setPlaying = useCallback((playing: boolean) => dispatch({ type: 'SET_PLAYING', playing }), []);
  const setSpeed = useCallback((speed: number) => dispatch({ type: 'SET_SPEED', speed }), []);
  const reset = useCallback(() => dispatch({ type: 'RESET' }), []);

  return {
    state,
    dispatch,
    // 卡牌
    addCard,
    removeCard,
    setCard,
    selectCard,
    selectCards,
    // 菜单卡牌库
    addToLibrary,
    addManyToLibrary,
    dragToStage,
    removeFromStage,
    replaceStageCard,
    setScalePreset,
    applyScalePreset,
    setLayout,
    loadState,
    // 环境
    setEnv,
    // 相机
    setCamera,
    // 文字
    addText,
    removeText,
    setText,
    // 图片图层
    addLayer,
    removeLayer,
    setLayer,
    // 地面贴图层
    addGround,
    removeGround,
    setGround,
    // 特效
    addEffect,
    removeEffect,
    setEffect,
    // 播放
    setPlaying,
    setSpeed,
    reset,
  };
}
