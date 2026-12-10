/**
 * Fontsource 简体中文支持清单（12 款）
 * 资料来源：docs/Fontsource中文字体清单.md（3d-card-game 项目文档）
 * 字体由 @fontsource/* 本地依赖提供，仅在本页 CSS 中导入。
 */

export type FontCategory = 'sans' | 'serif' | 'display' | 'handwriting' | 'calligraphy'

export interface FontEntry {
  id: string
  name: string
  note: string
  category: FontCategory
  /** Fontsource 官方包只有 italic 字面时填 italic */
  variant: 'normal' | 'italic'
  variable: boolean
  pkg: string
  importPath: string
  family: string
  url: string
  /** 仅 Noto 两款提供可变包 */
  variablePkg?: string
  variableFamily?: string
}

export const FONT_CATEGORIES: { id: FontCategory; label: string }[] = [
  { id: 'sans', label: '黑体' },
  { id: 'serif', label: '宋体' },
  { id: 'display', label: '标题体' },
  { id: 'handwriting', label: '手写' },
  { id: 'calligraphy', label: '书法' },
]

export const FONT_CATALOG: FontEntry[] = [
  {
    id: 'noto-sans-sc', name: 'Noto Sans SC', note: '现代黑体 / 无衬线',
    category: 'sans', variant: 'normal', variable: true,
    pkg: '@fontsource/noto-sans-sc', importPath: '@fontsource/noto-sans-sc/chinese-simplified-400.css',
    family: 'Noto Sans SC', url: 'https://fontsource.org/fonts/noto-sans-sc',
    variablePkg: '@fontsource-variable/noto-sans-sc', variableFamily: 'Noto Sans SC Variable',
  },
  {
    id: 'noto-serif-sc', name: 'Noto Serif SC', note: '思源宋体 / 衬线',
    category: 'serif', variant: 'normal', variable: true,
    pkg: '@fontsource/noto-serif-sc', importPath: '@fontsource/noto-serif-sc/chinese-simplified-400.css',
    family: 'Noto Serif SC', url: 'https://fontsource.org/fonts/noto-serif-sc',
    variablePkg: '@fontsource-variable/noto-serif-sc', variableFamily: 'Noto Serif SC Variable',
  },
  {
    id: 'zcool-kuaile', name: 'ZCOOL KuaiLe', note: '站酷快乐体，活泼手写感',
    category: 'handwriting', variant: 'normal', variable: false,
    pkg: '@fontsource/zcool-kuaile', importPath: '@fontsource/zcool-kuaile/chinese-simplified-400.css',
    family: 'ZCOOL KuaiLe', url: 'https://fontsource.org/fonts/zcool-kuaile',
  },
  {
    id: 'ma-shan-zheng', name: 'Ma Shan Zheng', note: '毛笔书法风格',
    category: 'calligraphy', variant: 'normal', variable: false,
    pkg: '@fontsource/ma-shan-zheng', importPath: '@fontsource/ma-shan-zheng/chinese-simplified-400.css',
    family: 'Ma Shan Zheng', url: 'https://fontsource.org/fonts/ma-shan-zheng',
  },
  {
    id: 'zcool-qingke-huangyou', name: 'ZCOOL QingKe HuangYou', note: '站酷庆科黄油体，圆润标题字',
    category: 'display', variant: 'normal', variable: false,
    pkg: '@fontsource/zcool-qingke-huangyou', importPath: '@fontsource/zcool-qingke-huangyou/chinese-simplified-400.css',
    family: 'ZCOOL QingKe HuangYou', url: 'https://fontsource.org/fonts/zcool-qingke-huangyou',
  },
  {
    id: 'zcool-xiaowei', name: 'ZCOOL XiaoWei', note: '站酷小薇 LOGO 体，标题/标志感',
    category: 'display', variant: 'normal', variable: false,
    pkg: '@fontsource/zcool-xiaowei', importPath: '@fontsource/zcool-xiaowei/chinese-simplified-400.css',
    family: 'ZCOOL XiaoWei', url: 'https://fontsource.org/fonts/zcool-xiaowei',
  },
  {
    id: 'long-cang', name: 'Long Cang', note: '龙藏体，毛笔行书感',
    category: 'calligraphy', variant: 'normal', variable: false,
    pkg: '@fontsource/long-cang', importPath: '@fontsource/long-cang/chinese-simplified-400.css',
    family: 'Long Cang', url: 'https://fontsource.org/fonts/long-cang',
  },
  {
    id: 'zhi-mang-xing', name: 'Zhi Mang Xing', note: '行书 / 草书风格',
    category: 'calligraphy', variant: 'normal', variable: false,
    pkg: '@fontsource/zhi-mang-xing', importPath: '@fontsource/zhi-mang-xing/chinese-simplified-400.css',
    family: 'Zhi Mang Xing', url: 'https://fontsource.org/fonts/zhi-mang-xing',
  },
  {
    id: 'liu-jian-mao-cao', name: 'Liu Jian Mao Cao', note: '草书风格',
    category: 'calligraphy', variant: 'normal', variable: false,
    pkg: '@fontsource/liu-jian-mao-cao', importPath: '@fontsource/liu-jian-mao-cao/chinese-simplified-400.css',
    family: 'Liu Jian Mao Cao', url: 'https://fontsource.org/fonts/liu-jian-mao-cao',
  },
  {
    id: 'wdxl-lubrifont-sc', name: 'WDXL Lubrifont SC', note: '现代无衬线',
    category: 'sans', variant: 'normal', variable: false,
    pkg: '@fontsource/wdxl-lubrifont-sc', importPath: '@fontsource/wdxl-lubrifont-sc/chinese-simplified-400.css',
    family: 'WDXL Lubrifont SC', url: 'https://fontsource.org/fonts/wdxl-lubrifont-sc',
  },
  {
    id: 'baocanmou-huiting', name: 'BaoCanMou HuiTing', note: '标题风格字体',
    category: 'display', variant: 'normal', variable: false,
    pkg: '@fontsource/baocanmou-huiting', importPath: '@fontsource/baocanmou-huiting/chinese-simplified-400.css',
    family: 'BaoCanMou HuiTing', url: 'https://fontsource.org/fonts/baocanmou-huiting',
  },
  {
    id: 'smiley-sans', name: 'Smiley Sans', note: '现代展示黑体；官方包只提供 italic 字面',
    category: 'sans', variant: 'italic', variable: false,
    pkg: '@fontsource/smiley-sans', importPath: '@fontsource/smiley-sans/chinese-simplified-italic.css',
    family: 'Smiley Sans', url: 'https://fontsource.org/fonts/smiley-sans',
  },
]

