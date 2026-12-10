'use client';

import type { CSSProperties } from 'react';
import { FONT_CATALOG, FONT_CATEGORIES, type FontEntry } from '@/lib/fonts/catalog';

export interface FontPickerProps {
  /** 当前选中的字体 id */
  value: string;
  onChange: (fontId: string) => void;
  /** 候选字体，默认字体库全部 12 款 */
  fonts?: readonly FontEntry[];
  ariaLabel?: string;
  className?: string;
  /** 选项文字是否附带风格备注，默认 true */
  showNote?: boolean;
  /** 是否按黑体/宋体/标题体/手写/书法分组，默认 true */
  grouped?: boolean;
  /** 下拉下方是否显示当前字体的实时预览，默认 false */
  showPreview?: boolean;
  /** 预览文字，缺省显示字体名 */
  previewText?: string;
}

function faceStyle(font: FontEntry): CSSProperties {
  return {
    fontFamily: `'${font.family}', sans-serif`,
    fontStyle: font.variant,
  };
}

/**
 * 公共字体选择器：每个选项用对应字体本身的字面渲染（含 Smiley Sans 的 italic）。
 * 字体文件由使用方页面导入（如 /fonts 的 fonts.css、/text-editor 的 editor.css），
 * 本组件只声明 font-family，不负责加载资源。
 */
export function FontPicker({
  value,
  onChange,
  fonts = FONT_CATALOG,
  ariaLabel = '字体',
  className = '',
  showNote = true,
  grouped = true,
  showPreview = false,
  previewText,
}: FontPickerProps) {
  const list = Array.from(fonts);
  const current = list.find((f) => f.id === value) ?? list[0];
  const labelOf = (f: FontEntry) => (showNote ? `${f.name} · ${f.note}` : f.name);
  const optionsOf = (items: readonly FontEntry[]) => items.map((f) => (
    <option key={f.id} value={f.id} style={faceStyle(f)}>{labelOf(f)}</option>
  ));

  return (
    <div className="font-picker">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`font-picker-select ${className}`}
      >
        {grouped
          ? FONT_CATEGORIES.map((c) => {
              const items = list.filter((f) => f.category === c.id);
              return items.length
                ? <optgroup key={c.id} label={c.label}>{optionsOf(items)}</optgroup>
                : null;
            })
          : optionsOf(list)}
      </select>
      {showPreview && current && (
        <p className="font-picker-preview" style={{ ...faceStyle(current), fontSize: 15 }}>
          {previewText ?? current.name}
        </p>
      )}
    </div>
  );
}
