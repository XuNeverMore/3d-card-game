'use client';

/** 字体库：Fontsource 简中 12 款，搜索 / 分类 / 试排 / 代码片段复制 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BrandHome } from './BrandHome';
import { FONT_CATEGORIES, FONT_CATALOG, cssSnippet, type FontCategory, type FontEntry } from '@/lib/fonts/catalog';

const DEFAULT_SAMPLE = '山河如故 · 史卡';

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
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

export function FontsPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FontCategory | 'all'>('all');
  const [onlyVariable, setOnlyVariable] = useState(false);
  const [sample, setSample] = useState(DEFAULT_SAMPLE);
  const [size, setSize] = useState(42);
  const [notice, setNotice] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FONT_CATALOG.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (onlyVariable && !f.variable) return false;
      if (!q) return true;
      return [f.name, f.note, f.pkg, f.family].some((x) => x.toLowerCase().includes(q));
    });
  }, [query, category, onlyVariable]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2200);
  };
  const copy = (text: string, label: string) => {
    void copyText(text).then((ok) => flash(ok ? `已复制${label}` : '复制失败，请手动选择文本'));
  };

  return (
    <main className="library-page font-page">
      <div className="modal-head">
        <div className="font-page-heading">
          <BrandHome />
          <h1 className="modal-title">字体库</h1>
          <span className="badge">Fontsource 简中 · 12 款</span>
        </div>
        <div className="font-page-links">
          <Link className="btn small" href="/text-editor">文字编辑器</Link>
          <Link className="btn small" href="/simulator">舞台模拟器</Link>
        </div>
      </div>

      <div className="font-toolbar">
        <div className="font-filter-row">
          <input aria-label="搜索字体" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索字体名 / 包名 / 风格…" className="font-search" />
          <div className="font-cats">
            <button className={`btn small ${category === 'all' ? 'active' : ''}`} onClick={() => setCategory('all')}>全部</button>
            {FONT_CATEGORIES.map((c) => (
              <button key={c.id} className={`btn small ${category === c.id ? 'active' : ''}`} onClick={() => setCategory(c.id)}>{c.label}</button>
            ))}
          </div>
          <label className="font-check">
            <input type="checkbox" checked={onlyVariable} onChange={(e) => setOnlyVariable(e.target.checked)} />
            仅可变字体
          </label>
          <span className="spacer" />
          <span className="badge">{filtered.length} / {FONT_CATALOG.length} 款</span>
          {notice && <span className="badge ok">{notice}</span>}
        </div>
        <div className="font-sample-row">
          <label className="font-field">
            <span className="field-label">试排文字</span>
            <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder={DEFAULT_SAMPLE} className="font-sample-input" />
          </label>
          <label className="font-field" style={{ width: 180 }}>
            <span className="field-label">字号 {size}px</span>
            <input type="range" min={20} max={72} value={size} onChange={(e) => setSize(Number(e.target.value))} />
          </label>
          <button className="btn small ghost" onClick={() => { setSample(DEFAULT_SAMPLE); setSize(42); setQuery(''); setCategory('all'); setOnlyVariable(false); }}>重置</button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="font-empty">没有匹配的字体，换个关键词试试。</div>
      ) : (
        <div className="font-card-grid">
          {filtered.map((f) => <FontCard key={f.id} font={f} sample={sample || DEFAULT_SAMPLE} size={size} copy={copy} />)}
        </div>
      )}

      <p className="font-note">
        Smiley Sans 官方包只有 italic 字面，代码片段已带 <code>font-style: italic</code>。
        可变包（Noto Sans/Serif SC）的字体族名多一个 <code> Variable</code> 后缀；若用于服务端出图还需额外处理 WOFF → TTF。
      </p>
    </main>
  );
}

function FontCard({ font, sample, size, copy }: {
  font: FontEntry;
  sample: string;
  size: number;
  copy: (text: string, label: string) => void;
}) {
  const family = `'${font.family}', sans-serif`;
  const variablePkg = font.variablePkg;
  return (
    <article className="font-card">
      <header className="font-card-head">
        <div style={{ minWidth: 0 }}>
          <div className="font-card-name" style={{ fontFamily: family, fontStyle: font.variant }}>{font.name}</div>
          <div className="font-card-note">{font.note}</div>
        </div>
        <div className="font-card-tags">
          <span className="badge">{FONT_CATEGORIES.find((c) => c.id === font.category)?.label}</span>
          {font.variable && <span className="badge ok">可变</span>}
        </div>
      </header>

      <div className="font-sample" style={{ fontFamily: family, fontStyle: font.variant, fontSize: size }}>{sample}</div>

      <div className="font-meta">
        <FontMetaRow label="npm 包" value={font.pkg} onCopy={() => copy(font.pkg, '包名')} />
        <FontMetaRow label="导入" value={`import '${font.importPath}'`} onCopy={() => copy(`import '${font.importPath}'`, '导入语句')} />
        <FontMetaRow label="family" value={font.family} onCopy={() => copy(font.family, '字体族名')} />
        {variablePkg && <FontMetaRow label="可变包" value={variablePkg} onCopy={() => copy(variablePkg, '可变包名')} />}
      </div>

      <footer className="font-card-foot">
        <button className="btn small" onClick={() => copy(cssSnippet(font), 'CSS 片段')}>复制 CSS</button>
        <a className="btn small ghost" href={font.url} target="_blank" rel="noreferrer">Fontsource ↗</a>
      </footer>
    </article>
  );
}

function FontMetaRow({ label, value, onCopy }: { label: string; value: string; onCopy: () => void }) {
  return (
    <div className="font-meta-row">
      <span>{label}</span>
      <code title={value}>{value}</code>
      <button title={`复制${label}`} aria-label={`复制${label}`} onClick={onCopy}>⧉</button>
    </div>
  );
}
