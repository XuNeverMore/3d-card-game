'use client';

/**
 * 卡牌特效：沙化。
 *
 * 风从左侧剥起：卡面自左向右逐块松散，被风扫过的像素化成带原色的沙粒，
 * 顺着阵风一路向右飞出画缘（位移严格递增，只加速、不回卷、不停顿）；
 * 一轮结束整张卡消失，循环播放。
 *
 * 画布尺寸跟随容器（画框不一定是 16:9），卡牌按画框高度取景，右缘始终是真实的画缘，
 * 沙粒才会真正「飘出画面右侧」而不是消失在黑边里。只依赖 card 与卡面绘制函数，
 * 可独立嵌入任意页面；不改动 3D 场景或播放器。
 */
import { useEffect, useRef, useState } from 'react';
import type { Card } from '../core/schema';
import {
  getCardCanvas, loadPortrait, loadStyle, loadDeckStyles,
  resolveCardArt, resolveStyleId,
  subscribePortraits, subscribeStyles, subscribeDeckStyles,
} from '../three/cardTexture';

const CELL = 3; // 侵蚀以 3px 小块剥落，越小越像颗粒而非缺口
const CELL_PAD = 3; // 小块互相重叠，抖动后也不留未被擦掉的细缝
const SWEEP_SPAN = 0.5; // 侵蚀横扫占整轮时长的比例
const SOFT_SEC = 0.12; // 单块从松动到完全剥落的时长，决定前缘的柔度
const SAND: readonly [number, number, number] = [201, 172, 118];
// 阵风：对瞬时速度做正弦调制（振幅 0.3、周期约 2.4s）。位移用积分算，
// 且 0.3 远小于基准速度，所以位移始终递增——沙粒只会一路向右，不会回卷。
const GUST_AMP = 0.3;
const GUST_FREQ = 2.6;

/** 画框内卡牌的位置：高度取画框 84%，宽度按 2:3 跟随，水平居中 */
interface Stage {
  w: number;
  h: number;
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
}

interface Cell {
  x: number;
  y: number;
  /** 开始松动的时刻（占整轮的比例） */
  release: number;
}
interface Grain {
  x: number; y: number;
  vx: number; vy: number;
  size: number;
  release: number;
  /** 活得够久，保证能飞出右画缘再被裁掉，不在画面里淡出 */
  life: number;
  color: string;
  alpha: number;
  phase: number;
  trail: number;
  lift: number;
}
interface Puff {
  y: number; r: number; speed: number; offset: number; alpha: number; phase: number;
}
interface Layers {
  cells: Cell[];
  grains: Grain[];
  puffs: Puff[];
  lastRelease: number;
}

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function stageFor(w: number, h: number, cardSize: number): Stage {
  const cardH = Math.min(w, h) * cardSize / 100;
  const cardW = cardH * (2 / 3);
  return { w, h, cardX: (w - cardW) / 2, cardY: (h - cardH) / 2, cardW, cardH };
}

export interface SandSweepEffectProps {
  card: Card;
  /** 一轮时长（秒），默认 4 */
  duration?: number;
  /** 沙粒密度倍率，默认 1 */
  density?: number;
  paused?: boolean;
  cardSize?: number;
  className?: string;
}

