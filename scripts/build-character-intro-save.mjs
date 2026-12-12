/**
 * 创建「王忠嗣 · 人物介绍」2D 正交模板存档。
 *
 * 动画：30fps，共 225 帧 / 7.5 秒。
 *  - 第 0 帧：仅卡牌、页眉、页脚可见。
 *  - 第 9 帧起：姓名 → 拼音 → 唐朝印章 → 身份 → 仕履 → 简介标题 → 简介正文。
 *  - 每个信息块起点间隔 24 帧（0.8 秒）；普通文字用 18 帧（0.6 秒）淡入，印章从 2 倍缩到 1 倍。
 *  - 两条横向分割线分别与身份、人物简介同步，由短到长展开，不增加信息出场时间。
 *
 * 用法：node --import tsx scripts/build-character-intro-save.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { store, ROOT } from '../lib/store.mjs';
import { normalizeAnimation } from '../src/simulator/animation.ts';
import { validateSave } from '../src/simulator/saveContract.ts';
import { DEFAULT_SIM_TEXT } from '../src/simulator/types.ts';

const CARD_ID = 'wang_zhongsi_general';
const TEMPLATE_ID = 'tpl-wang-zhongsi-character-intro';
const TITLE = '王忠嗣 · 人物介绍';
const FOLDER = '人物介绍';
const FPS = 30;
const STAGGER = 24;
const FADE = 18;
const DURATION = 9 + STAGGER * 7 + FADE + FPS;
const SERVER = process.env.STAGECRAFT_SERVER ?? 'http://localhost:3300';

const card = store.listDecks()
  .flatMap((deck) => deck.cards ?? [])
  .find((item) => item.id === CARD_ID);
if (!card) throw new Error(`找不到卡牌：${CARD_ID}`);

async function uploadAsset(filename) {
  const filePath = path.join(ROOT, 'preview', filename);
  const bytes = fs.readFileSync(filePath);
  const response = await fetch(`${SERVER}/api/card-media`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: bytes,
  });
  if (!response.ok) throw new Error(`上传 ${filename} 失败：${response.status} ${await response.text()}`);
  const result = await response.json();
  if (!result.url) throw new Error(`上传 ${filename} 未返回 URL`);
  return result.url;
}

const backdropUrl = await uploadAsset(`${CARD_ID}-backdrop.png`);
const sealUrl = await uploadAsset(`${CARD_ID}-seal.png`);
const hlineUrl = await uploadAsset(`${CARD_ID}-hline.png`);

const noTemplateAnim = {
  enter: { kind: 'none', direction: 'up', distance: 0, scale: 1, duration: 0, easing: 'linear' },
  exit: { kind: 'none', direction: 'up', distance: 0, scale: 1, duration: 0, easing: 'linear' },
};

function text(id, value, options = {}) {
  return {
    ...DEFAULT_SIM_TEXT,
    id,
    text: value,
    visible: true,
    opacity: 1,
    hold: 999,
    anim: noTemplateAnim,
    ...options,
  };
}

const fade = (id, start, end = start + FADE) => ({
  target: `text:${id}`,
  property: 'opacity',
  keys: [
    { frame: 0, value: 0, curve: 'hold' },
    { frame: start, value: 0, curve: 'smooth' },
    { frame: end, value: 1, curve: 'hold' },
    { frame: DURATION, value: 1, curve: 'hold' },
  ],
});

// 横向分割线保持中心不动，通过高度同步控制图片宽度，从短到长展开。
const hlineTracks = (id, centerY, start, end = start + FADE) => [
  {
    target: `layer:${id}`, property: 'opacity',
    keys: [
      { frame: 0, value: 0, curve: 'hold' },
      { frame: start, value: 0, curve: 'smooth' },
      { frame: end, value: 1, curve: 'hold' },
      { frame: DURATION, value: 1, curve: 'hold' },
    ],
  },
  {
    target: `layer:${id}`, property: 'height',
    keys: [
      { frame: 0, value: hlineShortHeight, curve: 'hold' },
      { frame: start, value: hlineShortHeight, curve: 'smooth' },
      { frame: end, value: hlineHeight, curve: 'hold' },
      { frame: DURATION, value: hlineHeight, curve: 'hold' },
    ],
  },
  {
    target: `layer:${id}`, property: 'y',
    keys: [
      { frame: 0, value: centerY - hlineShortHeight / 2, curve: 'hold' },
      { frame: start, value: centerY - hlineShortHeight / 2, curve: 'smooth' },
      { frame: end, value: centerY - hlineHeight / 2, curve: 'hold' },
      { frame: DURATION, value: centerY - hlineHeight / 2, curve: 'hold' },
    ],
  },
  {
    target: `layer:${id}`, property: 'x',
    keys: [
      { frame: 0, value: hlineLeftX + hlineShortHeight * hlineAspect / 2, curve: 'hold' },
      { frame: start, value: hlineLeftX + hlineShortHeight * hlineAspect / 2, curve: 'smooth' },
      { frame: end, value: hlineLeftX + hlineHeight * hlineAspect / 2, curve: 'hold' },
      { frame: DURATION, value: hlineLeftX + hlineHeight * hlineAspect / 2, curve: 'hold' },
    ],
  },
];

// 2D 正交取景：视口高 3.5327、宽 6.2804，与 2560×1440 排版逐像素映射。
const VIEW_H = 2 * 10 * Math.tan((20 * Math.PI) / 360);
const VIEW_W = VIEW_H * 16 / 9;
const screenX = (px) => (px / 2560 - 0.5) * VIEW_W;
const screenY = (py) => (0.5 - py / 1440) * VIEW_H;
const sealHeight = 216 / 1440 * VIEW_H;
const sealCenterY = screenY(294);
const sealBottomY = sealCenterY - sealHeight / 2;
const hlineHeight = 4 / 1440 * VIEW_H;
const hlineShortHeight = 0.6 / 1440 * VIEW_H;
const hlineLeftX = screenX(1090);
const hlineAspect = 1330 / 4;
const identityLineY = screenY(584);
const introLineY = screenY(850);
const CONTENT_LEFT = 1090 / 2560 * 100;
const CAREER_LEFT = 1440 / 2560 * 100;
const texts = [
  text('header', '人物档案  /  CHARACTER DOSSIER', {
    x: CONTENT_LEFT, y: 8.1, size: 3.125, weight: 700, color: '#d8b878', align: 'left', letterSpacing: 0.2083,
  }),
  text('name', card.name, {
    x: CONTENT_LEFT, y: 19.7, size: 10.4167, weight: 700, color: '#f4ecdd', align: 'left', opacity: 0,
  }),
  text('romanization', 'WANG ZHONGSI', {
    x: CONTENT_LEFT, y: 28.3, size: 2.9167, weight: 700, color: '#c9beaa', align: 'left', letterSpacing: 0.3472, opacity: 0,
  }),
  text('identity-label', '身份', {
    x: CONTENT_LEFT, y: 44.8, size: 3.125, weight: 700, color: '#d8b878', align: 'left', opacity: 0,
  }),
  text('identity-value', '唐代边将', {
    x: CONTENT_LEFT, y: 52.7, size: 3.75, weight: 400, color: '#f4ecdd', align: 'left',
    fontId: 'noto-serif-sc', fontFamily: 'Noto Serif SC', opacity: 0,
  }),
  text('career-label', '仕履', {
    x: CAREER_LEFT, y: 44.8, size: 3.125, weight: 700, color: '#d8b878', align: 'left', opacity: 0,
  }),
  text('career-value', '河西 · 陇右等镇节度使', {
    x: CAREER_LEFT, y: 52.7, size: 3.75, weight: 400, color: '#f4ecdd', align: 'left',
    fontId: 'noto-serif-sc', fontFamily: 'Noto Serif SC', opacity: 0,
  }),
  text('intro-label', '人物简介', {
    x: CONTENT_LEFT, y: 62.8, size: 3.3333, weight: 700, color: '#d8b878', align: 'left', opacity: 0,
  }),
  text('intro-body-1', '宫中长大的唐代边将，', {
    x: CONTENT_LEFT, y: 71.8, size: 4.7917, weight: 400, color: '#f4ecdd', align: 'left',
    fontId: 'noto-serif-sc', fontFamily: 'Noto Serif SC', opacity: 0,
  }),
  text('intro-body-2', '后任河西、陇右等镇节度使。', {
    x: CONTENT_LEFT, y: 78.2, size: 4.7917, weight: 400, color: '#f4ecdd', align: 'left',
    fontId: 'noto-serif-sc', fontFamily: 'Noto Serif SC', opacity: 0,
  }),
  text('footer-left', 'STAGECRAFT  ·  人物档案', {
    x: CONTENT_LEFT, y: 90.0, size: 2.5, weight: 700, color: '#c9beaa', align: 'left', letterSpacing: 0.2083,
  }),
];

const infoStart = (step) => 9 + STAGGER * step;

const tracks = [
  fade('name', infoStart(0)),
  fade('romanization', infoStart(1)),
  fade('identity-label', infoStart(4)),
  fade('identity-value', infoStart(4)),
  fade('career-label', infoStart(5)),
  fade('career-value', infoStart(5)),
  fade('intro-label', infoStart(6)),
  fade('intro-body-1', infoStart(7)),
  fade('intro-body-2', infoStart(7)),
  ...hlineTracks('identity-divider', identityLineY, infoStart(4)),
  ...hlineTracks('intro-divider', introLineY, infoStart(6)),
  {
    target: 'layer:dynasty-seal', property: 'opacity',
    keys: [
      { frame: 0, value: 0, curve: 'hold' },
      { frame: infoStart(3), value: 1, curve: 'hold' },
      { frame: DURATION, value: 1, curve: 'hold' },
    ],
  },
  {
    target: 'layer:dynasty-seal', property: 'height',
    keys: [
      { frame: 0, value: sealHeight * 2, curve: 'hold' },
      { frame: infoStart(3), value: sealHeight * 2, curve: 'smooth' },
      { frame: infoStart(3) + 12, value: sealHeight, curve: 'hold' },
      { frame: DURATION, value: sealHeight, curve: 'hold' },
    ],
  },
  {
    target: 'layer:dynasty-seal', property: 'y',
    keys: [
      { frame: 0, value: sealCenterY - sealHeight, curve: 'hold' },
      { frame: infoStart(3), value: sealCenterY - sealHeight, curve: 'smooth' },
      { frame: infoStart(3) + 12, value: sealBottomY, curve: 'hold' },
      { frame: DURATION, value: sealBottomY, curve: 'hold' },
    ],
  },
];

const state = {
  cards: [{
    id: 'actor-wang',
    card,
    x: screenX(552.5), y: screenY(720), z: 0,
    rx: 0, ry: 0, rz: 0,
    s: 1.215, o: 1, selected: false,
  }],
  libraryCards: [],
  layers: [
    {
      id: 'identity-divider', name: '身份区分割线', src: hlineUrl,
      x: hlineLeftX + hlineShortHeight * hlineAspect / 2, y: identityLineY - hlineShortHeight / 2, z: 0.3,
      height: hlineShortHeight, opacity: 0, groundShadow: false,
    },
    {
      id: 'intro-divider', name: '简介区分割线', src: hlineUrl,
      x: hlineLeftX + hlineShortHeight * hlineAspect / 2, y: introLineY - hlineShortHeight / 2, z: 0.3,
      height: hlineShortHeight, opacity: 0, groundShadow: false,
    },
    {
      id: 'dynasty-seal', name: '唐朝印章', src: sealUrl,
      x: screenX(1515), y: sealBottomY, z: 0.2,
      height: sealHeight, opacity: 0, groundShadow: false,
    },
  ],
  texts,
  effects: [],
  env: {
    renderMode: '2d', terrain: 'plain', weather: 'clear', timeOfDay: 'day', palette: 'ink',
    stageTexture: backdropUrl, stageTextureMix: 1,
    cameraFillEnabled: false, cameraFillIntensity: 1.5, cameraFillColor: '#ffffff',
    exposureEV: 0, stageBlur: 0,
  },
  camera: { px: 0, py: 0, pz: 10, tx: 0, ty: 0, tz: 0, fov: 20, orbit: false },
  animation: { version: 1, duration: DURATION, aspect: '16:9', tracks, excluded: [] },
  playing: false,
  speed: 1,
  selectedCardId: null,
  showControls: true,
  scalePreset: 1,
};

state.animation = normalizeAnimation(state);
const document = { id: TEMPLATE_ID, title: TITLE, folder: FOLDER, automatic: false, state };
const issues = validateSave(document);
if (issues.length) {
  console.error('存档校验失败：');
  for (const issue of issues) console.error(' -', issue.path.join('.'), issue.message);
  process.exit(1);
}

store.createSimulatorSaveFolder(FOLDER);
const record = store.saveSimulatorTemplate({
  id: TEMPLATE_ID,
  title: TITLE,
  folder: FOLDER,
  description: '王忠嗣人物介绍模板：2D 正交，卡牌与页眉页脚首帧可见；姓名、拼音、身份、仕履与简介按 0.8 秒间隔依次淡入（淡入时长 0.6 秒），唐朝印章从 2 倍缩放插入；两条横向分割线分别跟随身份与人物简介由短到长展开。',
  state,
});
store.updateSimulatorSave(record.id, {
  description: '王忠嗣人物介绍模板：2D 正交，卡牌与页眉页脚首帧可见；姓名、拼音、身份、仕履与简介按 0.8 秒间隔依次淡入（淡入时长 0.6 秒），唐朝印章从 2 倍缩放插入；两条横向分割线分别跟随身份与人物简介由短到长展开。',
});

console.log(`✓ 模板已保存：${record.title}`);
console.log(`  ID: ${record.id}`);
console.log(`  预览: ${SERVER}/simulator/${record.id}`);
console.log(`  时间轴: ${DURATION} 帧 / ${(DURATION / FPS).toFixed(1)} 秒 / ${tracks.length} 条轨道`);
