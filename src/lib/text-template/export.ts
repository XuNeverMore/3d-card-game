/** 文字配置导出：CSS 片段 / JSON 配置 */

import { parseColor } from '@/lib/color/convert';
import { animationCss, timelineLength } from '@/lib/animation/core';
import type { FontEntry } from '@/lib/fonts/catalog';
import type { TextTemplateConfig } from './types';
import { cssTextAlign, textAnchorTransform } from './textStyle';

function hexToRgba(hex: string, alpha: number): string {
  const c = parseColor(hex);
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${(c.a * alpha).toFixed(2)})`;
}

export function buildCss(c: TextTemplateConfig, font: FontEntry, unit: number): string {
  const style = font.variant === 'italic' ? '\n  font-style: italic;' : '';
  const anchorTransform = textAnchorTransform(c.align, c.direction);
  const anim = animationCss(c.anim, 'fx-text', c.hold, anchorTransform);
  const lines = [
    `/* 史卡 · 文字编辑器 · ${font.name} —— 父容器需 position: relative */`,
    ...anim.keyframes,
    '',
    '.text-fx {',
    `  font-family: '${font.family}', sans-serif;${style}`,
    `  font-size: ${(unit * c.size).toFixed(1)}px; /* 画面短边的 ${c.size}% */`,
    `  font-weight: ${c.weight};`,
    `  letter-spacing: ${(unit * c.letterSpacing).toFixed(1)}px; /* 画面短边的 ${c.letterSpacing}% */`,
    `  color: ${c.color};`,
    `  text-align: ${cssTextAlign(c.align, c.direction)};`,
    ...(c.direction === 'vertical' ? ['  writing-mode: vertical-rl; /* 竖排：字自上而下，列自右向左 */'] : []),
    '  line-height: 1.25;',
    '  white-space: pre-wrap;',
    '  position: absolute;',
    `  left: ${c.x.toFixed(1)}%;`,
    `  top: ${c.y.toFixed(1)}%;`,
    `  transform: ${anchorTransform};`,
  ];
  if (c.stroke) {
    lines.push(`  -webkit-text-stroke: ${(unit * c.strokeWidth).toFixed(1)}px ${c.strokeColor}; /* 短边的 ${c.strokeWidth}% */`);
    lines.push('  paint-order: stroke fill;');
  }
  if (c.shadow) {
    lines.push(`  text-shadow: ${(unit * c.shadowX).toFixed(1)}px ${(unit * c.shadowY).toFixed(1)}px ${(unit * c.shadowBlur).toFixed(1)}px ${hexToRgba(c.shadowColor, c.shadowOpacity / 100)};`);
  }
  if (c.textBg) {
    lines.push('  display: inline-block;');
    lines.push(`  background-color: ${c.textBgColor};`);
    lines.push(`  padding: ${(unit * c.textBgPadding * 0.6).toFixed(1)}px ${(unit * c.textBgPadding).toFixed(1)}px;`);
    lines.push(`  border-radius: ${(unit * c.textBgRadius).toFixed(1)}px;`);
  }
  if (anim.declaration) lines.push(`  animation: ${anim.declaration};`);
  lines.push('}');
  return lines.join('\n');
}

export function buildJson(c: TextTemplateConfig, font: FontEntry, unit: number): string {
  return JSON.stringify({
    version: 1,
    name: c.name,
    text: c.text,
    font: { id: font.id, family: font.family, variant: font.variant, pkg: font.pkg },
    color: c.color,
    size: { percentOfShortEdge: c.size, previewPx: Number((unit * c.size).toFixed(1)) },
    position: { x: Number(c.x.toFixed(2)), y: Number(c.y.toFixed(2)), unit: '%', anchor: c.align },
    typography: {
      weight: c.weight,
      direction: c.direction,
      align: c.align,
      alignLabel: c.direction === 'vertical'
        ? { left: '上', center: '中', right: '下' }[c.align]
        : { left: '左', center: '中', right: '右' }[c.align],
      letterSpacing: {
        percentOfShortEdge: c.letterSpacing,
        previewPx: Number((unit * c.letterSpacing).toFixed(1)),
        axis: c.direction === 'vertical' ? 'vertical' : 'horizontal',
      },
    },
    effects: {
      stroke: c.stroke ? {
        enabled: true, color: c.strokeColor,
        percentOfShortEdge: c.strokeWidth, previewPx: Number((unit * c.strokeWidth).toFixed(1)),
      } : { enabled: false },
      shadow: c.shadow ? {
        enabled: true, color: c.shadowColor, opacity: c.shadowOpacity,
        offsetPercentOfShortEdge: { x: c.shadowX, y: c.shadowY },
        blurPercentOfShortEdge: c.shadowBlur,
        previewPx: {
          x: Number((unit * c.shadowX).toFixed(1)),
          y: Number((unit * c.shadowY).toFixed(1)),
          blur: Number((unit * c.shadowBlur).toFixed(1)),
        },
      } : { enabled: false },
      textBackground: c.textBg ? {
        enabled: true, color: c.textBgColor,
        paddingPercentOfShortEdge: c.textBgPadding,
        radiusPercentOfShortEdge: c.textBgRadius,
        previewPx: {
          paddingX: Number((unit * c.textBgPadding).toFixed(1)),
          paddingY: Number((unit * c.textBgPadding * 0.6).toFixed(1)),
          radius: Number((unit * c.textBgRadius).toFixed(1)),
        },
      } : { enabled: false },
    },
    animation: {
      holdSeconds: c.hold,
      totalSeconds: timelineLength(c.anim, c.hold),
      enter: c.anim.enter,
      exit: c.anim.exit,
    },
  }, null, 2);
}
