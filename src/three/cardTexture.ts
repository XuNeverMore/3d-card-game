/**
 * 程序化卡面绘制：不依赖任何外部图片素材，全部用 Canvas 2D 画出"炉石式"卡牌。
 * 同一张卡在不同尺寸（卡面 / 放大讲解）复用同一张 1024×1440 贴图，保证观感一致。
 */
import type { Card, CardKind, PaletteId, Theme } from '../core/schema';

export const TEX_W = 1024;
export const TEX_H = 1440;

const KIND_GLYPH: Record<CardKind, string> = {
  person: '侠', event: '变', place: '境', faction: '旗', artifact: '器', concept: '势',
};

const KIND_COLOR: Record<CardKind, [string, string]> = {
  person: ['#8a5a3b', '#3b2417'],
  event: ['#a3442f', '#3a1812'],
  place: ['#4a6b57', '#16241d'],
  faction: ['#3f5068', '#141d28'],
  artifact: ['#8d7a44', '#2c2415'],
  concept: ['#6b5a7a', '#221b2a'],
};

const PALETTE_TINT: Record<PaletteId, [string, string]> = {
  ink: ['#2b2b30', '#101014'],
  ember: ['#5a2a1c', '#1c0d09'],
  jade: ['#1f3f36', '#0a1714'],
  gold: ['#4a3a1c', '#181207'],
  slate: ['#2a3340', '#0d1116'],
  violet: ['#332a44', '#120e1a'],
};

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CardArtOptions {
  theme?: Theme;
  palette?: PaletteId;
  /** 卡牌是否是"背面" */
  back?: boolean;
}

const cache = new Map<string, HTMLCanvasElement>();

export function getCardCanvas(card: Card, opts: CardArtOptions = {}): HTMLCanvasElement {
  const key = `${card.id}|${card.name}|${card.kind}|${card.subtitle ?? ''}|${card.summary ?? ''}|${card.color ?? ''}|${card.stats?.map((s) => s.label + s.value).join(',') ?? ''}|${opts.palette ?? ''}|${card.portrait ?? ''}|${card.era ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d')!;
  drawCard(ctx, card, opts);
  cache.set(key, canvas);
  if (cache.size > 80) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  return canvas;
}

export function getBackCanvas(palette: PaletteId = 'ink'): HTMLCanvasElement {
  const key = `__back_${palette}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  drawBack(canvas.getContext('2d')!, palette);
  cache.set(key, canvas);
  return canvas;
}

