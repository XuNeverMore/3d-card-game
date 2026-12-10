'use client';

/** 从图片库选图：供模拟器舞台背景与图片图层共用 */

import { useEffect, useState } from 'react';
import { RATIO_SPECS, SUPPORTED_RATIOS, type ImageRatio } from '@/lib/images/ratios';

export interface LibraryImage {
  id: string;
  name: string;
  ratio: ImageRatio;
  width: number;
  height: number;
  url: string;
}

interface Props {
  open: boolean;
  title?: string;
  onClose: () => void;
  onPick: (image: LibraryImage) => void;
}

export function ImagePickerDialog({ open, title = '从图片库选择', onClose, onPick }: Props) {
  const [images, setImages] = useState<LibraryImage[]>([]);
  const [filter, setFilter] = useState<ImageRatio | 'all'>('all');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void fetch('/api/images', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ ok: boolean; images?: LibraryImage[]; error?: string }>)
      .then((data) => {
        if (!alive) return;
        if (!data.ok) throw new Error(data.error ?? '读取图片库失败');
        setImages(data.images ?? []);
      })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : String(err)); });
    return () => { alive = false; };
  }, [open]);

  if (!open) return null;
  const shown = filter === 'all' ? images : images.filter((item) => item.ratio === filter);

  return (
    <div className="img-picker-overlay" onClick={onClose}>
      <div className="img-picker" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="img-picker-head">
          <strong>{title}</strong>
          <button className="btn small ghost" onClick={onClose}>关闭</button>
        </header>
        <div className="img-picker-filters">
          <button className={`btn small ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>全部</button>
          {SUPPORTED_RATIOS.map((r) => (
            <button key={r} className={`btn small ${filter === r ? 'active' : ''}`} onClick={() => setFilter(r)}>{r}</button>
          ))}
          <span className="hint" style={{ margin: 0 }}>共 {images.length} 张</span>
        </div>
        {error && <div className="img-error">{error}</div>}
        <div className="img-picker-grid">
          {shown.map((item) => (
            <button key={item.id} className="img-picker-item" title={`${item.name} · ${RATIO_SPECS[item.ratio].label}`}
              onClick={() => { onPick(item); onClose(); }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.url} alt={item.name} />
              <span>{item.name}</span>
            </button>
          ))}
          {shown.length === 0 && <div className="img-empty" style={{ margin: 0 }}>图片库里还没有这个画幅的图片，可先到 /images 上传</div>}
        </div>
      </div>
    </div>
  );
}
