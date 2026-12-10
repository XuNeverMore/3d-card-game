/**
 * 通用文字特效渲染器：读取 params（工作台可调）绘制文字，入场/显示停留/出场按时间轴采样。
 * 自带最小工具函数，不依赖 @/ 路径别名，方便被特效目录 import 后由 esbuild 直接 bundle。
 */
import type { EffectContext, EffectModule } from './runtime-types'

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const num = (v: unknown, f: number) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : f
}
const str = (v: unknown, f: string) => (typeof v === 'string' ? v : f)
const bool = (v: unknown, f: boolean) => (typeof v === 'boolean' ? v : f)

/**
 * 字体按 fontId 动态加载：把本地 @fontsource 的简中字面注册到 document.fonts，
 * 让特效库卡片 / 工作台详情页的 Canvas 用上模板字体，而不是回退到系统 sans-serif。
 * 用 window 上的 Set 跨多个 bundle 去重（同一字体只加载一次）。
 */
const FONT_WEIGHTS: Record<string, number[]> = {
  'noto-sans-sc': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'noto-serif-sc': [200, 300, 400, 500, 600, 700, 800, 900],
}
const FONT_VARIANTS: Record<string, 'italic'> = { 'smiley-sans': 'italic' }

interface FontFaceLike {
  load: () => Promise<FontFaceLike>
  family: string
  weight: string
  style: string
}
type FontFaceCtor = new (family: string, source: string, descriptors?: { weight?: string; style?: string }) => FontFaceLike

function resolveWeight(fontId: string, requested: number): number {
  const available = FONT_WEIGHTS[fontId] ?? [400]
  if (available.length === 1) return available[0]
  const target = Number.isFinite(requested) ? requested : 400
  return available.reduce((best, w) => Math.abs(w - target) < Math.abs(best - target) ? w : best, available[0])
}

/** 注册字体到 document.fonts；SSR / 不支持 FontFace 时静默跳过。 */
function ensureFont(fontId: string, family: string, weight: number, variant: 'normal' | 'italic'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const Ctor = (window as unknown as { FontFace?: FontFaceCtor }).FontFace
  if (!Ctor || !document.fonts?.add) return
  const w = resolveWeight(fontId, weight)
  const style = FONT_VARIANTS[fontId] ?? variant
  const key = `${fontId}|${w}|${style}`
  const globalSet = ((window as unknown as { __fxFonts?: Set<string> }).__fxFonts ??= new Set<string>())
  if (globalSet.has(key)) return
  // 已注册过同族同字重字面时跳过。不用 document.fonts.check()——它对未注册字体
  // 也会返回 true（浏览器按 fallback 计算），会把「未加载」误判成「已加载」。
  let registered = false
  document.fonts.forEach((f) => {
    if (f.family.replace(/^["']|["']$/g, '') === family && String(f.weight) === String(w) && f.style === style) {
      registered = true
    }
  })
  if (registered) {
    globalSet.add(key)
    return
  }
  globalSet.add(key)
  const url = `/api/fonts/${encodeURIComponent(fontId)}?weight=${w}&style=${style}`
  try {
    const face = new Ctor(family, `url("${url}") format("woff2")`, { weight: String(w), style })
    void face.load().then((loaded) => document.fonts.add(loaded as unknown as FontFace)).catch(() => {
      globalSet.delete(key) // 加载失败允许后续帧重试
    })
  } catch {
    globalSet.delete(key)
  }
}

const BEZIERS: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
}

function ease(name: string, t: number): number {
  const p = clamp(t, 0, 1)
  const [x1, y1, x2, y2] = BEZIERS[name] ?? BEZIERS.ease
  if (x1 === 0 && y1 === 0 && x2 === 1 && y2 === 1) return p
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  const sx = (u: number) => ((ax * u + bx) * u + cx) * u
  const sy = (u: number) => ((ay * u + by) * u + cy) * u
  const dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx
  let u = p
  for (let i = 0; i < 6; i += 1) {
    const err = sx(u) - p
    if (Math.abs(err) < 1e-5) break
    const d = dx(u)
    if (Math.abs(d) < 1e-6) break
    u = clamp(u - err / d, 0, 1)
  }
  return clamp(sy(u), 0, 1)
}

interface Visual { opacity: number; dx: number; dy: number; scale: number }
const NORMAL: Visual = { opacity: 1, dx: 0, dy: 0, scale: 1 }
const VECTOR: Record<string, [number, number]> = {
  up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0],
}

