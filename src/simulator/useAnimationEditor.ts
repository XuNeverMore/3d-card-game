import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { elapsedFrames, emptyAnimation, evaluate, fields, FPS, putKey, targetKind, targetValue, type Animation, type Patch } from './animation';
import type { useSimulator } from './useSimulator';
import { DEFAULT_SIM_TEXT, type SimEffect, type SimText, type ClipRange } from './types';

export function useAnimationEditor(sim:ReturnType<typeof useSimulator>) {
  const {state, dispatch}=sim;
  const animation=state.animation ?? emptyAnimation();
  const [frame,setFrame]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [run,setRun]=useState(0);
  const [loop,setLoop]=useState(false);
  const [auto,setAuto]=useState(false);
  const [selection,setSelection]=useState('env');
  const frameRef=useRef(frame);
  frameRef.current=frame;
  const view=useMemo(()=>({...evaluate(state,frame),playing}),[state,frame,playing]);
  const update=useCallback((change:(a:Animation)=>Animation)=>dispatch({type:'EDIT_ANIMATION',update:change}),[dispatch]);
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
  function newClipRange(): ClipRange {
    setPlaying(false);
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
  function key(target:string,properties:string[],values?:Patch) {
    setPlaying(false);
    update(a=>properties.reduce((result,p)=>putKey(result,target,p,frame,
      values && p in values ? values[p] ?? null : targetValue(view,target,p),targetValue(state,target,p)),a));
  }
  function edit(target:string,patch:Patch) {
    setPlaying(false);
    const id=target.slice(target.indexOf(':')+1);
    const base:Patch={};
    const keys:string[]=[];
    for(const [p,v] of Object.entries(patch)) {
      if(!Object.hasOwn(fields[targetKind(target)],p)) {base[p]=v;continue;}
      if(auto || animation.tracks.some(t=>t.target===target && t.property===p)) keys.push(p);
      else base[p]=v;
    }
    if(keys.length) key(target,keys,patch);
    if(Object.keys(base).length) {
      if(target==='camera') sim.setCamera(base);
      else if(target==='env') sim.setEnv(base);
      else if(target.startsWith('card:')) sim.setCard(id,base);
      else if(target.startsWith('layer:')) dispatch({ type:'SET_LAYER', id, patch:base });
      else if(target.startsWith('text:')) sim.setText(id,base);
      else sim.setEffect(id,base);
    }
  }
  return {animation,frame,playing,loop,setLoop,auto,setAuto,view,selection,select,selectCards,spaceCards,setCardsParam,play,seek,edit,key,update,resetTime,replayEffect,
    setSpeed:sim.setSpeed, addEffectClip, removeEffectClip, setEffectClip: (id: string, clip: ClipRange) => sim.setEffect(id, { clip }),
    addTextClip, removeTextClip, setTextClip: (id: string, clip: ClipRange) => sim.setText(id, { clip })};
}
export type AnimationEditor = ReturnType<typeof useAnimationEditor>;
