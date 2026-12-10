import { CARD_ASPECT, CARD_CORNER_RATIO } from '../core/cardMetrics';
import { auraNoise } from './auraNoise';
import { dissolveField } from './dissolveField';
import type { ExitFxId } from './catalog';

// uv 以原卡面为 0..1，四周留给烟、涟漪、落星与分开的残影。
const common = `
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform vec4 uSeal;
uniform float uPhase;
varying vec2 vCardUV;
const vec2 metric = vec2(1.0, ${(1 / CARD_ASPECT).toFixed(6)});
${auraNoise}
vec4 cardAt(vec2 uv) {
  vec2 q = abs(uv - 0.5) * metric - 0.5 * metric + ${CARD_CORNER_RATIO.toFixed(6)};
  float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${CARD_CORNER_RATIO.toFixed(6)};
  if (edge >= 0.0) return vec4(0.0);
  vec4 texel = gl_FrontFacing ? texture2D(uFront, uv) : texture2D(uBack, vec2(1.0 - uv.x, uv.y));
  texel.a *= 1.0 - smoothstep(-0.002, 0.0, edge);
  return texel;
}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec4 over(vec4 base, vec3 color, float coverage) {
  float a = clamp(coverage, 0.0, 1.0);
  float alpha = a + base.a * (1.0 - a);
  return vec4((color * a + base.rgb * base.a * (1.0 - a)) / max(alpha, 0.00001), alpha);
}
`;

const ink = `
vec4 exitFrame(vec2 uv, float p) {
  vec2 impact = vec2(0.44, 0.60);
  vec2 d = (uv - impact) * metric;
  float arrival = length(d) + 0.23 * (fbm(uv * vec2(15.0, 22.0)) - 0.48)
    + 0.035 * noise(uv * vec2(190.0, 54.0));
  float front = mix(-0.12, 1.30, smoothstep(0.10, 0.77, p));
  float wet = 1.0 - smoothstep(front - 0.07, front + 0.04, arrival);
  vec2 drift = vec2(noise(uv * 35.0) - 0.5, noise(uv * 17.0 + 8.0) - 0.5);
  vec4 card = cardAt(uv + drift * wet * 0.018);
  card.rgb = mix(card.rgb, vec3(0.025, 0.030, 0.033) + 0.45 * luma(card.rgb), wet);
  // 先晕墨，再露出纸纹；印章按实际样式位置保留到最后几笔。
  card.a *= smoothstep(front - 0.23, front - 0.075, arrival);
  card.a *= 1.0 - smoothstep(0.71, 0.76, p);
  vec2 sealEdge = min(uv - uSeal.xy, uSeal.zw - uv);
  float seal = smoothstep(0.0, 0.005, min(sealEdge.x, sealEdge.y));
  float stroke = (uSeal.w - uv.y) / max(0.01, uSeal.w - uSeal.y);
  if (gl_FrontFacing) {
    vec4 original = cardAt(uv);
    float hold = seal * (1.0 - smoothstep(0.76 + 0.12 * stroke, 0.84 + 0.12 * stroke, p));
    card = over(card, original.rgb, original.a * hold);
  }
  float dropY = mix(1.10, impact.y, smoothstep(0.02, 0.12, p));
  float drop = 1.0 - smoothstep(0.010, 0.024, length((uv - vec2(impact.x, dropY)) * vec2(1.0, 0.85)));
  float ring = exp(-160.0 * abs(length(d) - max(0.0, p - 0.12) * 1.4));
  float glint = drop * smoothstep(0.01, 0.04, p) * (1.0 - smoothstep(0.11, 0.14, p))
    + ring * smoothstep(0.12, 0.14, p) * (1.0 - smoothstep(0.14, 0.29, p));
  return over(card, vec3(0.64, 0.79, 0.83), glint * 0.78);
}
`;

const lamp = `
vec4 exitFrame(vec2 uv, float p) {
  vec2 wick = vec2(0.50, 0.64);
  float radius = mix(1.48, 0.05, smoothstep(0.07, 0.64, p));
  float distanceToWick = length((uv - wick) * metric);
  float light = 1.0 - smoothstep(radius * 0.35, radius, distanceToWick);
  float dusk = smoothstep(0.05, 0.57, p);
  float beat = (p - 0.61) * 65.0;
  float tremble = 1.0 - 0.72 * exp(-beat * beat);
  float lit = tremble * (1.0 - smoothstep(0.65, 0.72, p));
  vec4 card = cardAt(uv);
  card.rgb *= mix(vec3(1.0), vec3(1.6, 0.80, 0.34), dusk) * mix(1.0, light, dusk);
  card.a *= mix(1.0, light, smoothstep(0.28, 0.61, p)) * lit;
  float ember = exp(-distanceToWick * 60.0) * dusk * lit;
  card = over(card, vec3(1.8, 0.68, 0.13), ember);
  float age = clamp((p - 0.66) / 0.32, 0.0, 1.0);
  float h = uv.y - wick.y - 0.14 * age;
  float axis = wick.x + 0.038 * sin(h * 26.0 - age * 5.0) + 0.10 * h;
  float crosswind = (uv.x - axis) / (0.007 + 0.043 * max(h, 0.0));
  float smoke = exp(-crosswind * crosswind)
    * smoothstep(0.0, 0.03, h) * (1.0 - smoothstep(age * 0.45, age * 0.45 + 0.04, h));
  return over(card, vec3(0.46, 0.43, 0.40), smoke * sin(age * 3.14159) * 0.64);
}
`;

