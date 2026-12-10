import * as THREE from 'three';

export const burnFireField = `
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), f.x), f.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amplitude = 0.5;
  mat2 turn = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    sum += amplitude * noise(p);
    p = turn * p * 2.03 + vec2(13.7, 9.2);
    amplitude *= 0.5;
  }
  return sum;
}

float edgeScale(float angle) {
  return 1.0 + sin(angle * 7.0 + 0.8) * 0.065
    + sin(angle * 13.0 - 1.2) * 0.045 + sin(angle * 29.0) * 0.022;
}

vec4 sampleBurnFire(vec2 pixel, float uTime, float uRadius, float uIgnition) {
  vec2 flow = pixel * vec2(0.045, 0.032) + vec2(0.0, uTime * 2.8);
  vec2 warp = vec2(fbm(flow + vec2(0.0, uTime * 0.3)), fbm(flow + 6.7));
  float turbulence = fbm(flow + warp * 3.5);
  float detail = noise(flow * 4.0 + warp * 2.0);
  float density = 0.0;
  float rootHeat = 0.0;

  // 沿上升热流回溯卡面上的燃烧边界，让火柱脱离根部后仍向上翻卷。
  for (int i = 0; i < 12; i++) {
    float rise = float(i) * 5.5;
    float sway = (warp.x - 0.5) * (5.0 + rise * 0.55)
      + sin(uTime * 3.0 + pixel.y * 0.037) * rise * 0.08;
    vec2 origin = pixel + vec2(sway, rise);
    vec2 delta = origin - vec2(384.0, 238.0);
    float angle = atan(delta.y, delta.x);
    float distanceToEdge = abs(length(delta) - uRadius * edgeScale(angle));
    float insideCard = step(272.0, origin.x) * step(origin.x, 496.0)
      * step(70.0, origin.y) * step(origin.y, 406.0);
    float width = mix(5.5, 2.0, rise / 66.0);
    float root = exp(-distanceToEdge * distanceToEdge / (width * width));
    float fuel = max(0.0, 1.0 - rise / (22.0 + turbulence * 55.0));
    float tongue = smoothstep(0.27 + rise * 0.006, 0.76,
      turbulence * 0.8 + detail * 0.2);
    density = max(density, root * fuel * tongue * insideCard);
    rootHeat = max(rootHeat, root * exp(-rise * 0.18) * insideCard);
  }

  float heat = clamp(density * 1.9 + rootHeat * 0.62, 0.0, 1.0);
  vec3 color = mix(vec3(0.65, 0.035, 0.002), vec3(1.0, 0.24, 0.008), smoothstep(0.05, 0.4, heat));
  color = mix(color, vec3(1.0, 0.65, 0.09), smoothstep(0.35, 0.78, heat));
  color = mix(color, vec3(1.0, 0.94, 0.66), smoothstep(0.75, 1.0, heat));
  float alpha = clamp(density * 2.2 + rootHeat * 0.7, 0.0, 0.97) * uIgnition;
  return vec4(color, alpha);
}
`;

const fragmentShader = `
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform float uRadius;
uniform float uIgnition;
${burnFireField}
void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  gl_FragColor = sampleBurnFire(pixel, uTime, uRadius, uIgnition);
}
`;

/** 独立的透明 WebGL 火焰层，绘制后合成到卡面与灰烬之间。 */
export function createBurnFlames() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
  renderer.setSize(768, 432);
  renderer.setClearColor(0x000000, 0);
  const material = new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader,
    uniforms: {
      uResolution: { value: new THREE.Vector2(768, 432) },
      uTime: { value: 0 },
      uRadius: { value: 0 },
      uIgnition: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  const camera = new THREE.Camera();
  return {
    draw(ctx: CanvasRenderingContext2D, time: number, radius: number, ignition: number) {
      if (ignition <= 0 || radius >= 240) return;
      material.uniforms.uTime.value = time;
      material.uniforms.uRadius.value = radius;
      material.uniforms.uIgnition.value = ignition;
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, 0, 0);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