/* --------------------------------- 绘制 --------------------------------- */

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawCard(ctx: CanvasRenderingContext2D, card: Card, opts: CardArtOptions) {
  const W = TEX_W;
  const H = TEX_H;
  const rand = mulberry(hash(card.id + card.name));
  const palette = opts.palette ?? 'ink';
  const [kindA, kindB] = card.color ? [card.color, shade(card.color, -0.62)] : KIND_COLOR[card.kind];
  const [palA, palB] = PALETTE_TINT[palette];

  ctx.clearRect(0, 0, W, H);

  // ---- 1. 外框（深色石质 + 金边）
  const pad = 26;
  roundRect(ctx, 0, 0, W, H, 46);
  const frameGrad = ctx.createLinearGradient(0, 0, W, H);
  frameGrad.addColorStop(0, '#3c3226');
  frameGrad.addColorStop(0.35, '#211c15');
  frameGrad.addColorStop(0.62, '#463a2b');
  frameGrad.addColorStop(1, '#171310');
  ctx.fillStyle = frameGrad;
  ctx.fill();

  // 金属噪点
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 46);
  ctx.clip();
  for (let i = 0; i < 2200; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = `rgba(${200 + rand() * 55},${180 + rand() * 50},${140 + rand() * 40},${rand() * 0.05})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.restore();

  // 金边
  roundRect(ctx, pad * 0.55, pad * 0.55, W - pad * 1.1, H - pad * 1.1, 38);
  ctx.strokeStyle = 'rgba(201,168,106,.62)';
  ctx.lineWidth = 5;
  ctx.stroke();
  roundRect(ctx, pad * 1.2, pad * 1.2, W - pad * 2.4, H - pad * 2.4, 30);
  ctx.strokeStyle = 'rgba(201,168,106,.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // ---- 2. 内页纸张
  const innerX = pad * 1.7;
  const innerY = pad * 1.7;
  const innerW = W - pad * 3.4;
  const innerH = H - pad * 3.4;
  roundRect(ctx, innerX, innerY, innerW, innerH, 22);
  const paper = ctx.createLinearGradient(innerX, innerY, innerX, innerY + innerH);
  paper.addColorStop(0, '#efe6d2');
  paper.addColorStop(0.42, '#e3d7bd');
  paper.addColorStop(1, '#cdbfa2');
  ctx.fillStyle = paper;
  ctx.fill();

  // 纸纹
  ctx.save();
  roundRect(ctx, innerX, innerY, innerW, innerH, 22);
  ctx.clip();
  for (let i = 0; i < 900; i++) {
    const x = innerX + rand() * innerW;
    const y = innerY + rand() * innerH;
    ctx.fillStyle = `rgba(90,70,40,${rand() * 0.05})`;
    ctx.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
  }
  ctx.restore();

  // ---- 3. 顶部名牌
  const nameH = 148;
  const nameY = innerY + 18;
  roundRect(ctx, innerX + 16, nameY, innerW - 32, nameH, 14);
  const nameGrad = ctx.createLinearGradient(innerX, nameY, innerX + innerW, nameY + nameH);
  nameGrad.addColorStop(0, shade(kindA, -0.18));
  nameGrad.addColorStop(0.5, kindA);
  nameGrad.addColorStop(1, shade(kindA, -0.3));
  ctx.fillStyle = nameGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(201,168,106,.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 名字
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f6eeda';
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 12;
  let nameSize = 84;
  ctx.font = `700 ${nameSize}px "Noto Serif SC", "Songti SC", serif`;
  while (ctx.measureText(card.name).width > innerW - 150 && nameSize > 40) {
    nameSize -= 4;
    ctx.font = `700 ${nameSize}px "Noto Serif SC", "Songti SC", serif`;
  }
  ctx.fillText(card.name, W / 2, nameY + nameH * 0.52);
  ctx.shadowBlur = 0;

  // 副标题（名牌下方细分隔）
  if (card.subtitle) {
    ctx.font = '400 26px "Noto Sans SC", sans-serif';
    ctx.fillStyle = 'rgba(246,238,218,.72)';
    ctx.fillText(card.subtitle.slice(0, 22), W / 2, nameY + nameH * 0.84);
  }

  // 类型角标（左上）
  ctx.beginPath();
  ctx.arc(innerX + 8, nameY + 8, 52, 0, Math.PI * 2);
  const gemGrad = ctx.createRadialGradient(innerX + 2, nameY, 6, innerX + 8, nameY + 8, 56);
  gemGrad.addColorStop(0, '#f3e6c8');
  gemGrad.addColorStop(0.6, shade(kindA, 0.25));
  gemGrad.addColorStop(1, shade(kindA, -0.45));
  ctx.fillStyle = gemGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(201,168,106,.9)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#2b2114';
  ctx.font = '700 40px "Noto Serif SC", serif';
  ctx.fillText(KIND_GLYPH[card.kind], innerX + 8, nameY + 12);

  // ---- 4. 立绘区
  const artX = innerX + 18;
  const artY = nameY + nameH + 20;
  const artW = innerW - 36;
  const artH = Math.round(innerH * 0.445);
  roundRect(ctx, artX, artY, artW, artH, 12);
  ctx.save();
  ctx.clip();

  const hasPortrait = Boolean(card.portrait);
  // 底色
  const bg = ctx.createLinearGradient(artX, artY, artX + artW * 0.6, artY + artH);
  bg.addColorStop(0, palA);
  bg.addColorStop(0.55, kindB);
  bg.addColorStop(1, palB);
  ctx.fillStyle = bg;
  ctx.fillRect(artX, artY, artW, artH);

  drawInkWash(ctx, artX, artY, artW, artH, kindA, rand);
  drawEmblem(ctx, card, artX, artY, artW, artH, kindA, rand);

  if (hasPortrait) {
    const img = portraitCache.get(card.portrait!);
    if (img?.complete && img.naturalWidth) {
      const scale = Math.max(artW / img.naturalWidth, artH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(img, artX + (artW - dw) / 2, artY + (artH - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
    } else {
      loadPortrait(card.portrait!);
    }
  }

  // 立绘暗角
  const vig = ctx.createRadialGradient(artX + artW / 2, artY + artH * 0.45, artH * 0.12, artX + artW / 2, artY + artH * 0.5, artH * 0.82);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.7, 'rgba(0,0,0,.28)');
  vig.addColorStop(1, 'rgba(0,0,0,.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(artX, artY, artW, artH);
  ctx.restore();

  // 立绘边框
  roundRect(ctx, artX, artY, artW, artH, 12);
  ctx.strokeStyle = 'rgba(60,44,26,.75)';
  ctx.lineWidth = 3;
  ctx.stroke();
  roundRect(ctx, artX + 7, artY + 7, artW - 14, artH - 14, 9);
  ctx.strokeStyle = 'rgba(232,201,138,.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 年代印章（立绘右上角）
  if (card.era) {
    const sealW = 168;
    const sealH = 46;
    const sx = artX + artW - sealW - 16;
    const sy = artY + 16;
    roundRect(ctx, sx, sy, sealW, sealH, 6);
    ctx.fillStyle = 'rgba(24,18,12,.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,201,138,.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,226,196,.9)';
    ctx.font = '400 22px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    const era = card.era.length > 13 ? card.era.slice(0, 13) : card.era;
    ctx.fillText(era, sx + sealW / 2, sy + sealH / 2 + 1);
  }

  // ---- 5. 描述文字区
  const descX = innerX + 26;
  const descY = artY + artH + 26;
  const descW = innerW - 52;

  // 分隔饰线
  ctx.strokeStyle = 'rgba(120,96,60,.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(descX + 40, descY - 8);
  ctx.lineTo(descX + descW - 40, descY - 8);
  ctx.stroke();
  ctx.fillStyle = 'rgba(120,96,60,.55)';
  ctx.beginPath();
  ctx.moveTo(W / 2, descY - 15);
  ctx.lineTo(W / 2 + 9, descY - 8);
  ctx.lineTo(W / 2, descY - 1);
  ctx.lineTo(W / 2 - 9, descY - 8);
  ctx.closePath();
  ctx.fill();

  // 卡面一句话
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (card.summary) {
    ctx.fillStyle = '#33291c';
    const size = card.summary.length > 26 ? 27 : 30;
    ctx.font = `400 ${size}px "Noto Serif SC", serif`;
    wrapText(ctx, card.summary, W / 2, descY + 30, descW - 24, size * 1.6, 2);
  }

  // 详细简介节选（与「放大查看」同一段文字，这里截断）
  const statYPre = innerY + innerH - 76;
  const rawDetails = (card.details || card.caption || '').replace(/\s+/g, ' ').trim();
  if (rawDetails) {
    const divY = descY + 66;
    ctx.strokeStyle = 'rgba(120,96,60,.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(descX + 40, divY);
    ctx.lineTo(descX + 96, divY);
    ctx.lineTo(descX + 104, divY + 4);
    ctx.lineTo(descX + 112, divY);
    ctx.lineTo(descX + 168, divY);
    ctx.stroke();

    const dsize = 21;
    const lineH = dsize * 1.8;
    const topY = divY + 30;
    const bottomY = statYPre - (card.tags?.length ? 62 : 20);
    const maxLines = Math.max(2, Math.min(8, Math.floor((bottomY - topY) / lineH) + 1));
    const charsPerLine = Math.floor((descW - 40) / (dsize * 1.02));
    const budget = maxLines * charsPerLine;
    let excerpt = rawDetails.slice(0, budget);
    if (rawDetails.length > budget) {
      excerpt = excerpt.slice(0, Math.max(0, budget - 2)).replace(/[，、；：]$/, '') + '……';
    }
    ctx.fillStyle = 'rgba(74,58,38,.74)';
    ctx.font = `400 ${dsize}px "Noto Serif SC", serif`;
    ctx.textAlign = 'left';
    wrapTextLeft(ctx, excerpt, descX + 16, descW - 32, lineH, maxLines, topY);
    ctx.textAlign = 'center';
  }

  // 标签
  if (card.tags?.length) {
    ctx.textAlign = 'left';
    let tx = descX + 6;
    const ty = statYPre - 44;
    ctx.font = '400 20px "Noto Sans SC", sans-serif';
    for (const tag of card.tags.slice(0, 4)) {
      const tw = ctx.measureText(tag).width + 22;
      if (tx + tw > descX + descW) break;
      roundRect(ctx, tx, ty, tw, 32, 16);
      ctx.fillStyle = 'rgba(90,70,44,.1)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,96,60,.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(70,54,34,.85)';
      ctx.fillText(tag, tx + 11, ty + 17);
      tx += tw + 9;
    }
  }

  // ---- 6. 底部数值
  const statY = innerY + innerH - 76;
  if (card.stats?.length) {
    const stats = card.stats.slice(0, 3);
    const gap = 12;
    const totalW = innerW - 56;
    const sw = (totalW - gap * (stats.length - 1)) / stats.length;
    stats.forEach((s, i) => {
      const x = descX + i * (sw + gap);
      roundRect(ctx, x, statY, sw, 62, 8);
      ctx.fillStyle = 'rgba(38,30,20,.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(201,168,106,.4)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(201,168,106,.85)';
      ctx.font = '400 18px "Noto Sans SC", sans-serif';
      ctx.fillText(s.label, x + sw / 2, statY + 20);
      ctx.fillStyle = '#f2e8d4';
      ctx.font = '700 28px "Noto Serif SC", serif';
      ctx.fillText(s.value, x + sw / 2, statY + 45);
    });
  } else {
    // 无数值时放一句铭文
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(90,70,44,.7)';
    ctx.font = '400 21px "Noto Serif SC", serif';
    ctx.fillText(card.caption || '— 史 · 卡 —', W / 2, statY + 26);
  }

  // ---- 7. 高光
  const gloss = ctx.createLinearGradient(0, 0, W * 0.7, H * 0.5);
  gloss.addColorStop(0, 'rgba(255,255,255,.1)');
  gloss.addColorStop(0.35, 'rgba(255,255,255,0)');
  ctx.save();
  roundRect(ctx, innerX, innerY, innerW, innerH, 22);
  ctx.clip();
  ctx.fillStyle = gloss;
  ctx.fillRect(innerX, innerY, innerW, innerH);
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, maxW: number, lineH: number, maxLines: number) {
  const chars = [...text];
  const lines: string[] = [];
  let line = '';
  for (const ch of chars) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else line += ch;
  }
  if (line && lines.length < maxLines) lines.push(line);
  const startY = y - ((lines.length - 1) * lineH) / 2;
  lines.forEach((l, i) => ctx.fillText(l, cx, startY + i * lineH));
  if (lines.length === maxLines && chars.join('').length > lines.join('').length) {
    // 省略号
  }
}

function wrapTextLeft(ctx: CanvasRenderingContext2D, text: string, x: number, maxW: number, lineH: number, maxLines: number, y: number) {
  const chars = [...text];
  const lines: string[] = [];
  let line = '';
  for (const ch of chars) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else line += ch;
  }
  if (line && lines.length < maxLines) lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineH));
  return lines.length;
}

function drawInkWash(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, rand: () => number) {
  // 远山 / 云气
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let layer = 0; layer < 3; layer++) {
    const baseY = y + h * (0.6 + layer * 0.13);
    const amp = h * (0.13 - layer * 0.02);
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    let px = x;
    while (px < x + w) {
      const step = 40 + rand() * 60;
      const peak = baseY - Math.abs(Math.sin((px - x) * 0.008 + layer)) * amp * (0.6 + rand() * 0.8);
      ctx.lineTo(px + step / 2, peak);
      ctx.lineTo(px + step, baseY + rand() * 8);
      px += step;
    }
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = shade(color, -0.55 - layer * 0.08);
    ctx.globalAlpha = 0.34 + layer * 0.1;
    ctx.fill();
  }
  // 云雾
  for (let i = 0; i < 7; i++) {
    const cx = x + rand() * w;
    const cy = y + h * (0.25 + rand() * 0.55);
    const r = h * (0.1 + rand() * 0.3);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(235,228,210,.16)');
    g.addColorStop(1, 'rgba(235,228,210,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();
}

function drawEmblem(
  ctx: CanvasRenderingContext2D, card: Card,
  x: number, y: number, w: number, h: number,
  color: string, rand: () => number,
) {
  if (card.portrait) return;
  const cx = x + w / 2;
  const cy = y + h * 0.48;
  const r = Math.min(w, h) * 0.29;

  // 大字符
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, 'rgba(248,238,216,.9)');
  grad.addColorStop(0.55, 'rgba(232,213,175,.55)');
  grad.addColorStop(1, 'rgba(210,180,130,.2)');
  ctx.fillStyle = grad;
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 26;
  ctx.font = `700 ${Math.round(r * 1.5)}px "Noto Serif SC", "Songti SC", serif`;
  ctx.fillText(card.name.slice(0, 1), cx, cy + r * 0.05);
  ctx.restore();

  // 环形纹样
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(232,201,138,.28)';
  ctx.lineWidth = 1.6;
  for (let ring = 0; ring < 2; ring++) {
    const rr = r * (1.08 + ring * 0.26);
    ctx.beginPath();
    const petals = 24 + ring * 12;
    for (let i = 0; i <= petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const rad = rr * (0.94 + Math.sin(a * 6 + ring) * 0.06);
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  // 射线
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = 'rgba(240,225,190,.8)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rand() * 0.06;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 1.42, Math.sin(a) * r * 1.42);
    ctx.lineTo(Math.cos(a) * r * (1.7 + rand() * 0.9), Math.sin(a) * r * (1.7 + rand() * 0.9));
    ctx.stroke();
  }
  ctx.restore();

  // 底部墨色渐隐
  const fade = ctx.createLinearGradient(0, y + h * 0.6, 0, y + h);
  fade.addColorStop(0, 'rgba(10,8,6,0)');
  fade.addColorStop(1, 'rgba(10,8,6,.5)');
  ctx.fillStyle = fade;
  ctx.fillRect(x, y + h * 0.6, w, h * 0.4);
  void color;
}

function drawBack(ctx: CanvasRenderingContext2D, palette: PaletteId) {
  const W = TEX_W;
  const H = TEX_H;
  const [pa, pb] = PALETTE_TINT[palette];
  const rand = mulberry(hash(palette));

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, pa);
  g.addColorStop(0.5, pb);
  g.addColorStop(1, '#08060a');
  roundRect(ctx, 0, 0, W, H, 46);
  ctx.fillStyle = g;
  ctx.fill();

  // 纹样
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.strokeStyle = 'rgba(201,168,106,.24)';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    const r = 120 + i * 78;
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const rad = r * (0.97 + Math.sin(a * 8 + i) * 0.03);
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad * 1.28;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineWidth = i % 2 ? 1 : 2;
    ctx.stroke();
  }
  ctx.restore();

  // 中央印章
  ctx.translate(W / 2, H / 2);
  roundRect(ctx, -110, -110, 220, 220, 26);
  ctx.strokeStyle = 'rgba(201,168,106,.6)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = 'rgba(201,168,106,.82)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 96px "Noto Serif SC", serif';
  ctx.fillText('史', 0, 6);

  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rand() * 0.03})`;
    ctx.fillRect(rand() * W, rand() * H, 2, 2);
  }
}

/* ------------------------------- 颜色工具 ------------------------------- */

export function shade(hex: string, amount: number): string {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return hex;
  let r = (num >> 16) & 255;
  let g = (num >> 8) & 255;
  let b = num & 255;
  if (amount >= 0) {
    r = r + (255 - r) * amount;
    g = g + (255 - g) * amount;
    b = b + (255 - b) * amount;
  } else {
    r = r * (1 + amount);
    g = g * (1 + amount);
    b = b * (1 + amount);
  }
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}

/* ------------------------------ 立绘异步加载 ------------------------------ */

const portraitCache = new Map<string, HTMLImageElement>();
const portraitSubs = new Set<() => void>();

export function loadPortrait(url: string) {
  if (portraitCache.has(url)) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    portraitCache.set(url, img);
    portraitSubs.forEach((fn) => fn());
  };
  img.onerror = () => {
    portraitCache.set(url, img);
  };
  img.src = url;
  portraitCache.set(url, img);
}

export function subscribePortraits(fn: () => void) {
  portraitSubs.add(fn);
  return () => { portraitSubs.delete(fn); };
}
