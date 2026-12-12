import { z } from 'zod';
import { INK_SERIES } from '../cards/inkArt';
import { LAYOUT_BUILDERS, LAYOUT_FAMILIES } from '../core/cardLayouts';
import { layoutCatalog, MAX_CUSTOM_LAYOUTS, type CustomLayout } from '../core/layoutCatalog';
import { CARD_KIND_META } from '../core/schema';
import { layoutStateSchema, MAX_LAYOUT_PARAMS } from '../core/layoutState';
import { FX_CATALOG } from '../fx/catalog';
import { ASPECTS, ASPECT_META, CURVES, FPS, SPEED_PRESETS, fields } from './animation';
import { DEFAULT_SIM_STATE, DEFAULT_SIM_TEXT, type SimulatorState } from './types';

/**
 * 非关键帧的状态字段（文档 §9 的 `fields.layout`）。
 * 刻意不放进 `targets`：layout 不是可打关键帧的对象，混进去会让
 * saveJsonSchema 生成 `layout:*` 轨道、validateSave 也把它当动画对象。
 * schema 与 `validateSave` 共用同一个 zod 定义，规则只有一份。
 */
export const stateFields = {
  layout: {
    path: 'state.layout', optional: true, source: 'src/core/layoutState.ts',
    description: '当前排列布局：只记 id / builder / params / order，不存卡牌坐标；旧存档可省略',
    builders: LAYOUT_BUILDERS, maxParams: MAX_LAYOUT_PARAMS,
    schema: z.toJSONSchema(layoutStateSchema, { target: 'draft-2020-12', io: 'input' }),
  },
};

export const simulatorApi = '/api/simulator';
export const targetPatterns: Record<string, string> = {
  layer:'layer:<id>',
  camera: 'camera', env: 'env', card: 'card:<id>', text: 'text:<id>', effect: 'effect:<id>',
};
const sources: Record<string, string> = {
  layer:'state.layers[]',
  camera: 'state.camera', env: 'state.env', card: 'state.cards[]', text: 'state.texts[]', effect: 'state.effects[]',
};
const units: Record<string, string> = {
  'layer.opacity':'fraction',
  'camera.fov': 'degrees', 'card.rx': 'radians', 'card.ry': 'radians', 'card.rz': 'radians',
  'text.x': 'percentOfWidth', 'text.y': 'percentOfHeight', 'text.size': 'percentOfShortEdge',
  'text.letterSpacing': 'percentOfShortEdge', 'text.strokeWidth': 'percentOfShortEdge',
  'text.shadowX': 'percentOfShortEdge', 'text.shadowY': 'percentOfShortEdge', 'text.shadowBlur': 'percentOfShortEdge',
  'text.textBgPadding': 'percentOfShortEdge', 'text.textBgRadius': 'percentOfShortEdge',
  'card.s': 'scaleFactor', 'card.o': 'fraction', 'text.opacity': 'fraction',
  'effect.strength': 'fraction', 'env.stageTextureMix': 'fraction', 'env.cameraFillIntensity':'lightIntensity', 'env.exposureEV':'EV',
  'env.stageBlur':'pixelsAt1080p',
};

