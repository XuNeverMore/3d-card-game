/**
 * 场景与地形预览（离线、无浏览器）。
 *
 * 用纯数学重放「一盏太阳 + 天光」的朗伯着色，把低多边形地形网格与讲解位的卡牌
 * 按 focusPose 的机位投影出来，输出 PNG。用来在没有 WebGL 的环境里判断：
 *   · 自然光够不够亮、地貌看不看得清
 *   · 低多边形折面、山脉、河流是否成立
 *   · 卡牌外圈的「荧光边缘」是不是贴着轮廓（而不是一块黄框）
 *
 *   node --import tsx scripts/terrain-mock.mjs [outdir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as THREE from 'three';
import { samples } from '../lib/samples.mjs';
import { renderCardPng } from '../lib/card-render.mjs';
import { registerFonts } from '../lib/fonts.mjs';
import { focusPose, FOCUS_CARD } from '../src/three/cameraScript.ts';
import { CARD_W, CARD_H } from '../src/core/layout.ts';
import { TERRAIN_COLORS, terrainHeight, terrainFaceColor, TERRAIN_RADIUS, WATER_LEVEL } from '../src/three/terrain.ts';
import { GLOW_BAND, drawGlowEdge, glowCanvasSize } from '../src/three/glowEdge.ts';
import { PALETTE_META } from '../src/core/schema.ts';
import { drawQuad } from './lib/quad.mjs';

const outDir = path.resolve(process.argv[2] || 'preview/terrain');
fs.mkdirSync(outDir, { recursive: true });
registerFonts();

const FW = 1280;
const FH = 720;
const ASPECT = FW / FH;

// —— 与 Scene.tsx 同一套光照参数（改那里时这里要跟着改）——
const TIME = { day: { sun: [-5.5, 10.5, 4.5], intensity: 3.8, color: '#fff6e6' }, dusk: { sun: [-8.5, 4.6, -2.6], intensity: 3.2, color: '#ffc493' } };
const SKY = '#b9c8d8';
const GROUND_LIGHT = '#8d7f66';

const poseFor = poseCamera();
function poseCamera() {
  const pose = focusPose(ASPECT);
  const cam = new THREE.PerspectiveCamera(pose.fov, ASPECT, 0.1, 400);
  cam.position.set(pose.px, pose.py, pose.pz);
  cam.lookAt(pose.tx, pose.ty, pose.tz);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

const camPose = focusPose(ASPECT);
const camPos = new THREE.Vector3(camPose.px, camPose.py, camPose.pz);
const camDir = new THREE.Vector3(camPose.tx - camPose.px, camPose.ty - camPose.py, camPose.tz - camPose.pz).normalize();
/** 近平面之后（相机背后）的顶点会被投影成天文数字，预览里必须先剔除 */
const visible = (v) => new THREE.Vector3().subVectors(v, camPos).dot(camDir) > 0.35;

const project = (v) => {
  const p = v.clone().project(poseFor);
  return [((p.x + 1) / 2) * FW, ((1 - p.y) / 2) * FH, p.z];
};

/** 极坐标低多边形三角网（与 terrain.ts 的 buildPointSet/triangulate 同构，简化为预览版） */
function buildMesh(kind, seed = 11, rings = 11, innerSegments = 44) {
  let s = (seed * 2654435761) >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts = [{ x: 0, z: 0 }];
  const ringIdx = [[0]];
  for (let ring = 1; ring <= rings; ring++) {
    const t = ring / rings;
    const radius = TERRAIN_RADIUS * Math.pow(t, 0.82);
    const segments = Math.round(innerSegments * Math.max(0.35, t * 1.25));
    const offset = (ring % 2) * (Math.PI / segments);
    const group = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2 + offset;
      const isEdge = ring === rings;
      const jr = isEdge ? 1 : 1 + (rand() - 0.5) * 0.34;
      const ja = isEdge ? 0 : (rand() - 0.5) * (Math.PI * 2 / segments) * 0.7;
      pts.push({ x: Math.cos(a + ja) * radius * jr, z: Math.sin(a + ja) * radius * jr });
      group.push(pts.length - 1);
    }
    ringIdx.push(group);
  }
  const tris = [];
  const first = ringIdx[1];
  for (let i = 0; i < first.length; i++) tris.push([0, first[i], first[(i + 1) % first.length]]);
  for (let ring = 1; ring < rings; ring++) {
    const inner = ringIdx[ring];
    const outer = ringIdx[ring + 1];
    const ratio = outer.length / inner.length;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i];
      const b = inner[(i + 1) % inner.length];
      const oStart = Math.floor(i * ratio);
      const oEnd = Math.max(oStart + 1, Math.floor((i + 1) * ratio));
      for (let k = oStart; k < oEnd; k++) {
        const c0 = outer[k % outer.length];
        const c1 = outer[(k + 1) % outer.length];
        if (rand() > 0.5) { tris.push([a, c0, c1]); tris.push([a, c1, b]); }
        else { tris.push([a, c0, b]); tris.push([c0, c1, b]); }
      }
    }
  }
  const heights = pts.map((p) => terrainHeight(kind, p.x, p.z, seed));
  return { pts, tris, heights };
}

