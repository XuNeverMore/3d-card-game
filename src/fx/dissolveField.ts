// 面片、投影与粒子共享脱落时刻。大尺度噪声决定脉络，细噪声打散边缘。
export const dissolveField = `
float releasePhase(vec2 uv) {
  vec2 p = uv * metric;
  float cloud = fbm(p * 4.4 + vec2(7.1, 2.8));
  float grain = noise(p * 104.0);
  float order = 0.49 * (1.0 - uv.y) + 0.38 * cloud + 0.13 * grain;
  return mix(0.055, 0.67, smoothstep(0.09, 0.88, order));
}
`;