function offState(kind: string, direction: string, distance: number, scale: number): Visual {
  if (kind === 'none') return { ...NORMAL }
  if (kind === 'fade') return { opacity: 0, dx: 0, dy: 0, scale: 1 }
  if (kind === 'slide') {
    const [vx, vy] = VECTOR[direction] ?? VECTOR.up
    const d = Math.max(0, distance) * 100
    return { opacity: 1, dx: vx * d, dy: vy * d, scale: 1 }
  }
  return { opacity: 1, dx: 0, dy: 0, scale: Math.max(0, scale) }
}

function lerp(a: Visual, b: Visual, p: number): Visual {
  return {
    opacity: a.opacity + (b.opacity - a.opacity) * p,
    dx: a.dx + (b.dx - a.dx) * p,
    dy: a.dy + (b.dy - a.dy) * p,
    scale: a.scale + (b.scale - a.scale) * p,
  }
}

function sampleVisual(spec: { kind: string; direction: string; distance: number; scale: number; easing: string }, phase: 'enter' | 'exit', t: number): Visual {
  const off = offState(spec.kind, spec.direction, spec.distance, spec.scale)
  const p = ease(spec.easing, t)
  return phase === 'enter' ? lerp(off, NORMAL, p) : lerp(NORMAL, off, p)
}

/** 解析 #rgb / #rrggbb / #rrggbbaa 为 rgba() 字符串 */
function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  let full = h
  if (h.length === 3) full = h.split('').map((c) => c + c).join('')
  const r = parseInt(full.slice(0, 2), 16) || 0
  const g = parseInt(full.slice(2, 4), 16) || 0
  const b = parseInt(full.slice(4, 6), 16) || 0
  const own = h.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1
  return `rgba(${r}, ${g}, ${b}, ${Number((own * alpha).toFixed(3))})`
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

/** 按当前时间取视觉状态：入场 → 停留 → 出场 */
function visualAt(p: Record<string, unknown>, time: number, cycle: number): Visual {
  const enter = Math.max(0, num(p.enterDuration, 0.6))
  const hold = Math.max(0, num(p.hold, 1.4))
  const exit = Math.max(0, num(p.exitDuration, 0.6))
  const lt = cycle > 0 ? time % cycle : time
  const enterSpec = {
    kind: str(p.enterKind, 'fade'), direction: str(p.enterDirection, 'up'),
    distance: num(p.enterDistance, 1), scale: num(p.enterScale, 0.6), easing: str(p.enterEasing, 'ease-out'),
  }
  const exitSpec = {
    kind: str(p.exitKind, 'fade'), direction: str(p.exitDirection, 'up'),
    distance: num(p.exitDistance, 1), scale: num(p.exitScale, 0.6), easing: str(p.exitEasing, 'ease-in'),
  }
  if (lt < enter) return sampleVisual(enterSpec, 'enter', enter > 0 ? lt / enter : 1)
  if (lt >= enter + hold) return sampleVisual(exitSpec, 'exit', exit > 0 ? Math.min(1, (lt - enter - hold) / exit) : 1)
  return { ...NORMAL }
}

export interface RenderTextOptions {
  /** 时间轴总时长（秒），通常取 manifest.duration */
  duration: number
  /** 缺省值来源：template.json 的完整配置 */
  defaults?: Record<string, unknown>
}

/**
 * 把 template.json 的原生配置展开为渲染器读取的扁平键。
 *
 * 文字模板的 manifest 只开放 text / color / hold 三项，工作台不会传入其余键；
 * 这些键必须来自 defaults。template.json 存的是原生结构（fontVariant、anim.enter/exit），
 * 而渲染代码读的是扁平键（italic、enterKind…），这里展开一层以对齐。
 * 扁平参数已在 defaults 上时（例如显式传入）不覆盖。
 */
