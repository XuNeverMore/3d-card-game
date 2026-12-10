'use client';

import { useEffect, useRef } from 'react';
import type { Card } from '../core/schema';
import {
  getCardCanvas, loadPortrait, loadStyle, loadDeckStyles,
  resolveCardArt, resolveStyleId, subscribePortraits, subscribeStyles, subscribeDeckStyles,
} from '../three/cardTexture';

const W = 768;
const H = 560;
const CARD_W = 224;
const CARD_H = 336;
const X = (W - CARD_W) / 2;
const Y = (H - CARD_H) / 2;

function smoothstep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// 落点沿向右下弯曲的抛物线错开，血滴体积沿飞溅方向递减。
const DROPS = [
  { x: 0.17, y: 0.15, radius: 16, delay: 0.24, length: 78, bend: 13 },
  { x: 0.35, y: 0.22, radius: 13, delay: 0.275, length: 70, bend: 12 },
  { x: 0.51, y: 0.35, radius: 10, delay: 0.31, length: 60, bend: 10 },
  { x: 0.65, y: 0.53, radius: 8, delay: 0.345, length: 49, bend: 8 },
  { x: 0.77, y: 0.76, radius: 6, delay: 0.38, length: 37, bend: 6 },
];

function drawBead(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, stretch = 1) {
  const gradient = ctx.createRadialGradient(x - radius * 0.28, y - radius * 0.3, radius * 0.05, x, y, radius * 1.1);
  gradient.addColorStop(0, '#b02027');
  gradient.addColorStop(0.45, '#8e0b16');
  gradient.addColorStop(0.82, '#670811');
  gradient.addColorStop(1, '#42070d');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(x, y - radius * stretch);
  ctx.bezierCurveTo(x + radius * 1.4, y - radius * stretch, x + radius, y + radius * stretch * 0.6, x + radius * 0.32, y + radius * stretch * 1.5);
  ctx.quadraticCurveTo(x + radius * 0.13, y + radius * stretch * 1.8, x, y + radius * stretch * 2.1);
  ctx.bezierCurveTo(x - radius * 0.4, y + radius * stretch, x - radius * 1.5, y - radius * stretch * 0.9, x, y - radius * stretch);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,199,185,0.55)';
  ctx.lineWidth = Math.max(0.6, radius * 0.065);
  ctx.beginPath();
  ctx.ellipse(x - radius * 0.25, y - radius * 0.25, radius * 0.38, radius * 0.23, -0.5, Math.PI, Math.PI * 1.65);
  ctx.stroke();
}

export interface BloodSplashEffectProps {
  card: Card;
  duration?: number;
  paused?: boolean;
  className?: string;
}

