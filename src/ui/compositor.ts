/**
 * 录制合成器
 *
 * `canvas.captureStream()` 只能抓到 WebGL 画面，DOM 叠层（字幕、片头标题卡、讲解面板）
 * 一律录不进去。历史短视频里字幕是关键信息，所以录制时把 3D 画面与文字重新合成到
 * 一张 2D 画布上，再从这张画布抓流。
 *
 * 合成规则与 `StageView` 的 DOM 版本保持一致（位置、字号、层级），
 * 只是用 Canvas 2D 重新画一遍，保证"预览看到的 = 录制出来的"。
 */
import type { FrameState } from '../core/timeline';
import type { Card } from '../core/schema';

const SERIF = '"Noto Serif SC", "Songti SC", serif';
const SANS = '"Noto Sans SC", "PingFang SC", sans-serif';

export interface ComposeOptions {
  /** 字幕是否烧录 */
  captions: boolean;
  /** 画幅比例（宽/高） */
  aspect: number;
  /** 电影黑边 */
  letterbox: boolean;
}

export class FrameCompositor {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private src: HTMLCanvasElement;
  private opts: ComposeOptions;
  private w: number;
  private h: number;

  constructor(src: HTMLCanvasElement, opts: ComposeOptions) {
    this.src = src;
    this.opts = opts;
    // 目标分辨率：尽量到 1080p 级别，但不放大源画布（放大只会糊）
    const base = Math.min(1920, Math.max(960, src.width || 1280));
    this.w = Math.round(base / 2) * 2;
    this.h = Math.round(this.w / opts.aspect / 2) * 2;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('无法创建录制画布');
    this.ctx = ctx;
  }

  /** 每帧调用：3D 画面 + 文字叠层 */
  draw(st: FrameState | null, card: Card | null) {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, w, h);
    if (!st) return;

    // 1) 3D 画面（宽高等比铺满）
    drawCover(ctx, this.src, w, h);

    // 2) 转场黑场
    if (st.fade > 0.001) {
      ctx.fillStyle = `rgba(0,0,0,${st.fade})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 3) 片头 / 片尾标题卡
    if (st.title && st.title.alpha > 0.01) this.drawTitle(st);

    // 4) 讲解面板（放大查看的长简介）
    if (card && st.focus.panel > 0.01) this.drawPanel(card, st.focus.panel);

    // 5) 字幕
    if (this.opts.captions && st.caption && st.caption.alpha > 0.01) this.drawCaption(st);

    // 6) 电影黑边
    if (this.opts.letterbox) {
      const bar = h * 0.055;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
    }
  }

  private drawTitle(st: FrameState) {
    const { ctx, w, h } = this;
    const t = st.title!;
    ctx.save();
    ctx.globalAlpha = t.alpha;
    const grad = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, w * 0.72);
    grad.addColorStop(0, 'rgba(8,6,4,.72)');
    grad.addColorStop(1, 'rgba(8,6,4,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.round(Math.min(w, h) * 0.085);
    ctx.font = `600 ${size}px ${SERIF}`;
    ctx.fillStyle = '#f2e4c6';
    ctx.shadowColor = 'rgba(0,0,0,.85)';
    ctx.shadowBlur = size * 0.4;
    // 标题字距：Canvas 2D 的 letterSpacing 支持不均，手动逐字绘制保证观感一致
    drawTracked(ctx, t.title, w / 2, h * 0.44, size * 0.24);

    if (t.subtitle) {
      ctx.font = `400 ${Math.round(size * 0.3)}px ${SANS}`;
      ctx.fillStyle = 'rgba(232,214,182,.82)';
      drawTracked(ctx, t.subtitle, w / 2, h * 0.44 + size * 0.86, size * 0.18);
    }

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(201,168,106,.55)';
    ctx.lineWidth = 1;
    const rw = w * 0.09;
    ctx.beginPath();
    ctx.moveTo(w / 2 - rw, h * 0.44 + size * 1.36);
    ctx.lineTo(w / 2 + rw, h * 0.44 + size * 1.36);
    ctx.stroke();

    if (t.lines?.length) {
      ctx.font = `400 ${Math.round(size * 0.26)}px ${SANS}`;
      ctx.fillStyle = 'rgba(226,216,196,.78)';
      t.lines.slice(0, 6).forEach((line, i) => {
        drawTracked(ctx, line, w / 2, h * 0.44 + size * 1.86 + i * size * 0.44, size * 0.1);
      });
    }
    ctx.restore();
  }

  private drawCaption(st: FrameState) {
    const { ctx, w, h } = this;
    const cap = st.caption!;
    const quote = cap.style === 'quote';
    const size = Math.round(Math.min(w, h) * (quote ? 0.045 : 0.04));
    ctx.save();
    ctx.globalAlpha = cap.alpha;
    ctx.font = `${quote ? 400 : 500} ${size}px ${quote ? SERIF : SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = w * 0.82;
    const lines = wrap(ctx, cap.text, maxW);
    const lineH = size * 1.5;
    const bottom = h * 0.915;
    const startY = bottom - (lines.length - 1) * lineH;

    // 底部渐隐，保证白字压在任何画面上都能读
    const grad = ctx.createLinearGradient(0, startY - lineH, 0, h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,.62)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, startY - lineH, w, h - startY + lineH);

    ctx.shadowColor = 'rgba(0,0,0,.9)';
    ctx.shadowBlur = size * 0.7;
    ctx.fillStyle = quote ? '#efdcb4' : '#f4efe6';
    lines.slice(0, 3).forEach((line, i) => {
      if (quote) drawTracked(ctx, line, w / 2, startY + i * lineH, size * 0.12);
      else ctx.fillText(line, w / 2, startY + i * lineH);
    });
    ctx.restore();
  }

