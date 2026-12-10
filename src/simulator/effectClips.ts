import type { ClipRange } from './types';

export type EffectClip = ClipRange;
export type ClipEdit = 'move' | 'start' | 'end';

export function clipVisibleAt(item: {visible:boolean; clip?:ClipRange}, frame: number | undefined) {
  const clip = item.clip;
  return item.visible && (!clip || frame === undefined || (frame >= clip.startFrame && frame < clip.endFrame));
}

export const effectVisibleAt = clipVisibleAt;

export function adjustClip(clip: EffectClip, mode: ClipEdit, delta: number, duration: number): EffectClip {
  const { startFrame, endFrame } = clip;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  if (mode === 'start') return { startFrame: clamp(startFrame + delta, 0, endFrame - 1), endFrame };
  if (mode === 'end') return { startFrame, endFrame: clamp(endFrame + delta, startFrame + 1, duration) };
  const shift = clamp(delta, -startFrame, duration - endFrame);
  return { startFrame: startFrame + shift, endFrame: endFrame + shift };
}
