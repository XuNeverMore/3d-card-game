/** 以卡宽 224 为基准的燃烧轮廓、灰烬出生位置与释放时刻。 */
export const W = 768;
export const H = 560;
export const CARD_W = 224;
export const CARD_H = 336;
export const X = (W - CARD_W) / 2;
export const Y = 70;
export const CX = W / 2;
export const CY = Y + CARD_H / 2;
const MAX_RADIUS = 260;

export function smoothstep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// 同一条固定毛边同时驱动蚀孔、焦痕、火焰和灰烬释放，避免燃烧位置脱节。
export function edgeScale(angle: number) {
  return 1 + Math.sin(angle * 7 + 0.8) * 0.065
    + Math.sin(angle * 13 - 1.2) * 0.045 + Math.sin(angle * 29) * 0.022;
}

export function burnRadius(progress: number) {
  return MAX_RADIUS * Math.max(0, Math.min(1, (progress - 0.07) / 0.67));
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

export function makeAsh(density: number): Ash[] {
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
