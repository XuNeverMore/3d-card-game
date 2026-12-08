import type { FrameState } from '../core/timeline';
import type { Card } from '../core/schema';

/**
 * 舞台与 DOM 层之间的桥。
 *
 * 每帧编译一次的 FrameState 放在 `state` 里给 3D 子系统读（不触发 React 渲染）；
 * 而「讲解（把卡牌运镜拉到屏幕左半边 + 右侧展开简介）」这套交互，
 * 用户是可以直接用鼠标触发的 —— 所以额外放一个轻量的旁路信号。
 */
export const frameBus: { state: FrameState | null; time: number } = { state: null, time: 0 };

export interface FocusRequest {
  card: Card;
  /** 递增序号：同一个请求不重复触发动画 */
  seq: number;
}

export const focusBus: {
  /** 用户点 ⓘ 或点卡片后要看的卡；null 表示回到沙盘 */
  request: FocusRequest | null;
  /** 3D 侧正在展示的讲解卡（供 DOM 面板判断是否已就位） */
  active: {
    cardId: string;
    enteredAt: number;
    /** 这张卡在讲解位上的位姿 */
    vars: { x: number; y: number; z: number; rx: number; ry: number; s: number; glow: number };
  } | null;
  /** 内部：当前 active 的键，避免每帧比较对象 */
  _activeKey: string;
  /** 面板「已入场 / 已退场」的视觉进度，由 3D 侧驱动 */
  progress: number;
  requestFocus: (card: Card) => void;
  clear: () => void;
  /** 订阅「讲解请求 / 退出」的变化（不进 React 渲染循环，只在真正切换时通知） */
  subscribe: (fn: () => void) => () => void;
  /** 内部：状态变化后通知订阅者（React 侧不轮询） */
  _notify: () => void;
} = {
  request: null,
  active: null,
  progress: 0,
  _activeKey: '',
  requestFocus(card: Card) {
    this.request = { card, seq: (this.request?.seq ?? 0) + 1 };
    listeners.forEach((fn) => fn());
  },
  clear() {
    this.request = null;
    this.active = null;
    this.progress = 0;
    this._activeKey = '';
    listeners.forEach((fn) => fn());
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  _notify() {
    listeners.forEach((fn) => fn());
  },
};

const listeners = new Set<() => void>();
