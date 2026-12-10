/** 图片库当前接受的画幅，前后端共用同一套判定，避免 UI 与服务端口径不一致。 */
export const SUPPORTED_RATIOS = ['16:9', '3:4', '4:3', '2:3'] as const

export type ImageRatio = (typeof SUPPORTED_RATIOS)[number]

/** 单张图片上限 20MB，前后端共用 */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024

export interface RatioSpec {
  key: ImageRatio
  label: string
  w: number
  h: number
  examples: string[]
}

export const RATIO_SPECS: Record<ImageRatio, RatioSpec> = {
  '16:9': { key: '16:9', label: '16:9 横版', w: 16, h: 9, examples: ['1920×1080', '1280×720'] },
  '3:4': { key: '3:4', label: '3:4 竖版', w: 3, h: 4, examples: ['1080×1440', '1536×2048'] },
  '4:3': { key: '4:3', label: '4:3 横版', w: 4, h: 3, examples: ['1440×1080', '1600×1200'] },
  '2:3': { key: '2:3', label: '2:3 竖版（卡背）', w: 2, h: 3, examples: ['1000×1500', '800×1200'] },
}

export function isImageRatio(value: unknown): value is ImageRatio {
  return typeof value === 'string' && (SUPPORTED_RATIOS as readonly string[]).includes(value)
}

/**
 * 按宽高判定归属画幅。允许 1% 误差，兼容导出时被平台压缩/重采样过的图片（如 1918×1080）。
 * 返回值只用于归档，不改变图片本身。
 */
export function matchRatio(width: number, height: number): ImageRatio | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  const actual = width / height
  let best: ImageRatio | null = null
  let bestError = Infinity
  for (const key of SUPPORTED_RATIOS) {
    const spec = RATIO_SPECS[key]
    const error = Math.abs(actual - spec.w / spec.h) / (spec.w / spec.h)
    if (error < bestError) {
      bestError = error
      best = key
    }
  }
  return bestError <= 0.01 ? best : null
}

export function ratioHint(): string {
  return SUPPORTED_RATIOS.map((key) => {
    const s = RATIO_SPECS[key]
    return `${key}（${s.examples[0]}）`
  }).join(' / ')
}
