'use client';

/** 模拟器文字属性面板：套用文字模板（副本）+ 编辑模板动画配置 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimationEditor } from '@/components/animation/AnimationEditor';
import { templateDuration } from '@/lib/text-template/animation';
import type { TextTemplateRecord } from '@/lib/server/text-templates-store';
import type { SimText } from './types';

interface Props {
  text: SimText;
  onPatch: (patch: Partial<SimText>) => void;
}

/** 模板配置 → 文字实例 patch。整份套用为副本，之后独立修改不回写模板。 */
function templatePatch(record: TextTemplateRecord): Partial<SimText> {
  const c = record.config;
  return {
    text: c.text,
    fontId: c.fontId,
    fontFamily: c.fontFamily,
    fontVariant: c.fontVariant,
    color: c.color,
    size: c.size,
    x: c.x,
    y: c.y,
    weight: c.weight,
    direction: c.direction,
    align: c.align,
    letterSpacing: c.letterSpacing,
    stroke: c.stroke,
    strokeColor: c.strokeColor,
    strokeWidth: c.strokeWidth,
    shadow: c.shadow,
    shadowColor: c.shadowColor,
    shadowOpacity: c.shadowOpacity,
    shadowX: c.shadowX,
    shadowY: c.shadowY,
    shadowBlur: c.shadowBlur,
    textBg: c.textBg,
    textBgColor: c.textBgColor,
    textBgPadding: c.textBgPadding,
    textBgRadius: c.textBgRadius,
    hold: c.hold,
    anim: c.anim,
    templateId: record.id,
  };
}

export function TextTemplateApply({ text, onPatch }: Props) {
  const [templates, setTemplates] = useState<TextTemplateRecord[]>([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    void fetch('/api/text-templates', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ ok: boolean; templates?: TextTemplateRecord[] }>)
      .then((data) => { if (alive && data.ok) setTemplates(data.templates ?? []); })
      .catch(() => { if (alive) setError('读取文字模板失败'); });
    return () => { alive = false; };
  }, []);

  const apply = () => {
    const record = templates.find((t) => t.id === selected);
    if (!record) { setError('请先选择一个文字模板'); return; }
    setError('');
    onPatch(templatePatch(record));
  };

  const total = templateDuration(text.anim, text.hold);
  return (
    <div className="sim-text-template">
      <div className="field-label">文字模板</div>
      <div className="sim-text-template-row">
        <select aria-label="选择文字模板" value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">选择模板…</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button className="btn small" onClick={apply}>套用</button>
      </div>
      <p className="hint" style={{ margin: '4px 0 0' }}>
        {text.templateId
          ? `来源模板：${templates.find((t) => t.id === text.templateId)?.name ?? text.templateId} · 已复制为独立配置，修改不会回写模板`
          : '套用后整份配置复制到当前文字，可继续在下方属性面板修改'}
      </p>
      {error && <p className="library-error">{error}</p>}
      <Link className="btn small ghost" href="/text-editor" style={{ marginTop: 6 }}>去文字编辑器制作模板</Link>

      <details className="sim-text-anim">
        <summary>模板动画（入场 / 停留 / 出场）</summary>
        <AnimationEditor
          value={text.anim}
          onChange={(anim) => onPatch({ anim })}
          time={0}
          total={total}
          playing={false}
          onToggle={() => {}}
          onSeek={() => {}}
          hold={text.hold}
          ariaLabel="文字模板动画"
        />
      </details>
    </div>
  );
}
