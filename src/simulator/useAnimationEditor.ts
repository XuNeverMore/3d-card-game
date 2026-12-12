import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { elapsedFrames, emptyAnimation, evaluate, fields, FPS, putKey, targetKind, targetValue, type Animation, type Patch, type Track } from './animation';
import { aspectRatio } from './aspect';
import type { useSimulator } from './useSimulator';
import { DEFAULT_SIM_TEXT, type SimEffect, type SimText, type ClipRange } from './types';
import {
  getLayout, layoutFrame, orderCards, resolveLayout, resolveLayoutParams, selectionCenter,
  type FitMode, type LayoutBuilder, type LayoutId, type LayoutOrder, type LayoutParams, type LayoutPose, type LayoutResolution,
} from '../core/cardLayouts';
import type { SimLayoutState } from '../core/layoutState';
import { bindingDuration, cardFxBindings } from '../fx/cardFx';
import { fxDefaults } from '../fx/fxDefaults';
import type { CardFxId } from '../fx/catalog';
import { cardFxStartFrame } from './effectTiming';

/** 应用排列布局的入参 */
export interface ApplyLayoutOptions {
  layoutId: string;
  params?: LayoutParams;
  fit?: FitMode;
  /** 显示顺序；缺省用布局自己的默认值 */
  order?: LayoutOrder;
  /** fit=fixed 时的卡牌缩放；缺省用布局默认值 */
  baseScale?: number;
  /** fit=contain 时的缩放上限；缺省 1.2 */
  maxScale?: number;
  /** allKeys（默认）= 连轨道关键帧一起改；base = 只改卡牌基础值 */
  mode?: 'allKeys' | 'base';
}

/** 排列前后的快照：用于「撤销这次排列」（整体算一步） */
export interface LayoutSnapshot {
  poses: (LayoutPose & { id: string })[];
  tracks: Track[];
  /** 套用前的 state.layout，撤销时整组还原（undefined 表示之前没有布局） */
  layout?: SimLayoutState;
}

export interface ApplyLayoutResult {
  snapshot: LayoutSnapshot;
  result: LayoutResolution;
  ids: string[];
  layoutId: LayoutId;
}

