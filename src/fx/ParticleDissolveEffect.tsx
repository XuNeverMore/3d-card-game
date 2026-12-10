'use client';

/**
 * 卡牌特效：粒子消散。
 *
 * 卡面按像素采样后，从随机位置逐点蚀空并化成上浮的彩色粒子，最后整张卡消失，循环播放。
 * 只依赖 card 与卡面绘制函数，可独立嵌入任意页面；不改动 3D 场景或播放器。
 */
import { useEffect, useRef, useState } from 'react';
import type { Card } from '../core/schema';
import { PALETTE_META } from '../core/schema';
import {
  getCardCanvas, loadPortrait, loadStyle, loadDeckStyles,
  resolveCardArt, resolveStyleId,
  subscribePortraits, subscribeStyles, subscribeDeckStyles,
} from '../three/cardTexture';

const W = 600;
const H = 900;
// 扩大外围透明空间且维持卡面像素尺寸，粒子在更宽的区域内上浮淡出，不贴边硬裁切。
const CARD_W = 360;
const CARD_H = 540;
const CARD_X = (W - CARD_W) / 2;
const CARD_Y = (H - CARD_H) / 2;

interface Particle {
  x: number; y: number;
  vx: number; vy: number;
  size: number;
  delay: number;
  life: number;
  color: string;
}
interface Hole {
  x: number; y: number; r: number; birth: number;
  particles: Particle[];
}

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface ParticleDissolveEffectProps {
  card: Card;
  /** 一轮消散时长（秒），默认 3 */
  duration?: number;
  /** 蚀空点数量倍率，默认 1 */
  density?: number;
  paused?: boolean;
  className?: string;
}

export function ParticleDissolveEffect({ card, duration = 3, density = 1, paused = false, className = '' }: ParticleDissolveEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const holesRef = useRef<Hole[]>([]);
  const timeRef = useRef(0);
  const [revision, setRevision] = useState(0);

  // 卡面 / 样式 / 牌库索引异步到位后重建采样点
  useEffect(() => {
    const rebuild = () => {
      const source = resolveCardArt(card);
      if (source.portrait) loadPortrait(source.portrait);
      const styleId = resolveStyleId(source);
      if (styleId) void loadStyle(styleId);
      void loadDeckStyles();
      sourceRef.current = getCardCanvas(source, { width: CARD_W });
      holesRef.current = makeHoles(sourceRef.current, density);
      setRevision((r) => r + 1);
    };
    rebuild();
    const offPortrait = subscribePortraits(rebuild);
    const offStyle = subscribeStyles(rebuild);
    const offDeck = subscribeDeckStyles(rebuild);
    return () => { offPortrait(); offStyle(); offDeck(); };
  }, [card, density]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const source = sourceRef.current;
    if (!canvas || !source) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      const p = (timeRef.current % duration) / duration;
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(source, CARD_X, CARD_Y, CARD_W, CARD_H);

      // 1) 从采样点向外蚀空卡面：越到后段洞越大、越实
      ctx.globalCompositeOperation = 'destination-out';
      for (const hole of holesRef.current) {
        const grown = (p - hole.birth) / 0.42;
        if (grown <= 0) continue;
        const k = Math.min(1, grown);
        const radius = hole.r * (0.25 + 2.1 * k);
        const grad = ctx.createRadialGradient(hole.x, hole.y, 0, hole.x, hole.y, radius);
        const alpha = Math.min(1, 0.35 + k * 0.9);
        grad.addColorStop(0, `rgba(0,0,0,${alpha})`);
        grad.addColorStop(0.65, `rgba(0,0,0,${alpha * 0.8})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hole.x, hole.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      // 末段整张卡淡出，避免边角残留
      if (p > 0.78) {
        ctx.fillStyle = `rgba(0,0,0,${(p - 0.78) / 0.22})`;
        ctx.fillRect(CARD_X, CARD_Y, CARD_W, CARD_H);
      }

      // 2) 被蚀掉的像素化成上浮粒子，颜色来自卡面原位置
      ctx.globalCompositeOperation = 'source-over';
      const seconds = p * duration;
      for (const hole of holesRef.current) {
        for (const pt of hole.particles) {
          const age = seconds - pt.delay;
          if (age <= 0 || age >= pt.life) continue;
          const t = age / pt.life;
          const x = pt.x + pt.vx * age;
          const y = pt.y + pt.vy * age + 26 * age * age;
          ctx.globalAlpha = Math.sin(Math.PI * t) * 0.92;
          ctx.fillStyle = pt.color;
          ctx.fillRect(x, y, pt.size, pt.size);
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
    <div className={`fx-dissolve ${className}`.trim()}>
      <canvas ref={canvasRef} width={W} height={H} aria-label={`${card.name} 粒子消散特效`} />
      <span className="fx-dissolve-caption">卡面化为原色粒子上浮消散 · 循环播放</span>
    </div>
  );
}

function makeHoles(source: HTMLCanvasElement, density: number): Hole[] {
  const count = Math.max(60, Math.round(240 * density));
  const rand = seededRand(20261210);
  let pixels: Uint8ClampedArray | null = null;
  try {
    pixels = source.getContext('2d')?.getImageData(0, 0, source.width, source.height).data ?? null;
  } catch {
    // 跨域立绘可能污染画布，拿不到像素时统一用金色粒子
  }

  const holes: Hole[] = [];
  for (let i = 0; i < count; i++) {
    const x = CARD_X + rand() * CARD_W;
    const y = CARD_Y + rand() * CARD_H;
    const color = pixelColor(
      pixels, source.width,
      (x - CARD_X) * source.width / CARD_W,
      (y - CARD_Y) * source.height / CARD_H,
    );
    const birth = rand() * 0.62;
    const particles: Particle[] = [];
    for (let j = 0; j < 4; j++) {
      particles.push({
        x, y,
        vx: (rand() - 0.5) * 26,
        vy: -(28 + rand() * 78),
        size: 1.2 + rand() * 2.6,
        delay: birth + 0.04 + rand() * 0.1,
        life: 0.7 + rand() * 0.9,
        color,
      });
    }
    holes.push({ x, y, r: 5 + rand() * 15, birth, particles });
  }
  return holes;
}

function pixelColor(pixels: Uint8ClampedArray | null, w: number, x: number, y: number): string {
  if (!pixels) return PALETTE_META.ink.glow;
  const px = Math.min(w - 1, Math.max(0, Math.round(x)));
  const py = Math.min(Math.round(y), Math.round(pixels.length / (w * 4)) - 1);
  const idx = (Math.max(0, py) * w + px) * 4;
  const r = pixels[idx] ?? 201;
  const g = pixels[idx + 1] ?? 168;
  const b = pixels[idx + 2] ?? 106;
  // 太暗的像素提高一点亮度，粒子在灰背景上才看得见
  const lift = (v: number) => Math.round(Math.min(255, Math.max(v, 96) * 1.12));
  return `rgb(${lift(r)},${lift(g)},${lift(b)})`;
}