export function BloodSplashEffect({ card, duration = 4, paused = false, className = '' }: BloodSplashEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const cycle = Number.isFinite(duration) ? Math.max(2, duration) : 4;

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const surface = document.createElement('canvas');
    surface.width = CARD_W;
    surface.height = CARD_H;
    const surfaceCtx = surface.getContext('2d');
    if (!surfaceCtx) return;
    const stageCtx = ctx;
    let source: HTMLCanvasElement | null = null;
    const rebuild = () => {
      const art = resolveCardArt(card);
      if (art.portrait) loadPortrait(art.portrait);
      const styleId = resolveStyleId(art);
      if (styleId) void loadStyle(styleId);
      void loadDeckStyles();
      source = getCardCanvas(art, { width: 640 });
    };
    rebuild();
    const offPortrait = subscribePortraits(rebuild);
    const offStyle = subscribeStyles(rebuild);
    const offDeck = subscribeDeckStyles(rebuild);
    let elapsed = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (!pausedRef.current) elapsed += Math.min(0.05, (now - last) / 1000);
      last = now;
      // 以默认四秒的时间轴计算，调整 duration 时整段等比例变速。
      const t = (elapsed % cycle) / cycle * 4;
      stageCtx.clearRect(0, 0, W, H);
      // 卡面与血迹先合成，再作为整体透视变形，血迹始终贴在受击卡面上。
      const ctx = surfaceCtx;
      ctx.setTransform(1, 0, 0, 1, -X, -Y);
      ctx.clearRect(X, Y, CARD_W, CARD_H);
      if (source) ctx.drawImage(source, X, Y, CARD_W, CARD_H);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(X + 2, Y + 2, CARD_W - 4, CARD_H - 4, 7);
      ctx.clip();
      ctx.globalAlpha = 1 - smoothstep(3.65, 4, t);
      for (const [index, drop] of DROPS.entries()) {
        const age = t - drop.delay;
        if (age <= 0) continue;
        const impact = smoothstep(0, 0.025, age);
        const x = X + drop.x * CARD_W;
        const y = Y + drop.y * CARD_H;
        // 每滴附带不对称卫星小点和短促的右下向喷溅。
        for (let j = 0; j < 9; j++) {
          const angle = j * 2.39996 + index * 1.7;
          const distance = drop.radius * (1.25 + (j % 4) * 0.53) * impact;
          const sx = x + Math.cos(angle) * distance + impact * 11;
          const sy = y + Math.sin(angle) * distance * 0.7 + impact * 13;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(-Math.PI / 4);
          drawBead(ctx, 0, 0, (0.8 + (j % 3) * 0.62) * impact, 1.6);
          ctx.restore();
        }
        const radius = drop.radius * impact;
        drawBead(ctx, x, y, radius, 0.68 + 0.2 * impact);
        // 重力先克服表面张力，再把主滴拉出细长、略弯的湿痕。
        const flow = smoothstep(0.32, 2.5, age);
        const length = drop.length * flow;
        if (length <= 0) continue;
        const tipX = x + drop.bend * flow;
        const tipY = y + length;
        const width = radius * 0.65;
        const trail = ctx.createLinearGradient(x, y, x, tipY + 4);
        trail.addColorStop(0, '#810b15');
        trail.addColorStop(0.5, 'rgba(119,9,19,0.88)');
        trail.addColorStop(1, '#870a16');
        ctx.fillStyle = trail;
        ctx.beginPath();
        ctx.moveTo(x - width, y);
        ctx.bezierCurveTo(x - width * 0.7, y + length * 0.4, tipX - width * 0.12, tipY - length * 0.18, tipX, tipY);
        ctx.bezierCurveTo(tipX + width * 0.1, tipY - length * 0.16, x + width * 0.8, y + length * 0.32, x + width, y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(248,140,136,0.28)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(x - width * 0.4, y + radius);
        ctx.quadraticCurveTo(x - width * 0.2, y + length * 0.5, tipX, tipY - length * 0.15);
        ctx.stroke();
      }
      ctx.restore();
      // 逐行投影绕卡牌中心旋转后的平面，近边放大、远边收窄。
      let kick = 0;
      for (const drop of DROPS) {
        const age = t - drop.delay;
        if (age >= 0) kick += Math.sin(age * 15) * Math.exp(-age * 7) * 0.35;
      }
      const tiltX = -kick * 0.65;
      const tiltZ = kick * 0.12;
      const centerX = W / 2 + kick * 5;
      const centerY = H / 2 + kick * 3;
      stageCtx.save();
      stageCtx.translate(centerX, centerY);
      stageCtx.rotate(tiltZ);
      for (let row = 0; row < CARD_H; row++) {
        const y = row - CARD_H / 2;
        const depth = y * Math.sin(tiltX);
        const perspective = 650 / (650 + depth);
        const projectedY = y * Math.cos(tiltX) * perspective;
        stageCtx.drawImage(surface, 0, row, CARD_W, 1, -CARD_W * perspective / 2, projectedY, CARD_W * perspective, perspective * 1.3);
      }
      stageCtx.restore();
      // 高速甩来的血在撞击前只留下数帧斜向拖影。
      for (const drop of DROPS) {
        const age = t - drop.delay;
        if (age < -0.065 || age >= 0) continue;
        const flight = 1 + age / 0.065;
        const endX = X + drop.x * CARD_W;
        const endY = Y + drop.y * CARD_H;
        const pointAt = (progress: number) => ({
          x: endX - 205 * (1 - progress),
          y: endY - 150 + 25 * progress + 125 * progress * progress,
        });
        const head = pointAt(flight);
        const tail = pointAt(Math.max(0, flight - 0.2));
        const middle = pointAt(Math.max(0, flight - 0.1));
        stageCtx.save();
        stageCtx.strokeStyle = 'rgba(139,12,25,0.8)';
        stageCtx.lineWidth = drop.radius * 0.38;
        stageCtx.lineCap = 'round';
        stageCtx.beginPath();
        stageCtx.moveTo(tail.x, tail.y);
        stageCtx.quadraticCurveTo(middle.x, middle.y, head.x, head.y);
        stageCtx.stroke();
        stageCtx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    tick(last);
    return () => {
      cancelAnimationFrame(raf);
      offPortrait(); offStyle(); offDeck();
    };
  }, [card, cycle]);

  return (
    <div className={`fx-blood ${className}`.trim()}>
      <canvas ref={canvasRef} width={W} height={H} aria-label={`${card.name} 溅血特效`} />
    </div>
  );
}