const tide = `
vec4 exitFrame(vec2 uv, float p) {
  float retreat = smoothstep(0.08, 0.79, p);
  float wave = sin(uv.x * 13.0 + p * 18.0) + 0.47 * sin(uv.x * 28.0 - p * 30.0);
  float line = mix(1.07, -0.06, retreat) + 0.012 * wave;
  float above = uv.y - line;
  vec4 card = cardAt(uv);
  card.a *= 1.0 - smoothstep(-0.008, 0.004, above);
  float wake = exp(-abs(above) * 28.0) * smoothstep(0.04, 0.18, p);
  card.rgb = mix(card.rgb, vec3(0.07, 0.32, 0.36), 0.55 * wake);
  vec2 reflectedUV = vec2(uv.x + 0.016 * wave, line - above * 1.7);
  vec4 reflection = cardAt(reflectedUV);
  float widthMask = smoothstep(-0.02, 0.02, min(uv.x, 1.0 - uv.x));
  card = over(card, reflection.rgb * vec3(0.49, 0.80, 0.89),
    reflection.a * smoothstep(0.06, 0.18, p) * smoothstep(0.0, 0.012, above)
      * exp(-max(above, 0.0) * 13.0) * 0.65);
  float crest = exp(-abs(above) * 230.0) * widthMask * smoothstep(0.08, 0.15, p)
    * (1.0 - smoothstep(0.68, 0.82, p));
  float age = clamp((p - 0.71) / 0.26, 0.0, 1.0);
  float ripple = exp(-110.0 * abs(length((uv - vec2(0.51, -0.04)) * vec2(1.0, 4.6)) - age * 0.52));
  return over(card, vec3(0.46, 0.82, 0.86), crest + ripple * sin(age * 3.14159) * 0.78);
}
`;

const stars = `
float starLight(vec2 d) {
  d = abs(d * metric);
  return exp(-length(d) * 260.0) + 0.40 * exp(-d.x * 720.0 - d.y * 85.0)
    + 0.40 * exp(-d.y * 720.0 - d.x * 85.0);
}
vec4 exitFrame(vec2 uv, float p) {
  vec4 card = cardAt(uv);
  float dusk = smoothstep(0.04, 0.37, p);
  card.rgb = mix(card.rgb, vec3(0.013, 0.025, 0.06) + luma(card.rgb) * vec3(0.15, 0.20, 0.30), dusk);
  card.a *= 1.0 - smoothstep(0.29, 0.54, p);
  // 从真实画像的明暗转折中选取星点，保留轮廓直到群星逐颗熄灭。
  vec2 grid = vec2(14.0, 20.0);
  vec2 cell = floor(uv * grid);
  vec2 site = (cell + 0.24 + 0.52 * vec2(hash(cell), hash(cell + 2.7))) / grid;
  float dx = luma(cardAt(site + vec2(0.018, 0.0)).rgb) - luma(cardAt(site - vec2(0.018, 0.0)).rgb);
  float dy = luma(cardAt(site + vec2(0.0, 0.015)).rgb) - luma(cardAt(site - vec2(0.0, 0.015)).rgb);
  float contour = smoothstep(0.015, 0.15, abs(dx) + abs(dy)) * cardAt(site).a;
  float end = 0.49 + 0.24 * hash(cell + 8.5);
  float points = starLight(uv - site) * contour * (1.0 - smoothstep(end, end + 0.05, p));
  float fall = smoothstep(0.69, 0.94, p);
  vec2 path = vec2(0.72, -0.94);
  vec2 head = vec2(0.44, 0.66) + path * fall;
  vec2 behind = head - uv;
  float along = clamp(dot(behind, path) / dot(path, path), 0.0, min(fall, 0.24));
  float trail = exp(-length((behind - along * path) * metric) * 230.0 - along * 18.0);
  float last = (starLight(uv - head) * 1.5 + trail * smoothstep(0.0, 0.10, fall))
    * (1.0 - smoothstep(0.84, 0.95, p));
  return over(card, vec3(1.35, 1.13, 0.71), (points + last) * dusk);
}
`;