/**
 * 与 three 的 MeshStandardMaterial 同构的漫反射项：
 *   diffuse = albedo/π × (sun·NdotL·intensity + ambient + hemisphere)
 * 少了这个 1/π，预览会直接过曝成一片白。
 */
function lambert(normal, sunDir) {
  const up = (normal.y + 1) / 2;
  const sky = new THREE.Color(SKY).multiplyScalar(up * 1.0);
  const gnd = new THREE.Color(GROUND_LIGHT).multiplyScalar((1 - up) * 1.0);
  const amb = new THREE.Color('#efe6d6').multiplyScalar(0.32);
  const ndl = Math.max(0, normal.dot(sunDir));
  const sun = new THREE.Color(TIME.day.color).multiplyScalar(ndl * TIME.day.intensity);
  const k = 1 / Math.PI;
  return {
    r: (sky.r + gnd.r + amb.r + sun.r) * k,
    g: (sky.g + gnd.g + amb.g + sun.g) * k,
    b: (sky.b + gnd.b + amb.b + sun.b) * k,
  };
}

function tone(r, g, b) {
  // ACES 近似 + 曝光，与 THREE.ACESFilmicToneMapping 的观感接近
  const x = 1.05;
  const f = (v) => {
    v *= x;
    const a = 2.51, bb = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return Math.min(1, Math.max(0, (v * (a * v + bb)) / (v * (c * v + d) + e)));
  };
  return [f(r), f(g), f(b)].map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255));
}

