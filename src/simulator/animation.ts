import { EFFECT_META, PALETTE_META, TERRAIN_META, TIME_META, WEATHER_META } from '../core/schema';
import { CARD_FX } from '../fx/catalog';
import type { SimulatorState } from './types';
import { parseAspect, type Aspect } from './aspect';

export { ASPECTS, ASPECT_META, aspectRatio, parseAspect, stageWidthCss, videoSize } from './aspect';
export type { Aspect } from './aspect';

export const FPS = 30;
export const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export function elapsedFrames(milliseconds: number, speed: number) {
  return Math.floor(milliseconds * FPS * speed / 1000);
}

export function recordingSpeed(playback: number, override?: number) {
  const speed = override ?? playback;
  return Number.isFinite(speed) && speed > 0 ? speed : 1;
}
export type Value = string | number | boolean | null;
export const CURVES = ['linear', 'smooth', 'hold'] as const;
export type Curve = typeof CURVES[number];
export type Key = { frame: number; value: Value; curve: Curve };
export type Track = { target: string; property: string; keys: Key[] };
export type Animation = {
  version: 1; duration: number; aspect: Aspect; tracks: Track[]; excluded: string[];
  recordingSpeed?: number;
};
export const emptyAnimation = (): Animation => ({ version: 1, duration: 300, aspect: '16:9', tracks: [], excluded: [] });
export type Patch = Record<string, Value | undefined>;
export type Draft = Record<string, Patch>;

type Field = { label: string; kind: 'number' | 'color' | 'text' | 'choice' | 'boolean'; options?: Record<string,string>; min?: number; max?: number };

/**
 * 允许被关键帧**显式清空**（值为 null）的字段：这些属性在卡片/舞台上是可选的，
 * 没设过时 targetValue 返回 null，录制关键帧就会写进 null，表示「回到缺省」。
 * 校验（validKey）与存档 schema（saveContract）共用这一份清单，避免一边放行一边拒收。
 */
