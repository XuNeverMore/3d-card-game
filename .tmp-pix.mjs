import fs from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
const f = process.argv[2];
const img = await loadImage(fs.readFileSync(f));
const c = createCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0);
const pts = process.argv.slice(3).map(s => s.split(',').map(Number));
for (const [px, py] of pts) {
  const d = x.getImageData(px, py, 1, 1).data;
  console.log(px, py, '=>', d[0], d[1], d[2], d[3]);
}