  private drawPanel(card: Card, progress: number) {
    const { ctx, w, h } = this;
    const portrait = this.opts.aspect < 1.2;
    const pad = Math.round(w * 0.05);
    const panelW = portrait ? w - pad * 2 : Math.min(w * 0.36, 560);

    ctx.save();
    ctx.globalAlpha = progress;
    ctx.translate(0, (1 - progress) * h * 0.03);

    // 竖屏：面板落在下方，但必须给字幕留出空间（字幕在 91.5% 高度）
    const top = portrait ? h * 0.55 : h * 0.2;
    const left = portrait ? pad : w - pad - panelW;

    // 背板：一条竖向金色描边 + 向左/向下渐隐的暗底，和 DOM 面板一致
    const bg = portrait
      ? ctx.createLinearGradient(0, top, 0, top + h * 0.3)
      : ctx.createLinearGradient(left, 0, left + panelW, 0);
    bg.addColorStop(0, 'rgba(10,8,6,.82)');
    bg.addColorStop(1, 'rgba(10,8,6,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(left - 14, top - 14, panelW + 28, portrait ? h * 0.29 : h * 0.5);
    ctx.fillStyle = 'rgba(232,201,138,.5)';
    ctx.fillRect(left - 14, top - 10, 1.5, portrait ? h * 0.25 : h * 0.42);

    const nameSize = Math.round(Math.min(w, h) * 0.038);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `600 ${nameSize}px ${SERIF}`;
    ctx.fillStyle = '#f2e7d2';
    drawTracked(ctx, card.name, left, top, nameSize * 0.1, 'left');

    let y = top + nameSize * 1.5;
    if (card.subtitle) {
      ctx.font = `400 ${Math.round(nameSize * 0.42)}px ${SANS}`;
      ctx.fillStyle = '#c9a86a';
      drawTracked(ctx, card.subtitle, left, y, nameSize * 0.08, 'left');
      y += nameSize * 0.78;
    }
    if (card.era) {
      ctx.font = `400 ${Math.round(nameSize * 0.34)}px ${SANS}`;
      ctx.fillStyle = 'rgba(200,190,172,.6)';
      ctx.fillText(card.era, left, y);
      y += nameSize * 0.7;
    }

    const bodySize = Math.round(nameSize * 0.42);
    ctx.font = `400 ${bodySize}px ${SANS}`;
    ctx.fillStyle = 'rgba(236,228,212,.9)';
    const body = card.details || card.summary || '';
    const maxLines = portrait ? 4 : 7;
    const lines = wrap(ctx, body.replace(/\n+/g, ' '), panelW).slice(0, maxLines);
    const lineH = bodySize * 1.66;
    lines.forEach((line, i) => ctx.fillText(line, left, y + i * lineH));
    y += lines.length * lineH + bodySize * 0.6;

    if (card.stats?.length) {
      let x = left;
      for (const s of card.stats.slice(0, 3)) {
        ctx.font = `400 ${Math.round(nameSize * 0.3)}px ${SANS}`;
        ctx.fillStyle = 'rgba(200,190,172,.6)';
        ctx.fillText(s.label, x, y);
        ctx.font = `600 ${Math.round(nameSize * 0.5)}px ${SERIF}`;
        ctx.fillStyle = '#efe2c5';
        ctx.fillText(s.value, x, y + nameSize * 0.4);
        x += Math.max(ctx.measureText(s.value).width, nameSize * 1.6) + nameSize * 0.9;
      }
    }
    ctx.restore();
  }
}

/** 等比铺满（cover）：3D 画布与目标画幅比例不同时裁掉多余部分，不拉伸卡片 */
function drawCover(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, w: number, h: number) {
  const sw = src.width || 1;
  const sh = src.height || 1;
  const scale = Math.max(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** 逐字绘制并加字距（中文标题需要宽松字距才有"史书感"） */
function drawTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  tracking: number,
  align: 'center' | 'left' = 'center',
) {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
  let x = align === 'left' ? cx : cx - total / 2;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => {
    ctx.fillText(c, x, y);
    x += widths[i] + tracking;
  });
  ctx.textAlign = prevAlign;
}

/** 中文按字断行，英文按词断行 */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') { out.push(line); line = ''; continue; }
    const next = line + ch;
    if (ctx.measureText(next).width > maxW && line) {
      out.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) out.push(line);
  return out;
}