export function SandSweepEffect({ card, duration = 4, density = 1, paused = false, cardSize = 85, className = '' }: SandSweepEffectProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<Stage | null>(null);
  const dprRef = useRef(1);
  const layersRef = useRef<Layers>({ cells: [], grains: [], puffs: [], lastRelease: 1 });
  const puffSpriteRef = useRef<HTMLCanvasElement | null>(null);
  const timeRef = useRef(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [revision, setRevision] = useState(0);

  // 画框尺寸不是固定的 16:9：量出真实尺寸后按它建立世界坐标，避免留黑边
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const measure = () => {
      const w = Math.floor(host.clientWidth);
      const h = Math.floor(host.clientHeight);
      if (w < 60 || h < 60) return;
      setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  // 卡面 / 样式 / 牌库索引异步到位，或画框尺寸变化时，重建画布与沙粒采样
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    dprRef.current = dpr;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const stage = stageFor(size.w, size.h, cardSize);
    stageRef.current = stage;

    const rebuild = () => {
      const source = resolveCardArt(card);
      if (source.portrait) loadPortrait(source.portrait);
      const styleId = resolveStyleId(source);
      if (styleId) void loadStyle(styleId);
      void loadDeckStyles();
      const art = getCardCanvas(source, { width: 320 });
      sourceRef.current = art;
      layersRef.current = makeLayers(stage, art, density, duration);
      setRevision((r) => r + 1);
    };
    rebuild();
    const offPortrait = subscribePortraits(rebuild);
    const offStyle = subscribeStyles(rebuild);
    const offDeck = subscribeDeckStyles(rebuild);
    return () => { offPortrait(); offStyle(); offDeck(); };
  }, [card, density, duration, size, cardSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!puffSpriteRef.current) puffSpriteRef.current = makePuffSprite();
    const { w: W, h: H, cardX, cardY, cardW, cardH } = stage;

    const draw = () => {
      const p = (timeRef.current % duration) / duration;
      const seconds = p * duration;
      const { cells, grains, puffs, lastRelease } = layersRef.current;
      const source = sourceRef.current;

      ctx.setTransform(dprRef.current, 0, 0, dprRef.current, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      // 0) 风里的沙雾：低透明度沙团贴着卡牌后方飘过，交代风向
      const sprite = puffSpriteRef.current;
      if (sprite) {
        for (const puff of puffs) {
          const span = W + puff.r * 2;
          const x = ((puff.offset + puff.speed * seconds) % span + span) % span - puff.r;
          ctx.globalAlpha = puff.alpha * (0.7 + 0.3 * Math.sin(seconds * 1.3 + puff.phase));
          ctx.drawImage(sprite, x - puff.r, puff.y - puff.r, puff.r * 2, puff.r * 2);
        }
        ctx.globalAlpha = 1;
      }

      if (source && p < lastRelease + SOFT_SEC / duration) {
        ctx.drawImage(source, cardX, cardY, cardW, cardH);
        // 1) 侵蚀：前缘按噪声阈值自左向右扫过，被扫到的 3px 小块直接剥落成沙。
        //    早已散掉的块一次性批量擦除；刚松动的块单独带 alpha，边界才不会像刀切。
        //    cells 按 release 升序排列，扫到未松动的块就可以停。
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = '#000';
        ctx.beginPath();
        for (const cell of cells) {
          const age = (p - cell.release) * duration;
          if (age <= 0) break;
          if (age > SOFT_SEC) ctx.rect(cell.x, cell.y, CELL + CELL_PAD, CELL + CELL_PAD);
        }
        ctx.globalAlpha = 1;
        ctx.fill();
        for (const cell of cells) {
          const age = (p - cell.release) * duration;
          if (age <= 0) break;
          if (age > SOFT_SEC) continue;
          ctx.globalAlpha = age / SOFT_SEC;
          ctx.fillRect(cell.x, cell.y, CELL + CELL_PAD, CELL + CELL_PAD);
        }
        ctx.globalAlpha = 1;
      }

      // 2) 沙粒：沿阵风一路向右，越过画缘即被自然裁掉
      ctx.globalCompositeOperation = 'source-over';
      for (const g of grains) {
        const age = (p - g.release) * duration;
        if (age <= 0 || age >= g.life) continue;
        // 起步被风带得慢、越飞越快（单调），只算一次基础行程
        const base = age * (1 - 0.4 / (1 + age * 5));
        // 阵风积分：∫(1 + a·sin(ωt+φ))dt，位移由它叠加，导数为 1 + a·sin > 0，位置严格递增
        const gust = (GUST_AMP / GUST_FREQ) * (Math.cos(g.phase) - Math.cos(GUST_FREQ * age + g.phase));
        const x = g.x + g.vx * (base + gust);
        if (x > W + 6) continue;
        // 只做很轻的上下飘移：沙流是一条被打散但一直往前推的走向，没有涡流回卷
        const y = g.y + g.vy * age + Math.sin(age * 1.7 + g.phase) * (2 + age * 6) + g.lift * age * age;
        const alpha = Math.min(1, age / 0.09) * (1 - smoothstep(g.life * 0.82, g.life, age)) * g.alpha;
        if (alpha <= 0.01) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g.color;
        ctx.fillRect(x, y, g.size, g.size);
        // 尾迹随自身速度变长、分两段渐细：单帧也能读出「一路向右」的方向
        const tail = g.trail * (g.vx / 520);
        if (tail > 1) {
          ctx.globalAlpha = alpha * 0.13;
          ctx.fillRect(x - tail * 1.35, y + g.size * 0.35, tail * 1.35, g.size * 0.4);
          ctx.globalAlpha = alpha * 0.24;
          ctx.fillRect(x - tail, y + g.size * 0.3, tail, g.size * 0.6);
        }
      }
      ctx.globalAlpha = 1;
    };

    draw();
    if (paused) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      timeRef.current += Math.min(0.05, (now - last) / 1000);
      last = now;
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, paused, revision]);

  return (
    <div ref={hostRef} className={`fx-sand ${className}`.trim()}>
      <canvas ref={canvasRef} aria-label={`${card.name} 沙化特效`} />
      <span className="fx-sand-caption">卡面自左向右散成沙粒，被风带出画面右侧 · 循环播放</span>
    </div>
  );
}