function paintTerrain(ctx, kind, sunDir) {
  const c = TERRAIN_COLORS[kind];
  const { pts, tris, heights } = buildMesh(kind);
  const waterLevel = kind === 'sea' ? WATER_LEVEL.sea : kind === 'river' ? WATER_LEVEL.river : null;

  // 天空 / 远景
  const sky = ctx.createLinearGradient(0, 0, 0, FH);
  sky.addColorStop(0, '#8fa3b6');
  sky.addColorStop(0.55, '#cfc9b6');
  sky.addColorStop(1, '#b9ae95');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, FW, FH);

  const faces = tris.map((tri) => {
    const p0 = new THREE.Vector3(pts[tri[0]].x, heights[tri[0]], pts[tri[0]].z);
    const p1 = new THREE.Vector3(pts[tri[1]].x, heights[tri[1]], pts[tri[1]].z);
    const p2 = new THREE.Vector3(pts[tri[2]].x, heights[tri[2]], pts[tri[2]].z);
    const n = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).normalize();
    if (n.y < 0) n.negate();
    const yAvg = (p0.y + p1.y + p2.y) / 3;
    // 画家算法：按面心到相机的距离由远到近画，避免低多边形山体互相穿插
    const centroid = new THREE.Vector3((p0.x + p1.x + p2.x) / 3, yAvg, (p0.z + p1.z + p2.z) / 3);
    const d = centroid.distanceTo(camPos);
    return { tri, n, yAvg, d, screen: [project(p0), project(p1), project(p2)] };
  }).filter((f) => visible(new THREE.Vector3(pts[f.tri[0]].x, heights[f.tri[0]], pts[f.tri[0]].z))
    && visible(new THREE.Vector3(pts[f.tri[1]].x, heights[f.tri[1]], pts[f.tri[1]].z))
    && visible(new THREE.Vector3(pts[f.tri[2]].x, heights[f.tri[2]], pts[f.tri[2]].z)))
    .sort((a, b) => b.d - a.d); // 远 → 近

  for (const f of faces) {
    const isWater = waterLevel !== null && f.yAvg < waterLevel + (kind === 'sea' ? 0.02 : 0.04);
    const lit = lambert(f.n, sunDir);
    const cx = (pts[f.tri[0]].x + pts[f.tri[1]].x + pts[f.tri[2]].x) / 3;
    const cz = (pts[f.tri[0]].z + pts[f.tri[1]].z + pts[f.tri[2]].z) / 3;
    const noise = 0.25 + 0.75 * (((cx * 13.13 + cz * 7.77) % 1) + 1) % 1 * 0.0; // 预览用固定噪声，实际由 fbm 给出
    const face = terrainFaceColor(kind, f.yAvg, noise);
    const base = new THREE.Color(
      isWater ? c.water : kind === 'river' && f.yAvg < WATER_LEVEL.river + 0.45 ? '#a8946f' : undefined,
    );
    if (!isWater && !(kind === 'river' && f.yAvg < WATER_LEVEL.river + 0.45)) base.setRGB(face.r, face.g, face.b);
    const shadeK = 1;
    const [r, g, b] = tone(lit.r * base.r * shadeK, lit.g * base.g * shadeK, lit.b * base.b * shadeK);
    ctx.beginPath();
    ctx.moveTo(f.screen[0][0], f.screen[0][1]);
    ctx.lineTo(f.screen[1][0], f.screen[1][1]);
    ctx.lineTo(f.screen[2][0], f.screen[2][1]);
    ctx.closePath();
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(20,18,14,.10)`; // 一圈极淡的描边，折面更清楚（对应 flatShading）
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // 水面半透明的覆盖层
  if (waterLevel !== null) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    for (const f of faces) {
      if (f.yAvg >= waterLevel + (kind === 'sea' ? 0.02 : 0.04)) continue;
      const q = f.screen.map(([x, y], i) => [x, y - Math.max(0, 0.4 - f.yAvg) * 2]);
      const w = new THREE.Vector3(pts[f.tri[0]].x, waterLevel, pts[f.tri[0]].z);
      const w2 = new THREE.Vector3(pts[f.tri[1]].x, waterLevel, pts[f.tri[1]].z);
      const w3 = new THREE.Vector3(pts[f.tri[2]].x, waterLevel, pts[f.tri[2]].z);
      const s = [project(w), project(w2), project(w3)];
      ctx.beginPath();
      ctx.moveTo(s[0][0], s[0][1]);
      ctx.lineTo(s[1][0], s[1][1]);
      ctx.lineTo(s[2][0], s[2][1]);
      ctx.closePath();
      const bottom = q.reduce((m, p) => Math.max(m, p[1]), 0);
      const grad = ctx.createLinearGradient(0, bottom - 30, 0, bottom + 20);
      grad.addColorStop(0, 'rgba(150,205,215,.9)');
      grad.addColorStop(1, 'rgba(50,110,130,.9)');
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  // 托盘边缘
  const ring = [];
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    ring.push(project(new THREE.Vector3(Math.cos(a) * (TERRAIN_RADIUS + 0.05), 0, Math.sin(a) * (TERRAIN_RADIUS + 0.05))));
  }
  ctx.beginPath();
  ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = 'rgba(180,150,100,.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 讲解位的卡牌 + 荧光边缘（与 CardMesh / CardViewer 同一套几何） */
async function paintCard(ctx, card, palette) {
  const png = await renderCardPng(card, { palette });
  const img = await loadImage(png);
  const s = FOCUS_CARD.s;
  const hw = (CARD_W * s) / 2;
  const hh = (CARD_H * s) / 2;
  const toScreen = (x, y) => {
    const v = new THREE.Vector3(FOCUS_CARD.x + x, FOCUS_CARD.y + y, FOCUS_CARD.z).project(poseFor);
    return [((v.x + 1) / 2) * FW, ((1 - v.y) / 2) * FH];
  };
  const quad = [toScreen(-hw, hh), toScreen(hw, hh), toScreen(hw, -hh), toScreen(-hw, -hh)];

  // 荧光边缘：先用同一份绘制函数生成贴图，再按卡牌四边形外扩一遍贴上去
  const gs = glowCanvasSize(512);
  const glowCanvas = createCanvas(gs.w, gs.h);
  const gctx = glowCanvas.getContext('2d');
  drawGlowEdge(gctx, PALETTE_META[palette].glow, 512);
  const glowImg = await loadImage(glowCanvas.toBuffer('image/png'));
  // 贴图里卡面只占中间 1/(1+2×BAND)，放大同比例后卡牌轮廓正好落在贴图亮芯上
  const cx = (quad[0][0] + quad[2][0]) / 2;
  const cy = (quad[0][1] + quad[2][1]) / 2;
  const expand = 1 + GLOW_BAND * 2;
  const outer = quad.map(([x, y]) => [cx + (x - cx) * expand, cy + (y - cy) * expand]);
  ctx.save();
  ctx.globalAlpha = 0.9;
  drawQuad(ctx, glowImg, outer);
  ctx.restore();

  drawQuad(ctx, img, quad);
}

const sunDir = new THREE.Vector3(...TIME.day.sun).normalize();

for (const [kind, palette, sampleId] of [['plain', 'ink', 'chibi'], ['ridge', 'slate', 'chibi'], ['river', 'jade', 'zhenghe'], ['sea', 'jade', 'zhenghe'], ['desert', 'gold', 'chibi']]) {
  const frame = createCanvas(FW, FH);
  const ctx = frame.getContext('2d');
  paintTerrain(ctx, kind, sunDir);
  const sample = samples.find((x) => x.id === sampleId) ?? samples[0];
  await paintCard(ctx, sample.project.deck.cards[0], palette);
  const out = path.join(outDir, `stage-${kind}.png`);
  fs.writeFileSync(out, frame.toBuffer('image/png'));
  console.log('✓', out);
}
