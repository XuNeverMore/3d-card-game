'use client';

/**
 * 卡牌特效：沙化（舞台模拟器 3D 专用）。
 *
 * 卡面自左向右被风蚀前缘剥落：被扫到的像素化成带原色的细沙，
 * 沿 +X 阵风加速飞出画面右缘（位移单调递增，只加速、不回卷、不在画中淡出）。
 * 前缘由同一套噪声场驱动卡面与沙粒，剥落处严丝合缝；循环播放。
 *
 * 挂在 CardMesh 的本体内，替换原卡面材质；沙粒用 Points 采样正/背贴图原色。
 */
import { useContext, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_CORNER_RATIO, CARD_WORLD_H, CARD_WORLD_W } from '../core/cardMetrics';
import { mulberry32 } from '../core/random';
import { auraNoise } from '../fx/auraNoise';
import { CARD_FX_DEFAULT_COLOR, SAND_SWEEP_ID } from '../fx/catalog';
import { colorParam, numParam, type FxParamValues } from '../fx/params';
import { CardEffectTime, FrameBusContext } from './bus';

/** 风蚀前缘从左扫到右的时长（秒） */
const SWEEP_SEC = 5.0;
/** 单粒最长寿命（秒），足够飞出右侧画缘 */
const MAX_LIFE = 2.9;
/** 一轮循环时长：扫完 + 最后一批沙粒飞尽 + 余量 */
const CYCLE = SWEEP_SEC + MAX_LIFE + 0.5;

/** 卡面与沙粒共用的风蚀场：以横向为主，叠噪声毛边，上缘略早松动。 */
const sandField = `
float sandRelease(vec2 uv) {
  float coarse = fbm(uv * vec2(6.5, 10.0) + vec2(3.1, 1.7));
  float fine = noise(uv * vec2(47.0, 23.0) + 5.3);
  float tilt = (0.5 - uv.y) * 0.075;
  return clamp(uv.x + 0.085 * (coarse - 0.5) + 0.022 * (fine - 0.5) + tilt, 0.0, 1.0);
}
`;

const grainVertex = `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform float uMaxLife;
  uniform float uPixelScale;
  uniform float uWind;
  uniform float uSize;
  uniform sampler2D uFront;
  uniform sampler2D uBack;
  uniform vec3 uSandColor;
  varying vec3 vColor;
  varying float vFade;
  ${auraNoise}
  ${sandField}
  void main() {
    vec2 source = position.xy / vec2(${CARD_WORLD_W.toFixed(6)}, ${CARD_WORLD_H.toFixed(6)}) + 0.5;
    float rel = sandRelease(source);
    float age = uTime - rel * ${SWEEP_SEC.toFixed(4)};
    float life = uMaxLife * mix(0.82, 1.0, aSeed.x);
    if (age < 0.0 || age > life) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 1.0;
      vColor = vec3(0.0);
      vFade = 0.0;
      return;
    }
    float t = age / life;
    float facing = sign(isOrthographic ? modelViewMatrix[2].z : dot(modelViewMatrix[2].xyz, -modelViewMatrix[3].xyz));
    vec4 pigment = facing >= 0.0 ? texture2D(uFront, source) : texture2D(uBack, vec2(1.0 - source.x, source.y));
    // 阵风：一次项 + 二次加速，位移单调向右；上下只轻微起伏，不回卷。
    float gust = sin(age * 2.6 + aSeed.y * 6.28318) - sin(aSeed.y * 6.28318);
    vec2 wind = vec2(
      age * (1.25 + aSeed.z * 0.55) + 0.22 * age * age,
      age * (0.05 + 0.11 * aSeed.y) + 0.028 * gust
    ) * uWind;
    vec4 mv = modelViewMatrix * vec4(position + ${CARD_WORLD_W.toFixed(6)} * vec3(wind, facing * 0.012 * age), 1.0);
    gl_Position = projectionMatrix * mv;
    float scale = length(modelViewMatrix[0].xyz);
    // 粒径按世界尺寸给，但要保证在远机位（如特效预览）下仍有 2px 以上，
    // 否则经 gl_PointCoord 圆形 alpha 衰减后会被整粒 discard、看不见。
    float diameter = mix(0.010, 0.032, aSeed.x * aSeed.x) * (1.0 - 0.40 * t) * uSize;
    gl_PointSize = max(2.0, diameter * scale * uPixelScale * projectionMatrix[1][1] / (isOrthographic ? 1.0 : max(0.001, -mv.z)));
    // 沙黄为主、仍留一丝卡面原色痕迹；uSandColor 已由 CPU 侧转成线性空间。
    vec3 sand = uSandColor;
    vec3 grain = mix(pigment.rgb, sand, 0.82) * (1.0 + 0.22 * aSeed.z);
    vColor = grain;
    // 飞出右缘前不淡出；只在寿命末端收尾，避免半空停住的颗粒
    vFade = pigment.a * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.8, 1.0, t));
  }
`;

