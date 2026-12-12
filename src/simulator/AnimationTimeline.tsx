import { PropertyInput } from './PropertyInput';
import { NumericSlider } from '../components/NumericSlider';
import { SpeedOptions } from './SpeedOptions';
import { ClipTracks } from './ClipTracks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { changeKey, fields, FPS, objects, targetKind, type Curve } from './animation';
import { ASPECTS, ASPECT_META, parseAspect } from './aspect';
import type { AnimationEditor } from './useAnimationEditor';

type ValueT = string | number | boolean | null;

export function AnimationTimeline({editor:e,onRecord,disabled}:{editor:AnimationEditor;onRecord:()=>void;disabled:boolean}) {
  const {animation,frame,view}=e;
  const list=objects(view);
  const activeId = view.selectedCardId ? 'card:'+view.selectedCardId : e.selection;
  const selected = list.some(o => o.id === activeId) ? activeId : 'env';
  // 属性面板默认收起：只有点击关键帧（或在播放头处打点）后才展开
  const [inspect,setInspect]=useState(false);
  const [addTarget,setAddTarget]=useState('camera');
  const [addProp,setAddProp]=useState('');
  const [moveTo,setMoveTo]=useState('');
  const timelineRef=useRef<HTMLElement>(null);
  const dragRef=useRef<{startY:number;startH:number;root:HTMLElement;maxH:number}|null>(null);
  const objectRow=useRef<HTMLButtonElement>(null);
  useEffect(()=>{ objectRow.current?.scrollIntoView?.({block:'nearest'}); },[selected]);

  // 当前帧上有关键帧的所有轨道 —— 按帧聚合的核心
  const frameTracks = useMemo(
    ()=>animation.tracks.filter(t=>t.keys.some(k=>k.frame===frame)),
    [animation.tracks,frame],
  );
  // 所有出现过关键帧的帧号（去重排序）
  const keyFrames = useMemo(
    ()=>[...new Set(animation.tracks.flatMap(t=>t.keys.map(k=>k.frame)))].sort((a,b)=>a-b),
    [animation.tracks],
  );
  const countAt=(f:number)=>animation.tracks.reduce((n,t)=>n+(t.keys.some(k=>k.frame===f)?1:0),0);
  const last=Math.max(1,...animation.tracks.map(t=>t.keys.at(-1)?.frame??0),...[...view.effects,...view.texts].map(item=>item.clip?.endFrame??0));
  const grouped = useMemo(()=>{
    const m=new Map<string,typeof frameTracks>();
    for(const t of frameTracks){ const arr=m.get(t.target)??[]; arr.push(t); m.set(t.target,arr); }
    return [...m.entries()];
  },[frameTracks]);
  const labelOf=(id:string)=>list.find(o=>o.id===id)?.label ?? id;

  /* 拖动时间轴顶部改高度：舞台至少保留 220px 的安全距离 */
  function beginResize(ev:React.PointerEvent) {
    const root=timelineRef.current?.closest('.simulator') as HTMLElement|null;
    const el=timelineRef.current;
    if(!root||!el) return;
    const startH=el.getBoundingClientRect().height;
    const maxH=Math.max(190,root.clientHeight-44-220);
    dragRef.current={startY:ev.clientY,startH,root,maxH};
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  }
  function moveResize(ev:React.PointerEvent) {
    const d=dragRef.current; if(!d) return;
    const h=Math.max(190,Math.min(d.maxH,d.startH+(d.startY-ev.clientY)));
    d.root.style.setProperty('--sim-timeline-height',Math.round(h)+'px');
  }
  function endResize(ev:React.PointerEvent) {
    dragRef.current=null;
    try{ (ev.currentTarget as HTMLElement).releasePointerCapture?.(ev.pointerId); }catch{ /* noop */ }
  }

  const select=(id:string)=>{ e.select(id); setInspect(false); setAddProp(''); setMoveTo(''); };
  const record=()=>{
    e.key(selected,Object.keys(fields[targetKind(selected)]).filter(p=>p!=='cardFx'));
    setInspect(true);
  };
  const openFrame=(f:number)=>{ e.seek(f); setInspect(true); setAddProp(''); setMoveTo(''); };
  function moveFrame() {
    if(moveTo==='') return;
    const to=Math.round(Number(moveTo));
    if(!Number.isFinite(to)||to<0||to>animation.duration||to===frame) return;
    // 先把目标帧上已有的 key 去掉，避免同一帧出现重复关键帧，再整体移动本帧
    e.update(a=>({...a,tracks:a.tracks.map(t=>{
      const kept=t.keys.filter(k=>k.frame!==to);
      if(!kept.some(k=>k.frame===frame)) return t;
      return {...t,keys:kept.map(k=>k.frame===frame?{...k,frame:to}:k).sort((x,y)=>x.frame-y.frame)};
    })}));
    e.seek(to); setMoveTo('');
  }

  return <section className="sim-timeline" ref={timelineRef} inert={disabled} aria-label="动画时间轴">
    <div className="sim-resize-grip" title="上下拖动调整时间轴高度（保留舞台安全距离）"
      onPointerDown={beginResize} onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={endResize}>
      <span/>
    </div>
    <div className="sim-transport">
      <strong>时间轴</strong>
      <button title="回到开头" onClick={()=>e.seek(0)}>⏮</button>
      <button title="上一帧" onClick={()=>e.seek(frame-1)}>‹</button>
      <button onClick={()=>e.play(!e.playing)}>{e.playing?'暂停':'播放'}</button>
      <button title="下一帧" onClick={()=>e.seek(frame+1)}>›</button>
      <label>播放倍速 <select value={view.speed} onChange={ev=>e.setSpeed(Number(ev.target.value))}>
        <SpeedOptions value={view.speed}/>
      </select></label>
      <output>{(frame/FPS).toFixed(2)} 秒 · {frame} 帧</output>
      <span className="sim-time-field">时长 <NumericSlider label="动画时长（秒）" min={last/FPS}
        rangeMax={Math.max(60, last/FPS + 10)} step={1/FPS} commitOnBlur
        value={Number((animation.duration/FPS).toFixed(4))}
        onChange={seconds=>{
          const n=Math.max(last,Math.round(seconds*FPS));
          if(frame>n)e.seek(n);
          e.update(a=>({...a,duration:n}));
        }}/> 秒</span>
      <label><input type="checkbox" checked={e.loop} onChange={ev=>e.setLoop(ev.target.checked)}/>循环</label>
      <label><input type="checkbox" checked={e.auto} onChange={ev=>e.setAuto(ev.target.checked)}/>自动打点</label>
      <select aria-label="画幅" value={animation.aspect} onChange={ev=>e.update(a=>({...a,aspect:parseAspect(ev.target.value)}))}>
        {ASPECTS.map(a=><option key={a} value={a}>{ASPECT_META[a].label}</option>)}
      </select>
      <button className="btn primary small" onClick={onRecord}>录制动画</button>
    </div>
    <div className="sim-timeline-body">
      <div className="sim-track-list">{list.filter(o=>!o.id.startsWith('effect:')).map(o=><button key={o.id} ref={selected===o.id?objectRow:undefined}
        className={selected===o.id?'active':''} title={animation.tracks.some(t=>t.target===o.id)?'该对象已有关键帧':''}
        onClick={()=>select(o.id)}>
        {animation.tracks.some(t=>t.target===o.id)?'◆ ':''}{o.label}</button>)}</div>
      <div className="sim-track-detail">
        <ClipTracks kind="effect" editor={e} selected={selected} onSelect={select} />
        <ClipTracks kind="text" editor={e} selected={selected} onSelect={select} />
        <div className="sim-ruler">
          <div><button onClick={record} title="在当前帧为选中对象的全部属性打点">
            ◆ 记录{labelOf(selected)}姿态</button></div>
          <div className="sim-time-scale">
            <div aria-hidden="true">{[0,.25,.5,.75,1].map(fraction=>
              <span key={fraction}>{Number((fraction*animation.duration/FPS).toFixed(2))}s</span>)}</div>
            <div className="sim-key-marks">
              {keyFrames.map(f=><button key={f} className={f===frame?'active':''}
                style={{left:(animation.duration?f/animation.duration*100:0)+'%'}}
                title={`第 ${f} 帧 · ${countAt(f)} 个属性 · 点击查看/编辑`}
                onClick={()=>openFrame(f)}>◆{countAt(f)>1?<sup>{countAt(f)}</sup>:null}</button>)}
            </div>
            <input type="range" aria-label="播放头" min={0} max={animation.duration} step={1} value={frame} onChange={ev=>e.seek(+ev.target.value)}/>
          </div>
        </div>
        {!inspect ? <div className="sim-frame-hint">点击上方 ◆ 关键帧查看并编辑该帧属性；对象的属性在打点之后才会显示。</div> :
          <div className="sim-frame-inspector">
            <div className="sim-frame-inspector-head">
              <strong>第 {frame} 帧 · {(frame/FPS).toFixed(2)}s</strong>
              <span>{frameTracks.length} 个属性</span>
              <button onClick={()=>setInspect(false)}>收起</button>
            </div>
            {!frameTracks.length ? <div className="sim-empty">
              这一帧还没有关键帧。选中左侧对象后点「◆ 记录姿态」，或在下方添加属性。
            </div> : grouped.map(([target,tracks])=>(
              <div className="sim-inspect-group" key={target}>
                <div className="sim-inspect-group-title">{labelOf(target)}</div>
                {tracks.map(t=>{
                  const k=t.keys.find(key=>key.frame===frame)!;
                  const f=fields[targetKind(target)][t.property];
                  const commit=(v:ValueT)=>e.key(target,[t.property],{[t.property]:v});
                  return <div className="sim-inspect-row" key={t.property}>
                    <label title={f.label}>{f.label}</label>
                    <PropertyInput target={target} property={t.property} value={k.value} cards={view.cards} commit={commit} />
                    <select aria-label="过渡方式" value={k.curve} onChange={ev=>e.update(a=>changeKey(a,t,frame,{curve:ev.target.value as Curve}))}>
                      <option value="linear">线性</option><option value="smooth">平滑</option><option value="hold">保持</option>
                    </select>
                    <button title="删除关键帧" onClick={()=>e.update(a=>changeKey(a,t,frame,null))}>×</button>
                  </div>;
                })}
              </div>
            ))}
            <div className="sim-inspect-add">
              <span>为本帧添加属性</span>
              <select aria-label="对象" value={addTarget} onChange={ev=>{setAddTarget(ev.target.value);setAddProp('');}}>
                {list.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <select aria-label="属性" value={addProp} onChange={ev=>setAddProp(ev.target.value)}>
                <option value="">选择属性</option>
                {Object.entries(fields[targetKind(addTarget)])
                  .filter(([p])=>p!=='cardFx'&&!frameTracks.some(t=>t.target===addTarget&&t.property===p))
                  .map(([p,f])=><option key={p} value={p}>{f.label}</option>)}
              </select>
              <button disabled={!addProp} onClick={()=>{ if(addProp){ e.key(addTarget,[addProp]); setAddProp(''); } }}>添加</button>
            </div>
          </div>}
      </div>
    </div>
    <div className="sim-key-tools">
      {frameTracks.length ? <>
        <span>本帧 {frameTracks.length} 个属性关键帧 · 点击 ◆ 查看，改动写回该帧</span>
        <span className="sim-time-field">整体移到 <NumericSlider label="关键帧位置" min={0} max={animation.duration}
          step={1} value={moveTo === '' ? null : Number(moveTo)} placeholder={frame}
          onChange={n=>setMoveTo(String(Math.round(n)))} onEnter={moveFrame}/> 帧</span>
        <button onClick={moveFrame} disabled={moveTo===''}>移动</button>
      </> : <span>点「◆ 记录姿态」在当前帧打点；属性面板只展示已打点的帧</span>}
    </div>
  </section>;
}