/** custom 由调用方（HTTP 路由 / 手册页）从 store 传入，保持 capabilities 本身无 Node 依赖 */
export function capabilities(custom: CustomLayout[] = []) {
  const targets = Object.fromEntries(Object.entries(fields).map(([kind, props]) => [kind, {
    target: targetPatterns[kind], source: sources[kind],
    properties: Object.fromEntries(Object.entries(props).map(([name, field]) => [name, {
      ...field,
      label: kind === 'card' && ['rx','ry','rz'].includes(name) ? '旋转 ' + name[1].toUpperCase() : field.label,
      unit: units[kind + '.' + name] ?? (field.kind === 'number' ? 'worldUnits' : undefined),
      interpolation: field.kind === 'number' || field.kind === 'color' ? CURVES : ['hold'],
      ...(kind === 'effect' && name === 'target' ? { references: 'state.cards[].id', clearWith: null } : {}),
    }])),
  }]));
  return {
    version: DEFAULT_SIM_STATE.animation!.version,
    links: {
      docs: '/simulator/docs', self: simulatorApi + '/capabilities', byTarget: simulatorApi + '/capabilities?target={kind}',
      schema: simulatorApi + '/schema', example: simulatorApi + '/example',
      validate: { method: 'POST', path: simulatorApi + '/validate', body: '{state, ...}', writes: false },
      listSaves: '/api/simulator-saves', readSave: '/api/simulator-saves/{id}',
      save: { method: 'POST', path: '/api/simulator-saves', contentType: 'application/json',
        description: '提交同一份存档。省略 id 创建新存档，传入已有 id 更新。返回 id 后可在首页打开。' },
      editor: '/simulator', decks: '/api/decks', cardStyles: '/api/card-styles', backStyles: '/api/back-styles',
      uploadMedia: { method: 'POST', path: '/api/card-media', body: '文件二进制，Content-Type 使用文件 MIME，返回 url' },
    },
    timeline: {
      path: 'state.animation', fps: FPS, durationUnit: 'frames', defaultDuration: DEFAULT_SIM_STATE.animation!.duration,
      playbackSpeed: {path:'state.speed', default:1, presets:SPEED_PRESETS},
      frameRange: '0..duration（含首尾）', aspects: ASPECTS,
      effectClips: 'state.effects[].clip 可设置 startFrame 和 endFrame，含开始帧、不含结束帧。省略 clip 时覆盖整个时间轴，visible 与属性关键帧仍生效。',
      textClips: 'state.texts[].clip 使用同样的帧区间。第 startFrame 帧开始显示，到 endFrame 帧隐藏。省略 clip 时按原有 visible 与关键帧显示。',
      curves: { linear: '线性', smooth: '平滑缓入缓出', hold: '保持到下一点' },
      sampling: 'curve 控制该关键帧到下一个关键帧的过渡。首个点之前使用基础值，末点之后保持。离散属性在关键帧处切换。',
      identity: '轨道由 target 和 property 唯一标识，同一轨道每个 frame 只有一个值。对象引用使用舞台实例 id。',
    },
    targets,
    stateFields,
    /** 排列布局目录：与 targets 同构，手册据此自动生成参数表（文档 §8.3） */
    layouts: {
      path: simulatorApi + '/layouts',
      resolve: { method: 'POST', path: simulatorApi + '/layouts/resolve' },
      apply: { method: 'POST', path: simulatorApi + '/layouts/apply' },
      families: LAYOUT_FAMILIES,
      quota: MAX_CUSTOM_LAYOUTS,
      catalog: layoutCatalog(custom),
    },
    catalogs: {
      cardKinds: CARD_KIND_META,
      effects: FX_CATALOG.map(({ id, label, group, detail, symbolism, scene }) => ({ id, label, group, detail, symbolism, scene })),
      ink: INK_SERIES.map(({ id, name, variants }) => ({ id, name, variants: variants.map(v => ({id:v.id, name:v.name})) })),
    },
    recording: { excluded: 'state.animation.excluded', defaultExcluded: [], alwaysIncluded: ['camera'],
      speed: {path:'state.animation.recordingSpeed', presets:SPEED_PRESETS, default:'跟随播放倍速，播放倍速为零时按 1× 录制'},
      selectable: ['env', 'card:<id>', 'text:<id>', 'effect:<id>'], fps: FPS,
      sizes: Object.fromEntries(ASPECTS.map(a => [a, ASPECT_META[a].size])), action: '在模拟器中点击「录制动画」' },
  };
}

export function exampleSave() {
  const state: SimulatorState = {
    ...DEFAULT_SIM_STATE,
    cards: [{ id:'actor', card:{id:'hero',name:'主角',kind:'person'}, x:-3,y:2,z:0,
      rx:0,ry:0,rz:0,s:1,o:1,selected:false }],
    texts: [{ ...DEFAULT_SIM_TEXT, id:'caption', text:'登场', x:50, y:16, size:5.2,
      fontFamily:'Noto Serif SC', weight:700, color:'#ffffff' }],
    effects: [{ id:'sparks',effect:'embers',strength:0.4,visible:true }],
    animation: { version:1, duration:90, aspect:'16:9', excluded:[], tracks:[
      { target:'card:actor',property:'x',keys:[{frame:0,value:-3,curve:'smooth'},{frame:90,value:3,curve:'hold'}] },
      { target:'camera',property:'px',keys:[{frame:0,value:0,curve:'linear'},{frame:90,value:4,curve:'hold'}] },
      { target:'text:caption',property:'opacity',keys:[{frame:0,value:0,curve:'linear'},{frame:30,value:1,curve:'hold'}] },
      { target:'effect:sparks',property:'strength',keys:[{frame:0,value:0.2,curve:'linear'},{frame:90,value:0.8,curve:'hold'}] },
      { target:'env',property:'timeOfDay',keys:[{frame:0,value:'day',curve:'hold'},{frame:60,value:'dusk',curve:'hold'}] },
    ] },
  };
  return { title:'登场 · 三秒示例', state };
}