function makeLayers(stage: Stage, source: HTMLCanvasElement | null, density: number, duration: number): Layers {
  const rand = seededRand(20261210);
  const pixels = readPixels(source);
  const { cardX, cardY, cardW, cardH } = stage;

  const cellCols = Math.ceil(cardW / CELL);
  const cellRows = Math.ceil(cardH / CELL);
  const cells: Cell[] = [];
  const releaseAt = (xNorm: number, yNorm: number) =>
    0.02 + Math.min(1, Math.max(0, erosionAt(xNorm, yNorm) + (rand() - 0.5) * 0.05)) * SWEEP_SPAN;
  for (let row = 0; row < cellRows; row++) {
    for (let col = 0; col < cellCols; col++) {
      cells.push({
        x: cardX + col * CELL + (rand() - 0.5) * 2,
        y: cardY + row * CELL + (rand() - 0.5) * 2,
        release: releaseAt((col + 0.5) / cellCols, (row + 0.5) / cellRows),
      });
    }
  }
  cells.sort((a, b) => a.release - b.release);
  const lastRelease = cells[cells.length - 1]?.release ?? 0.5;

  // 卡面按网格采样成沙粒；密度只改采样步长，不改沙流速度
  const step = Math.max(3.5, 6.8 / Math.sqrt(Math.max(0.25, density)));
  const grains: Grain[] = [];
  for (let gy = cardY + step / 2; gy < cardY + cardH; gy += step) {
    for (let gx = cardX + step / 2; gx < cardX + cardW; gx += step) {
      const x = gx + (rand() - 0.5) * step;
      const y = gy + (rand() - 0.5) * step;
      // 全部沙粒都是一路向右飞出去的：速度够快、寿命按到右画缘的距离算，
      // 没有一颗会在半空停住或原地打转
      const heavy = rand() < 0.08;
      // 上部细沙被风带得更快、下部沙粒略沉，沙流因此是向右上张开的一片，而非平铺的噪点
      const vx = 330 + (1 - (y - cardY) / cardH) * 180 + rand() * 160;
      const release = releaseAt((x - cardX) / cardW, (y - cardY) / cardH) + rand() * 0.03;
      const flySec = (stage.w + 40 - x) / (vx * 0.9) + 0.35;
      grains.push({
        x, y,
        vx,
        vy: -16 + rand() * 32,
        size: heavy ? 2.6 + rand() * 1.6 : 1 + rand() * 1.7,
        release,
        // 够飞到右画缘；但不超过本轮剩余时间，免得上限时整片沙粒瞬间跳回卡面
        life: Math.min(flySec, (1 - release) * duration),
        color: grainColor(pixels, source?.width ?? 0, source?.height ?? 0, stage, x, y),
        alpha: 0.45 + rand() * 0.45,
        phase: rand() * Math.PI * 2,
        trail: rand() < 0.82 ? 4 + rand() * 8 : 0,
        lift: (rand() - 0.5) * 8,
      });
    }
  }

  // 卡面散尽后风还在吹：持续从卡位卷起新的沙一路穿场。它们同样高速飞出右缘，
  // 不靠"飘着不动"来填画面，所以尾段不会空，也不会出现停住或回卷的粒子。
  const crossCount = Math.round(grains.length * 0.24);
  for (let i = 0; i < crossCount; i++) {
    const x = cardX + rand() * cardW * 0.9;
    const y = cardY + rand() * cardH;
    const vx = 330 + (1 - (y - cardY) / cardH) * 150 + rand() * 240;
    const release = 0.55 + rand() * 0.38;
    const flySec = (stage.w + 40 - x) / (vx * 0.9) + 0.3;
    grains.push({
      x, y,
      vx,
      vy: -14 + rand() * 28,
      size: 1 + rand() * 1.6,
      release,
      life: Math.min(flySec, (1 - release) * duration),
      color: grainColor(pixels, source?.width ?? 0, source?.height ?? 0, stage, x, y),
      alpha: 0.32 + rand() * 0.4,
      phase: rand() * Math.PI * 2,
      trail: rand() < 0.78 ? 4 + rand() * 9 : 0,
      lift: (rand() - 0.5) * 8,
    });
  }

  const puffs: Puff[] = [];
  for (let i = 0; i < 7; i++) {
    puffs.push({
      y: cardY + cardH * (0.18 + rand() * 0.86),
      r: 46 + rand() * 66,
      speed: 210 + rand() * 220,
      offset: rand() * (stage.w + 200),
      alpha: 0.05 + rand() * 0.06,
      phase: rand() * Math.PI * 2,
    });
  }

  return { cells, grains, puffs, lastRelease };
}

