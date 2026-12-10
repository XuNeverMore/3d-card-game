import { useEffect, useRef, useState } from 'react';
import type { Card } from '../core/schema';
import {
  getBackCanvas, getCardCanvas, loadPortrait, loadStyle,
  subscribePortraits, subscribeStyles, loadDeckStyles, resolveStyleId, resolveCardArt, subscribeDeckStyles,
  loadBackStyles, subscribeBackStyles,
} from '../three/cardTexture';
import { cardSize } from '../core/cardMetrics';
import { toast } from './toast';

const PREVIEW_W = 300;
const PREVIEW_H = cardSize(PREVIEW_W).h;

export type CardMediaPatch = Pick<Card, 'portrait' | 'video'>;

/**
 * 牌库卡片预览：正反面都走与项目内 3D 卡面相同的 canvas 渲染（getCardCanvas / getBackCanvas），
 * 保证牌库看到的卡与项目里看到的是同一张脸（正面框 + 装饰物 + 卡背样式）。
 * 立绘/样式是异步加载的，加载完成后订阅重画。
 */
export function CardFace({ card, onInspect }: { card: Card; onInspect?: (back: boolean) => void }) {
  const [back, setBack] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  // 卡背按势力取，标签跟着势力走：无势力才是「通用卡背」。
  const faction = resolveCardArt(card).faction ?? null;

  useEffect(() => {
    const draw = () => {
      const ctx = canvas.current?.getContext('2d');
      if (!ctx) return;
      const source = resolveCardArt(card);
      // 按预览画布的真实像素尺寸渲染卡面：缩略图不再经历「1024 → 300」的二次采样，
      // 边框金线与姓名印章在窄卡片上也不会糊。
      const width = canvas.current!.width;
      const src = back
        ? getBackCanvas('ink', source.faction ?? null, width)
        : getCardCanvas(source, { width });
      ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
      ctx.drawImage(src, 0, 0, PREVIEW_W, PREVIEW_H);
    };
    draw();
    const source = resolveCardArt(card);
    if (source.portrait) loadPortrait(source.portrait);
    const loadCardStyle = () => {
      const id = resolveStyleId(resolveCardArt(card));
      if (id) void loadStyle(id);
    };
    loadCardStyle();
    void loadDeckStyles();
    void loadBackStyles();
    const offPortrait = subscribePortraits(draw);
    const offStyle = subscribeStyles(draw);
    const offBack = subscribeBackStyles(draw);
    const offDeck = subscribeDeckStyles(() => {
      const rc = resolveCardArt(card);
      if (rc.portrait) loadPortrait(rc.portrait);
      loadCardStyle();
      draw();
    });
    return () => { offPortrait(); offStyle(); offDeck(); offBack(); };
  }, [card, back]);

  return (
    <div className="card-face-preview">
      <div className="card-face-surface">
        {onInspect && <button className="inspect-card-hit" aria-label={`立体查看：${card.name}`} title="立体查看" onClick={() => onInspect(back)} />}
        <canvas ref={canvas} width={PREVIEW_W} height={PREVIEW_H} aria-label={back ? `${faction ?? '通用'}卡背` : card.name} />
      </div>
      <button type="button" className="btn small" onClick={() => setBack(!back)}>{back ? '看正面' : '看背面'}</button>
    </div>
  );
}

export function CardMediaField({ card, onChange, onUploading }: {
  card: Card;
  onChange: (patch: CardMediaPatch) => void;
  onUploading?: (uploading: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      toast('文件大小不能超过 50 MB', 'error');
      return;
    }
    setUploading(true);
    onUploading?.(true);
    try {
      const response = await fetch('/api/card-media', {
        method: 'POST', headers: { 'Content-Type': file.type }, body: file,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      onChange(file.type.startsWith('video/')
        ? { video: result.url, portrait: undefined }
        : { portrait: result.url, video: undefined });
    } catch (error) {
      toast(`上传失败：${(error as Error).message}`, 'error');
    } finally {
      setUploading(false);
      onUploading?.(false);
    }
  };

  const uploadedImage = card.portrait?.startsWith('/api/card-media/') || card.portrait?.startsWith('data:');
  return (
    <div className="card-media-field">
      <CardFace card={card} />
      <div className="card-media-controls">
        {!card.video && !uploadedImage && <input
          aria-label="图片地址"
          placeholder="图片 URL"
          value={card.portrait ?? ''}
          maxLength={2048}
          disabled={uploading}
          onChange={(event) => onChange({ portrait: event.target.value || undefined, video: undefined })}
        />}
        <div className="card-media-actions">
          <button type="button" className="btn small" disabled={uploading} onClick={() => fileInput.current?.click()}>
            {uploading ? '上传中…' : '上传图片或视频'}
          </button>
          {(card.portrait || card.video) && <button type="button" className="btn small" disabled={uploading}
            onClick={() => onChange({ portrait: undefined, video: undefined })}>清除</button>}
        </div>
        <input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }} />
        <div className="hint">图片或视频铺满卡牌正面。视频在舞台上静音播放。</div>
      </div>
    </div>
  );
}
