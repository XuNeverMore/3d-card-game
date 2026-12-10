/**
 * 穿模检查：逐帧把每张卡当作一块带朝向的矩形，检测两两是否真正互相穿透。
 * 判据：把 A 面上 5×5 采样点投到 B 的局部坐标系，若 |局部 z| 很小且落在 B 的矩形内 → 相交/相贴。
 * 用法：node --import tsx scripts/check-clip.mjs [存档 id]
 *       默认检查主存档「卡牌汇聚 · 扇形展开」。
 */
import { store } from '../lib/store.mjs';
import { sample } from '../src/simulator/animation.ts';

const SAVE_ID = process.argv[2] || 'wang-zhongsi-cards-fan';
const save = store.getSimulatorSave(SAVE_ID);
if (!save) throw new Error('存档不存在：' + SAVE_ID);
console.log(`[${SAVE_ID}]`);
const st = save.state;
const CARD_W = 1.56;
const CARD_H = CARD_W / (2 / 3);
const EPS = 0.012; // 卡牌“厚度”容差

const trackOf = (id, p) => st.animation.tracks.find((t) => t.target === 'card:' + id && t.property === p);

const cards = st.cards.map((c) => ({
  id: c.id,
  name: c.card.name,
  get: (p) => sample(trackOf(c.id, p), 0, c[p]),
}));

function frame(f) {
  return cards.map((c) => {
    const s = sample(trackOf(c.id, 's'), f, 1);
    const w = CARD_W * s, h = CARD_H * s;
    const ry = sample(trackOf(c.id, 'ry'), f, 0);
    const rz = sample(trackOf(c.id, 'rz'), f, 0);
    const cx = sample(trackOf(c.id, 'x'), f, 0);
    const cy = sample(trackOf(c.id, 'y'), f, 0);
    const cz = sample(trackOf(c.id, 'z'), f, 0);
    const ax = [Math.cos(ry) * Math.cos(rz), Math.sin(rz), -Math.sin(ry) * Math.cos(rz)];
    const ay = [-Math.cos(ry) * Math.sin(rz), Math.cos(rz), Math.sin(ry) * Math.sin(rz)];
    const an = [Math.sin(ry), 0, Math.cos(ry)];
    return { id: c.id, name: c.name, c: [cx, cy, cz], ax, ay, an, hw: w / 2, hh: h / 2 };
  });
}

const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];

function penetrates(a, b) {
  // 先用 Z 方向的包围盒粗筛（两者都在各自 z 区间内，区间不交则必不相交）
  const half = (o) => Math.abs(o.hw * o.ax[2]) + Math.abs(o.hh * o.ay[2]);
  const az = [a.c[2] - half(a), a.c[2] + half(a)];
  const bz = [b.c[2] - half(b), b.c[2] + half(b)];
  if (az[1] < bz[0] || bz[1] < az[0]) return 0;

  const test = (src, dst) => {
    let worst = 0;
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const u = (i / 2) * src.hw, v = (j / 2) * src.hh;
        const p = [
          src.c[0] + src.ax[0] * u + src.ay[0] * v,
          src.c[1] + src.ax[1] * u + src.ay[1] * v,
          src.c[2] + src.ax[2] * u + src.ay[2] * v,
        ];
        const d = sub(p, dst.c);
        const n = dot(d, dst.an);
        if (Math.abs(n) > EPS) continue;
        const lx = dot(d, dst.ax), ly = dot(d, dst.ay);
        if (Math.abs(lx) <= dst.hw && Math.abs(ly) <= dst.hh) worst = Math.max(worst, 1 - Math.abs(n) / EPS);
      }
    }
    return worst;
  };
  return Math.max(test(a, b), test(b, a));
}

let hits = [];
for (let f = 0; f <= st.animation.duration; f++) {
  const pose = frame(f);
  for (let i = 0; i < pose.length; i++) {
    for (let j = i + 1; j < pose.length; j++) {
      const p = penetrates(pose[i], pose[j]);
      if (p > 0) hits.push({ f, pair: pose[i].name + '(' + pose[i].id.slice(6) + ')×' + pose[j].name + '(' + pose[j].id.slice(6) + ')', depth: p });
    }
  }
}

if (!hits.length) {
  console.log('穿模检查：全片 0 处相交');
} else {
  const byPair = new Map();
  for (const h of hits) byPair.set(h.pair, (byPair.get(h.pair) ?? 0) + 1);
  console.log(`穿模检查：${hits.length} 帧次相交，涉及 ${byPair.size} 对卡牌`);
  const frames = [...new Set(hits.map((h) => h.f))];
  console.log('受影响帧段：' + frames.filter((f, i) => i === 0 || f - frames[i - 1] > 2).join(' '));
  [...byPair.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([k, n]) => console.log(`  ${k} × ${n} 帧`));
}
