import fs from 'node:fs';
import { sample } from './src/simulator/animation.ts';
const doc = JSON.parse(fs.readFileSync('D:/vibe_videos/王忠嗣/人物卡分镜/S13-three-factions.json', 'utf8'));
const track = doc.state.animation.tracks.find((t) => t.target === 'card:actor-wang' && t.property === 's');
console.log('keys', JSON.stringify(track.keys));
for (const f of [88, 90, 96, 102, 108, 114, 120, 126]) {
  console.log('f' + f, 's =', sample(track, f, 0.75).toFixed(4));
}
