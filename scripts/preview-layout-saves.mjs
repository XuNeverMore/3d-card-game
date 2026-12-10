/**
 * 分镜存档预览：把「网格阵列 / 扇形阵列」两个待机存档各画一帧，并排对照。
 * 用法：node --import tsx scripts/preview-layout-saves.mjs
 * 输出：preview/layout-saves.png
 */
import { createCanvas } from '@napi-rs/canvas';
import { store } from '../lib/store.mjs';
import { sample } from '../src/simulator/animation.ts';
import fs from 'node:fs';

const ITEMS = [
  { id: 'wang-zhongsi-grid-idle', label: '网格阵列（待机）' },
  { id: 'wang-zhongsi-fan-idle', label: '扇形阵列（待机）' },
];

const ASPECT = 16 / 9;
const CARD_W = 1.56, CARD_H = CARD_W / (2 / 3);
const PW = 620, PH = Math.round(PW / ASPECT), PAD = 14, LABEL = 26;
const W = ITEMS.length * (PW + PAD) + PAD;
const H = PH + LABEL + PAD * 2;

const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#0d1018';
ctx.fillRect(0, 0, W, H);

ITEMS.forEach((item, idx) => {
  const save = store.getSimulatorSave(item.id);
  if (!save) throw new Error('存档不存在：' + item.id);
  const st = save.state;
  const ox = PAD + idx * (PW + PAD);
  const oy = PAD;

  const valueAt = (frame) => {
    const out = new Map();
    for (const t of st.animation.tracks) {
      const base = t.target === 'camera'
        ? st.camera[t.property]
        : st.cards.find((c) => 'card:' + c.id === t.target)?.[t.property];
      if (!out.has(t.target)) out.set(t.target, {});
      out.get(t.target)[t.property] = sample(t, frame, base);
    }
    return out;
  };

  const p = valueAt(0);
  const cam = { ...st.camera, ...(p.get('camera') ?? {}) };
  const tan = Math.tan((cam.fov * Math.PI) / 180 / 2);

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, PW, PH);
  ctx.clip();
  ctx.fillStyle = '#12161f';
  ctx.fillRect(ox, oy, PW, PH);

  // 画幅边界参考线（画面 100% 取景框）
  ctx.strokeStyle = 'rgba(120,150,190,.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ox + PW / 2, oy); ctx.lineTo(ox + PW / 2, oy + PH);
  ctx.moveTo(ox, oy + PH / 2); ctx.lineTo(ox + PW, oy + PH / 2);
  ctx.stroke();

  const draw = [];
  for (const c of st.cards) {
    const q = p.get('card:' + c.id) ?? {};
    const x = q.x ?? c.x, y = q.y ?? c.y, z = q.z ?? c.z;
    const s = q.s ?? c.s, o = q.o ?? c.o, rz = q.rz ?? c.rz, ry = q.ry ?? c.ry;
    const d = cam.pz - z;
    const viewH = 2 * d * tan;
    const viewW = viewH * ASPECT;
    const sx = ((x - cam.px) / viewW) * PW;
    const sy = (-(y - cam.py) / viewH) * PH;
    const w = ((CARD_W * s) / viewW) * PW;
    const h = ((CARD_H * s) / viewH) * PH;
    draw.push({ cx: ox + PW / 2 + sx, cy: oy + PH / 2 + sy, w, h, rz, ry, o, z, name: c.card.name, id: c.id });
  }
  draw.sort((a, b) => a.z - b.z);   // 与 three 的深度排序一致
  for (const r of draw) {
    ctx.save();
    ctx.translate(r.cx, r.cy);
    ctx.rotate(-r.rz);
    const face = Math.abs(Math.cos(r.ry));
    const w = r.w * Math.max(0.12, face);
    ctx.globalAlpha = Math.max(0.18, r.o * 0.95);
    ctx.fillStyle = r.id === 'actor-wang' ? 'rgba(111,168,255,.30)' : 'rgba(214,226,244,.20)';
    ctx.strokeStyle = r.id === 'actor-wang' ? 'rgba(140,190,255,.95)' : 'rgba(220,235,255,.62)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.rect(-w / 2, -r.h / 2, w, r.h);
    ctx.fill();
    ctx.stroke();
    if (w > 34 && r.h > 22) {
      ctx.fillStyle = 'rgba(236,244,255,.92)';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.name, 0, 0);
    }
    ctx.restore();
  }
  ctx.restore();

  ctx.fillStyle = '#9fb4d0';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${item.label}  ·  ${item.id}`, ox + 2, oy + PH + 6);
});

fs.mkdirSync('preview', { recursive: true });
fs.writeFileSync('preview/layout-saves.png', canvas.toBuffer('image/png'));
console.log('已输出 preview/layout-saves.png');
