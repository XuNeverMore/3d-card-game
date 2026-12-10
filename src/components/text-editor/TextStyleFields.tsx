'use client';

/**
 * 文字编辑器「文本」页的样式属性：字体 → 底色（不含文案、位置、动画）。
 * 文字编辑器与卡面样式的姓名印章共用这一份控件，保证两边属性名、取值范围和提示一致。
 */

import { useMemo, type ReactNode } from 'react';
import { FONT_CATALOG, fontWeights } from '@/lib/fonts/catalog';
import { FontPicker } from '@/components/fonts/FontPicker';
import { ColorPicker } from '@/components/color/ColorPicker';
import { ALIGN_LABELS, type Align, type Direction } from '@/lib/text-template/textStyle';

export interface TextStyleFieldsValue {
  fontId: string;
  fontFamily: string;
  fontVariant: 'normal' | 'italic';
  color: string;
  size: number;
  weight: number;
  direction: Direction;
  align: Align;
  letterSpacing: number;
  stroke: boolean;
  strokeColor: string;
  strokeWidth: number;
  shadow: boolean;
  shadowColor: string;
  shadowOpacity: number;
  shadowX: number;
  shadowY: number;
  shadowBlur: number;
  textBg: boolean;
  textBgColor: string;
  textBgPadding: number;
  textBgRadius: number;
}

