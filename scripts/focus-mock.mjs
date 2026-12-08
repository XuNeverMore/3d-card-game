/**
 * 「点 ⓘ 之后」的构图预览（离线、无浏览器）。
 *
 * 用同一套纯逻辑重放一遍：focusPose(aspect) 求机位 → 把讲解位的卡牌四角投影成四边形
 * → 用两个三角形分别仿射贴图画出卡面 → 右侧按 InfoPanel 的排版规则画出简介。
 *
 *   npm run render:focus -- preview/focus 16:9
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as THREE from 'three';
import { samples } from '../lib/samples.mjs';
import { renderCardPng } from '../lib/card-render.mjs';
import { registerFonts } from '../lib/fonts.mjs';
import { focusPose, FOCUS_CARD, focusLayout } from '../src/three/cameraScript.ts';
import { CARD_W, CARD_H } from '../src/core/layout.ts';
import { drawQuad } from './lib/quad.mjs';

const outDir = path.resolve(process.argv[2] || 'preview/focus');
const aspectArg = process.argv[3] || '16:9';
const aspect = ({ '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1 })[aspectArg] ?? 16 / 9;
const FONTS = registerFonts();
const SERIF = `"${FONTS.serif}", serif`;
const SANS = `"${FONTS.sans}", sans-serif`;

fs.mkdirSync(outDir, { recursive: true });

const FW = 1280;
const FH = Math.round(FW / aspect);
const sheet = createCanvas(FW + 40, FH + 40);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#0b0a09';
sctx.fillRect(0, 0, sheet.width, sheet.height);

const frame = createCanvas(FW, FH);
const ctx = frame.getContext('2d');

// 背景：模拟 3D 舞台（暗色 + 暖光）
const bg = ctx.createLinearGradient(0, 0, FW * 0.4, FH);
bg.addColorStop(0, '#22180f');
bg.addColorStop(0.55, '#3a2417');
bg.addColorStop(1, '#120d09');
ctx.fillStyle = bg;
ctx.fillRect(0, 0, FW, FH);

// 机位与投影
const pose = focusPose(aspect);
const cam = new THREE.PerspectiveCamera(pose.fov, aspect, 0.1, 400);
cam.position.set(pose.px, pose.py, pose.pz);
cam.lookAt(pose.tx, pose.ty, pose.tz);
cam.updateMatrixWorld();
cam.updateProjectionMatrix();

const card = samples[0].project.deck.cards[0];
const png = await renderCardPng(card, { palette: samples[0].project.deck.stage.palette });
const img = await loadImage(png);

const s = FOCUS_CARD.s;
const hw = (CARD_W * s) / 2;
const hh = (CARD_H * s) / 2;
const toScreen = (x, y) => {
  const v = new THREE.Vector3(FOCUS_CARD.x + x, FOCUS_CARD.y + y, FOCUS_CARD.z).project(cam);
  return [((v.x + 1) / 2) * FW, ((1 - v.y) / 2) * FH];
};
const q = [toScreen(-hw, hh), toScreen(hw, hh), toScreen(hw, -hh), toScreen(-hw, -hh)]; // 左上/右上/右下/左下
const [tl, tr, br, bl] = q;

// 接地阴影
ctx.save();
ctx.globalAlpha = 0.5;
ctx.fillStyle = '#000';
ctx.filter = 'blur(18px)';
ctx.beginPath();
ctx.ellipse((tl[0] + br[0]) / 2, br[1] + 18, (tr[0] - tl[0]) * 0.42, 26, 0, 0, Math.PI * 2);
ctx.fill();
ctx.restore();

// 贴图：四边形按两个三角形仿射映射（与分镜脚本共用同一份实现）
drawQuad(ctx, img, q);

// 背光
ctx.save();
ctx.globalCompositeOperation = 'lighter';
const halo = ctx.createRadialGradient((tl[0] + br[0]) / 2, (tl[1] + br[1]) / 2, 40, (tl[0] + br[0]) / 2, (tl[1] + br[1]) / 2, 520);
halo.addColorStop(0, 'rgba(232,201,138,.18)');
halo.addColorStop(1, 'rgba(232,201,138,0)');
ctx.fillStyle = halo;
ctx.fillRect(0, 0, FW, FH);
ctx.restore();

// 右侧简介（按 InfoPanel 的排版规则）
const portrait = aspect < 1.05;
const panel = portrait
  ? { x: FW * 0.05, y: FH * 0.52, w: FW * 0.9, h: FH * 0.45 }
  : { x: FW * 0.52, y: FH * 0.14, w: FW * 0.42, h: FH * 0.72 };

const g = ctx.createLinearGradient(panel.x, panel.y, panel.x + panel.w, panel.y);
g.addColorStop(0, 'rgba(14,11,8,.94)');
g.addColorStop(1, 'rgba(14,11,8,.72)');
ctx.fillStyle = g;
ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
ctx.strokeStyle = 'rgba(201,168,106,.24)';
ctx.lineWidth = 1;
ctx.strokeRect(panel.x + 0.5, panel.y + 0.5, panel.w, panel.h);
ctx.fillStyle = 'rgba(232,201,138,.6)';
ctx.fillRect(panel.x, panel.y + panel.h * 0.12, 2, panel.h * 0.76);

let ty = panel.y + 26;
const padX = panel.x + 26;
ctx.textAlign = 'left';
ctx.textBaseline = 'top';
ctx.font = `700 ${Math.round(panel.h * 0.085)}px ${SERIF}`;
ctx.fillStyle = '#f4ead6';
ctx.fillText(card.name, padX, ty);
ty += panel.h * 0.085 * 1.35;
if (card.subtitle) {
  ctx.font = `400 ${Math.round(panel.h * 0.036)}px ${SANS}`;
  ctx.fillStyle = '#c9a86a';
  ctx.fillText(card.subtitle, padX, ty);
  ty += panel.h * 0.06;
}
if (card.era) {
  ctx.font = `400 ${Math.round(panel.h * 0.03)}px ${SANS}`;
  ctx.fillStyle = 'rgba(110,102,90,.95)';
  ctx.fillText(card.era, padX, ty);
  ty += panel.h * 0.07;
}
ctx.fillStyle = 'rgba(201,168,106,.45)';
ctx.fillRect(padX, ty, panel.w * 0.5, 1);
ty += panel.h * 0.04;

if (card.summary) {
  ctx.font = `600 ${Math.round(panel.h * 0.042)}px ${SERIF}`;
  ctx.fillStyle = 'rgba(244,234,214,.95)';
  ctx.fillText(card.summary, padX, ty);
  ty += panel.h * 0.042 * 2;
}

const bodySize = Math.round(panel.h * 0.036);
ctx.font = `400 ${bodySize}px ${SANS}`;
ctx.fillStyle = 'rgba(232,224,208,.85)';
const maxW = panel.w - 52;
for (const para of (card.details || '').split('\n\n').slice(0, 2)) {
  let line = '';
  for (const ch of para) {
    if (ctx.measureText(line + ch).width > maxW) {
      ctx.fillText(line, padX, ty);
      ty += bodySize * 1.9;
      line = ch;
      if (ty > panel.y + panel.h - bodySize * 3) break;
    } else line += ch;
  }
  if (ty > panel.y + panel.h - bodySize * 3) break;
  ctx.fillText(line, padX, ty);
  ty += bodySize * 1.9;
}

sctx.drawImage(frame, 20, 20);
const out = path.join(outDir, `focus-${aspectArg.replace(':', 'x')}-${Date.now()}.png`);
fs.writeFileSync(out, sheet.toBuffer('image/png'));
console.log('✓ 讲解构图预览 →', out);