export function useAnimationEditor(sim:ReturnType<typeof useSimulator>) {
  const {state, dispatch}=sim;
  const animation=state.animation ?? emptyAnimation();
  const [frame,setFrame]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [run,setRun]=useState(0);
  const [loop,setLoop]=useState(false);
  const [auto,setAuto]=useState(false);
  const [selection,setSelection]=useState('env');
  const lastFxSignature=useRef<string>('');
  const frameRef=useRef(frame);
  frameRef.current=frame;
  const view=useMemo(()=>({...evaluate(state,frame),playing}),[state,frame,playing]);
  const update=useCallback((change:(a:Animation)=>Animation)=>dispatch({type:'EDIT_ANIMATION',update:change}),[dispatch]);
  // 打开旧存档时也补足片尾：否则历史上被动画时长截断的特效仍然播不完。
  // 只在「特效 / 参数 / 特效关键帧」变化时检查；用户单独手动缩短时间轴不会立刻被改回。
  useEffect(()=>{
    const signature=JSON.stringify({
      cards:state.cards.map(c=>[c.id,c.cardFx,c.cardFxParams,c.cardFxSpeed,c.cardFxColor,c.cardLoopFx,c.cardSingleFx]),
      tracks:animation.tracks.filter(t=>t.property==='cardFx').map(t=>[t.target,t.keys.map(k=>[k.frame,k.value])]),
    });
    if(signature===lastFxSignature.current) return;
    lastFxSignature.current=signature;
    let end=animation.duration;
    const firstFrame=evaluate(state,0);
    for(const card of firstFrame.cards) {
      const {loops,single}=cardFxBindings(card);
      const track=animation.tracks.find(t=>t.target==='card:'+card.id && t.property==='cardFx');
      for(const binding of [...loops,single].filter((item): item is NonNullable<typeof item>=>!!item)) {
        const seconds=bindingDuration(binding,fxDefaults());
        if(!seconds) continue;
        if(!track?.keys.length) end=Math.max(end,Math.ceil(seconds*FPS));
        else for(const key of track.keys) {
          if(key.value) end=Math.max(end,Math.ceil(key.frame + seconds*FPS));
        }
      }
    }
    if(end>animation.duration) update(a=>({...a,duration:end}));
  },[state,animation,update]);
  const seek=useCallback((next:number)=>{
    setPlaying(false); setFrame(Math.max(0,Math.min(animation.duration,Math.round(next))));
  },[animation.duration]);
  const resetTime=useCallback(()=>{
    setPlaying(false); setFrame(0); setSelection('env');
  },[]);
  function play(on:boolean) {
    if(on && frame>=animation.duration) setFrame(0);
    setPlaying(on);
  }
  useEffect(()=>{
    if(!playing) return;
    const start=performance.now(), from=frameRef.current;
    let raf=0;
    const tick=(now:number)=>{
      const at=from+elapsedFrames(now-start,state.speed);
      if(!loop && at>=animation.duration) {setFrame(animation.duration); setPlaying(false);return;}
      setFrame(loop?at%(animation.duration+1):at);
      raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,state.speed,loop,animation.duration,run]);

  function replayEffect(id:string) {
    const track = animation.tracks.find(t => t.target === 'card:'+id && t.property === 'cardFx');
    const start = track?.keys.filter(k => k.frame <= frame).at(-1)?.frame ?? 0;
    frameRef.current = start;
    setFrame(start);
    setPlaying(true);
    // Restart the clock even when the transport is already running.
    setRun(run => run+1);
  }
  function select(target:string) {
    setSelection(target);
    const id=target.startsWith('card:')?target.slice(5):null;
    // 多选状态下点任何一张（包括被选作锚点的那张）都要落回单选
    const multi=state.cards.filter(c=>c.selected).length>1;
    if(id!==state.selectedCardId || multi) sim.selectCard(id);
  }
  /** 多选：一次点亮一组卡牌（2D 正交排版用），空数组=取消全选 */
  function selectCards(ids:string[]) {
    sim.selectCards(ids);
    if(!ids.length) setSelection('env');
  }
  /**
   * 批量调间距：以静态布局的选区中心为锚点，把选中卡的 x/y 按倍数缩放。
   * 轨道上**所有**关键帧一起缩放（不只是当前帧），否则播放到别的帧布局会跳回原样。
   */
  function spaceCards(ids:string[],kx:number,ky:number) {
    setPlaying(false);
    const picked=state.cards.filter(c=>ids.includes(c.id));
    if(!picked.length) return;
    const cx=(Math.min(...picked.map(c=>c.x))+Math.max(...picked.map(c=>c.x)))/2;
    const cy=(Math.min(...picked.map(c=>c.y))+Math.max(...picked.map(c=>c.y)))/2;
    const scale=(v:number,anchor:number,k:number)=>anchor+(v-anchor)*k;
    for(const c of picked) sim.setCard(c.id,{x:scale(c.x,cx,kx),y:scale(c.y,cy,ky)});
    update(a=>({...a,tracks:a.tracks.map(t=>{
      if(!t.target.startsWith('card:')||!ids.includes(t.target.slice(5))) return t;
      if(t.property!=='x'&&t.property!=='y') return t;
      const anchor=t.property==='x'?cx:cy;
      const k=t.property==='x'?kx:ky;
      return {...t,keys:t.keys.map(key=>typeof key.value==='number'?{...key,value:scale(key.value,anchor,k)}:key)};
    })}));
  }
  /** 批量统一某个属性：静态值与轨道上所有关键帧一起改 */
  function setCardsParam(ids:string[],property:'s'|'o'|'rx'|'ry'|'rz',value:number) {
    setPlaying(false);
    for(const id of ids) sim.setCard(id,{[property]:value});
    update(a=>({...a,tracks:a.tracks.map(t=>
      t.target.startsWith('card:')&&ids.includes(t.target.slice(5))&&t.property===property
        ?{...t,keys:t.keys.map(key=>({...key,value}))}:t)}));
  }
  /**
   * 套用排列布局（阶段 1 的核心入口）。
   *
   * · 范围：传入选中的卡；全选/未选时由调用方传全部卡。
   * · 中心：排全部卡时用相机的注视点（默认 1.68 高度），排选区时用选区包围盒中心。
   * · 写入：默认 allKeys —— 卡牌基础值与**轨道上所有关键帧**一起改。
   *   只改当前帧是老坑（播放到片尾布局会跳回原样）。
   * · 返回快照，供「撤销这次排列」整体还原。
   */
  function applyLayout(ids:string[], opts:ApplyLayoutOptions):ApplyLayoutResult | null {
    const def = getLayout(opts.layoutId);
    const picked = state.cards.filter(c=>ids.includes(c.id));
    if(!def || !picked.length) return null;
    setPlaying(false);
    const sorted = orderCards(picked, opts.order ?? def.order);
    const aspect = aspectRatio(animation.aspect);
    const frame = layoutFrame(state.camera, aspect, 0.94);
    const isAll = picked.length === state.cards.length;
    const center: [number, number] = isAll
      ? [state.camera.tx, state.camera.ty]
      : selectionCenter(picked);

    const result = resolveLayout(def.id, {
      params: opts.params, frame, count: sorted.length, center, fit: opts.fit,
      baseScale: opts.baseScale, maxScale: opts.maxScale,
    });

    const snapshot: LayoutSnapshot = {
      poses: sorted.map(c=>({ id:c.id, x:c.x, y:c.y, z:c.z, rx:c.rx, ry:c.ry, rz:c.rz, s:c.s, o:c.o })),
      tracks: animation.tracks
        .filter(t=>sorted.some(c=>'card:'+c.id===t.target))
        .map(t=>({ ...t, keys:t.keys.map(k=>({ ...k })) })),
      layout: state.layout,
    };

    sorted.forEach((c,i)=>{
      const q = result.placements[i];
      if(!q) return;
      sim.setCard(c.id, { x:q.x, y:q.y, z:q.z, rx:q.rx, ry:q.ry, rz:q.rz, s:q.s, o:q.o });
    });

    if((opts.mode ?? 'allKeys') === 'allKeys') {
      const poseById = new Map(sorted.map((c,i)=>[c.id, result.placements[i]]));
      update(a=>({ ...a, tracks:a.tracks.map(t=>{
        if(!t.target.startsWith('card:')) return t;
        const q = poseById.get(t.target.slice(5));
        if(!q) return t;
        const value = (q as unknown as Record<string, number>)[t.property];
        if(typeof value !== 'number') return t;
        return { ...t, keys:t.keys.map(key=>({ ...key, value })) };
      })}));
    }

    // 记住这次排列：id + builder + 已收敛的完整参数 + 顺序 + 选区 + 重排依据。
    // 手动微调卡牌不会改它；只有再次套用布局 / 撤销才会更新。
    const params = resolveLayoutParams(def.id, opts.params);
    const isSelection = picked.length !== state.cards.length;
    const heroAt = Number(params.heroIndex ?? -1);
    const heroId = def.id === 'hero' && heroAt >= 0
      ? sorted[Math.min(Math.max(Math.round(heroAt), 0), sorted.length - 1)]?.id
      : undefined;
    sim.setLayout({
      id: def.id,
      builder: def.id as LayoutBuilder,
      params,
      order: opts.order ?? def.order,
      autoReflow: state.layout?.autoReflow,
      // 全选时不写 ids：语义是「全部舞台卡」，之后新增的卡也参与重排；选区才固定范围
      ...(isSelection ? { ids: sorted.map(c => c.id) } : {}),
      ...(heroId ? { anchorId: heroId } : {}),
      ...(opts.fit ? { fit: opts.fit } : {}),
      ...(opts.baseScale != null ? { baseScale: opts.baseScale } : {}),
      appliedAt: new Date().toISOString(),
    });

    return { snapshot, result, ids:sorted.map(c=>c.id), layoutId:def.id };
  }

  /**
   * 一键重排：按 `state.layout` 记住的参数重新套用当前布局（阶段 2 面板按钮）。
   *
   * 与 applyLayout 同源，差别只在参数来自存档而不是面板，且强制 allKeys：
   * 手动重排已经过确认，允许把轨道上所有关键帧一起改（播放时不会跳回原样）。
   * autoReflow 开关由 applyLayout 里的 setLayout 原样保留。
   */
  function reflowLayout():ApplyLayoutResult | null {
    const layout = state.layout;
    if(!layout) return null;
    const ids = layout.ids ?? state.cards.map(c=>c.id);
    return applyLayout(ids, {
      layoutId: layout.id,
      params: layout.params,
      fit: layout.fit,
      baseScale: layout.baseScale,
      order: layout.order,
      mode: 'allKeys',
    });
  }

  /** 撤销上一次排列（整组还原位姿与相关轨道） */
  function restoreLayout(snap:LayoutSnapshot) {
    setPlaying(false);
    sim.setLayout(snap.layout ?? null);
    for(const p of snap.poses) {
      sim.setCard(p.id, { x:p.x, y:p.y, z:p.z, rx:p.rx, ry:p.ry, rz:p.rz, s:p.s, o:p.o });
    }
    // 只替换快照里出现过的 target+property，其它轨道（如卡牌特效）原样保留
    const owned = new Set(snap.tracks.map(t=>t.target+'|'+t.property));
    update(a=>({ ...a, tracks:[
      ...a.tracks.filter(t=>!owned.has(t.target+'|'+t.property)),
      ...snap.tracks.map(t=>({ ...t, keys:t.keys.map(k=>({ ...k })) })),
    ]}));
  }

  function newClipRange(): ClipRange {    setPlaying(false);
    const startFrame = frame;
    const endFrame = frame === animation.duration ? frame + 3 * FPS : Math.min(frame + 3 * FPS, animation.duration);
    if (endFrame > animation.duration) update(a => ({ ...a, duration: endFrame }));
    return {startFrame, endFrame};
  }
  function addTextClip(text: Omit<SimText, 'id' | 'clip'> = DEFAULT_SIM_TEXT) {
    const id = sim.addText({ ...text, clip:newClipRange() });
    select('text:' + id);
    return id;
  }
  function addEffectClip(effect: Omit<SimEffect, 'id' | 'clip'>) {
    const id = sim.addEffect({ ...effect, clip:newClipRange() });
    select('effect:' + id);
    return id;
  }
  function removeEffectClip(id: string) {
    setPlaying(false);
    sim.removeEffect(id);
    select('env');
  }
  function removeTextClip(id: string) {
    setPlaying(false);
    sim.removeText(id);
    select('env');
  }
  /** 自动延长片尾，让一次性卡牌特效按自身参数自然播完；只延长、不缩短。 */
  function ensureCardFxDuration(target:string,patch:Patch,forceStart=false) {
    if(!target.startsWith('card:')) return;
    const id=target.slice(5);
    const stored=state.cards.find(c=>c.id===id);
    const current=view.cards.find(c=>c.id===id);
    const merged={...stored,...current,...patch};
    const start=forceStart ? frame : cardFxStartFrame(animation,id,frame);
    let end=animation.duration;
    const {loops,single}=cardFxBindings(merged);
    for(const binding of [...loops,single].filter((item): item is NonNullable<typeof item>=>!!item)) {
      end=Math.max(end,Math.ceil(start + bindingDuration(binding,fxDefaults())*FPS));
    }
    if(end>animation.duration) update(a=>({...a,duration:end}));
  }
  function key(target:string,properties:string[],values?:Patch,extendForFx=true) {
    setPlaying(false);
    update(a=>properties.reduce((result,p)=>putKey(result,target,p,frame,
      values && p in values ? values[p] ?? null : targetValue(view,target,p),targetValue(state,target,p)),a));
    // 时间轴直接打 cardFx 关键帧时，也从该帧起算并补足片尾。
    if(extendForFx && target.startsWith('card:') && properties.includes('cardFx')) {
      ensureCardFxDuration(target,values ?? {},true);
    }
  }
  function edit(target:string,patch:Patch) {
    setPlaying(false);
    const id=target.slice(target.indexOf(':')+1);
    const isCard=target.startsWith('card:');
    //  cardFx 的变更必须落关键帧：否则时间轴无法知道特效从哪一帧开始，
    //  当前帧挂上的特效会错误地从第 0 帧起算。
    const current=isCard?view.cards.find(c=>c.id===id):undefined;
    const nextSingle=isCard ? patch.cardSingleFx as {id?:CardFxId}|undefined : undefined;
    const nextLoops=isCard ? patch.cardLoopFx as {id:CardFxId}[]|undefined : undefined;
    const singleChanged=isCard && Object.hasOwn(patch,'cardSingleFx') && nextSingle?.id!==current?.cardSingleFx?.id;
    const loopsChanged=isCard && Object.hasOwn(patch,'cardLoopFx')
      && JSON.stringify(nextLoops?.map(item=>item.id))!==JSON.stringify(current?.cardLoopFx?.map(item=>item.id));
    const fxChanged=isCard && ((Object.hasOwn(patch,'cardFx')
      && (patch.cardFx ?? undefined)!==(current?.cardFx ?? undefined)) || singleChanged || loopsChanged);
    const base:Patch={};
    const keys:string[]=[];
    for(const [p,v] of Object.entries(patch)) {
      if(!Object.hasOwn(fields[targetKind(target)],p)) {base[p]=v;continue;}
      if((p==='cardFx' && fxChanged) || auto || animation.tracks.some(t=>t.target===target && t.property===p)) keys.push(p);
      else base[p]=v;
    }
    if(singleChanged || loopsChanged) {
      key(target,['cardFx'],{cardFx:nextSingle?.id ?? nextLoops?.[0]?.id ?? null},false);
    }
    if(keys.length) key(target,keys,patch,false);
    if(Object.keys(base).length) {
      if(target==='camera') sim.setCamera(base);
      else if(target==='env') sim.setEnv(base);
      else if(isCard) sim.setCard(id,base);
      else if(target.startsWith('layer:')) dispatch({ type:'SET_LAYER', id, patch:base });
      else if(target.startsWith('ground:')) sim.setGround(id,base);
      else if(target.startsWith('text:')) sim.setText(id,base);
      else sim.setEffect(id,base);
    }
    // 自动延长片尾，让一次性卡牌特效按自身参数自然播完。
    // 只延长、不缩短；循环型特效时长为 0，不改变时间轴。
    if(isCard && ['cardFx','cardFxParams','cardFxSpeed','cardFxColor','cardLoopFx','cardSingleFx'].some(p=>Object.hasOwn(patch,p))) {
      ensureCardFxDuration(target,patch,fxChanged);
    }
  }
  return {animation,frame,playing,loop,setLoop,auto,setAuto,view,selection,select,selectCards,spaceCards,setCardsParam,
    applyLayout,reflowLayout,restoreLayout,play,seek,edit,key,update,resetTime,replayEffect,
    setSpeed:sim.setSpeed, addEffectClip, removeEffectClip, setEffectClip: (id: string, clip: ClipRange) => sim.setEffect(id, { clip }),
    addTextClip, removeTextClip, setTextClip: (id: string, clip: ClipRange) => sim.setText(id, { clip })};
}
export type AnimationEditor = ReturnType<typeof useAnimationEditor>;