const strings = `
vec4 exitFrame(vec2 uv, float p) {
  float split = smoothstep(0.57, 0.93, p);
  float upper = step(0.50, uv.y);
  float side = upper * 2.0 - 1.0;
  vec2 source = uv - vec2(side * 0.22 * split, side * 0.10 * split);
  float lane = floor(clamp(source.y, 0.0, 0.999) * 4.0);
  float snap = 0.25 + (3.0 - lane) * 0.11;
  source.x -= (mod(lane, 2.0) * 2.0 - 1.0) * 0.040 * smoothstep(snap, snap + 0.035, p);
  vec4 card = cardAt(source);
  card.a *= step(0.0, side * (source.y - 0.5)) * (1.0 - smoothstep(0.66, 0.95, p));
  for (int i = 0; i < 4; i++) {
    float n = float(i);
    float age = p - (0.25 + n * 0.11);
    float recoil = smoothstep(0.0, 0.13, age);
    float knot = 0.38 + 0.09 * sin(n * 5.0);
    float freeEnd = 1.0 - smoothstep(0.0, 0.62, abs(uv.x - knot));
    float vibration = sin(max(age, 0.0) * 123.0) * exp(-max(age, 0.0) * 15.0)
      * freeEnd * 0.035;
    float y = 0.875 - n * 0.25 + vibration * sign(uv.x - knot);
    float wire = exp(-abs(uv.y - y) * 420.0) * smoothstep(-0.06, 0.0, min(uv.x, 1.0 - uv.x));
    wire *= smoothstep(-0.001, 0.012, abs(uv.x - knot) - recoil * 0.60);
    card = over(card, vec3(0.92, 0.66, 0.32), wire * smoothstep(0.05, 0.17, p) * (1.0 - recoil));
  }
  return card;
}
`;

const shatter = `
varying float vCut;
varying float vTilt;
vec4 exitFrame(vec2 uv, float p) {
  vec4 card = cardAt(uv);
  float radius = length((uv - vec2(0.41, 0.67)) * metric);
  float front = mix(-0.05, 1.65, smoothstep(0.035, 0.33, p));
  float cracked = 1.0 - smoothstep(front - 0.025, front + 0.025, radius);
  float seam = 1.0 - smoothstep(0.001, 0.004, vCut);
  float glint = exp(-abs(vCut - 0.0045) * 610.0);
  card.rgb *= 1.0 - 0.83 * seam * cracked;
  card.rgb += vec3(0.74, 0.86, 0.99) * cracked * (0.52 * glint + 0.18 * pow(vTilt, 6.0));
  card.a *= 1.0 - smoothstep(0.82, 1.0, p);
  return card;
}
`;

// 斩断：刀光过后牌面沿刃口裂成两半，上半被挑飞、下半坠下，刃口先亮后冷。
const blade = `
vec4 exitFrame(vec2 uv, float p) {
  vec2 d = (uv - 0.5) * metric;
  vec2 nrm = normalize(vec2(0.55, 0.84));
  float side = dot(d, nrm);
  float upper = step(0.0, side);
  float split = smoothstep(0.06, 0.42, p);
  float fall = smoothstep(0.22, 1.0, p);

  // 两半朝刃口两侧错开，再各自下坠 / 上抛
  vec2 off = nrm * (upper * 2.0 - 1.0) * (0.006 + 0.075 * split * split);
  off.y += mix(-0.62 * fall * fall, 0.16 * fall - 0.30 * fall * fall, upper);
  off.x += (upper * 2.0 - 1.0) * 0.10 * fall * fall;

  // 绕刃口轻微翻面，露出纸背
  float spin = (upper * 2.0 - 1.0) * 0.22 * fall;
  float cs = cos(spin), sn = sin(spin);
  vec2 local = d - off;
  vec2 src = vec2(cs * local.x + sn * local.y, -sn * local.x + cs * local.y);
  if (step(0.0, dot(src, nrm)) != upper) return vec4(0.0);

  vec4 card = cardAt(0.5 + src / metric);
  card.a *= 1.0 - smoothstep(0.62, 1.0, p);
  // 切痕只能落在牌面上，否则会变成穿出卡边的白线
  float mask = smoothstep(0.0, 0.02, card.a);

  // 刃口先亮后冷：一道白金色切痕，随后收成暗缝。
  float cut = exp(-abs(side) * 240.0) * (1.0 - smoothstep(0.10, 0.32, p)) * mask;
  card = over(card, vec3(1.0, 0.93, 0.76), cut * 0.95);
  float seam = exp(-abs(side) * 900.0) * smoothstep(0.06, 0.16, p);
  card.rgb = mix(card.rgb, vec3(0.05, 0.04, 0.03), seam * 0.75);
  return card;
}
`;

const effects: Record<ExitFxId, string> = {
  'particle-dissolve': dissolveField + `
    vec4 exitFrame(vec2 uv, float p) {
      vec4 paper = cardAt(uv);
      if (paper.a == 0.0 || p >= 0.69) return vec4(0.0);
      float untilRelease = releasePhase(uv) - p;
      float remaining = smoothstep(-0.009, 0.009, untilRelease);
      float rim = 1.0 - smoothstep(0.0, 0.019, abs(untilRelease));
      paper.rgb += rim * (0.19 * paper.rgb + vec3(0.045, 0.04, 0.034));
      paper.a *= remaining;
      return paper;
    }
  `,
  'ink-fade': ink, 'lamp-out': lamp, 'ebbing-tide': tide,
  'falling-star': stars, 'snapped-strings': strings,
  shatter, 'blade-cut': blade,
};

export function exitShader(effect: ExitFxId) {
  return common + effects[effect];
}
