import * as THREE from 'three';
import { CARD_WORLD_W, CARD_WORLD_H, CARD_CORNER_RATIO, CARD_THICKNESS } from '../core/cardMetrics';
import { CARD_W, edgeScale } from '../fx/burnPattern';

/** 保留烧蚀前缘与原轮廓之间的卡纸。正背面、投影和鼠标拾取都使用这份几何。 */
export function createBurnGeometry() {
  const segments = 320;
  const halfW = CARD_WORLD_W / 2;
  const halfH = CARD_WORLD_H / 2;
  const corner = CARD_WORLD_W * CARD_CORNER_RATIO;
  const rays = Array.from({ length: segments }, (_, i) => {
    const angle = 2 * Math.PI * i / segments;
    const x = Math.cos(angle), y = Math.sin(angle);
    const dx = Math.abs(x), dy = Math.abs(y);
    let limit = Math.min(halfW / dx, halfH / dy);
    // 击中圆角时，沿同一射线求与圆弧的外侧交点。
    const cx = halfW - corner, cy = halfH - corner;
    if (limit * dx > cx && limit * dy > cy) {
      const along = cx * dx + cy * dy;
      limit = along + Math.sqrt(Math.max(0, along * along - cx * cx - cy * cy + corner * corner));
    }
    return { x, y, limit, rate: edgeScale(-angle) * CARD_WORLD_W / CARD_W };
  });
  const geometry = new THREE.BufferGeometry();
  // 每条射线四对顶点，分属正面、背面、外侧壁和孔洞侧壁。
  const positions = new THREE.Float32BufferAttribute(new Float32Array(segments * 8 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const normals = new THREE.Float32BufferAttribute(new Float32Array(segments * 8 * 3), 3);
  const uvs = new THREE.Float32BufferAttribute(new Float32Array(segments * 8 * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const indices: number[] = [];
  for (const [pair, material] of [[0, 4], [2, 5], [4, 0], [6, 0]]) {
    const start = indices.length;
    for (let i = 0; i < segments; i++) {
      const a = i * 8 + pair, b = (i + 1) % segments * 8 + pair;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
    }
    geometry.addGroup(start, indices.length - start, material);
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('normal', normals);
  geometry.setAttribute('uv', uvs);
  rays.forEach(({ x, y }, i) => {
    for (let j = 0; j < 2; j++) {
      normals.setXYZ(i * 8 + j, 0, 0, 1);
      normals.setXYZ(i * 8 + 2 + j, 0, 0, -1);
      normals.setXYZ(i * 8 + 4 + j, x, y, 0);
      normals.setXYZ(i * 8 + 6 + j, -x, -y, 0);
    }
  });
  let lastRadius = -1;
  function update(radius: number) {
    if (radius === lastRadius) return;
    lastRadius = radius;
    let hasPaper = false;
    rays.forEach(({ x, y, limit, rate }, i) => {
      const inner = Math.min(radius * rate, limit);
      const remains = inner < limit;
      hasPaper ||= remains;
      const z = remains ? CARD_THICKNESS / 2 : 0;
      const a = i * 8;
      const ix = x * inner, iy = y * inner, ox = x * limit, oy = y * limit;
      positions.setXYZ(a, ix, iy, z);         positions.setXYZ(a + 1, ox, oy, z);
      positions.setXYZ(a + 2, ox, oy, -z);    positions.setXYZ(a + 3, ix, iy, -z);
      positions.setXYZ(a + 4, ox, oy, z);     positions.setXYZ(a + 5, ox, oy, -z);
      positions.setXYZ(a + 6, ix, iy, -z);    positions.setXYZ(a + 7, ix, iy, z);
      uvs.setXY(a, 0.5 + ix / CARD_WORLD_W, 0.5 + iy / CARD_WORLD_H);
      uvs.setXY(a + 1, 0.5 + ox / CARD_WORLD_W, 0.5 + oy / CARD_WORLD_H);
      uvs.setXY(a + 2, 0.5 - ox / CARD_WORLD_W, 0.5 + oy / CARD_WORLD_H);
      uvs.setXY(a + 3, 0.5 - ix / CARD_WORLD_W, 0.5 + iy / CARD_WORLD_H);
    });
    positions.needsUpdate = true;
    uvs.needsUpdate = true;
    geometry.setDrawRange(0, hasPaper ? indices.length : 0);
  }
  update(0);
  geometry.computeBoundingSphere();
  return { geometry, update };
}
