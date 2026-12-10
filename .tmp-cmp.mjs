import fs from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
const [a,b] = process.argv.slice(2);
const load = async (f) => { const i=await loadImage(fs.readFileSync(f)); const c=createCanvas(i.width,i.height); c.getContext('2d').drawImage(i,0,0); return c.getContext('2d'); };
const A=await load(a), B=await load(b);
const pts=[[160,170],[200,190],[100,150],[250,250],[160,60],[160,220],[30,30],[300,300],[120,200],[220,210]];
for(const [x,y] of pts){const p=A.getImageData(x,y,1,1).data,q=B.getImageData(x,y,1,1).data;
  console.log(x,y,'blade',[...p].slice(0,3).join(','),'bg',[...q].slice(0,3).join(','),'diff',Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1])+Math.abs(p[2]-q[2]));}
