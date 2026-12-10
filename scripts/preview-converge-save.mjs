/**
 * 构图联系表：把存档的时间轴按帧投影成平面示意（矩形=卡牌，标签=卡名）。
 * 用法：node --import tsx scripts/_preview-converge.mjs
 * 输出：preview/converge-fan-check.png（不写 store，只读存档）
 */
import { createCanvas } from '@napi-rs/canvas';
import { store } from '../lib/store.mjs';
import { sample } from '../src/simulator/animation.ts';
import fs from 'node:fs';

const SAVE_ID = 'wang-zhongsi-cards-fan';
const save = store.getSimulatorSave(SAVE_ID);
if (!save) throw new Error('存档不存在：' + SAVE_ID);
const state = save.state;

const FRAMES = [0, 22, 44, 62, 96, 128, 152, 168, 186, 210, 240, 268, 300, 350];
const COLS = 4;
const ROWS = Math.ceil(FRAMES.length / COLS);
const PW = 420, PH = 236, PAD = 10, LABEL = 22;
const W = COLS * (PW + PAD) + PAD;
const H = ROWS * (PH + PAD + LABEL) + PAD;
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#0d1018';
ctx.fillRect(0, 0, W, H);

const ASPECT = 16 / 9;
const CARD_W = 1.56, CARD_H = CARD_W / (2 / 3);

function valueAt(frame) {
  const out = new Map();
  for (const t of state.animation.tracks) {
    const base = t.target === 'camera'
      ? state.camera[t.property]
      : state.cards.find((c) => 'card:' + c.id === t.target)?.[t.property];
    if (!out.has(t.target)) out.set(t.target, {});
    out.get(t.target)[t.property] = sample(t, frame, base);
  }
  return out;
}

FRAMES.forEach((frame, idx) => {
  const col = idx % COLS;
  const row = Math.floor(idx / COLS);
  const ox = PAD + col * (PW + PAD);
  const oy = PAD + row * (PH + PAD + LABEL);

  const p = valueAt(frame);
  const cam = { ...state.camera, ...(p.get('camera') ?? {}) };
  const tan = Math.tan((cam.fov * Math.PI) / 180 / 2);

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, PW, PH);
  ctx.clip();
  ctx.fillStyle = '#12161f';
  ctx.fillRect(ox, oy, PW, PH);

  // 中心参考线
  ctx.strokeStyle = 'rgba(120,150,190,.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ox + PW / 2, oy); ctx.lineTo(ox + PW / 2, oy + PH);
  ctx.moveTo(ox, oy + PH / 2); ctx.lineTo(ox + PW, oy + PH / 2);
  ctx.stroke();

  const draw = [];
  for (const c of state.cards) {
    const q = p.get('card:' + c.id) ?? {};
    const x = q.x ?? c.x, y = q.y ?? c.y, z = q.z ?? c.z;
    const s = q.s ?? c.s, o = q.o ?? c.o, rz = q.rz ?? c.rz, ry = q.ry ?? c.ry;
    const d = cam.pz - z;
    const viewH = 2 * d * tan;
    const viewW = viewH * ASPECT;
    const sx = (x - cam.px) / viewW * PW;
    const sy = -(y - cam.py) / viewH * PH;
    const w = CARD_W * s / viewW * PW;
    const h = CARD_H * s / viewH * PH;
    draw.push({ cx: ox + PW / 2 + sx, cy: oy + PH / 2 + sy, w, h, rz, ry, o, z, name: c.card.name, id: c.id });
  }
  // 与 three 的深度排序一致：远（z 小）先画，近处压上面
  draw.sort((a, b) => a.z - b.z);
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
  ctx.fillText(`帧 ${frame}`, ox + 2, oy + PH + 5);
});

fs.mkdirSync('preview', { recursive: true });
fs.writeFileSync('preview/converge-fan-check.png', canvas.toBuffer('image/png'));
console.log('已输出 preview/converge-fan-check.png');
