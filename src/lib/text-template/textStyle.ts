/**
 * 文字样式统一计算：编辑器预览与模拟器文字层共用同一份规则。
 *
 * 所有尺寸字段（字号 / 字距 / 描边 / 阴影 / 底色内边距与圆角）都是
 * 「画面短边的百分比」，调用方传入 shortEdgePx（容器 min(width,height)）。
 */
import type { CSSProperties } from 'react';
import { parseColor } from '@/lib/color/convert';
import type { TextTemplateConfig } from './types';

/** 渲染所需字段：模板的身份字段（名称/版本）不参与样式计算 */
export type TextStyleConfig = Omit<TextTemplateConfig, 'name' | 'schemaVersion'>;
import { transformOf, type VisualState } from '@/lib/animation/core';
import { NORMAL_VISUAL, visualAt as templateVisualAt } from './animation';
import { textBoxAnchor } from './anchor';

export type Align = 'left' | 'center' | 'right';
export type Direction = 'horizontal' | 'vertical';

export const ALIGN_LABELS: Record<Direction, Record<Align, { short: string; title: string }>> = {
  horizontal: {
    left: { short: '左', title: '左对齐' },
    center: { short: '中', title: '居中' },
    right: { short: '右', title: '右对齐' },
  },
  vertical: {
    left: { short: '上', title: '顶部对齐' },
    center: { short: '中', title: '垂直居中' },
    right: { short: '下', title: '底部对齐' },
  },
};

/** 竖排下 text-align 的 start/end 对应逻辑上的上/下 */
export function cssTextAlign(align: Align, direction: Direction): CSSProperties['textAlign'] {
  if (direction === 'horizontal') return align;
  return align === 'left' ? 'start' : align === 'right' ? 'end' : 'center';
}

/** 文字盒子的定位锚点：横排按左右对齐，竖排按上下对齐。 */
export function textAnchorTransform(align: Align, direction: Direction = 'horizontal'): string {
  const { x, y } = textBoxAnchor(align, direction);
  return `translate(${(-x * 100).toFixed(0)}%, ${(-y * 100).toFixed(0)}%)`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const c = parseColor(hex);
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${(c.a * alpha).toFixed(2)})`;
}

/**
 * 由模板配置 + 短边单位 + 动画视觉状态生成 DOM 样式。
 * unit 传数字时为短边像素（编辑器按容器测量）；传 CSS 长度表达式（如 '1cqmin'）
 * 时由浏览器按容器短边实时计算（模拟器，无需 JS 测量）。
 */
export type StyleUnit = number | string;

export function textStyle(c: TextStyleConfig, unit: StyleUnit, visual: VisualState = NORMAL_VISUAL): CSSProperties {
  const px = (v: number) => typeof unit === 'number'
    ? `${((Math.max(1, unit) / 100) * v).toFixed(2)}px`
    : `calc(${v} * ${unit})`;
  const direction: Direction = c.direction === 'vertical' ? 'vertical' : 'horizontal';
  const align: Align = c.align === 'left' || c.align === 'right' ? c.align : 'center';
  const style: CSSProperties = {
    position: 'absolute',
    left: `${c.x}%`,
    top: `${c.y}%`,
    transform: transformOf(visual, textAnchorTransform(align, direction)),
    opacity: visual.opacity,
    fontFamily: `'${c.fontFamily}', ${c.fontId === 'noto-serif-sc' ? 'serif' : 'sans-serif'}`,
    fontStyle: c.fontVariant === 'italic' ? 'italic' : undefined,
    fontSize: px(c.size),
    fontWeight: c.weight,
    letterSpacing: px(c.letterSpacing),
    color: c.color,
    textAlign: cssTextAlign(align, direction),
    writingMode: direction === 'vertical' ? 'vertical-rl' : undefined,
    lineHeight: 1.25,
    whiteSpace: 'pre-wrap',
    userSelect: 'none',
  };
  if (c.stroke) {
    style.WebkitTextStroke = `${px(c.strokeWidth)} ${c.strokeColor}`;
    style.paintOrder = 'stroke fill';
  }
  if (c.shadow) {
    style.textShadow = `${px(c.shadowX)} ${px(c.shadowY)} ${px(c.shadowBlur)} ${hexToRgba(c.shadowColor, c.shadowOpacity / 100)}`;
  }
  if (c.textBg) {
    style.display = 'inline-block';
    style.backgroundColor = c.textBgColor;
    style.padding = `${px(c.textBgPadding * 0.6)} ${px(c.textBgPadding)}`;
    style.borderRadius = px(c.textBgRadius);
  }
  return style;
}

export { templateVisualAt };
