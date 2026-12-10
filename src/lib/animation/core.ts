/**
 * 动画核心：与具体元素无关的采样与 CSS 生成。
 * 先支持渐入渐出 / 四向平移 / 缩放（放大缩小），后续贴图、视频可直接复用。
 */
import { clamp } from '@/lib/color/convert'
import type { AnimConfig, AnimPhase, AnimSpec, EasingName, SlideDirection } from './types'

export interface VisualState {
  /** 0–1 */
  opacity: number
  /** 相对元素自身宽度的位移百分比 */
  dx: number
  /** 相对元素自身高度的位移百分比 */
  dy: number
  scale: number
}

const NORMAL: VisualState = { opacity: 1, dx: 0, dy: 0, scale: 1 }

const BEZIERS: Record<EasingName, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
}

/** CSS 缓动关键字对应的 JS 实现（Newton 迭代解 cubic-bezier）。 */
export function easeValue(name: EasingName, t: number): number {
  const p = clamp(t, 0, 1)
  const [x1, y1, x2, y2] = BEZIERS[name] ?? BEZIERS.ease
  if (x1 === 0 && y1 === 0 && x2 === 1 && y2 === 1) return p
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u
  const slopeX = (u: number) => (3 * ax * u + 2 * bx) * u + cx
  let u = p
  for (let i = 0; i < 6; i += 1) {
    const err = sampleX(u) - p
    if (Math.abs(err) < 1e-5) break
    const d = slopeX(u)
    if (Math.abs(d) < 1e-6) break
    u -= err / d
    u = clamp(u, 0, 1)
  }
  return clamp(sampleY(u), 0, 1)
}

const VECTOR: Record<SlideDirection, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
}

/** 动画的"偏离常态"终态：入场从这里回到常态，出场从常态走到这里。 */
function offState(spec: AnimSpec): VisualState {
  if (spec.kind === 'none') return { ...NORMAL }
  if (spec.kind === 'fade') return { opacity: 0, dx: 0, dy: 0, scale: 1 }
  if (spec.kind === 'slide') {
    const [vx, vy] = VECTOR[spec.direction] ?? VECTOR.up
    const d = Math.max(0, spec.distance) * 100
    return { opacity: 1, dx: vx * d, dy: vy * d, scale: 1 }
  }
  return { opacity: 1, dx: 0, dy: 0, scale: Math.max(0, spec.scale) }
}

function lerp(a: VisualState, b: VisualState, p: number): VisualState {
  return {
    opacity: a.opacity + (b.opacity - a.opacity) * p,
    dx: a.dx + (b.dx - a.dx) * p,
    dy: a.dy + (b.dy - a.dy) * p,
    scale: a.scale + (b.scale - a.scale) * p,
  }
}

/** 按进度 t（0–1）取该时刻的视觉状态，已应用缓动。 */
export function sampleVisual(spec: AnimSpec, phase: AnimPhase, t: number): VisualState {
  const off = offState(spec)
  const p = easeValue(spec.easing, t)
  return phase === 'enter' ? lerp(off, NORMAL, p) : lerp(NORMAL, off, p)
}

/** 生成 transform 字符串；baseTransform 默认保留文字编辑器的居中位移。 */
export function transformOf(v: VisualState, baseTransform = 'translate(-50%, -50%)'): string {
  const parts = [baseTransform]
  if (v.dx || v.dy) parts.push(`translate(${v.dx.toFixed(2)}%, ${v.dy.toFixed(2)}%)`)
  if (Math.abs(v.scale - 1) > 1e-4) parts.push(`scale(${v.scale.toFixed(3)})`)
  return parts.join(' ')
}

function pct(n: number): string {
  return `${Number(n.toFixed(2))}%`
}

/** 生成单个阶段的 @keyframes 规则（含基础 transform）。 */
export function keyframesCss(spec: AnimSpec, phase: AnimPhase, name: string, baseTransform = 'translate(-50%, -50%)'): string {
  const off = offState(spec)
  const from = phase === 'enter' ? off : NORMAL
  const to = phase === 'enter' ? NORMAL : off
  const at = (v: VisualState) => `opacity: ${Number(v.opacity.toFixed(3))}; transform: ${transformOf(v, baseTransform)};`
  return `@keyframes ${name} {\n  from { ${at(from)} }\n  to { ${at(to)} }\n}`
}

export interface AnimationCss {
  keyframes: string[]
  declaration: string
  /** 出场动画在时间轴上的延迟（秒） */
  exitDelay: number
}

/**
 * 生成完整 CSS：入场 0s 开始，出场在 enter.duration + hold 后开始。
 * enter 用 both 保持终态，exit 用 forwards 避免 delay 期覆盖入场。
 */
export function animationCss(anim: AnimConfig, prefix = 'fx', hold = 1.4, baseTransform = 'translate(-50%, -50%)'): AnimationCss {
  const { enter, exit } = anim
  const keyframes: string[] = []
  const decls: string[] = []
  const enterName = `${prefix}-enter`
  const exitName = `${prefix}-exit`
  let exitDelay = 0

  if (enter.kind !== 'none') {
    keyframes.push(keyframesCss(enter, 'enter', enterName, baseTransform))
    decls.push(`${enterName} ${enter.duration.toFixed(2)}s ${enter.easing} 0s both`)
  }
  if (exit.kind !== 'none') {
    keyframes.push(keyframesCss(exit, 'exit', exitName, baseTransform))
    exitDelay = Number((enter.duration + hold).toFixed(2))
    decls.push(`${exitName} ${exit.duration.toFixed(2)}s ${exit.easing} ${exitDelay}s forwards`)
  }

  return {
    keyframes,
    declaration: decls.length ? decls.join(', ') : '',
    exitDelay,
  }
}

/** 时间轴虚拟时长（秒）：入场 + 停留 + 出场。 */
export function timelineLength(anim: AnimConfig, hold = 1.4): number {
  return Number((anim.enter.duration + hold + anim.exit.duration).toFixed(2))
}

/** 供 UI 显示各阶段起止百分比（0–100）。 */
export function timelineStops(anim: AnimConfig, hold = 1.4) {
  const total = timelineLength(anim, hold) || 1
  return {
    enterEnd: pct((anim.enter.duration / total) * 100),
    exitStart: pct(((anim.enter.duration + hold) / total) * 100),
  }
}
