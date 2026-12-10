/** 文字模板的动画采样：入场 → 停留 → 出场，编辑器和模拟器共用。 */
import { sampleVisual, type VisualState } from '@/lib/animation/core';
import type { AnimConfig } from '@/lib/animation/types';

export const NORMAL_VISUAL: VisualState = { opacity: 1, dx: 0, dy: 0, scale: 1 };

export function visualAt(anim: AnimConfig, hold: number, time: number): VisualState {
  const enter = Math.max(0, anim.enter.duration);
  const exitStart = enter + Math.max(0, hold);
  if (time < enter) return sampleVisual(anim.enter, 'enter', enter > 0 ? time / enter : 1);
  if (time >= exitStart) {
    const exit = Math.max(0, anim.exit.duration);
    return sampleVisual(anim.exit, 'exit', exit > 0 ? Math.min(1, (time - exitStart) / exit) : 1);
  }
  return NORMAL_VISUAL;
}

export function templateDuration(anim: AnimConfig, hold: number): number {
  const total = anim.enter.duration + Math.max(0, hold) + anim.exit.duration;
  return Number((total > 0 ? total : 3).toFixed(2));
}
