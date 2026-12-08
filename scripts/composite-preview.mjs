/**
 * 录制合成器的离线预览：用 @napi-rs/canvas 跑一遍 FrameCompositor，
 * 把"3D 画面 + 字幕 + 标题卡 + 讲解面板"合成结果输出成 PNG。
 * 用来在没有浏览器的环境里检查录制成片到底长什么样。
 *
 *   npx vite-node scripts/composite-preview.mjs [outdir] [sampleId] [aspect]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { compileTimeline } from '../src/core/timeline.ts';
import { parseProject } from '../src/core/validate.ts';
import { samples } from '../server/samples.mjs';
import { renderCardPng } from '../server/card-render.mjs';
import { FrameCompositor } from '../src/ui/compositor.ts';

const outDir = path.resolve(process.argv[2] || 'preview/composite');
const sampleId = process.argv[3] || 'chibi';
const aspectArg = process.argv[4] || '16:9';
fs.mkdirSync(outDir, { recursive: true });

// 注册中文字体（与服务端渲染卡面共用同一份注册逻辑）
const { registerFonts } = await import('../server/fonts.mjs');
registerFonts();

const proj = parseProject(structuredClone(samples.find((s) => s.id === sampleId)?.project ?? samples[0].project)).project;
proj.deck.stage.aspect = aspectArg;
const tl = compileTimeline(proj);

// 假 document / 假 3D 源画布，让 FrameCompositor 在 Node 里跑起来
const main = createCanvas(1280, 720);
const g = main.getContext('2d');
g.fillStyle = '#1d2b28';
g.fillRect(0, 0, 1280, 720);
g.fillStyle = 'rgba(255,255,255,.08)';
g.fillRect(0, 430, 1280, 290); // 假沙盘
// @napi-rs/canvas 的 canvas 对象本身就支持 width/height 赋值 + getContext('2d')
globalThis.document = {
  createElement: (tag) => {
    if (tag !== 'canvas') throw new Error('only canvas');
    return createCanvas(2, 2);
  },
};

const ratio = { '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1 }[aspectArg] ?? 16 / 9;
// 直接把合成画布做出来（构造器会 document.createElement）
const comp = new FrameCompositor(main, { captions: true, aspect: ratio, letterbox: false });
const target = comp.canvas;

const W = 480;
const H = Math.round(W / ratio);
const times = [];
for (let t = 4; t < tl.duration - 2; t += tl.duration / 6) times.push(t);

const cols = Math.min(3, times.length);
const rows = Math.ceil(times.length / cols);
const sheet = createCanvas(cols * (W + 8) + 8, rows * (H + 8) + 8);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#0b0a09';
sctx.fillRect(0, 0, sheet.width, sheet.height);

// 合成帧用的是 main 画布的内容，这里直接复制一次，避免每帧重画 3D
for (let i = 0; i < times.length; i++) {
  const st = tl.stateAt(times[i]);
  const card = st.focus.cardId ? proj.deck.cards.find((c) => c.id === st.focus.cardId) ?? null : null;
  comp.draw(st, card);
  const img = await loadImage(target.toBuffer('image/png'));
  const x = 8 + (i % cols) * (W + 8);
  const y = 8 + Math.floor(i / cols) * (H + 8);
  sctx.drawImage(img, x, y, W, H);
  sctx.fillStyle = 'rgba(0,0,0,.6)';
  sctx.fillRect(x, y, 132, 18);
  sctx.fillStyle = '#e8c98a';
  sctx.font = '12px sans-serif';
  sctx.fillText(`t=${times[i].toFixed(0)}s ${st.caption ? 'caption' : st.title ? 'title' : st.focus.cardId ? 'focus' : ''}`, x + 6, y + 13);
}

const out = path.join(outDir, `composite-${aspectArg.replace(':', 'x')}-${Date.now()}.png`);
fs.writeFileSync(out, sheet.toBuffer('image/png'));
console.log('✓ 合成预览 →', out);
