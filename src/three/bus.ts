import { createContext } from 'react';
import type { FrameState } from '../core/timeline';
import type { Card } from '../core/schema';

/**
 * 舞台与 DOM 层之间的桥。
 *
 * 每帧编译一次的 FrameState 放在 `state` 里给 3D 子系统读（不触发 React 渲染）；
 * 而「讲解（把卡牌运镜拉到屏幕左半边 + 右侧展开简介）」这套交互，
 * 用户是可以直接用鼠标触发的 —— 所以额外放一个轻量的旁路信号。
 */
export interface FrameBus {
  state: FrameState | null;
  time: number;
  /** 模拟器按播放速度计算的帧间隔，暂停时为零。 */
  delta?: number;
  timelineDriven?: boolean;
  playbackSpeed?: number;
}

/** Local time since the active card effect key, in seconds. */
export const CardEffectTime = createContext<number | undefined>(undefined);

export const frameBus: FrameBus = { state: null, time: 0 };

export const FrameBusContext = createContext(frameBus);

export interface FocusRequest {
  card: Card;
  /** 递增序号：同一个请求不重复触发动画 */
  seq: number;
}

export const focusBus: {
  /** 用户点 ⓘ 或点卡片后要看的卡；null 表示回到沙盘 */
  request: FocusRequest | null;
  /** 面板「已入场 / 已退场」的视觉进度，由 3D 侧驱动 */
  progress: number;
  requestFocus: (card: Card) => void;
  clear: () => void;
  /** 订阅「讲解请求 / 退出」的变化（不进 React 渲染循环，只在真正切换时通知） */
  subscribe: (fn: () => void) => () => void;
} = {
  request: null,
  progress: 0,
  requestFocus(card: Card) {
    this.request = { card, seq: (this.request?.seq ?? 0) + 1 };
    listeners.forEach((fn) => fn());
  },
  clear() {
    this.request = null;
    this.progress = 0;
    listeners.forEach((fn) => fn());
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
};

const listeners = new Set<() => void>();
