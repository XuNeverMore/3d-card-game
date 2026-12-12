export type TextAlign = 'left' | 'center' | 'right';
export type TextDirection = 'horizontal' | 'vertical';

/** 文字框定位锚点：横排按左右对齐，竖排按上下对齐；纵向始终居中/按对齐选顶部中心底部。 */
export function textBoxAnchor(align: TextAlign, direction: TextDirection = 'horizontal') {
  if (direction === 'vertical') {
    return { x: 0.5, y: align === 'left' ? 0 : align === 'right' ? 1 : 0.5 };
  }
  return { x: align === 'left' ? 0 : align === 'right' ? 1 : 0.5, y: 0.5 };
}