export const CLEARABLE_FIELDS = new Set([
  'card.cardFx', 'card.cardFxSpeed', 'card.cardFxColor',
  'env.stageTexture', 'effect.target', 'effect.color',
]);
const num = (label: string, min?: number, max?: number): Field => ({ label, kind: 'number', min, max });
const choice = (label: string, options: Record<string,string>): Field => ({ label, kind: 'choice', options });
const labels = (meta: Record<string,{label:string}>) => Object.fromEntries(Object.entries(meta).map(([id, item]) => [id, item.label]));
const color: Field = {label:'颜色', kind:'color'};
const visible: Field = {label:'可见', kind:'boolean'};
export const fields: Record<string, Record<string,Field>> = {
  layer: { x:num('位置 X'), y:num('离地高度'), z:num('位置 Z'), height:num('图层高度',0), opacity:num('透明度',0,1) },
  ground: { x:num('位置 X'), z:num('位置 Z'), y:num('离地高度'), width:num('贴图宽度',0), rotation:num('旋转 (rad)'), opacity:num('透明度',0,1), feather:num('边缘羽化',0,0.5) },
  camera: { px:num('机位 X'), py:num('机位 Y'), pz:num('机位 Z'), tx:num('注视 X'), ty:num('注视 Y'), tz:num('注视 Z'), fov:num('视场角 (°)',1,179) },
  env: { terrain:choice('地形',labels(TERRAIN_META)), weather:choice('天气',labels(WEATHER_META)), timeOfDay:choice('时段',labels(TIME_META)), palette:choice('调色板',labels(PALETTE_META)), stageTexture:{label:'背景贴图',kind:'text'}, stageTextureMix:num('贴图强度',0,1),
    cameraFillEnabled:{label:'镜头补光',kind:'boolean'}, cameraFillIntensity:num('补光强度',0,4), cameraFillColor:{label:'补光颜色',kind:'color'},
    exposureEV:num('保色提亮 (EV)',0,3), stageBlur:num('画面模糊 (px)',0,40), renderMode:choice('显示模式',{'3d':'3D 透视','2d':'2D 正交'}) },
  card: { x:num('位置 X'), y:num('位置 Y'), z:num('位置 Z'), rx:num('旋转 X (°)'), ry:num('旋转 Y (°)'), rz:num('旋转 Z (°)'), s:num('缩放',0), o:num('透明度',0,1), cardFx:choice('卡牌特效',{'':'无',...Object.fromEntries(CARD_FX.map(f=>[f.id,f.label]))}), cardFxSpeed:num('特效速度',0.1,4), cardFxColor:color },
  // 文字属性与文字编辑器一一对应；字号/字距/描边/阴影/底色均按画面短边百分比
  text: {
    text:{label:'内容',kind:'text'},
    space:choice('渲染空间',{'screen':'屏幕叠加','world':'场景内 3D'}),
    wx:num('世界 X',-100,100), wy:num('离地高度',-5,20), wz:num('世界 Z',-100,100),
    wh:num('字高 (世界单位)',0.01,20), rotation:num('平面旋转 (rad)',-6.2832,6.2832),
    x:num('水平位置 (%)',0,100), y:num('垂直位置 (%)',0,100), z:num('深度'),
    fontId:{label:'字体',kind:'text'}, fontFamily:{label:'字体族',kind:'text'},
    color,
    fontVariant:choice('字面',{normal:'常规',italic:'斜体'}),
    size:num('字号 (短边 %)',1,100), weight:num('字重',100,900),
    direction:choice('排版',{horizontal:'横排',vertical:'竖排'}),
    align:choice('对齐',{left:'左/上',center:'中',right:'右/下'}),
    letterSpacing:num('字间距 (短边 %)',-5,20),
    stroke:{label:'描边',kind:'boolean'}, strokeColor:color, strokeWidth:num('描边宽度 (短边 %)',0,4),
    shadow:{label:'阴影',kind:'boolean'}, shadowColor:color, shadowOpacity:num('阴影不透明度',0,100),
    shadowX:num('阴影横向 (短边 %)',-10,10), shadowY:num('阴影纵向 (短边 %)',-10,10), shadowBlur:num('阴影模糊 (短边 %)',0,12),
    textBg:{label:'文字底色',kind:'boolean'}, textBgColor:color,
    textBgPadding:num('底色内边距 (短边 %)',0,8), textBgRadius:num('底色圆角 (短边 %)',0,8),
    opacity:num('透明度',0,1), visible,
  },
  effect: { effect:choice('特效',labels(EFFECT_META)), strength:num('强度',0,1), target:choice('目标卡牌',{}), color, visible },
};
export function targetKind(target:string) { return target.split(':',1)[0]; }
export function objects(s:SimulatorState) {
  return [{id:'camera',label:'镜头'},{id:'env',label:'舞台'},
    ...(s.grounds ?? []).map(ground => ({id:'ground:'+ground.id, label:ground.name})),
    ...(s.layers ?? []).map(layer => ({id:'layer:'+layer.id, label:layer.name})),
    ...s.cards.map(c=>({id:'card:'+c.id,label:c.card.name})),
    ...s.texts.map(t=>({id:'text:'+t.id,label:t.text})),
    ...s.effects.map(e=>({id:'effect:'+e.id,label:EFFECT_META[e.effect]?.label ?? e.effect}))];
}
export function targetValue(s:SimulatorState,target:string,property:string): Value {
  const id = target.slice(target.indexOf(':')+1);
  const obj = target === 'camera' ? s.camera : target === 'env' ? s.env :
    target.startsWith('ground:') ? s.grounds?.find(ground => ground.id===id) :
    target.startsWith('layer:') ? s.layers?.find(layer => layer.id===id) :
    target.startsWith('card:') ? s.cards.find(c=>c.id===id) :
    target.startsWith('text:') ? s.texts.find(c=>c.id===id) : s.effects.find(c=>c.id===id);
  return (obj as unknown as Patch)?.[property] ?? null;
}
export function putKey(a:Animation,target:string,property:string,frame:number,value:Value,base:Value):Animation {
  const track = a.tracks.find(t=>t.target===target && t.property===property);
  const keys = track?.keys.slice() ?? [];
  if (!keys.length && frame>0) keys.push({frame:0,value:base,curve:'linear'});
  const index = keys.findIndex(k=>k.frame===frame);
  const key:Key = {frame,value,curve:index<0?'linear':keys[index].curve};
  if(index<0) keys.push(key); else keys[index]=key;
  keys.sort((x,y)=>x.frame-y.frame);
  const updated = {target,property,keys};
  return {...a,tracks:track?a.tracks.map(t=>t===track?updated:t):[...a.tracks,updated]};
}
export function changeKey(a:Animation,track:Track,frame:number,change:Partial<Key>|null):Animation {
  const key = track.keys.find(k=>k.frame===frame);
  if(!key) return a;
  const keys = track.keys.filter(k=>k!==key && k.frame!==change?.frame);
  if(change) keys.push({...key,...change});
  keys.sort((x,y)=>x.frame-y.frame);
  return {...a,tracks:a.tracks.flatMap(t=>t!==track?[t]:keys.length?[{...t,keys}]:[])};
}
function rgb(value:Value) {
  if(typeof value !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) return null;
  const hex=value.length===4?value.slice(1).split('').map(c=>c+c).join(''):value.slice(1);
  return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
}
/** Keys are kept sorted when authored and when loaded from a save. */
export function sample(track: Track, frame: number, base: Value): Value {
  let low = 0;
  let high = track.keys.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (track.keys[mid].frame <= frame) low = mid + 1;
    else high = mid;
  }
  const left = track.keys[low - 1];
  const right = track.keys[low];
  if (!left) return base;
  if (!right || frame === left.frame || left.curve === 'hold') return left.value;

  let fraction = (frame - left.frame) / (right.frame - left.frame);
  if (left.curve === 'smooth') fraction = fraction * fraction * (3 - 2 * fraction);
  if (typeof left.value === 'number' && typeof right.value === 'number') {
    return left.value + (right.value - left.value) * fraction;
  }
  if (track.property === 'color' || track.property === 'cameraFillColor') {
    const start = rgb(left.value);
    const end = rgb(right.value);
    if (start && end) {
      const channels = start.map((v, i) => Math.round(v + (end[i] - v) * fraction));
      return '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('');
    }
  }
  return left.value;
}

