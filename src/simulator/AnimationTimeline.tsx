import { Fragment, useEffect, useRef, useState } from 'react';
import { changeKey, fields, FPS, objects, targetKind, targetValue, type Curve, type Track } from './animation';
import type { AnimationEditor } from './useAnimationEditor';

export function AnimationTimeline({editor:e,onRecord,disabled}:{editor:AnimationEditor;onRecord:()=>void;disabled:boolean}) {
  const {animation,frame,view}=e;
  const list=objects(view);
  const activeId = view.selectedCardId ? 'card:'+view.selectedCardId : e.selection;
  const selected = list.some(o => o.id === activeId) ? activeId : 'camera';
  const [open,setOpen]=useState(true);
  const [chosen,setChosen]=useState<{target:string;property:string;frame:number}|null>(null);
  const objectRow=useRef<HTMLButtonElement>(null);
  useEffect(()=>{objectRow.current?.scrollIntoView?.({block:'nearest'});},[selected]);
  const track=animation.tracks.find(t=>t.target===chosen?.target && t.property===chosen.property);
  const point=track?.keys.find(k=>k.frame===chosen?.frame);
  const last=Math.max(1,...animation.tracks.map(t=>t.keys.at(-1)?.frame??0));
  const group=targetKind(selected);
  const select=(id:string)=>{e.select(id);setOpen(true);setChosen(null);};
  function move(t:Track,from:number,to:number) {
    const at=Math.max(0,Math.min(animation.duration,Math.round(to)));
    e.update(a=>changeKey(a,t,from,{frame:at}));
    e.seek(at); setChosen({target:t.target,property:t.property,frame:at});
  }
  function lane(target:string, property:string) {
    const t=animation.tracks.find(row=>row.target===target && row.property===property);
    return <div className="sim-key-lane" onPointerDown={ev=>{
      if(ev.target!==ev.currentTarget) return;
      const rect=ev.currentTarget.getBoundingClientRect();
      e.seek((ev.clientX-rect.left)*animation.duration/rect.width);setChosen(null);
    }}>
      <i style={{left:frame/animation.duration*100+'%'}}/>
      {t?.keys.map(k=><button key={k.frame} className={point===k?'active':''}
        style={{left:k.frame/animation.duration*100+'%'}} aria-label={fields[group][property].label+' 第 '+k.frame+' 帧'}
        title={'第 '+k.frame+' 帧 · 拖动以移动'} onPointerDown={ev=>ev.currentTarget.setPointerCapture(ev.pointerId)}
        onPointerUp={ev=>{
          const rect=ev.currentTarget.parentElement!.getBoundingClientRect();
          const at=Math.round((ev.clientX-rect.left)*animation.duration/rect.width);
          const origin=rect.left+k.frame/animation.duration*rect.width;
          if(Math.abs(ev.clientX-origin)>7) move(t,k.frame,at);
          else {e.seek(k.frame);setChosen({target,property,frame:k.frame});}
        }} onClick={ev=>{if(ev.detail===0){e.seek(k.frame);setChosen({target,property,frame:k.frame});}}}>◆</button>)}
    </div>;
  }
  return <section className="sim-timeline" inert={disabled} aria-label="动画时间轴">
    <div className="sim-transport">
      <strong>时间轴</strong>
      <button title="回到开头" onClick={()=>e.seek(0)}>⏮</button>
      <button title="上一帧" onClick={()=>e.seek(frame-1)}>‹</button>
      <button onClick={()=>e.play(!e.playing)}>{e.playing?'暂停':'播放'}</button>
      <button title="下一帧" onClick={()=>e.seek(frame+1)}>›</button>
      <output>{(frame/FPS).toFixed(2)} 秒 · {frame} 帧</output>
      <label>时长 <input type="number" aria-label="动画时长（秒）" key={animation.duration} min={last/FPS} step={1/FPS}
        defaultValue={Number((animation.duration/FPS).toFixed(4))}
        onKeyDown={ev=>{if(ev.key==='Enter')ev.currentTarget.blur();}}
        onBlur={ev=>{
          const n=Math.max(last,Math.round(Number(ev.target.value)*FPS)||1);
          if(frame>n)e.seek(n);
          e.update(a=>({...a,duration:n}));ev.currentTarget.value=String(n/FPS);
        }}/> 秒</label>
      <label><input type="checkbox" checked={e.loop} onChange={ev=>e.setLoop(ev.target.checked)}/>循环</label>
      <label><input type="checkbox" checked={e.auto} onChange={ev=>e.setAuto(ev.target.checked)}/>自动打点</label>
      <select aria-label="画幅" value={animation.aspect} onChange={ev=>{const aspect=ev.target.value==='9:16'?'9:16':'16:9'; e.update(a=>({...a,aspect}));}}>
        <option value="16:9">横屏 16:9</option><option value="9:16">竖屏 9:16</option>
      </select>
      <button className="btn primary small" onClick={onRecord}>录制动画</button>
    </div>
    <div className="sim-timeline-body">
      <div className="sim-track-list">{list.map(o=><button key={o.id} ref={selected===o.id?objectRow:undefined}
        className={selected===o.id?'active':''} onClick={()=>selected===o.id?setOpen(!open):select(o.id)}>
        {selected===o.id && open?'▾':'▸'} {o.label}</button>)}</div>
      <div className="sim-track-detail">
        <div className="sim-track-row sim-ruler">
          <div>{open && (group==='camera'||group==='card') && <button onClick={()=>e.key(selected,Object.keys(fields[group]).filter(p=>p!=='cardFx'))}>
            ◆ {group==='camera'?'记录当前机位':'记录当前姿态'}</button>}</div>
          <div className="sim-time-scale"><div aria-hidden="true">{[0,.25,.5,.75,1].map(fraction=>
            <span key={fraction}>{Number((fraction*animation.duration/FPS).toFixed(2))}s</span>)}</div>
          <input type="range" aria-label="播放头" min={0} max={animation.duration} step={1} value={frame} onChange={ev=>e.seek(+ev.target.value)}/></div>
        </div>
        {open && list.some(o=>o.id===selected) && Object.entries(fields[group]).map(([p,f])=>{
          const value=targetValue(view,selected,p);
          const set=(v:typeof value)=>e.edit(selected,{[p]:v??undefined});
          const opts=p==='target'?{'':'舞台中心',...Object.fromEntries(view.cards.map(c=>[c.id,c.card.name]))}:f.options;
          const rotation=group==='card' && ['rx','ry','rz'].includes(p);
          const keyed=animation.tracks.some(t=>t.target===selected && t.property===p && t.keys.some(k=>k.frame===frame));
          return <div key={p} className="sim-track-row">
            <div className="sim-prop">
              <label title={f.label}>{f.label}</label>
              {f.kind==='choice'?<select aria-label={f.label} value={String(value??'')} onChange={ev=>set(ev.target.value||null)}>
                {Object.entries(opts??{}).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>:
              f.kind==='boolean'?<input aria-label={f.label} type="checkbox" checked={Boolean(value)} onChange={ev=>set(ev.target.checked)}/>:
              <input aria-label={f.label} type={f.kind==='number'?'number':f.kind==='color'?'color':'text'} min={f.min} max={f.max} step="any"
                value={typeof value==='number'?Number((rotation?value*180/Math.PI:value).toFixed(5)):String(value??(f.kind==='color'?'#ffffff':''))}
                onChange={ev=>{
                  if(f.kind!=='number'){set(ev.target.value);return;}
                  const n=ev.target.valueAsNumber;
                  if(Number.isFinite(n))set(rotation?n*Math.PI/180:Math.max(f.min??-Infinity,Math.min(f.max??Infinity,n)));
                }}/>}
              <button className={keyed?'active':''} title={'记录'+f.label} onClick={()=>{
                e.key(selected,[p]);setChosen({target:selected,property:p,frame});
              }}>{keyed?'◆':'◇'}</button>
            </div>{lane(selected,p)}
          </div>;
        })}
      </div>
    </div>
    <div className="sim-key-tools">
      {track && point && chosen ? <Fragment>
        <span>{fields[targetKind(track.target)][track.property].label}</span>
        <label>关键帧位置 <input aria-label="关键帧位置" type="number" min={0} max={animation.duration} value={point.frame}
          onChange={ev=>{if(ev.target.value!=='')move(track,point.frame,+ev.target.value);}}/></label>
        <select aria-label="过渡方式" value={point.curve} onChange={ev=>e.update(a=>changeKey(a,track,point.frame,{curve:ev.target.value as Curve}))}>
          <option value="linear">线性</option><option value="smooth">平滑</option><option value="hold">保持</option>
        </select>
        <button onClick={()=>{e.update(a=>changeKey(a,track,point.frame,null));setChosen(null);}}>删除关键帧</button>
      </Fragment>:<span>{Object.values(e.draft).some(d=>Object.keys(d).length)?'当前有试调值，点击 ◇ 写入当前帧':'点击 ◇ 记录属性，拖动 ◆ 调整时间'}</span>}
    </div>
  </section>;
}