function expandDefaults(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw }
  const setIfAbsent = (key: string, value: unknown) => {
    if (out[key] === undefined) out[key] = value
  }
  if (typeof raw.fontVariant === 'string') setIfAbsent('italic', raw.fontVariant === 'italic')
  const anim = raw.anim && typeof raw.anim === 'object' ? raw.anim as Record<string, unknown> : null
  const phaseMap: [string, string][] = [
    ['kind', 'Kind'], ['direction', 'Direction'], ['distance', 'Distance'],
    ['scale', 'Scale'], ['duration', 'Duration'], ['easing', 'Easing'],
  ]
  if (anim) {
    for (const prefix of ['enter', 'exit']) {
      const spec = anim[prefix] && typeof anim[prefix] === 'object' ? anim[prefix] as Record<string, unknown> : null
      if (!spec) continue
      for (const [src, suffix] of phaseMap) {
        setIfAbsent(`${prefix}${suffix}`, spec[src])
      }
    }
  }
  return out
}

/** 生成一个 EffectModule.render，参数优先取工作台传入的 params，其次 defaults。 */
export function createTextRenderer(options: RenderTextOptions): EffectModule['render'] {
  const duration = options.duration > 0 ? options.duration : 3
  const defaults = expandDefaults(options.defaults ?? {})

  return (c: EffectContext) => {
    const ctx = c.ctx as CanvasRenderingContext2D
    const { width: w, height: h, time, params } = c
    const unit = Math.min(w, h) / 100
    const p = { ...defaults, ...params }
    const get = (key: string, fallback: unknown) => (p[key] !== undefined ? p[key] : fallback)

    // 画布背景仅用于编辑器预览，不写入模板配置、不参与特效渲染，输出保持透明。

    const text = str(get('text', ''), '')
    if (!text) return
    const fontId = str(get('fontId', 'noto-sans-sc'), 'noto-sans-sc')
    const family = str(get('fontFamily', 'Noto Sans SC'), 'Noto Sans SC')
    const italic = bool(get('italic', false), false)
    const size = num(get('size', 12), 12)
    const fontWeight = num(get('weight', 500), 500)
    // 渲染时按需注册字体；首帧可能用系统字体兜底，字面载入后由后续帧自动刷新
    ensureFont(fontId, family, fontWeight, italic ? 'italic' : 'normal')
    const fontPx = unit * size
    const fontStyle = `${italic ? 'italic ' : ''}${fontWeight} ${fontPx.toFixed(1)}px "${family}", sans-serif`
    const color = str(get('color', '#ffffff'), '#ffffff')
    const align = str(get('align', 'center'), 'center') as 'left' | 'center' | 'right'
    const direction: 'horizontal' | 'vertical' = str(get('direction', 'horizontal'), 'horizontal') === 'vertical' ? 'vertical' : 'horizontal'
    const letterSpacing = num(get('letterSpacing', 0), 0)
    const spacingPx = unit * letterSpacing
    const lineHeight = fontPx * 1.25

    // 换行与文本块尺寸：横排按行测宽，竖排按「每列一串字符、列自右向左」推算包围盒。
    ctx.save()
    ctx.font = fontStyle
    // 竖排的字距由逐字符定位实现，不交给 ctx.letterSpacing（它只加在水平方向上）
    if (direction === 'horizontal' && 'letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacingPx.toFixed(2)}px`
    }
    const lines = text.split('\n')
    // 用 Array.from 按 Unicode 码点拆分，避免 emoji / 代理对被切开
    const columns = direction === 'vertical' ? lines.map((line) => Array.from(line)) : []
    let blockW = 0
    let blockH = 0
    if (direction === 'horizontal') {
      for (const line of lines) blockW = Math.max(blockW, ctx.measureText(line).width)
      blockH = lineHeight * lines.length
    } else {
      const charStep = fontPx + spacingPx
      blockW = columns.length * lineHeight
      for (const chars of columns) {
        const colH = chars.length > 0 ? (chars.length - 1) * charStep + fontPx : fontPx
        blockH = Math.max(blockH, colH)
      }
    }
    ctx.restore()

    const cx = (clamp(num(get('x', 50), 50), 0, 100) / 100) * w
    const cy = (clamp(num(get('y', 50), 50), 0, 100) / 100) * h
    const visual = visualAt(p, time, duration)
    // dx/dy 为相对元素自身尺寸的百分比；scale 围绕文本中心
    const offX = (visual.dx / 100) * blockW
    const offY = (visual.dy / 100) * blockH

    // 文字底色块
    const textBg = bool(get('textBg', false), false)
    let padX = 0, padY = 0
    if (textBg) {
      padX = unit * num(get('textBgPadding', 1.5), 1.5)
      padY = padX * 0.6
    }

    ctx.save()
    ctx.globalAlpha = clamp(visual.opacity, 0, 1)
    ctx.translate(cx + offX, cy + offY)
    ctx.scale(visual.scale, visual.scale)
    ctx.font = fontStyle
    if (direction === 'horizontal' && 'letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacingPx.toFixed(2)}px`
    }
    ctx.textBaseline = 'middle'

    // 底色块：以文本块中心为原点
    if (textBg) {
      const bx = -blockW / 2 - padX
      const by = -blockH / 2 - padY
      ctx.fillStyle = str(get('textBgColor', '#7c6cff'), '#7c6cff')
      roundRect(ctx, bx, by, blockW + padX * 2, blockH + padY * 2, unit * num(get('textBgRadius', 1), 1))
      ctx.fill()
    }

    // 阴影
    if (bool(get('shadow', false), false)) {
      ctx.shadowColor = withAlpha(str(get('shadowColor', '#000000'), '#000000'), clamp(num(get('shadowOpacity', 60), 60), 0, 100) / 100)
      ctx.shadowOffsetX = unit * num(get('shadowX', 0.5), 0.5)
      ctx.shadowOffsetY = unit * num(get('shadowY', 0.5), 0.5)
      ctx.shadowBlur = unit * num(get('shadowBlur', 2), 2)
    }

    ctx.fillStyle = color
    const stroke = bool(get('stroke', false), false)
    if (stroke) {
      ctx.strokeStyle = str(get('strokeColor', '#0b0d13'), '#0b0d13')
      ctx.lineWidth = Math.max(0.1, unit * num(get('strokeWidth', 0.6), 0.6))
      ctx.lineJoin = 'round'
    }
    /** 先画描边（临时关阴影）再画填充，避免底色块的阴影叠到描边上 */
    const paint = (glyph: string, x: number, y: number) => {
      if (stroke) {
        const saved = ctx.shadowColor
        ctx.shadowColor = 'transparent'
        ctx.strokeText(glyph, x, y)
        ctx.shadowColor = saved
      }
      ctx.fillText(glyph, x, y)
    }

    if (direction === 'horizontal') {
      ctx.textAlign = align
      const anchorX = align === 'left' ? -blockW / 2 : align === 'right' ? blockW / 2 : 0
      for (let i = 0; i < lines.length; i += 1) {
        const ly = -blockH / 2 + lineHeight * (i + 0.5)
        paint(lines[i], anchorX, ly)
      }
    } else {
      // 竖排：列自右向左；每列字符自上而下，字距加在纵向步进上。
      // align 在竖排下表示上 / 中 / 下对齐（对应 left / center / right）。
      ctx.textAlign = 'center'
      const charStep = fontPx + spacingPx
      for (let col = 0; col < columns.length; col += 1) {
        const chars = columns[col]
        if (chars.length === 0) continue
        const colH = (chars.length - 1) * charStep + fontPx
        const startY = align === 'left' ? -blockH / 2 : align === 'right' ? blockH / 2 - colH : -colH / 2
        const x = blockW / 2 - (col + 0.5) * lineHeight
        for (let i = 0; i < chars.length; i += 1) {
          paint(chars[i], x, startY + fontPx / 2 + i * charStep)
        }
      }
    }
    ctx.restore()
  }
}

/** 供薄壳 index.ts 直接构造 EffectModule */
export function createTextEffect(options: RenderTextOptions): EffectModule {
  return {
    render: createTextRenderer(options),
    debugBounds(c: EffectContext) {
      const { safe } = c.utils.layout
      return [{ ...safe }]
    },
  }
}