/**
 * 侵蚀到达某点的先后（0..1）：以横向位置为主，叠两段正弦做噪声，
 * 卡面中央略早松动、上缘再早一点，前缘因此是一片有毛边、被风推斜的过渡带。
 */
function erosionAt(xNorm: number, yNorm: number): number {
  const noise =
    Math.sin(xNorm * 9.1 + yNorm * 6.7) * 0.035 +
    Math.sin(xNorm * 3.4 - yNorm * 11.2 + 1.7) * 0.028 +
    Math.sin(xNorm * 17.5 + yNorm * 2.3 + 0.6) * 0.015;
  const bulge = (1 - Math.abs(yNorm - 0.5) * 2) * 0.03;
  const tilt = (0.5 - yNorm) * 0.09; // 上缘略早松动，前缘被风推出一道斜口
  return Math.min(1, Math.max(0, xNorm + noise + bulge + tilt));
}

function readPixels(source: HTMLCanvasElement | null): Uint8ClampedArray | null {
  if (!source) return null;
  try {
    return source.getContext('2d')?.getImageData(0, 0, source.width, source.height).data ?? null;
  } catch {
    // 跨域立绘会污染画布，拿不到像素时统一用沙色
    return null;
  }
}

function grainColor(
  pixels: Uint8ClampedArray | null,
  sw: number,
  sh: number,
  stage: Stage,
  x: number,
  y: number,
): string {
  if (!pixels || !sw || !sh) return 'rgb(201,172,118)';
  const px = Math.min(sw - 1, Math.max(0, Math.round((x - stage.cardX) / stage.cardW * sw)));
  const py = Math.min(sh - 1, Math.max(0, Math.round((y - stage.cardY) / stage.cardH * sh)));
  const idx = (py * sw + px) * 4;
  // 保留卡面原色，但整体往沙色偏一档；通道上限逐级压低，亮部才不会发白变成火星
  const mix = (v: number, s: number, cap: number) =>
    Math.round(Math.min(cap, Math.max(v, 68) * 0.5 + s * 0.62));
  return `rgb(${mix(pixels[idx] ?? 201, SAND[0], 222)},${mix(pixels[idx + 1] ?? 172, SAND[1], 194)},${mix(pixels[idx + 2] ?? 118, SAND[2], 146)})`;
}

function makePuffSprite(): HTMLCanvasElement | null {
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(214,190,150,0.5)');
  grad.addColorStop(0.45, 'rgba(205,178,132,0.22)');
  grad.addColorStop(1, 'rgba(200,172,124,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}