/** Both playback and export evaluate the same immutable authoring state. */
export function evaluate(state: SimulatorState, frame: number, draft: Draft = {}): SimulatorState {
  const patches: Draft = {};
  for (const track of state.animation?.tracks ?? []) {
    const initial = targetValue(state, track.target, track.property);
    const patch = patches[track.target] ??= {};
    patch[track.property] = sample(track, frame, initial) ?? undefined;
  }
  for (const [target, patch] of Object.entries(draft)) {
    Object.assign(patches[target] ??= {}, patch);
  }
  const apply = <T extends object>(obj: T, id: string): T => patches[id] ? { ...obj, ...patches[id] } : obj;
  return {
    ...state,
    camera: apply(state.camera, 'camera'),
    env: apply(state.env, 'env'),
    cards: state.cards.map(card => apply(card, 'card:' + card.id)),
    grounds: state.grounds?.map(ground => apply(ground, 'ground:' + ground.id)),
    layers: state.layers?.map(layer => apply(layer, 'layer:' + layer.id)),
    texts: state.texts.map(text => apply(text, 'text:' + text.id)),
    effects: state.effects.map(effect => apply(effect, 'effect:' + effect.id)),
  };
}

function validKey(key: Key, field: Field, clearable = false) {
  if (!key || !Number.isSafeInteger(key.frame) || key.frame < 0) return false;
  if (!CURVES.includes(key.curve)) return false;
  const value = key.value;
  // null 表示「清空 / 回到缺省」：可清空字段与本来就允许空的类型才放行
  if (value === null) return clearable || field.kind === 'color' || field.kind === 'choice' || field.kind === 'text';
  switch (field.kind) {
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'color': return rgb(value) !== null;
    case 'choice':
      // Effect targets are dynamic instance IDs.
      return typeof value === 'string' && (!Object.keys(field.options ?? {}).length || Object.hasOwn(field.options!, value));
    case 'text': return typeof value === 'string';
  }
}

export function normalizeAnimation(state: SimulatorState): Animation {
  const saved = state.animation ?? emptyAnimation();
  if (saved.version !== 1 || !Array.isArray(saved.tracks) || !Number.isSafeInteger(saved.duration) || saved.duration < 1) {
    throw new Error('动画存档格式不受支持');
  }
  const targets = new Set(objects(state).map(object => object.id));
  const tracks: Track[] = [];
  let duration = saved.duration;
  for (const item of [...state.effects, ...state.texts]) {
    if (item.clip === undefined) continue;
    const clip = item.clip;
    if (!clip || !Number.isSafeInteger(clip.startFrame) || !Number.isSafeInteger(clip.endFrame)
      || clip.startFrame < 0 || clip.endFrame <= clip.startFrame) throw new Error(('text' in item ? '文字' : '特效') + '片段帧范围无效');
    duration = Math.max(duration, clip.endFrame);
  }
  for (const track of saved.tracks) {
    if (!track || !targets.has(track.target)) continue;
    const kind = targetKind(track.target);
    const available = fields[kind];
    if (!Object.hasOwn(available, track.property)) continue;
    const clearable = CLEARABLE_FIELDS.has(`${kind}.${track.property}`);
    if (!Array.isArray(track.keys) || !track.keys.every(key => validKey(key, available[track.property], clearable))) {
      throw new Error('关键帧数据无效');
    }
    const keys = track.keys.slice().sort((a, b) => a.frame - b.frame);
    if (keys.length) {
      tracks.push({ target: track.target, property: track.property, keys });
      duration = Math.max(duration, keys[keys.length - 1].frame);
    }
  }
  return {
    version: 1, duration, tracks,
    ...(Number.isFinite(saved.recordingSpeed) && saved.recordingSpeed! > 0 ? {recordingSpeed:saved.recordingSpeed} : {}),
    aspect: parseAspect(saved.aspect),
    excluded: Array.isArray(saved.excluded) ? saved.excluded.filter(id => targets.has(id)) : [],
  };
}
