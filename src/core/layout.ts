/**
 * 卡牌布局：给定布局类型与卡牌数量，输出每张卡在沙盘上的位姿。
 * 所有布局都是确定性的纯函数，方便时间轴逐帧回放与录制。
 */
import { seeded } from './random';
import type { LayoutId } from './schema';

export interface Slot {
  x: number;
  z: number;
  rot: number;
  /** 0..1，越靠后越暗越小 */
  depth: number;
}

export const CARD_W = 1.56;
export const CARD_H = 2.2;

export function computeSlots(layout: LayoutId, count: number, spacing = 1): Slot[] {
  const n = Math.max(0, count);
  if (n === 0) return [];
  const s = spacing;
  const slots: Slot[] = [];
  switch (layout) {
    case 'line': {
      const gap = CARD_W * 0.78 * s;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * gap;
        slots.push({ x, z: 0, rot: 0, depth: 0 });
      }
      return slots;
    }
    case 'arc': {
      const radius = Math.max(5.4, n * 0.72) * s;
      const spread = Math.min(Math.PI * 0.86, 0.42 * n + 0.5);
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5;
        const a = t * spread;
        slots.push({
          x: Math.sin(a) * radius,
          z: radius - Math.cos(a) * radius,
          rot: -a * 0.92,
          depth: (1 - Math.cos(a)) * 0.5,
        });
      }
      return slots;
    }
    case 'circle': {
      const radius = Math.max(4.2, n * 0.52) * s;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        slots.push({ x: Math.cos(a) * radius, z: Math.sin(a) * radius, rot: -a - Math.PI / 2, depth: 0 });
      }
      return slots;
    }
    case 'twin': {
      const side = Math.max(1, Math.ceil(n / 2));
      for (let i = 0; i < n; i++) {
        const left = i < side;
        const idx = left ? i : i - side;
        const rowCount = left ? side : n - side;
        const gap = CARD_W * 0.8 * s;
        slots.push({
          x: (idx - (rowCount - 1) / 2) * gap,
          z: left ? -2.6 * s : 2.6 * s,
          rot: left ? Math.PI * 0.02 : Math.PI * 0.98 + Math.PI,
          depth: 0,
        });
      }
      return slots;
    }
    case 'scatter':
    default: {
      const rand = seeded(`scatter-${n}-${s}`);
      const radius = Math.max(3.6, n * 0.6) * s;
      for (let i = 0; i < n; i++) {
        const a = rand.range(0, Math.PI * 2);
        const r = Math.sqrt(rand.next()) * radius;
        slots.push({
          x: Math.cos(a) * r,
          z: Math.sin(a) * r * 0.8,
          rot: rand.range(-0.5, 0.5),
          depth: 0,
        });
      }
      return slots;
    }
  }
}

/** 讲解位：放大卡牌悬浮在镜头前的固定位置 */
export const FOCUS_ANCHOR = { x: -1.55, y: 2.05, z: 1.5 };
export const PANEL_ANCHOR = { x: 2.35, y: 1.72, z: 1.2 };
