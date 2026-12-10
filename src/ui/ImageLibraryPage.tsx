'use client';

/** 图片库：封面 / 卡背 / 分镜背景的本地静态图管理 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BrandHome } from './BrandHome';
import {
  MAX_IMAGE_BYTES, RATIO_SPECS, SUPPORTED_RATIOS, matchRatio, ratioHint, type ImageRatio,
} from '@/lib/images/ratios';

interface ImageItem {
  id: string;
  name: string;
  ratio: ImageRatio;
  width: number;
  height: number;
  bytes: number;
  mime: string;
  ext: string;
  url: string;
  createdAt: number;
}

async function measure(file: File): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close?.();
      return size;
    } catch { /* 浏览器不支持该格式时退回 <img> */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('无法读取图片尺寸')); };
    img.src = url;
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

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
      const ok = document.execCommand('copy');
      el.remove();
      if (!ok) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function ImageLibraryPage() {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState<ImageRatio | 'all'>('all');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImageItem | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? '' : cur)), 2600);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/images', { cache: 'no-store' });
      const data = await res.json() as { ok: boolean; images?: ImageItem[]; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || '读取图片库失败');
      setImages(data.images ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreview(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);

  const uploadFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setUploading(true);
    setError('');
    const errors: string[] = [];
    let okCount = 0;
    for (const file of files) {
      try {
        if (file.size === 0) throw new Error(`${file.name}：文件为空`);
        if (file.size > MAX_IMAGE_BYTES) throw new Error(`${file.name}：超过 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB`);
        const { width, height } = await measure(file);
        const ratio = matchRatio(width, height);
        if (!ratio) throw new Error(`${file.name}：${width}×${height} 不符合 ${ratioHint()}`);
        const body = new FormData();
        body.append('file', file);
        body.append('name', file.name);
        const res = await fetch('/api/images', { method: 'POST', body });
        const data = await res.json() as { ok: boolean; error?: string };
        if (!res.ok || !data.ok) throw new Error(data.error || '上传失败');
        okCount += 1;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    setUploading(false);
    if (okCount > 0) { await load(); flash(`已上传 ${okCount} 张图片`); }
    if (errors.length > 0) setError(errors.join('；'));
  }, [flash, load]);

  const remove = useCallback(async (item: ImageItem) => {
    setError('');
    try {
      const res = await fetch(`/api/images/${item.id}`, { method: 'DELETE' });
      const data = await res.json() as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || '删除失败');
      setConfirmId(null);
      await load();
      flash(`已删除「${item.name}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [flash, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return images.filter((item) => {
      if (filter !== 'all' && item.ratio !== filter) return false;
      return !q || item.name.toLowerCase().includes(q);
    });
  }, [images, filter, query]);

  return (
    <main className="library-page img-page">
      <div className="modal-head">
        <div className="img-page-heading">
          <BrandHome />
          <h1 className="modal-title">图片库</h1>
          <span className="badge">{images.length} 张 · {ratioHint()}</span>
        </div>
        <div className="img-page-links">
          <Link className="btn small" href="/simulator">舞台模拟器</Link>
          <Link className="btn small ghost" href="/text-editor">文字编辑器</Link>
        </div>
      </div>

      <div className={`img-drop ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void uploadFiles(Array.from(e.dataTransfer.files)); }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <p className="img-drop-title">{uploading ? '正在上传…' : '把图片拖到这里，或点击右侧按钮选择'}</p>
          <p className="hint" style={{ marginTop: 4 }}>
            PNG / JPEG / WebP / GIF · 单张 ≤ {Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB · 宽高需符合 {ratioHint()}（允许 1% 误差）
          </p>
        </div>
        <input ref={fileRef} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif"
          aria-label="选择图片文件" className="hidden-input"
          onChange={(e) => { void uploadFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
        <button className="btn small" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? '上传中…' : '＋ 新增图片'}
        </button>
      </div>

      {notice && <div className="badge ok img-notice">{notice}</div>}
      {error && <div className="img-error">{error}</div>}

      <div className="img-toolbar">
        <div className="img-cats">
          <button className={`btn small ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>全部</button>
          {SUPPORTED_RATIOS.map((key) => (
            <button key={key} className={`btn small ${filter === key ? 'active' : ''}`} onClick={() => setFilter(key)}>{key}</button>
          ))}
        </div>
        <input aria-label="搜索图片名称" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索名称…" className="img-search" />
      </div>

      {loading ? (
        <div className="img-empty">读取中…</div>
      ) : filtered.length === 0 ? (
        <div className="img-empty">{images.length === 0 ? '还没有图片。先上传一张封面、卡背或分镜背景吧。' : '没有符合筛选条件的图片。'}</div>
      ) : (
        <div className="img-grid">
          {filtered.map((item) => (
            <article key={item.id} className="img-card" data-image-id={item.id}>
              <div className="img-thumb checkerboard">
                <button aria-label={`查看大图 ${item.name}`} onClick={() => setPreview(item)} className="img-thumb-button">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.url} alt={item.name} className="img-thumb-image" />
                  <span className="img-zoom-hint">点击看大图</span>
                </button>
                <span className="img-ratio-tag">{RATIO_SPECS[item.ratio].label}</span>
              </div>
              <div className="img-card-body">
                <p className="img-name" title={item.name}>{item.name}</p>
                <p className="hint" style={{ margin: '4px 0 0' }}>
                  {item.width}×{item.height} · {formatBytes(item.bytes)} · {new Date(item.createdAt).toLocaleDateString('zh-CN')}
                </p>
                <div className="img-actions">
                  <button className="btn small ghost" onClick={() => {
                    void copyText(`${window.location.origin}${item.url}`).then((ok) => flash(ok ? '链接已复制' : '复制失败，请手动复制'));
                  }}>复制链接</button>
                  {confirmId === item.id ? <>
                    <button className="btn small danger" onClick={() => void remove(item)}>确认删除</button>
                    <button className="btn small ghost" onClick={() => setConfirmId(null)}>取消</button>
                  </> : (
                    <button className="btn small ghost" onClick={() => setConfirmId(item.id)}>删除</button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {preview && (
        <div role="dialog" aria-modal="true" aria-label={`大图：${preview.name}`} className="img-overlay" onClick={() => setPreview(null)}>
          <button className="btn small" style={{ position: 'absolute', right: 20, top: 20 }} onClick={(e) => { e.stopPropagation(); setPreview(null); }}>关闭</button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.url} alt={preview.name} className="img-preview" onClick={(e) => e.stopPropagation()} />
          <p className="hint">{preview.name} · {preview.width}×{preview.height} · {RATIO_SPECS[preview.ratio].label}</p>
        </div>
      )}
    </main>
  );
}
