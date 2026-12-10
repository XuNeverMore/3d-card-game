/**
 * 动画配置类型：入场 / 出场各自一套，供文字、贴图、视频等元素复用。
 * 时间均为秒；位移与缩放为相对元素自身的比例。
 */

export type AnimKind = 'none' | 'fade' | 'slide' | 'zoom'
export type AnimPhase = 'enter' | 'exit'
export type SlideDirection = 'up' | 'down' | 'left' | 'right'
export type EasingName = 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out'

export interface AnimSpec {
  kind: AnimKind
  /** 平移方向（kind === 'slide' 时有效） */
  direction: SlideDirection
  /** 平移距离：元素自身尺寸的倍数，默认 1 */
  distance: number
  /** 缩放起始/终止比例（kind === 'zoom' 时有效），默认 0.6 */
  scale: number
  /** 动画执行时间（秒） */
  duration: number
  easing: EasingName
}

export interface AnimConfig {
  enter: AnimSpec
  exit: AnimSpec
}

export const ANIM_KINDS: { id: AnimKind; label: string; hint: string }[] = [
  { id: 'none', label: '无', hint: '不使用动画' },
  { id: 'fade', label: '渐入渐出', hint: '透明度 0 → 1 / 1 → 0' },
  { id: 'slide', label: '平移', hint: '从上/下/左/右移入或移出' },
  { id: 'zoom', label: '放大 / 缩小', hint: '缩放比例过渡' },
]

export const SLIDE_DIRECTIONS: { id: SlideDirection; label: string }[] = [
  { id: 'up', label: '上' },
  { id: 'down', label: '下' },
  { id: 'left', label: '左' },
  { id: 'right', label: '右' },
]

export const EASINGS: EasingName[] = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out']

export const DEFAULT_ENTER: AnimSpec = {
  kind: 'fade', direction: 'up', distance: 1, scale: 0.6, duration: 0.6, easing: 'ease-out',
}
export const DEFAULT_EXIT: AnimSpec = {
  kind: 'fade', direction: 'up', distance: 1, scale: 0.6, duration: 0.6, easing: 'ease-in',
}
export const DEFAULT_ANIM: AnimConfig = { enter: DEFAULT_ENTER, exit: DEFAULT_EXIT }

export function normalizeAnim(input: Partial<AnimSpec> | undefined, base: AnimSpec): AnimSpec {
  if (!input) return { ...base }
  return {
    kind: input.kind ?? base.kind,
    direction: input.direction ?? base.direction,
    distance: input.distance ?? base.distance,
    scale: input.scale ?? base.scale,
    duration: input.duration ?? base.duration,
    easing: input.easing ?? base.easing,
  }
}
