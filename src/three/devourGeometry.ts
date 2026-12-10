import * as THREE from 'three';
import { CARD_CORNER_RATIO, CARD_THICKNESS, CARD_WORLD_H as H, CARD_WORLD_W as W } from '../core/cardMetrics';
import { mulberry32 } from '../core/random';

// 坐标以卡宽为单位，保持三个侵蚀源的距离和灰烬尺寸成比例。
const sources = [[-0.23, 0.24 * H / W], [0.25, 0.03 * H / W], [-0.12, -0.26 * H / W]];
function releaseTime(x: number, y: number) {
  let first = Infinity;
  for (const [cx, cy] of sources) {
    const dx = x / W - cx, dy = y / W - cy;
    const angle = Math.atan2(dy, dx);
    const lobes = 1 + 0.13 * Math.sin(5 * angle + cx * 13) + 0.065 * Math.sin(11 * angle + cy * 17);
    first = Math.min(first, Math.hypot(dx, dy) / lobes);
  }
  return 0.3 + 6.6 * Math.max(0, first - 0.025);
}

type Point = { x: number; y: number; row: number; col: number };
type Fragment = { vertices: Point[]; x: number; y: number; release: number; seed: number };

/** 卡面和灰烬由相同的小片组成。按脱落时间排序后，修改绘制区间即可打开三个贯穿的孔。 */
export function createDevourGeometry() {
  const random = mulberry32(0xdec0a);
  const cols = 48, rows = Math.round(cols * H / W);
  const corner = W * CARD_CORNER_RATIO;
  const grid = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: cols + 1 }, (_, col): Point => {
      const v = row + (row === 0 || row === rows ? 0 : (random() - 0.5) * 0.52);
      const y = (v / rows - 0.5) * H;
      const dy = Math.max(0, Math.abs(y) - (H / 2 - corner));
      const halfWidth = W / 2 - corner + Math.sqrt(Math.max(0, corner * corner - dy * dy));
      const u = col + (col === 0 || col === cols ? 0 : (random() - 0.5) * 0.52);
      return { x: (2 * u / cols - 1) * halfWidth, y, row, col };
    }));

  const fragments: Fragment[] = [];
  function triangle(a: Point, b: Point, c: Point) {
    const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3;
    fragments.push({ vertices: [a, b, c], x, y, release: releaseTime(x, y), seed: random() });
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const a = grid[row][col], b = grid[row][col + 1];
      const c = grid[row + 1][col + 1], d = grid[row + 1][col];
      if (random() < 0.5) {
        triangle(a, b, c);
        triangle(a, c, d);
      } else {
        triangle(a, b, d);
        triangle(b, c, d);
      }
    }
  }
  fragments.sort((a, b) => a.release - b.release);
  const paper = new THREE.BufferGeometry();
  const ash = new THREE.BufferGeometry();
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
  const ashOrigins: number[] = [], ashMotion: number[] = [], edgeTimes: number[] = [];
  const z = CARD_THICKNESS / 2;
  for (const side of [1, -1]) {
    const start = positions.length / 3;
    for (const f of fragments) {
      for (let j = 0; j < 3; j++) {
        const p = f.vertices[side === 1 ? j : 2 - j];
        positions.push(p.x, p.y, side * z);
        normals.push(0, 0, side);
        uvs.push(0.5 + side * p.x / W, 0.5 + p.y / H);
        if (side === 1) {
          ashOrigins.push(p.x, p.y, 0);
          ashMotion.push(f.x, f.y, f.release, f.seed);
        }
      }
    }
    paper.addGroup(start, fragments.length * 3, side === 1 ? 4 : 5);
  }
  const edgeStart = positions.length / 3;
  for (const f of fragments) {
    f.vertices.forEach((a, j) => {
      const b = f.vertices[(j + 1) % 3];
      const boundary = (a.col === b.col && (a.col === 0 || a.col === cols))
        || (a.row === b.row && (a.row === 0 || a.row === rows));
      if (!boundary) return;
      const nx = b.y - a.y, ny = a.x - b.x, length = Math.hypot(nx, ny);
      for (const [p, depth] of [[a, z], [a, -z], [b, -z], [a, z], [b, -z], [b, z]] as const) {
        positions.push(p.x, p.y, depth);
        normals.push(nx / length, ny / length, 0);
        uvs.push(0, 0);
      }
      edgeTimes.push(f.release);
    });
  }
  paper.addGroup(edgeStart, edgeTimes.length * 6, 0);
  paper.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  paper.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  paper.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  ash.setAttribute('position', new THREE.Float32BufferAttribute(ashOrigins, 3));
  ash.setAttribute('aMotion', new THREE.Float32BufferAttribute(ashMotion, 4));

  const times = fragments.map((f) => f.release);
  const maxLife = 1.8;
  function countReleased(list: number[], time: number) {
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (list[mid] <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function update(time: number) {
    const released = countReleased(times, time);
    for (let face = 0; face < 2; face++) {
      paper.groups[face].start = (face * times.length + released) * 3;
      paper.groups[face].count = (times.length - released) * 3;
    }
    const edges = countReleased(edgeTimes, time);
    paper.groups[2].start = edgeStart + edges * 6;
    paper.groups[2].count = (edgeTimes.length - edges) * 6;
    const expired = countReleased(times, time - maxLife);
    ash.setDrawRange(expired * 3, (released - expired) * 3);
  }
  update(0);
  return { paper, ash, update, maxLife, cycle: times[times.length - 1] + maxLife + 0.35 };
}
