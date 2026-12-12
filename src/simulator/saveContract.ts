import { z } from 'zod';
import { CARD_KINDS, PALETTES, WEATHERS, TERRAINS } from '../core/schema';
import { ASPECTS, CLEARABLE_FIELDS, CURVES, fields, targetKind } from './animation';
import { getLayout } from '../core/cardLayouts';
import { layoutStateSchema, MAX_LAYOUT_PARAMS } from '../core/layoutState';

const string = z.string();
const id = string.min(1);
// 文字编辑器拾色器可输出 8 位 hex（带 alpha），存档契约需同时接受
const color = string.regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
const frameNumber = z.int().nonnegative();
const ink = z.object({series:id, variant:id, palette:z.enum(PALETTES), customColor:color.optional(), animated:z.boolean().optional()});
const cardData = z.object({
  id, name:string, kind:z.enum(CARD_KINDS), subtitle:string.optional(), faction:string.optional(),
  era:string.optional(), tags:z.array(string).optional(), summary:string.optional(), details:string.optional(),
  stats:z.array(z.object({label:string,value:string})).optional(), portrait:string.optional(), video:string.optional(),
  color:string.optional(), weather:z.enum(WEATHERS).optional(), terrain:z.enum(TERRAINS).optional(),
  caption:string.optional(), styleId:string.optional(), frontInk:ink.optional(), backInk:ink.optional(),
});

// These fields are optional on the base object and may be cleared by a keyframe.
const clearable = CLEARABLE_FIELDS;
function valueSchema(kind: string, property: string): z.ZodType {
  const field = fields[kind][property];
  let value: z.ZodType;
  switch (field.kind) {
    case 'number': {
      let number = z.number();
      if (field.min !== undefined) number = number.min(field.min);
      if (field.max !== undefined) number = number.max(field.max);
      value = number;
      break;
    }
    case 'boolean': value = z.boolean(); break;
    case 'color': value = kind === 'env' && property === 'cameraFillColor'
      ? string.regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/) : color; break;
    case 'text': value = string; break;
    case 'choice': {
      const options = Object.keys(field.options ?? {});
      value = options.length ? z.enum(options) : string;
      break;
    }
  }
  return value;
}
function baseFields(kind: string) {
  return Object.fromEntries(Object.keys(fields[kind]).map(property => {
    const value = valueSchema(kind, property);
    return [property, clearable.has(kind + '.' + property) ? value.optional() : value];
  }));
}
const fxBinding = z.object({
  id: z.string().min(1), params: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
  duration: z.number().positive().optional(), repeat: z.number().int().min(1).max(99).optional(),
});
const card = z.object({
  ...baseFields('card'), id, card:cardData, selected:z.boolean().optional(), cardFxReplayKey:frameNumber.optional(),
  // 特效可调参数：key 见 src/fx/params.ts，值只允许数字或颜色字符串
  cardFxParams:z.record(z.string(), z.union([z.number(), z.string()])).optional(),
  cardLoopFx: z.array(fxBinding).max(99).optional(), cardSingleFx: fxBinding.optional(),
});
const clipRange = z.object({startFrame:frameNumber, endFrame:z.int().positive()}).optional();
// 文字属性随编辑器扩充，旧存档缺字段时按可选处理，载入时由模拟器补默认值
const animPhase = z.object({
  kind:z.enum(['none','fade','slide','zoom']), direction:z.enum(['up','down','left','right']),
  distance:z.number(), scale:z.number(), duration:z.number(), easing:z.enum(['linear','ease','ease-in','ease-out','ease-in-out']),
});
const text = z.object({
  ...Object.fromEntries(Object.entries(baseFields('text')).map(([k,v])=>[k,v.optional()])),
  id, z:z.number().optional(), clip:clipRange,
  anim:z.object({enter:animPhase,exit:animPhase}).optional(), hold:z.number().optional(),
  templateId:string.optional(), fontWeight:string.optional(),
});
const effect = z.object({...baseFields('effect'), id, target:string.optional(), clip:clipRange});
// 地面贴图层：y / rotation / feather 等在类型上可选，允许旧存档缺省
const ground = z.object({
  ...Object.fromEntries(Object.entries(baseFields('ground')).map(([k,v])=>[k,v.optional()])),
  id, name:string, src:id,
  featherMode:z.enum(['alpha','color']).optional(), featherColor:color.optional(),
  hideTerrain:z.boolean().optional(),
});
const keyBase = {frame:frameNumber, curve:z.enum(CURVES)};
const trackBase = z.object({target:id, property:id, keys:z.array(z.object({...keyBase, value:z.json()}))});
const animation = z.object({
  version:z.literal(1), duration:z.int().min(1), aspect:z.enum(ASPECTS).optional(),
  recordingSpeed:z.number().positive().optional(),
  tracks:z.array(trackBase), excluded:z.array(id).optional(),
});
const state = z.object({
  layers:z.array(z.object({...baseFields('layer'), id, name:string, src:id, groundShadow:z.boolean().optional()})).optional(),
  grounds:z.array(ground).optional(),
  cards:z.array(card).optional(), libraryCards:z.array(card).optional(), texts:z.array(text).optional(),
  effects:z.array(effect).optional(), camera:z.object({...baseFields('camera'),orbit:z.boolean()}).partial().optional(),
  env:z.object(baseFields('env')).partial().optional(), animation:animation.optional(),
  playing:z.boolean().optional(), speed:z.number().nonnegative().optional(), selectedCardId:id.nullable().optional(),
  showControls:z.boolean().optional(), scalePreset:z.number().optional(),
  // 排列布局状态：可选，旧存档没有该字段，行为完全不变
  layout:layoutStateSchema.optional(),
});
const envelope = z.object({
  $schema:string.optional(), id:string.regex(/^[\w-]{1,100}$/).optional(), title:string.optional(),
  automatic:z.boolean().optional(), createdAt:string.optional(), updatedAt:string.optional(), state,
});
function keyValue(kind: string, property: string) {
  const schema = valueSchema(kind, property);
  return clearable.has(kind + '.' + property) ? schema.nullable() : schema;
}