export interface TextStyleFieldsProps {
  value: TextStyleFieldsValue;
  onChange: (patch: Partial<TextStyleFieldsValue>) => void;
  /** 尺寸类属性的基准，文字编辑器为「画面短边」，卡面印章为「卡面短边」 */
  unitLabel?: string;
  /** 插在「排版方向」与「字重与对齐」之间，供文字编辑器放位置控件 */
  children?: ReactNode;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="te-field">
      <span className="te-field-head">
        <span>{label}</span>
        {hint && <span className="te-field-hint">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function SliderRow({ label, aria, value, min, max, step, suffix, onChange }: {
  label: string; aria: string; value: number; min: number; max: number; step: number; suffix: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="te-slider-label">{label}</span>
      <input type="range" aria-label={aria} min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} className="flex-1" />
      <span className="te-slider-value">{value}{suffix}</span>
    </div>
  );
}

export function TextStyleFields({
  value, onChange, unitLabel = '画面短边', children,
}: TextStyleFieldsProps) {
  const font = useMemo(
    () => FONT_CATALOG.find((f) => f.id === value.fontId) ?? FONT_CATALOG[0],
    [value.fontId],
  );
  const weights = useMemo(() => fontWeights(font), [font]);

  return (
    <>
      <Field label="字体" hint={`${FONT_CATALOG.length} 款 · 来自字体库`}>
        <FontPicker value={value.fontId} onChange={(fontId) => {
          const next = FONT_CATALOG.find((f) => f.id === fontId);
          onChange({
            fontId,
            fontFamily: next?.family ?? font.family,
            fontVariant: next?.variant ?? 'normal',
          });
        }} ariaLabel="字体选择" showPreview previewText={`预览：${font.name}`} />
      </Field>

      <Field label="颜色" hint={value.color}>
        <div className="flex items-center gap-2">
          <ColorPicker value={value.color} onChange={(color) => onChange({ color })} ariaLabel="文字颜色" size={36} />
          <span className="hint" style={{ margin: 0 }}>含 42 色中国传统色 · 可带不透明度</span>
        </div>
      </Field>

      <Field label="字号" hint={`${unitLabel} ${value.size}%`}>
        <div className="flex items-center gap-3">
          <input type="range" aria-label="字号" min={1} max={100} step={0.5} value={value.size}
            onChange={(e) => onChange({ size: Number(e.target.value) })} className="flex-1" />
          <input type="number" aria-label="字号数值" min={1} max={100} step={0.5} value={value.size}
            onChange={(e) => onChange({ size: Math.min(100, Math.max(1, Number(e.target.value) || 1)) })} className="te-number" />
        </div>
      </Field>

      <Field label="排版方向" hint={value.direction === 'vertical' ? '竖排 · 字自上而下，列自右向左' : '横排 · 字自左而右'}>
        <div className="te-segment">
          {([['horizontal', '横排'], ['vertical', '竖排']] as [Direction, string][]).map(([id, label]) => (
            <button key={id} className={value.direction === id ? 'on' : ''} onClick={() => onChange({ direction: id })}>{label}</button>
          ))}
        </div>
      </Field>

      {children}

      <Field label="字重与对齐" hint={value.direction === 'vertical'
        ? `竖排对齐 · ${ALIGN_LABELS.vertical[value.align as Align].title}`
        : weights.includes(value.weight) ? '✓ 真字重' : `合成 · 该字体仅 ${weights.join('/')}`}>
        <div className="flex gap-2">
          <select aria-label="字重" value={value.weight} onChange={(e) => onChange({ weight: Number(e.target.value) })}>
            {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => (
              <option key={w} value={w}>{w}{weights.includes(w) ? '' : ' · 合成'}</option>
            ))}
          </select>
          <div className="te-segment">
            {(['left', 'center', 'right'] as Align[]).map((a) => (
              <button key={a} className={value.align === a ? 'on' : ''} onClick={() => onChange({ align: a })}
                title={ALIGN_LABELS[value.direction === 'vertical' ? 'vertical' : 'horizontal'][a].title}>
                {ALIGN_LABELS[value.direction === 'vertical' ? 'vertical' : 'horizontal'][a].short}
              </button>
            ))}
          </div>
        </div>
      </Field>

      <Field label="字间距" hint={`${unitLabel} ${value.letterSpacing}% · ${value.direction === 'vertical' ? '纵向' : '横向'}`}>
        <div className="flex items-center gap-3">
          <input type="range" aria-label="字间距" min={-5} max={20} step={0.1} value={value.letterSpacing}
            onChange={(e) => onChange({ letterSpacing: Number(e.target.value) })} className="flex-1" />
          <input type="number" aria-label="字间距数值" min={-5} max={20} step={0.1} value={value.letterSpacing}
            onChange={(e) => onChange({ letterSpacing: Math.min(20, Math.max(-5, Number(e.target.value) || 0)) })} className="te-number" />
        </div>
      </Field>

      <Field label="文字描边" hint={value.stroke ? `${value.strokeWidth}% 短边` : '关闭'}>
        <div className="flex flex-col gap-2">
          <label className="te-check"><input type="checkbox" checked={value.stroke} onChange={(e) => onChange({ stroke: e.target.checked })} />启用描边</label>
          {value.stroke && <>
            <div className="flex items-center gap-2">
              <ColorPicker value={value.strokeColor} onChange={(strokeColor) => onChange({ strokeColor })} ariaLabel="描边颜色" size={28} />
              <span className="hint" style={{ margin: 0 }}>颜色</span>
            </div>
            <SliderRow label="宽度" aria="描边宽度" value={value.strokeWidth} min={0} max={4} step={0.1} suffix="%"
              onChange={(strokeWidth) => onChange({ strokeWidth })} />
          </>}
        </div>
      </Field>

      <Field label="文字阴影" hint={value.shadow ? `${value.shadowOpacity}% 不透明` : '关闭'}>
        <div className="flex flex-col gap-2">
          <label className="te-check"><input type="checkbox" checked={value.shadow} onChange={(e) => onChange({ shadow: e.target.checked })} />启用阴影</label>
          {value.shadow && <>
            <div className="flex items-center gap-2">
              <ColorPicker value={value.shadowColor} onChange={(shadowColor) => onChange({ shadowColor })} ariaLabel="阴影颜色" size={28} />
              <span className="hint" style={{ margin: 0 }}>颜色</span>
            </div>
            <SliderRow label="不透明" aria="阴影不透明度" value={value.shadowOpacity} min={0} max={100} step={1} suffix="%"
              onChange={(shadowOpacity) => onChange({ shadowOpacity })} />
            <SliderRow label="横向" aria="阴影横向偏移" value={value.shadowX} min={-10} max={10} step={0.1} suffix="%"
              onChange={(shadowX) => onChange({ shadowX })} />
            <SliderRow label="纵向" aria="阴影纵向偏移" value={value.shadowY} min={-10} max={10} step={0.1} suffix="%"
              onChange={(shadowY) => onChange({ shadowY })} />
            <SliderRow label="模糊" aria="阴影模糊" value={value.shadowBlur} min={0} max={12} step={0.1} suffix="%"
              onChange={(shadowBlur) => onChange({ shadowBlur })} />
          </>}
        </div>
      </Field>

      <Field label="文字底色" hint={value.textBg ? value.textBgColor : '关闭'}>
        <div className="flex flex-col gap-2">
          <label className="te-check"><input type="checkbox" checked={value.textBg} onChange={(e) => onChange({ textBg: e.target.checked })} />启用底色</label>
          {value.textBg && <>
            <div className="flex items-center gap-2">
              <ColorPicker value={value.textBgColor} onChange={(textBgColor) => onChange({ textBgColor })} ariaLabel="文字底色颜色" size={28} />
              <span className="hint" style={{ margin: 0 }}>颜色（含不透明度）</span>
            </div>
            <SliderRow label="内边距" aria="文字底色内边距" value={value.textBgPadding} min={0} max={8} step={0.1} suffix="%"
              onChange={(textBgPadding) => onChange({ textBgPadding })} />
            <SliderRow label="圆角" aria="文字底色圆角" value={value.textBgRadius} min={0} max={8} step={0.1} suffix="%"
              onChange={(textBgRadius) => onChange({ textBgRadius })} />
          </>}
        </div>
      </Field>
    </>
  );
}
