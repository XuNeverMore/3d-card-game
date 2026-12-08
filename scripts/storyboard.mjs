/**
 * 分镜预览图（Storyboard）：在 Node 里用 three 的数学重放 compileTimeline，
 * 把卡牌四边形投影到 2D 画布并用仿射贴图绘制（两个三角形分别映射），
 * 用来验证机位、布局、讲解位与时间轴是否如预期。
 *
 *   node scripts/storyboard.mjs [输出目录] [帧间隔秒]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as THREE from 'three';
import { compileTimeline } from '../src/core/timeline.ts';
import { parseProject } from '../src/core/validate.ts';
import { samples } from '../lib/samples.mjs';
import { renderCardPng } from '../lib/card-render.mjs';
import { registerFonts } from '../lib/fonts.mjs';

// 中文必须先注册字体，否则分镜图上的标题/字幕全是豆腐块
const FONTS = registerFonts();
const SERIF = `"${FONTS.serif}", serif`;
const SANS = `"${FONTS.sans}", sans-serif`;

const outDir = path.resolve(process.argv[2] || 'preview/storyboard');
const step = Number(process.argv[3] || 3);
const sampleId = process.argv[4] || 'chibi';
const aspectArg = process.argv[5]; // 可选：覆盖画幅，例如 9:16
fs.mkdirSync(outDir, { recursive: true });

const sample = samples.find((x) => x.id === sampleId) ?? samples[0];
const parsed = parseProject(sample.project);
if (!parsed.ok) {
  console.error(parsed.issues);
  process.exit(1);
}
const project = parsed.project;
if (aspectArg) project.deck.stage.aspect = aspectArg;
const timeline = compileTimeline(project);

// 帧尺寸跟随项目画幅（竖屏样例出竖屏分镜）
const RATIO = project.deck.stage.aspect === '9:16' ? 9 / 16
  : project.deck.stage.aspect === '4:5' ? 4 / 5
    : project.deck.stage.aspect === '1:1' ? 1 : 16 / 9;
const FW = RATIO < 1 ? Math.round(300 * RATIO) : 480;
const FH = RATIO < 1 ? 300 : 270;
const camera = new THREE.PerspectiveCamera(34, FW / FH, 0.1, 400);
const W = 1.56;
const H = 2.2;

const textures = new Map();
for (const card of project.deck.cards) {
  const png = await renderCardPng(card, { palette: project.deck.stage.palette });
  textures.set(card.id, await loadImage(png));
}

const frames = [];
for (let t = 0; t <= timeline.duration; t += step) frames.push(t);

const cols = Math.min(4, frames.length);
const rows = Math.ceil(frames.length / cols);
const PAD = 8;
const sheet = createCanvas(cols * (FW + PAD) + PAD, rows * (FH + PAD + 18) + PAD);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#0b0a09';
sctx.fillRect(0, 0, sheet.width, sheet.height);

const SKY = {
  dawn: ['#2a2a3c', '#6b4a3a'],
  day: ['#3a4450', '#8a8070'],
  dusk: ['#2a1c18', '#6b3a24'],
  night: ['#0a0e18', '#161a24'],
};

function projectPoint(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return [((v.x + 1) / 2) * FW, ((1 - v.y) / 2) * FH, v.z];
}

/** 用两个三角形做仿射贴图，近似透视（比包围盒准确得多） */
function drawQuad(ctx, img, pts) {
  const [p0, p1, p2, p3] = pts;
  const iw = img.width;
  const ih = img.height;
  const drawTri = (a, b, c, ua, ub, uc) => {
    const denom = (ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1]);
    if (Math.abs(denom) < 1e-6) return;
    const a11 = ((b[0] - a[0]) * (uc[1] - ua[1]) - (c[0] - a[0]) * (ub[1] - ua[1])) / denom;
    const a21 = ((b[1] - a[1]) * (uc[1] - ua[1]) - (c[1] - a[1]) * (ub[1] - ua[1])) / denom;
    const a12 = ((c[0] - a[0]) * (ub[0] - ua[0]) - (b[0] - a[0]) * (uc[0] - ua[0])) / denom;
    const a22 = ((c[1] - a[1]) * (ub[0] - ua[0]) - (b[1] - a[1]) * (uc[0] - ua[0])) / denom;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a11, a21, a12, a22, a[0] - a11 * ua[0] - a12 * ua[1], a[1] - a21 * ua[0] - a22 * ua[1]);
    ctx.drawImage(img, 0, 0, iw, ih);
    ctx.restore();
  };
  // 卡面 UV：左上(0,0) 右上(1,0) 右下(1,1) 左下(0,1)
  const u0 = [0, 0];
  const u1 = [iw, 0];
  const u2 = [iw, ih];
  const u3 = [0, ih];
  drawTri(p0, p1, p2, u0, u1, u2);
  drawTri(p0, p2, p3, u0, u2, u3);
}