/**
 * 各字体包实际提供的字重字面。
 * 目前只有 Noto Sans/Serif SC 有多字重，其余官方包只有 400（Smiley Sans 为 400 italic）。
 * 编辑器据此区分「真字重」与浏览器合成加粗。
 */
const FONT_WEIGHTS: Record<string, number[]> = {
  'noto-sans-sc': [100, 200, 300, 400, 500, 600, 700, 800, 900],
  'noto-serif-sc': [200, 300, 400, 500, 600, 700, 800, 900],
}

export function fontWeights(font: FontEntry): number[] {
  return FONT_WEIGHTS[font.id] ?? [400]
}

/**
 * 求字体实际可用的字重：有真字重的取最接近 requested 的一档，否则固定 400。
 * API 端据此兜底文件、渲染器据此决定加载哪一档字面，二者共用避免行为不一致。
 */
export function resolveFontWeight(fontId: string, requested: number): number {
  const available = FONT_WEIGHTS[fontId] ?? [400]
  if (available.length === 1) return available[0]
  const target = Number.isFinite(requested) ? requested : 400
  return available.reduce((best, w) => Math.abs(w - target) < Math.abs(best - target) ? w : best, available[0])
}

export function cssSnippet(font: FontEntry): string {
  const style = font.variant === 'italic' ? '\n    font-style: italic;' : ''
  return `import '${font.importPath}'\n\n.font-${font.id} {\n  font-family: '${font.family}';${style}\n}`
}
