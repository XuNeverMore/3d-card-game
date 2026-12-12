/**
 * 文字模板配置：把文字编辑器的全部可编辑状态序列化为一份 JSON。
 * 保存为特效时写入特效目录的 template.json，作为持久化「模板」；
 * manifest.params.default 也从这份配置派生，保证工作台调参起点与编辑器一致。
 */
import type { AnimConfig } from '@/lib/animation/types'
import type { EffectManifest, ParamDef } from './runtime-types'

export const TEMPLATE_SCHEMA = 1

export interface TextTemplateConfig {
  schemaVersion: number
  name: string
  text: string
  fontId: string
  fontFamily: string
  fontVariant: 'normal' | 'italic'
  color: string
  /** 字号：画布短边百分比 */
  size: number
  /** 文字定位锚点：画布百分比坐标；横排按左/中/右，竖排按上/中/下 */
  x: number
  y: number
  weight: number
  /** 排版方向：横排 / 竖排（竖排字自上而下，列自右向左） */
  direction: 'horizontal' | 'vertical'
  /** 对齐：横排为左/中/右，竖排为顶部/垂直居中/底部 */
  align: 'left' | 'center' | 'right'
  /** 字间距：短边百分比；竖排时作用于纵向 */
  letterSpacing: number
  stroke: boolean
  strokeColor: string
  strokeWidth: number
  shadow: boolean
  shadowColor: string
  shadowOpacity: number
  shadowX: number
  shadowY: number
  shadowBlur: number
  textBg: boolean
  textBgColor: string
  textBgPadding: number
  textBgRadius: number
  /** 文字显示时长（秒）：入场结束到出场开始之间的停留时间 */
  hold: number
  anim: AnimConfig
}

/** 动画总时长 = 入场 + 显示停留 + 出场 */
export function templateDuration(c: TextTemplateConfig): number {
  const d = c.anim.enter.duration + c.hold + c.anim.exit.duration
  return Number((d > 0 ? d : 3).toFixed(2))
}

const n = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback)

/**
 * 由模板配置派生工作台「对外开放」的参数定义；默认值全部来自模板。
 *
 * 文字模板只开放三项可编辑参数：文案、文字颜色、展示时长。
 * 其余配置（字体 / 字号 / 排版 / 效果 / 动画类型等）是特效作者确定的样式，
 * 完整保存在 template.json 中由渲染器读取，不进入 manifest.params，
 * 因此工作台参数面板不会显示、也无法编辑它们。
 */
export function configToParams(c: TextTemplateConfig): ParamDef[] {
  return [
    { key: 'text', label: '文案', type: 'textarea', default: c.text, maxLength: 120, group: '文案', description: '替换要展示的文字' },
    { key: 'color', label: '文字颜色', type: 'color', default: c.color, group: '样式' },
    {
      key: 'hold', label: '展示时长', type: 'number', default: c.hold, min: 0, max: 20, step: 0.1, unit: 's', group: '动画',
      description: '入场结束后到出场开始前的停留时间',
    },
  ]
}

/** 由模板配置生成特效 manifest */
export function configToManifest(c: TextTemplateConfig, slug: string): EffectManifest {
  return {
    schemaVersion: '1.0',
    engine: '^1.0',
    slug,
    name: c.name,
    nameEn: 'Saved Text Template',
    category: 'text',
    tags: ['文字', '模板', '动画', c.fontId],
    summary: `文字模板「${c.name}」：${c.text.slice(0, 24)}`,
    description: '由文字编辑器保存的模板。字体、字号、排版、效果与动画类型等样式已固定，仅开放文案、文字颜色与展示时长三项可调；全部配置存于 template.json 供渲染器读取。',
    backend: 'canvas2d',
    entry: 'index.ts',
    duration: templateDuration(c),
    poster: n(Math.min(c.anim.enter.duration + c.hold * 0.5, templateDuration(c)), 0.3),
    aspectStrategy: 'fluid',
    performanceTier: 'light',
    enabled: true,
    license: 'MIT',
    version: '1.0.0',
    params: configToParams(c),
    docs: {
      useCases: ['复用已编辑好的文字样式与动画', '在工作台微调文案与颜色后直接预览', '作为项目内文字特效模板被 import'],
      integration: `npm: import Effect from './effects/${slug}' 后 <FxCanvas effect={Effect} aspect="9:16" params={{ text: '你的文案' }} />`,
      performance: '纯 Canvas2D 文本绘制，单帧 < 1ms；字号与效果按 unit = min(w,h)/100 推导，切换画幅视觉比例不变。',
      notes: `完整配置见 template.json（含全部样式，工作台不可编辑）；对外仅开放文案 / 文字颜色 / 展示时长。排版 ${c.direction === 'vertical' ? '竖排' : '横排'}，显示时长 ${c.hold}s，总时长 ${templateDuration(c)}s。字体族 "${c.fontFamily}" 需在使用方页面加载对应字体 CSS。`,
    },
    presets: [{ name: '默认', params: {} }],
  }
}