for (let fi = 0; fi < frames.length; fi++) {
  const t = frames[fi];
  const st = timeline.stateAt(t);
  camera.fov = st.camera.fov;
  camera.aspect = st.aspect ?? FW / FH;
  camera.position.set(st.camera.px, st.camera.py, st.camera.pz);
  camera.lookAt(st.camera.tx, st.camera.ty, st.camera.tz);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  const frame = createCanvas(FW, FH);
  const ctx = frame.getContext('2d');

  // 天空 + 地面
  const sky = SKY[st.timeOfDay] ?? SKY.dusk;
  const g = ctx.createLinearGradient(0, 0, 0, FH);
  g.addColorStop(0, sky[0]);
  g.addColorStop(1, sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FW, FH);

  // 沙盘（半径 13.4 的圆盘投影）
  ctx.beginPath();
  for (let a = 0; a <= 64; a++) {
    const ang = (a / 64) * Math.PI * 2;
    const p = projectPoint(Math.cos(ang) * 13.4, 0, Math.sin(ang) * 13.4);
    if (a === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
  ctx.fillStyle = st.terrain === 'desert' ? 'rgba(96,80,50,.9)'
    : st.terrain === 'sea' ? 'rgba(26,52,62,.92)'
      : st.terrain === 'river' ? 'rgba(58,62,46,.9)'
        : 'rgba(52,48,38,.9)';
  ctx.fill();

  const cards = st.cards.slice().sort((a, b) => b.z - a.z);
  for (const c of cards) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(c.rx, c.ry, 0, 'YXZ'));
    m.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(c.s, c.s, c.s));
    const pts = [[-W / 2, -H / 2, 0], [W / 2, -H / 2, 0], [W / 2, H / 2, 0], [-W / 2, H / 2, 0]]
      .map((p) => {
        const v = new THREE.Vector3(...p).applyMatrix4(m);
        return projectPoint(v.x, v.y, v.z);
      });
    if (pts.some((p) => p[2] > 1)) continue;
    ctx.save();
    ctx.globalAlpha = c.o;
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 10;
    const tex = textures.get(c.cardId);
    if (tex) drawQuad(ctx, tex, pts);
    ctx.restore();
    if (c.focused) {
      ctx.strokeStyle = 'rgba(232,201,138,.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.stroke();
    }
  }

  if (st.focus.panel > 0.05) {
    ctx.save();
    ctx.globalAlpha = st.focus.panel * 0.9;
    ctx.fillStyle = 'rgba(232,201,138,.85)';
    ctx.fillRect(FW * 0.6, FH * 0.26, 2, FH * 0.46);
    const card = project.deck.cards.find((c) => c.id === st.focus.cardId);
    ctx.fillStyle = 'rgba(242,231,210,.95)';
    ctx.font = `600 14px ${SERIF}`;
    ctx.fillText(card?.name ?? '', FW * 0.63, FH * 0.31);
    ctx.fillStyle = 'rgba(200,190,170,.55)';
    for (let l = 0; l < 9; l++) {
      ctx.fillRect(FW * 0.63, FH * 0.36 + l * 10, FW * 0.24 * (0.55 + ((l * 7) % 5) / 12), 2);
    }
    ctx.restore();
  }

  if (st.caption) {
    ctx.save();
    ctx.globalAlpha = st.caption.alpha;
    ctx.fillStyle = 'rgba(245,236,219,.95)';
    ctx.font = `13px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(st.caption.text.slice(0, 26), FW / 2, FH * 0.9);
    ctx.restore();
  }

  if (st.title && st.title.alpha > 0.05) {
    ctx.save();
    ctx.globalAlpha = st.title.alpha;
    ctx.fillStyle = 'rgba(5,4,3,.72)';
    ctx.fillRect(0, 0, FW, FH);
    ctx.fillStyle = '#f2e7d2';
    ctx.font = `700 38px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.fillText(st.title.title, FW / 2, FH * 0.47);
    ctx.font = `12px ${SANS}`;
    ctx.fillStyle = '#c9a86a';
    ctx.fillText(st.title.subtitle ?? '', FW / 2, FH * 0.57);
    if (st.title.lines?.length) {
      ctx.font = `11px ${SANS}`;
      ctx.fillStyle = 'rgba(230,220,200,.7)';
      st.title.lines.forEach((l, i) => ctx.fillText(l, FW / 2, FH * 0.66 + i * 15));
    }
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(201,168,106,.8)';
  ctx.font = '10px monospace';
  ctx.fillText(`t=${t.toFixed(1)}s  beat ${st.beatIndex + 1}`, 6, 13);
  ctx.fillStyle = 'rgba(170,160,140,.55)';
  ctx.fillText(`${st.weather}/${st.terrain}/${st.timeOfDay}`, 6, FH - 6);

  const x = PAD + (fi % cols) * (FW + PAD);
  const y = PAD + Math.floor(fi / cols) * (FH + PAD + 18);
  sctx.drawImage(frame, x, y);
  sctx.fillStyle = 'rgba(200,190,170,.7)';
  sctx.font = '10px monospace';
  const b = timeline.beats[st.beatIndex];
  sctx.fillText(`${t.toFixed(1)}s · ${b?.beat.type ?? ''}`, x + 2, y + FH + 13);
}

const out = path.join(outDir, `storyboard-${Date.now()}.png`);
fs.writeFileSync(out, sheet.toBuffer('image/png'));
console.log(`✓ ${frames.length} 帧 · ${timeline.duration.toFixed(1)}s → ${out}`);
