import { describe, expect, it } from 'vitest';
import { FONT_CATALOG } from '@/lib/fonts/catalog';
import { textBoxAnchor } from '@/lib/text-template/anchor';
import { buildCss } from '@/lib/text-template/export';
import { textAnchorTransform, textStyle } from '@/lib/text-template/textStyle';
import { normalizeConfig } from '@/lib/text-template/types';

const config = (align: 'left' | 'center' | 'right', direction: 'horizontal' | 'vertical' = 'horizontal') =>
  normalizeConfig({ name: '测试', text: '人物简介', align, direction });

describe('文字定位锚点', () => {
  it('横排按左、中、右控制元素水平锚点', () => {
    expect(textAnchorTransform('left')).toBe('translate(0%, -50%)');
    expect(textAnchorTransform('center')).toBe('translate(-50%, -50%)');
    expect(textAnchorTransform('right')).toBe('translate(-100%, -50%)');
  });

  it('竖排按上、中、下控制元素垂直锚点', () => {
    expect(textAnchorTransform('left', 'vertical')).toBe('translate(-50%, 0%)');
    expect(textAnchorTransform('center', 'vertical')).toBe('translate(-50%, -50%)');
    expect(textAnchorTransform('right', 'vertical')).toBe('translate(-50%, -100%)');
  });

  it('模拟器与编辑器预览使用同一锚点规则', () => {
    expect(textStyle(config('left'), 500).transform).toBe('translate(0%, -50%)');
    expect(textStyle(config('right'), 500).transform).toBe('translate(-100%, -50%)');
  });

  it('录制合成复用同一文字锚点', () => {
    expect(textBoxAnchor('left')).toEqual({ x: 0, y: 0.5 });
    expect(textBoxAnchor('center')).toEqual({ x: 0.5, y: 0.5 });
    expect(textBoxAnchor('right')).toEqual({ x: 1, y: 0.5 });
    expect(textBoxAnchor('left', 'vertical')).toEqual({ x: 0.5, y: 0 });
    expect(textBoxAnchor('right', 'vertical')).toEqual({ x: 0.5, y: 1 });
  });

  it('导出的 CSS 与动画关键帧保持相同锚点', () => {
    const css = buildCss(config('left'), FONT_CATALOG[0], 500);
    expect(css).toContain('transform: translate(0%, -50%);');
    expect(css).not.toContain('transform: translate(-50%, -50%);');
  });
});
