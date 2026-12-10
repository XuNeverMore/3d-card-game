import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emptyAnimation, evaluate, fields, FPS, putKey, targetKind, targetValue, type Animation, type Draft, type Patch } from './animation';
import type { useSimulator } from './useSimulator';

export function useAnimationEditor(sim:ReturnType<typeof useSimulator>) {
  const {state, dispatch}=sim;
  const animation=state.animation ?? emptyAnimation();
  const [frame,setFrame]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [run,setRun]=useState(0);
  const [loop,setLoop]=useState(false);
  const [auto,setAuto]=useState(false);
  const [draft,setDraft]=useState<Draft>({});
  const [selection,setSelection]=useState('camera');
  const frameRef=useRef(frame);
  frameRef.current=frame;
  const view=useMemo(()=>({...evaluate(state,frame,draft),playing}),[state,frame,draft,playing]);
  const update=useCallback((change:(a:Animation)=>Animation)=>dispatch({type:'EDIT_ANIMATION',update:change}),[dispatch]);
  const seek=useCallback((next:number)=>{
    setPlaying(false); setDraft({}); setFrame(Math.max(0,Math.min(animation.duration,Math.round(next))));
  },[animation.duration]);
  const resetTime=useCallback(()=>{
    setPlaying(false); setFrame(0); setDraft({}); setSelection('camera');
  },[]);
  function play(on:boolean) {
    if(on) {setDraft({}); if(frame>=animation.duration) setFrame(0);}
    setPlaying(on);
  }
  useEffect(()=>{
    if(!playing) return;
    const start=performance.now(), from=frameRef.current;
    let raf=0;
    const tick=(now:number)=>{
      const at=from+Math.floor((now-start)*FPS*state.speed/1000);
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
    setDraft({});
    setPlaying(true);
    // Restart the clock even when the transport is already running.
    setRun(run => run+1);
  }
  function select(target:string) {
    setSelection(target);
    const id=target.startsWith('card:')?target.slice(5):null;
    if(id!==state.selectedCardId) sim.selectCard(id);
  }
  function key(target:string,properties:string[],values?:Patch) {
    setPlaying(false);
    update(a=>properties.reduce((result,p)=>putKey(result,target,p,frame,
      values && p in values ? values[p] ?? null : targetValue(view,target,p),targetValue(state,target,p)),a));
    setDraft(previous=>{
      const remaining={...previous[target]};
      for(const p of properties) delete remaining[p];
      return {...previous,[target]:remaining};
    });
  }
  function edit(target:string,patch:Patch) {
    setPlaying(false);
    const id=target.slice(target.indexOf(':')+1);
    const base:Patch={};
    const pending:Patch={};
    const keys:string[]=[];
    for(const [p,v] of Object.entries(patch)) {
      if(!Object.hasOwn(fields[targetKind(target)],p)) {base[p]=v;continue;}
      if(auto) keys.push(p);
      else if(!frame && !animation.tracks.some(t=>t.target===target && t.property===p)) base[p]=v;
      else pending[p]=v;
    }
    if(keys.length) key(target,keys,patch);
    if(Object.keys(pending).length) setDraft(d=>({...d,[target]:{...d[target],...pending}}));
    if(Object.keys(base).length) {
      if(target==='camera') sim.setCamera(base);
      else if(target==='env') sim.setEnv(base);
      else if(target.startsWith('card:')) sim.setCard(id,base);
      else if(target.startsWith('text:')) sim.setText(id,base);
      else sim.setEffect(id,base);
    }
  }
  return {animation,frame,playing,loop,setLoop,auto,setAuto,draft,view,selection,select,play,seek,edit,key,update,resetTime,replayEffect};
}
export type AnimationEditor = ReturnType<typeof useAnimationEditor>;
