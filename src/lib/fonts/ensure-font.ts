/**
 * Canvas 字体动态加载公共模块。
 *
 * 把本地 @fontsource 的简中字面注册到 document.fonts，让 Canvas 用的不是系统
 * 兜底 sans-serif，而是模板指定的字体（例如思源宋体 Noto Serif SC）。
 *
 * 设计要点：
 * - 不依赖 @/ 路径别名；特效目录用相对路径 import 后由 esbuild 直接 bundle，自包含。
 * - 用 window.__fxFonts 这个全局 Set 跨多个特效 bundle 去重：同一字体只加载一次。
 *   该集合与 lib/text-template/renderer.ts 内联版本共用同样的 key 格式，互不重复加载。
 * - 不用 document.fonts.check() 判重——它对未注册字体也会返回 true（按 fallback 计算），
 *   会把「未加载」误判成「已加载」，改为遍历已注册字体精确匹配。
 * - SSR / 不支持 FontFace 时静默跳过。
 */

const FONT_WEIGHTS: Record<string, number[]> = {
  'noto-sans-sc': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'noto-serif-sc': [200, 300, 400, 500, 600, 700, 800, 900],
}

const FONT_VARIANTS: Record<string, 'italic'> = {
  'smiley-sans': 'italic',
}

interface FontFaceLike {
  load: () => Promise<FontFaceLike>
  family: string
  weight: string
  style: string
}
type FontFaceCtor = new (family: string, source: string, descriptors?: { weight?: string; style?: string }) => FontFaceLike

/** 求字体实际可用字重：有多字重取最接近的一档，否则固定 400。 */
export function resolveWeight(fontId: string, requested: number): number {
  const available = FONT_WEIGHTS[fontId] ?? [400]
  if (available.length === 1) return available[0]
  const target = Number.isFinite(requested) ? requested : 400
  return available.reduce((best, w) => Math.abs(w - target) < Math.abs(best - target) ? w : best, available[0])
}

/**
 * 注册字体到 document.fonts。
 * @param fontId catalog 中的字体 id，如 noto-serif-sc
 * @param family CSS font-family 名，如 Noto Serif SC
 * @param weight 期望字重，内部会按字体实际能力兜底
 * @param variant 期望字面（normal / italic）
 * @returns 是否由本次调用发起加载并已完成；已注册/不支持时返回 false。
 *   Canvas 调用方据此在字体到位后重画一次。
 */
export function ensureFont(
  fontId: string,
  family: string,
  weight: number,
  variant: 'normal' | 'italic',
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(false)
  const Ctor = (window as unknown as { FontFace?: FontFaceCtor }).FontFace
  if (!Ctor || !document.fonts?.add) return Promise.resolve(false)

  const w = resolveWeight(fontId, weight)
  const style = FONT_VARIANTS[fontId] ?? variant
  const key = `${fontId}|${w}|${style}`
  const globalSet = ((window as unknown as { __fxFonts?: Set<string> }).__fxFonts ??= new Set<string>())
  const pending = ((window as unknown as { __fxFontReady?: Map<string, Promise<boolean>> }).__fxFontReady ??= new Map())
  const existing = pending.get(key)
  if (existing) return existing

  let registered = false
  document.fonts.forEach((f) => {
    if (f.family.replace(/^["']|["']$/g, '') === family && String(f.weight) === String(w) && f.style === style) {
      registered = true
    }
  })
  if (registered || globalSet.has(key)) {
    globalSet.add(key)
    return Promise.resolve(false)
  }
  globalSet.add(key)

  const task = (async () => {
    const url = `/api/fonts/${encodeURIComponent(fontId)}?weight=${w}&style=${style}`
    try {
      const face = new Ctor(family, `url("${url}") format("woff2")`, { weight: String(w), style })
      const loaded = await face.load()
      document.fonts.add(loaded as unknown as FontFace)
      return true
    } catch {
      globalSet.delete(key)
      return false
    } finally {
      pending.delete(key)
    }
  })()
  pending.set(key, task)
  return task
}
