import fs from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
const [src, out, x, y, w, h] = process.argv.slice(2);
const img = await loadImage(fs.readFileSync(src));
const c = createCanvas(Number(w), Number(h));
c.getContext('2d').drawImage(img, -Number(x), -Number(y));
fs.writeFileSync(out, c.toBuffer('image/png'));
