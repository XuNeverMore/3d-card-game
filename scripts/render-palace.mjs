import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { drawPalace } from '../public/stages/palace/scene.mjs';

const dir = new URL('../public/stages/palace/', import.meta.url);
const local = name => fileURLToPath(new URL(name, dir));
const camera = JSON.parse(await readFile(local('camera.json'), 'utf8'));
const [main, side] = await Promise.all(['main.png','side.png'].map(name => loadImage(local(name))));
const canvas = createCanvas(1920,1080);
const ctx = canvas.getContext('2d');
const strip = createCanvas(1200,225);
const stripCtx = strip.getContext('2d');
for (const [index, t] of [0,5,camera.duration].entries()) {
  drawPalace(ctx,{main,side},camera,t);
  stripCtx.drawImage(canvas, index*400,0,400,225);
}
await writeFile(local('shots.jpg'),strip.toBuffer('image/jpeg'));

const fps = 24;
const encoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
  '-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgba',
  '-video_size','1920x1080','-framerate',String(fps),'-i','pipe:0',
  '-c:v','libx264','-pix_fmt','yuv420p','-crf','19','-movflags','+faststart',local('palace.mp4')
], {stdio:['pipe','ignore','inherit']});
const completed = once(encoder,'close');
for (let i=0; i<Math.round(camera.duration*fps); i++) {
  drawPalace(ctx,{main,side},camera,i/fps);
  if (!encoder.stdin.write(canvas.data())) await once(encoder.stdin,'drain');
}
encoder.stdin.end();
const [status] = await completed;
if (status !== 0) throw new Error('Video encoder exited with status ' + status);
