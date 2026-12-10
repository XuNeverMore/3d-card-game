/**
 * 舞台模拟器状态管理
 *
 * 完全独立于 `src/store`（项目/时间轴 zustand store），只用 React useReducer。
 * 可直接在任意 React 项目中引入 `useSimulator`，无需接入项目体系。
 */

import { useReducer, useCallback } from 'react';
import { emptyAnimation, normalizeAnimation } from './animation';
import type { Card } from '../core/schema';
import type {
  SimulatorState, SimulatorAction, SimCard, SimText, SimEffect,
  SimStageEnv, SimCamera,
} from './types';
import { DEFAULT_SIM_STATE } from './types';

let nextId = 0;
function id() { return `sim-${Date.now().toString(36)}-${(++nextId).toString(36)}`; }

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
    case 'SET_SCALE_PRESET':
      return { ...state, scalePreset: action.value };
    case 'LOAD_STATE':
      return { ...action.state, animation: normalizeAnimation(action.state) };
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

export function simulatorReducer(state: SimulatorState, action: SimulatorAction): SimulatorState {
  const next = reduceScene(state, action);
  if (['REMOVE_CARD','REMOVE_FROM_STAGE','REMOVE_TEXT','REMOVE_EFFECT'].includes(action.type)) {
    return { ...next, animation: normalizeAnimation(next) };
  }
  return next;
}

/** 创建模拟器状态 hook。初始 state 可传入，用于外部受控。 */
export function useSimulator(initial?: Partial<SimulatorState>) {
  const [state, dispatch] = useReducer(simulatorReducer, {
    ...DEFAULT_SIM_STATE,
    ...initial,
  } as SimulatorState);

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

  const setScalePreset = useCallback((value: number) => dispatch({ type: 'SET_SCALE_PRESET', value }), []);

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
    dispatch({ type: 'ADD_TEXT', text: { ...text, id: id() } as SimText });
  }, []);
  const removeText = useCallback((id: string) => dispatch({ type: 'REMOVE_TEXT', id }), []);
  const setText = useCallback((id: string, patch: Partial<SimText>) => dispatch({ type: 'SET_TEXT', id, patch }), []);

  /* ---------- 特效 ---------- */
  const addEffect = useCallback((effect: Omit<SimEffect, 'id'>) => {
    dispatch({ type: 'ADD_EFFECT', effect: { ...effect, id: id() } as SimEffect });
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
    // 菜单卡牌库
    addToLibrary,
    addManyToLibrary,
    dragToStage,
    removeFromStage,
    setScalePreset,
    applyScalePreset,
    loadState,
    // 环境
    setEnv,
    // 相机
    setCamera,
    // 文字
    addText,
    removeText,
    setText,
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
