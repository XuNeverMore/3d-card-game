'use client';

import { useEffect, useRef, useState } from 'react';
import type { Card } from '../core/schema';
import { createBurnFlames } from './burnFlames';
import {
  getCardCanvas, loadPortrait, loadStyle, loadDeckStyles,
  resolveCardArt, resolveStyleId,
  subscribePortraits, subscribeStyles, subscribeDeckStyles,
} from '../three/cardTexture';

const W = 768;
const H = 432;
const CARD_W = 224;
const CARD_H = 336;
const X = (W - CARD_W) / 2;
const Y = 70;
const CX = W / 2;
const CY = Y + CARD_H / 2;
const MAX_RADIUS = 260;

function smoothstep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// 同一条固定毛边同时驱动蚀孔、焦痕、火焰和灰烬释放，避免燃烧位置脱节。
function edgeScale(angle: number) {
  return 1 + Math.sin(angle * 7 + 0.8) * 0.065
    + Math.sin(angle * 13 - 1.2) * 0.045 + Math.sin(angle * 29) * 0.022;
}

function burnRadius(progress: number) {
  return MAX_RADIUS * Math.max(0, Math.min(1, (progress - 0.07) / 0.67));
}

function holePath(radius: number) {
  const path = new Path2D();
  for (let i = 0; i <= 240; i++) {
    const angle = i / 240 * Math.PI * 2;
    const r = radius * edgeScale(angle);
    const x = CX + Math.cos(angle) * r;
    const y = CY + Math.sin(angle) * r;
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

interface Ash {
  x: number;
  y: number;
  release: number;
  speed: number;
  drift: number;
  phase: number;
  size: number;
  life: number;
  ember: boolean;
}

function makeAsh(density: number): Ash[] {
  let seed = 20261210;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const particles: Ash[] = [];
  const count = Math.round(950 * density);
  for (let i = 0; i < count; i++) {
    const x = X + rand() * CARD_W;
    const y = Y + rand() * CARD_H;
    const angle = Math.atan2(y - CY, x - CX);
    const distance = Math.hypot(x - CX, y - CY) / edgeScale(angle);
    particles.push({
      x, y,
      release: Math.max(0.15, 0.07 + distance / MAX_RADIUS * 0.67) + rand() * 0.018,
      speed: 34 + rand() * 60,
      drift: (rand() - 0.5) * 30,
      phase: rand() * Math.PI * 2,
      size: 0.7 + rand() * 2.5,
      life: 0.9 + rand() * 1.2,
      ember: rand() < 0.18,
    });
  }
  return particles;
}

export interface BurnAwayEffectProps {
  card: Card;
  /** 一轮时长（秒），包含余灰消散与空场停顿。 */
  duration?: number;
  density?: number;
  paused?: boolean;
  className?: string;
}

export function BurnAwayEffect({ card, duration = 8, density = 1, paused = false, className = '' }: BurnAwayEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const ashRef = useRef<Ash[]>([]);
  const timeRef = useRef(0);
  const [revision, setRevision] = useState(0);
  const cycle = Number.isFinite(duration) ? Math.max(1, duration) : 8;
  const ashDensity = Number.isFinite(density) ? Math.max(0, Math.min(4, density)) : 1;

  useEffect(() => {
    timeRef.current = 0;
    ashRef.current = makeAsh(ashDensity);
    const rebuild = () => {
      const source = resolveCardArt(card);
      if (source.portrait) loadPortrait(source.portrait);
      const styleId = resolveStyleId(source);
      if (styleId) void loadStyle(styleId);
      void loadDeckStyles();
      sourceRef.current = getCardCanvas(source, { width: CARD_W * 2 });
      setRevision((r) => r + 1);
    };
    rebuild();
    const offPortrait = subscribePortraits(rebuild);
    const offStyle = subscribeStyles(rebuild);
    const offDeck = subscribeDeckStyles(rebuild);
    return () => { offPortrait(); offStyle(); offDeck(); };
  }, [card, ashDensity]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const flames = createBurnFlames();
    const draw = () => {
      const seconds = timeRef.current % cycle;
      const p = seconds / cycle;
      const radius = burnRadius(p);
      const hole = holePath(radius);
      const ignition = smoothstep(0.135, 0.195, p);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      if (sourceRef.current) ctx.drawImage(sourceRef.current, X, Y, CARD_W, CARD_H);
      if (radius > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(X, Y, CARD_W, CARD_H);
        ctx.clip();
        // 从外侧褐色热损伤过渡到厚实黑炭，内缘留一线红热余烬。
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(75, 36, 15, 0.55)';
        ctx.lineWidth = 31;
        ctx.stroke(hole);
        ctx.strokeStyle = '#201510';
        ctx.lineWidth = 20;
        ctx.stroke(hole);
        ctx.strokeStyle = '#090807';
        ctx.lineWidth = 11;
        ctx.stroke(hole);
        ctx.strokeStyle = `rgba(235, 68, 9, ${ignition * 0.9})`;
        ctx.lineWidth = 3;
        ctx.stroke(hole);
        ctx.restore();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fill(hole);
        ctx.globalCompositeOperation = 'source-over';
      }

      flames.draw(ctx, seconds, radius, ignition);

      for (const ash of ashRef.current) {
        const age = (p - ash.release) * cycle;
        // 为短时长播放按比例缩短粒子寿命，确保循环前自然收尾。
        const life = ash.life * Math.min(1, cycle / 8);
        if (age <= 0 || age >= life) continue;
        const x = ash.x + ash.drift * age + Math.sin(age * 4 + ash.phase) * age * 9;
        const y = ash.y - ash.speed * age - 12 * age * age;
        const heat = Math.max(0, 1 - age / 0.3);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ash.phase + age * 3);
        ctx.globalAlpha = smoothstep(0, 0.06, age) * (1 - smoothstep(life * 0.55, life, age)) * 0.85;
        ctx.fillStyle = ash.ember && heat > 0 ? `rgb(255,${Math.round(90 + heat * 100)},35)` : '#a69e92';
        ctx.fillRect(-ash.size / 2, -ash.size / 3, ash.size, ash.size * (0.25 + 0.55 * Math.abs(Math.sin(age * 5 + ash.phase))));
        ctx.restore();
      }
      ctx.restore();
    };
    draw();
    if (paused) return () => flames.dispose();
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      timeRef.current += Math.min(0.05, (now - last) / 1000);
      last = now;
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); flames.dispose(); };
  }, [cycle, paused, revision]);

  return (
    <div className={`fx-burn ${className}`.trim()}>
      <canvas ref={canvasRef} width={W} height={H} aria-label={`${card.name} 烧尽特效`} />
    </div>
  );
}
