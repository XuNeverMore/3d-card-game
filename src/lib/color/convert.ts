/**
 * 颜色转换工具：ColorPicker 与需要解析色值的组件共用。
 * 支持 #rgb / #rgba / #rrggbb / #rrggbbaa / rgb() / rgba()。
 */

export interface RGBA {
  r: number
  g: number
  b: number
  /** 0–1 */
  a: number
}

export interface HSV {
  /** 0–360 */
  h: number
  /** 0–100 */
  s: number
  /** 0–100 */
  v: number
}

export const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

/** 把任意受支持的 CSS 色值解析为 RGBA；无法解析时回退为不透明黑。 */
export function parseColor(input: string): RGBA {
  const s = String(input ?? '').trim().toLowerCase()

  if (s.startsWith('#')) {
    let h = s.slice(1)
    if (/^[0-9a-f]{3,4}$/.test(h)) h = h.split('').map((c) => c + c).join('')
    if (/^[0-9a-f]{6}$/.test(h)) {
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }
    }
    if (/^[0-9a-f]{8}$/.test(h)) {
      return {
        r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16),
        a: parseInt(h.slice(6, 8), 16) / 255,
      }
    }
  }

  const m = s.match(/^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/)
  if (m) {
    const rawA = m[4]
    const a = rawA === undefined ? 1 : rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA)
    return { r: clamp(parseFloat(m[1]), 0, 255), g: clamp(parseFloat(m[2]), 0, 255), b: clamp(parseFloat(m[3]), 0, 255), a: clamp(a, 0, 1) }
  }

  return { r: 0, g: 0, b: 0, a: 1 }
}

export function rgbToHsv(c: RGBA): HSV {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6)
    else if (max === g) h = 60 * ((b - r) / d + 2)
    else h = 60 * ((r - g) / d + 4)
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : (d / max) * 100, v: max * 100 }
}

export function hsvToRgb(hsv: HSV, a = 1): RGBA {
  const h = ((hsv.h % 360) + 360) % 360
  const s = clamp(hsv.s, 0, 100) / 100
  const v = clamp(hsv.v, 0, 100) / 100
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let r = 0, g = 0, b = 0
  if (h < 60) { r = c; g = x }
  else if (h < 120) { r = x; g = c }
  else if (h < 180) { g = c; b = x }
  else if (h < 240) { g = x; b = c }
  else if (h < 300) { r = x; b = c }
  else { r = c; b = x }
  return {
    r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255),
    a: clamp(a, 0, 1),
  }
}

const hex2 = (n: number): string => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')

/** 输出 CSS 色值：完全不透明用 #rrggbb，否则用 #rrggbbaa。 */
export function toCssColor(c: RGBA): string {
  const base = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`
  return c.a >= 0.999 ? base : `${base}${hex2(c.a * 255)}`
}

export type ColorFormat = 'hex' | 'rgb' | 'hsl'

export function formatInput(c: RGBA, format: ColorFormat): string {
  if (format === 'hex') return `${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`.toUpperCase()
  if (format === 'rgb') {
    return c.a >= 0.999
      ? `rgb(${c.r}, ${c.g}, ${c.b})`
      : `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a.toFixed(2)})`
  }
  const hsv = rgbToHsv(c)
  const L = (hsv.v * (1 - hsv.s / 200)) / 100 // 0–1
  const S = L === 0 || L === 1 ? 0 : ((hsv.v / 100 - L) / (1 - Math.abs(2 * L - 1))) * 100
  const hsl = `hsl(${Math.round(hsv.h)}, ${clamp(Math.round(S), 0, 100)}%, ${clamp(Math.round(L * 100), 0, 100)}%)`
  return c.a >= 0.999 ? hsl : `hsla(${Math.round(hsv.h)}, ${clamp(Math.round(S), 0, 100)}%, ${clamp(Math.round(L * 100), 0, 100)}%, ${c.a.toFixed(2)})`
}

/** 解析输入框文本；失败时返回 null，让调用方保留旧值。 */
export function parseFormatInput(text: string, format: ColorFormat): RGBA | null {
  const t = text.trim()
  if (!t) return null
  if (format === 'rgb' || format === 'hsl') {
    const c = parseColor(t)
    // parseColor 对无法识别的输入回退为黑色，这里用格式特征做基本校验
    const ok = format === 'rgb' ? /^rgba?\(/i.test(t) : /^hsla?\(/i.test(t)
    if (!ok) return null
    if (format === 'hsl') return parseHsl(t) ?? c
    return c
  }
  const h = t.replace(/^#/, '')
  if (/^[0-9a-f]{6}$/i.test(h) || /^[0-9a-f]{8}$/i.test(h) || /^[0-9a-f]{3,4}$/i.test(h)) return parseColor(`#${h}`)
  return null
}

function parseHsl(text: string): RGBA | null {
  const m = text.match(/^hsla?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i)
  if (!m) return null
  const h = parseFloat(m[1]), s = parseFloat(m[2]) / 100, l = parseFloat(m[3]) / 100
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const mm = l - c / 2
  let r = 0, g = 0, b = 0
  if (h < 60) { r = c; g = x }
  else if (h < 120) { r = x; g = c }
  else if (h < 180) { g = c; b = x }
  else if (h < 240) { g = x; b = c }
  else if (h < 300) { r = x; b = c }
  else { r = c; b = x }
  return { r: Math.round((r + mm) * 255), g: Math.round((g + mm) * 255), b: Math.round((b + mm) * 255), a: clamp(a, 0, 1) }
}