const grainFragment = `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float alpha = (1.0 - smoothstep(0.35, 0.5, r)) * vFade * uOpacity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** 网格采样整张卡面，每个采样点是一粒沙的起点（圆角外不采）。density 控制采样密度。 */
function sampleGrains(density = 1) {
  const random = mulberry32(0x5a17d);
  const cols = Math.max(24, Math.round(84 * density));
  const rows = Math.round(cols * CARD_WORLD_H / CARD_WORLD_W);
  const positions: number[] = [], seeds: number[] = [];
  const corner = CARD_WORLD_W * CARD_CORNER_RATIO;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = ((col + random()) / cols - 0.5) * CARD_WORLD_W;
      const y = ((row + random()) / rows - 0.5) * CARD_WORLD_H;
      const dx = Math.max(0, Math.abs(x) - CARD_WORLD_W / 2 + corner);
      const dy = Math.max(0, Math.abs(y) - CARD_WORLD_H / 2 + corner);
      if (dx * dx + dy * dy > corner * corner) continue;
      positions.push(x, y, 0);
      seeds.push(random(), random(), random());
    }
  }
  return { positions: new Float32Array(positions), seeds: new Float32Array(seeds) };
}

export function SandSweptCard({ front, back, paused, opacity, params, unlit }: {
  unlit?: boolean;
  front: THREE.CanvasTexture; back: THREE.CanvasTexture; paused: boolean; opacity: number; params?: FxParamValues;
}) {
  const bus = useContext(FrameBusContext);
  const Surface = unlit ? 'meshBasicMaterial' : 'meshStandardMaterial';
  const time = useContext(CardEffectTime);
  const elapsed = useRef(0);
  // sweep 是唯一进度源；uSweepUniform 是注入 shader 的副本，
  // 阴影 pass 临时改动它不会污染进度本身。
  const sweep = useRef(0);
  const uSweepUniform = useMemo(() => ({ value: 0 }), []);
  const height = useThree((state) => state.size.height);
  const dpr = useThree((state) => state.viewport.dpr);
  // 参数在 CardMesh 里已按范围收敛；这里只取用，缺省回落参数表默认值。
  const speed = numParam(params, 'speed', 1);
  const windStrength = numParam(params, 'wind', 1);
  const grainSize = numParam(params, 'size', 1);
  const density = numParam(params, 'density', 1);
  const grains = useMemo(() => sampleGrains(density), [density]);
  // uTime 必须独立于 uniforms 对象：后者依赖 front/back/opacity 等，任一变化都会
  // 被 useMemo 重建，导致 shaderMaterial 拿到新对象、累积的时间值丢失（粒子卡在 t=0）。
  // 独立 ref 与卡面 uSweepUniform 同一模式，重建后仍指向同一对象、时间不丢。
  const material = useRef<THREE.ShaderMaterial>(null);
  // new THREE.Color(hex) 在 r152+ 默认把 sRGB 转成线性；shader 末尾的
  // colorspace_fragment 会转回 sRGB，与卡面原色采样保持同一色彩空间。
  const sandHex = colorParam(params, 'color', CARD_FX_DEFAULT_COLOR[SAND_SWEEP_ID]);
  const sandColor = useMemo(() => new THREE.Color(sandHex), [sandHex]);

  const uniforms = useMemo(() => ({
    uTime: { value: 0 }, uMaxLife: { value: MAX_LIFE },
    uFront: { value: front }, uBack: { value: back },
    uSandColor: { value: sandColor },
    uWind: { value: windStrength }, uSize: { value: grainSize },
    uPixelScale: { value: height * dpr / 2 }, uOpacity: { value: opacity },
  }), [front, back, height, dpr, opacity, sandColor, windStrength, grainSize]);

  // 卡面本体：在标准材质上注入风蚀场，被扫过的像素直接 discard。
  // 用 onBeforeCompile 保留原有的光照、雾设置与正反面贴图。
  const compile = (program: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(program.uniforms, {
      uFront: { value: front }, uBack: { value: back }, uSweep: uSweepUniform,
    });
    program.vertexShader = 'varying vec2 vCardUV;\n' + program.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vCardUV = uv;');
    // 与 CardExit 同样的注入位置：噪声函数与 uniform 放在 void main 之前，
    // 剥落判断接管 map_fragment，保留标准材质的光照与正背面贴图。
    program.fragmentShader = program.fragmentShader.replace('void main() {', `
      ${auraNoise}
      ${sandField}
      uniform sampler2D uFront;
      uniform sampler2D uBack;
      uniform float uSweep;
      varying vec2 vCardUV;
      void main() {`).replace('#include <map_fragment>', `
      float rel = sandRelease(vCardUV);
      if (uSweep > rel + 0.008) discard;
      vec4 texel = gl_FrontFacing
        ? texture2D(uFront, vCardUV)
        : texture2D(uBack, vec2(1.0 - vCardUV.x, vCardUV.y));
      // 风蚀前缘的一线沙色亮边，剥落处才不像被刀切平
      float rim = 1.0 - smoothstep(0.0, 0.04, rel - uSweep);
      texel.rgb += rim * vec3(0.14, 0.11, 0.06);
      diffuseColor *= texel;
    `);
  };

  useFrame((_, dt) => {
    // 速度只缩放特效自身的时间推进，不影响时间轴与其他卡牌。
    if (time !== undefined) elapsed.current = (time * speed) % CYCLE;
    else if (!paused) elapsed.current = (elapsed.current + (bus.delta ?? dt) * speed) % CYCLE;
    sweep.current = Math.min(1, elapsed.current / SWEEP_SEC);
    uSweepUniform.value = sweep.current;
    // 必须改 shaderMaterial 实例上的 uniform（项目里 ArcLightSlash/DissolveParticles
    // 都是这个模式）；改闭包里的 uniforms 对象 R3F 不会同步到 GPU。
    if (material.current) {
      const { uniforms: u } = material.current;
      u.uTime.value = elapsed.current;
      u.uOpacity.value = opacity;
      u.uWind.value = windStrength;
      u.uSize.value = grainSize;
      u.uSandColor.value = sandColor;
    }
  });

  return (
    <>
      <planeGeometry args={[CARD_WORLD_W, CARD_WORLD_H]} />
      <Surface side={THREE.DoubleSide} transparent {...(unlit ? {} : {roughness:0.42, metalness:0.18})}
        fog={false} forceSinglePass onBeforeCompile={compile}
        customProgramCacheKey={() => 'sand-sweep-3d'}
        onBeforeRender={(_, scene) => {
          // 接触阴影 pass 里不该有半透明沙化卡面留下的方影；
          // 恢复时用进度源 sweep.current，而不是已被临时改写的 uniform。
          uSweepUniform.value = scene.overrideMaterial ? 1 : sweep.current;
        }} />
      <points frustumCulled={false} raycast={() => {}} renderOrder={1}
        onBeforeRender={(_, scene) => {
          if (material.current) material.current.uniforms.uOpacity.value = scene.overrideMaterial ? 0 : opacity;
        }}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[grains.positions, 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[grains.seeds, 3]} />
        </bufferGeometry>
        <shaderMaterial ref={material} uniforms={uniforms} vertexShader={grainVertex} fragmentShader={grainFragment}
          transparent depthWrite={false} allowOverride={false} />
      </points>
    </>
  );
}