/** Each branch binds a target and property to the same value rules used by the API validator. */
export function saveJsonSchema() {
  const tracks = Object.entries(fields).flatMap(([kind, properties]) => {
    const target = kind === 'env' || kind === 'camera' ? z.literal(kind) : string.regex(new RegExp('^' + kind + ':.+$'));
    return Object.keys(properties).map(property => z.object({
      target, property:z.literal(property), keys:z.array(z.object({...keyBase, value:keyValue(kind, property)})),
    }));
  });
  const document = envelope.extend({state:state.extend({
    animation:animation.extend({tracks:z.array(z.union(tracks))}).optional(),
  })});
  return z.toJSONSchema(document, {target:'draft-2020-12', io:'input'});
}

export type SaveIssue = {path: (string | number)[]; message: string};
export function validateSave(document: unknown): SaveIssue[] {
  const parsed = envelope.safeParse(document);
  if (!parsed.success) return parsed.error.issues.map(issue => ({
    path:issue.path.map(p => typeof p === 'number' ? p : String(p)), message:issue.message,
  }));
  const scene = parsed.data.state;
  const issues: SaveIssue[] = [];
  const targets = new Set(['env','camera']);
  const groups = [['ground','grounds'], ['layer','layers'], ['card','cards'], ['text','texts'], ['effect','effects']] as const;
  for (const [kind,collection] of groups) {
    scene[collection]?.forEach((object,index) => {
      const target = kind + ':' + object.id;
      if (targets.has(target)) issues.push({path:['state',collection,index,'id'], message:'舞台实例 ID 重复'});
      targets.add(target);
    });
  }
  function checkCard(value:unknown, path:SaveIssue['path']) {
    if (value && !targets.has('card:' + value)) issues.push({path,message:'引用的舞台卡牌实例不存在'});
  }
  scene.effects?.forEach((item,i) => checkCard(item.target, ['state','effects',i,'target']));
  for (const collection of ['effects','texts'] as const) {
    scene[collection]?.forEach(({clip},i) => {
      if (clip && clip.endFrame <= clip.startFrame)
        issues.push({path:['state',collection,i,'clip','endFrame'],message:'片段结束帧必须大于开始帧'});
    });
  }
  if (scene.layout) {
    const l = scene.layout;
    const def = getLayout(l.id);
    if (def && l.builder !== def.id) issues.push({
      path:['state','layout','builder'], message:'内置布局的生成器必须与布局 id 一致',
    });
    const keys = Object.keys(l.params ?? {});
    if (keys.length > MAX_LAYOUT_PARAMS) issues.push({
      path:['state','layout','params'], message:`布局参数最多 ${MAX_LAYOUT_PARAMS} 个键`,
    });
  }
  const seen = new Set<string>();
  scene.animation?.tracks.forEach((track,index) => {
    const path = ['state','animation','tracks',index];
    if (!targets.has(track.target)) {
      issues.push({path:[...path,'target'],message:'轨道目标不存在'}); return;
    }
    const kind = targetKind(track.target);
    if (!Object.hasOwn(fields[kind],track.property)) {
      issues.push({path:[...path,'property'],message:'该对象不支持此属性'}); return;
    }
    const pair = JSON.stringify([track.target,track.property]);
    if (seen.has(pair)) issues.push({path,message:'同一对象的属性轨道重复'});
    seen.add(pair);
    const frames = new Set<number>();
    const schema = keyValue(kind,track.property);
    track.keys.forEach((key,i) => {
      const at = [...path,'keys',i];
      if (frames.has(key.frame)) issues.push({path:[...at,'frame'],message:'同一轨道的帧号重复'});
      frames.add(key.frame);
      const value = schema.safeParse(key.value);
      if (!value.success) issues.push({path:[...at,'value'],message:value.error.issues[0].message});
      if (kind === 'effect' && track.property === 'target') checkCard(key.value,[...at,'value']);
    });
  });
  scene.animation?.excluded?.forEach((target,i) => {
    if (target === 'camera' || !targets.has(target)) issues.push({
      path:['state','animation','excluded',i],message:'请选择舞台背景、卡牌、文字或特效实例',
    });
  });
  return issues;
}
