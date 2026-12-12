'use client';

/** 文字编辑器：预览直接跑模拟器舞台，全部配置可保存为文字模板供模拟器引用 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BrandHome } from './BrandHome';
import { FONT_CATALOG } from '@/lib/fonts/catalog';
import { AnimationEditor } from '@/components/animation/AnimationEditor';
import { useAnimationClock } from '@/lib/animation/useAnimationClock';
import { normalizeConfig, type TextTemplateConfig } from '@/lib/text-template/types';
import { templateDuration } from '@/lib/text-template/animation';
import { buildCss, buildJson } from '@/lib/text-template/export';
import { Field, TextStyleFields } from '@/components/text-editor/TextStyleFields';
import { MiniSimPreview, BG_PRESETS, bgValue, type PreviewBgMode } from '@/components/text-editor/MiniSimPreview';
import { ASPECTS, ASPECT_META, type Aspect } from '@/simulator/aspect';
import type { TextTemplateRecord } from '@/lib/server/text-templates-store';

const INITIAL = normalizeConfig({
  name: '新文字模板',
  text: '还我河山',
  fontId: 'noto-sans-sc',
  fontFamily: 'Noto Sans SC',
  color: '#ffffff',
  size: 12,
  x: 50, y: 50,
  weight: 500,
  direction: 'horizontal',
  align: 'center',
  hold: 1.4,
});

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    return true;
  } catch {
    return false;
  }
}

function NumberRow({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="te-row-label">{label}</span>
      <input type="range" aria-label={`位置 ${label}`} min={0} max={100} step={0.5} value={value}
        onChange={(e) => onChange(Number(e.target.value))} className="flex-1" />
      <input type="number" aria-label={`位置 ${label} 数值`} min={0} max={100} step={0.5}
        value={Number(value.toFixed(1))}
        onChange={(e) => onChange(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
        className="te-number" />
    </div>
  );
}

export function TextEditorPage() {
  const [config, setConfig] = useState<TextTemplateConfig>(INITIAL);
  const [aspect, setAspect] = useState<Aspect>('16:9');
  const [bg, setBg] = useState<PreviewBgMode>('dark');
  const [bgColor, setBgColor] = useState('#121826');
  const [tab, setTab] = useState<'text' | 'anim'>('text');
  const [notice, setNotice] = useState('');
  const [configOpen, setConfigOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templates, setTemplates] = useState<TextTemplateRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveName, setSaveName] = useState(INITIAL.name);
  const clock = useAnimationClock(config.anim, config.hold, config.anim.enter.duration);

  const patch = useCallback((p: Partial<TextTemplateConfig>) => setConfig((s) => ({ ...s, ...p })), []);
  const font = useMemo(() => FONT_CATALOG.find((f) => f.id === config.fontId) ?? FONT_CATALOG[0], [config.fontId]);
  const css = useMemo(() => buildCss(config, font, 100), [config, font]);
  const json = useMemo(() => buildJson(config, font, 100), [config, font]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? '' : cur)), 2200);
  };
  const copy = (text: string, label: string) => {
    void copyText(text).then((ok) => flash(ok ? `已复制${label}` : '复制失败，请手动选择文本'));
  };

  const loadTemplates = useCallback(async () => {
    try {
      const res = await fetch('/api/text-templates', { cache: 'no-store' });
      const data = await res.json() as { ok: boolean; templates?: TextTemplateRecord[] };
      if (!res.ok || !data.ok) throw new Error('读取模板失败');
      setTemplates(data.templates ?? []);
    } catch (err) {
      flash(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => { if (templatesOpen) void loadTemplates(); }, [templatesOpen, loadTemplates]);

  const applyTemplate = (record: TextTemplateRecord) => {
    const next = normalizeConfig(record.config);
    setConfig({ ...next, name: record.name });
    setSaveName(record.name);
    clock.seek(Math.min(config.anim.enter.duration, templateDuration(next.anim, next.hold)));
    flash(`已载入模板「${record.name}」，可继续修改并另存`);
  };

  const saveTemplate = async () => {
    if (!saveName.trim()) { flash('请填写模板名称'); return; }
    setSaving(true);
    try {
      const res = await fetch('/api/text-templates', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ config: { ...config, name: saveName.trim() } }),
      });
      const data = await res.json() as { ok: boolean; error?: string; template?: TextTemplateRecord };
      if (!res.ok || !data.ok) throw new Error(data.error ?? '保存失败');
      flash(`已保存文字模板「${data.template?.name ?? saveName}」`);
      if (templatesOpen) void loadTemplates();
    } catch (err) {
      flash(err instanceof Error ? err.message : '保存失败，请检查服务是否正常');
    } finally {
      setSaving(false);
    }
  };

  const removeTemplate = async (id: string) => {
    try {
      const res = await fetch(`/api/text-templates/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('删除失败');
      await loadTemplates();
      flash('已删除文字模板');
    } catch (err) {
      flash(err instanceof Error ? err.message : String(err));
    }
  };

  const reset = () => {
    setConfig(INITIAL);
    setSaveName(INITIAL.name);
    setAspect('16:9'); setBg('dark'); setBgColor('#121826');
  };

  return (
    <main className="library-page te-page">
      <div className="modal-head">
        <div className="te-heading">
          <BrandHome />
          <h1 className="modal-title">文字编辑器</h1>
          <span className="badge">模拟器内预览 · 短边百分比</span>
        </div>
        <div className="te-head-actions">
          {notice && <span className="badge ok">{notice}</span>}
          <button className="btn small" onClick={() => setTemplatesOpen((v) => !v)}>模板库</button>
          <button className="btn small" disabled={saving} onClick={() => void saveTemplate()}>{saving ? '保存中…' : '保存为文字模板'}</button>
          <button className="btn small" onClick={() => copy(css, 'CSS')}>复制 CSS</button>
          <button className="btn small ghost" onClick={() => copy(json, 'JSON 配置')}>复制 JSON</button>
          <button className="btn small ghost" onClick={reset}>重置</button>
        </div>
      </div>

      {templatesOpen && (
        <div className="te-template-bar">
          <span className="field-label">文字模板</span>
          <span className="hint">载入后套用全部配置，可继续修改并另存；模拟器里也可引用这些模板</span>
          <Link className="btn small ghost" href="/simulator">前往模拟器</Link>
          {templates.length === 0 && <span className="hint">还没有保存的模板</span>}
          <div className="te-template-list">
            {templates.map((t) => (
              <div key={t.id} className="te-template-chip">
                <button onClick={() => applyTemplate(t)} title={t.config.text}>{t.name}</button>
                <button aria-label={`删除模板 ${t.name}`} title="删除模板" onClick={() => void removeTemplate(t.id)}>×</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="te-layout">
        {/* 左侧：模拟器内预览 */}
        <section className="te-left">
          <div className="te-toolbar">
            <span className="field-label">画幅</span>
            {ASPECTS.map((a) => (
              <button key={a} className={`btn small ${aspect === a ? 'active' : ''}`} title={ASPECT_META[a].hint}
                onClick={() => setAspect(a)}>{a}</button>
            ))}
            <span className="te-divider" />
            <span className="field-label">预览背景（不写入模板）</span>
            {([['dark', '深色'], ['light', '浅色'], ['transparent', '透明'], ['custom', '自定义']] as [PreviewBgMode, string][]).map(([id, label]) => (
              <button key={id} className={`btn small ${bg === id ? 'active' : ''}`} onClick={() => setBg(id)}>{label}</button>
            ))}
            <div className="te-bg-swatches">
              {BG_PRESETS.map((c) => (
                <button key={c.value} title={`${c.name} ${c.value}`} aria-label={`背景色 ${c.name}`}
                  className={bg === 'custom' && bgColor.toLowerCase() === c.value ? 'on' : ''}
                  style={{ background: c.value }} onClick={() => { setBgColor(c.value); setBg('custom'); }} />
              ))}
            </div>
            {bg === 'custom' && <input type="color" aria-label="自定义背景色" value={bgValue(bg, bgColor)} onChange={(e) => setBgColor(e.target.value)} />}
          </div>

          <MiniSimPreview config={config} time={clock.time} aspect={aspect} bg={bg} bgColor={bgColor}
            onMove={(x, y) => patch({ x, y })} />

          <div className="te-preview-foot">
            <span className="hint">字号、描边、阴影、底色尺寸均按画面短边百分比计算，切换画幅视觉比例不变</span>
            <button className="btn small ghost" onClick={() => setConfigOpen((v) => !v)}>{configOpen ? '收起配置' : '查看配置'}</button>
          </div>
          {configOpen && (
            <div className="te-config">
              <div className="te-config-head"><span>导出 CSS</span><button className="btn small ghost" onClick={() => copy(css, 'CSS')}>复制</button></div>
              <pre>{css}</pre>
              <div className="te-config-head"><span>JSON 配置</span><button className="btn small ghost" onClick={() => copy(json, 'JSON 配置')}>复制</button></div>
              <pre>{json}</pre>
            </div>
          )}
        </section>

        {/* 右侧：属性编辑 */}
        <section className="te-editor">
          <div className="te-tabs" role="tablist" aria-label="编辑分区">
            <button role="tab" aria-selected={tab === 'text'} className={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}>文本</button>
            <button role="tab" aria-selected={tab === 'anim'} className={tab === 'anim' ? 'on' : ''} onClick={() => setTab('anim')}>动画</button>
          </div>

          <div className="te-editor-scroll">
            <Field label="模板名称" hint="保存时可另取名称">
              <input aria-label="模板名称" value={saveName} maxLength={40} onChange={(e) => setSaveName(e.target.value)} />
            </Field>

            {tab === 'text' ? <>
              <Field label="文字内容" hint={`${config.text.length} 字`}>
                <textarea aria-label="文字内容" value={config.text} onChange={(e) => patch({ text: e.target.value })} rows={3} placeholder="还我河山" />
              </Field>

              <TextStyleFields value={config} onChange={patch}>
                <Field label="位置" hint="拖动画布文字，或用数值精调">
                  <div className="flex flex-col gap-3">
                    <NumberRow label="X" value={config.x} onChange={(x) => patch({ x })} />
                    <NumberRow label="Y" value={config.y} onChange={(y) => patch({ y })} />
                    <button className="btn small ghost" onClick={() => patch({ x: 50, y: 50 })}>居中</button>
                  </div>
                </Field>
              </TextStyleFields>
            </> : <>
              <Field label="文字显示时长" hint={`入场后停留 ${config.hold.toFixed(1)}s · 总时长 ${clock.total.toFixed(1)}s`}>
                <div className="flex items-center gap-3">
                  <input type="range" aria-label="文字显示时长" min={0} max={10} step={0.1} value={config.hold}
                    onChange={(e) => patch({ hold: Number(e.target.value) })} className="flex-1" />
                  <input type="number" aria-label="文字显示时长数值" min={0} max={20} step={0.1} value={config.hold}
                    onChange={(e) => patch({ hold: Math.min(20, Math.max(0, Number(e.target.value) || 0)) })} className="te-number" />
                </div>
                <p className="hint" style={{ margin: 0 }}>入场结束后到出场开始前的停留时间</p>
              </Field>
              <AnimationEditor value={config.anim} onChange={(anim) => patch({ anim })}
                time={clock.time} total={clock.total} playing={clock.playing}
                onToggle={clock.toggle} onSeek={clock.seek} onRestart={clock.restart}
                hold={config.hold} ariaLabel="文字动画" />
              <p className="hint">动画预览在左侧模拟器舞台中实时演示；模拟器里也可通过关键帧继续调整文字属性。</p>
            </>}
          </div>
        </section>
      </div>
    </main>
  );
}