/** 校验保存请求里的配置，返回规范化后的配置；不合法字段抛错。 */
export function normalizeConfig(input: unknown): TextTemplateConfig {
  if (!input || typeof input !== 'object') throw new Error('配置不是一个对象')
  const raw = input as Record<string, unknown>
  const str = (k: string, fallback: string) => (typeof raw[k] === 'string' ? (raw[k] as string) : fallback)
  const bool = (k: string, fallback: boolean) => (typeof raw[k] === 'boolean' ? (raw[k] as boolean) : fallback)
  const num = (k: string, fallback: number) => n(typeof raw[k] === 'number' ? (raw[k] as number) : fallback, fallback)
  const anim = (raw.anim && typeof raw.anim === 'object' ? raw.anim : {}) as Record<string, unknown>
  const phase = (key: string, base: { kind: string; direction: string; distance: number; scale: number; duration: number; easing: string }) => {
    const p = (anim[key] && typeof anim[key] === 'object' ? anim[key] : {}) as Record<string, unknown>
    return {
      kind: typeof p.kind === 'string' && ['none', 'fade', 'slide', 'zoom'].includes(p.kind) ? p.kind : base.kind,
      direction: typeof p.direction === 'string' && ['up', 'down', 'left', 'right'].includes(p.direction) ? p.direction : base.direction,
      distance: n(typeof p.distance === 'number' ? p.distance : base.distance, base.distance),
      scale: n(typeof p.scale === 'number' ? p.scale : base.scale, base.scale),
      duration: Math.max(0, n(typeof p.duration === 'number' ? p.duration : base.duration, base.duration)),
      easing: typeof p.easing === 'string' && ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'].includes(p.easing) ? p.easing : base.easing,
    }
  }

  const baseEnter = { kind: 'fade', direction: 'up', distance: 1, scale: 0.6, duration: 0.6, easing: 'ease-out' }
  const baseExit = { kind: 'fade', direction: 'up', distance: 1, scale: 0.6, duration: 0.6, easing: 'ease-in' }
  const enter = phase('enter', baseEnter)
  const exit = phase('exit', baseExit)
  const name = str('name', '').trim()
  const text = str('text', '').trim()
  if (!name) throw new Error('请填写模板名称')
  if (!text) throw new Error('文字内容不能为空')
  if (text.length > 120) throw new Error('文字内容不能超过 120 字')

  return {
    schemaVersion: TEMPLATE_SCHEMA,
    name: name.slice(0, 40),
    text,
    fontId: str('fontId', 'noto-sans-sc'),
    fontFamily: str('fontFamily', 'Noto Sans SC'),
    fontVariant: str('fontVariant', 'normal') === 'italic' ? 'italic' : 'normal',
    color: str('color', '#ffffff'),
    size: num('size', 12),
    x: num('x', 50),
    y: num('y', 50),
    weight: num('weight', 500),
    // 旧模板没有 direction 字段，按横排兼容
    direction: (['horizontal', 'vertical'].includes(str('direction', 'horizontal'))
      ? str('direction', 'horizontal') : 'horizontal') as 'horizontal' | 'vertical',
    align: (['left', 'center', 'right'].includes(str('align', 'center')) ? str('align', 'center') : 'center') as 'left' | 'center' | 'right',
    letterSpacing: num('letterSpacing', 0),
    stroke: bool('stroke', false),
    strokeColor: str('strokeColor', '#0b0d13'),
    strokeWidth: num('strokeWidth', 0.6),
    shadow: bool('shadow', false),
    shadowColor: str('shadowColor', '#000000'),
    shadowOpacity: num('shadowOpacity', 60),
    shadowX: num('shadowX', 0.5),
    shadowY: num('shadowY', 0.5),
    shadowBlur: num('shadowBlur', 2),
    textBg: bool('textBg', false),
    textBgColor: str('textBgColor', '#7c6cff'),
    textBgPadding: num('textBgPadding', 1.5),
    textBgRadius: num('textBgRadius', 1),
    hold: Math.max(0, num('hold', 1.4)),
    anim: {
      enter: enter as TextTemplateConfig['anim']['enter'],
      exit: exit as TextTemplateConfig['anim']['exit'],
    },
  }
}
