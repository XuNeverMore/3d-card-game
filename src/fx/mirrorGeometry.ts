import * as THREE from 'three';
import { CARD_WORLD_H as H, CARD_WORLD_W as W } from '../core/cardMetrics';

// Shared vertices on successive rings keep the fracture lines watertight until release.
export function mirrorGeometry() {
  const impact = new THREE.Vector2(-0.09, 0.17);
  const corners = [
    new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5),
    new THREE.Vector2(0.5, 0.5), new THREE.Vector2(-0.5, 0.5),
  ];
  let seed = 713;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const border = corners.flatMap((corner, side) => [0, 1, 2].map(i =>
    corner.clone().lerp(corners[(side + 1) % 4], (i + (i ? random() * 0.6 - 0.3 : 0)) / 3)));
  const rings = [0.25, 0.59].map(radius => border.map(point =>
    impact.clone().lerp(point, radius + (random() - 0.5) * 0.14)));
  rings.push(border);
  const positions: number[] = [], uvs: number[] = [], edges: number[] = [];
  const centers: number[] = [], seeds: number[] = [];
  rings.forEach((ring, layer) => ring.forEach((point, i) => {
    const j = (i + 1) % ring.length;
    const polygon = layer ? [rings[layer - 1][i], point, ring[j], rings[layer - 1][j]]
      : [impact, point, ring[j]];
    const center = polygon.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(polygon.length);
    const variation = [random(), random(), random()];
    // A fan around the center interpolates distance from each real cut edge.
    polygon.forEach((a, k) => {
      const b = polygon[(k + 1) % polygon.length];
      const side = b.clone().sub(a);
      const distance = Math.abs(side.cross(center.clone().sub(a))) / Math.hypot(side.x, side.y * H / W) * H / W;
      edges.push(distance, 0, 0);
      for (const p of [center, a, b]) {
        positions.push(p.x * W, p.y * H, 0);
        uvs.push(p.x + 0.5, p.y + 0.5);
        centers.push(center.x * W, center.y * H);
        seeds.push(...variation);
      }
    });
  }));
  const geometry = new THREE.BufferGeometry();
  for (const [name, values, size] of [
    ['position', positions, 3], ['uv', uvs, 2], ['cutDistance', edges, 1],
    ['shardCenter', centers, 2], ['variation', seeds, 3],
  ] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  geometry.computeVertexNormals();
  return geometry;
}

export const mirrorVertex = `
attribute float cutDistance;
attribute vec2 shardCenter;
attribute vec3 variation;
varying float vCut;
varying float vTilt;
uniform float uPhase;
`;

export const moveMirrorShard = `
vCardUV = uv;
vCut = cutDistance;
float age = max(0.0, (uPhase - 0.42 - variation.x * 0.12) / 0.58);
float tilt = age * (variation.y - 0.5) * 5.8;
float spin = age * (variation.z - 0.5) * 2.7;
vec2 delta = position.xy - shardCenter;
transformed.z += delta.x * sin(tilt);
delta.x *= cos(tilt);
transformed.xy = shardCenter + mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * delta;
transformed.x += age * (variation.y - 0.5) * ${W.toFixed(6)} * 0.46;
transformed.y -= age * age * ${H.toFixed(6)} * 2.8;
vTilt = abs(sin(tilt));
`;
