import { useEffect, useRef, useState } from 'react';
import { downloadBlob } from '../ui/download';
import { FPS, type Animation } from './animation';
import type { SimText } from './types';

export function videoSize(aspect:Animation['aspect']) {
  return aspect==='9:16' ? [1080,1920] as const : [1920,1080] as const;
}

export function drawTexts(ctx:CanvasRenderingContext2D,texts:SimText[]) {
  const {width,height}=ctx.canvas;
  for(const t of texts) {
    if(!t.visible || t.opacity<=0) continue;
    ctx.save();
    ctx.globalAlpha=t.opacity;
    ctx.font=t.fontWeight+' '+t.fontSize*height/1080+'px '+t.fontFamily;
    ctx.fillStyle=t.color; ctx.textAlign=t.align; ctx.textBaseline='middle';
    ctx.shadowColor='rgba(0,0,0,.6)';ctx.shadowBlur=4*height/1080;ctx.shadowOffsetY=height/1080;
    ctx.fillText(t.text,t.x*width,t.y*height);
    ctx.restore();
  }
}

type Session = {
  recorder:MediaRecorder; stream:MediaStream; context:CanvasRenderingContext2D; duration:number;
  start:number|null; startupTimeout:number; complete:boolean; frame:number; name:string;
};
export function useAnimationRecording() {
  const [frame,setFrame]=useState<number|null>(null);
  const [error,setError]=useState('');
  const session=useRef<Session|null>(null);
  const mounted=useRef(true);
  function finish(save:boolean) {
    const current=session.current;
    if(!current)return;
    clearTimeout(current.startupTimeout);
    current.complete=save;
    session.current=null;
    if(current.recorder.state!=='inactive')current.recorder.stop();
    current.stream.getTracks().forEach(track=>track.stop());
    if(mounted.current)setFrame(null);
  }
  useEffect(()=>{
    mounted.current=true;
    const hidden=()=>{if(document.hidden && session.current){finish(false);setError('录制已取消，录制期间请保持标签页可见。');}};
    document.addEventListener('visibilitychange',hidden);
    return ()=>{mounted.current=false;document.removeEventListener('visibilitychange',hidden);finish(false);};
  },[]);
  function start(a:Animation,name:string) {
    if(session.current)return false;
    let stream:MediaStream|undefined;
    try {
      if(typeof MediaRecorder==='undefined')throw Error('当前浏览器不支持视频录制');
      const canvas=document.createElement('canvas');
      [canvas.width,canvas.height]=videoSize(a.aspect);
      const context=canvas.getContext('2d');
      if(!context || !canvas.captureStream)throw Error('当前浏览器无法录制画布');
      stream=canvas.captureStream(FPS);
      const mimeType=['video/mp4;codecs=avc1.42E028','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
      const recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:14_000_000});
      const current:Session={recorder,stream,context,duration:a.duration,start:null,startupTimeout:0,frame:0,complete:false,name};
      const chunks:Blob[]=[];
      recorder.ondataavailable=ev=>{if(ev.data.size)chunks.push(ev.data);};
      recorder.onstop=()=>{
        if(current.complete && chunks.length) {
          const blob=new Blob(chunks,{type:recorder.mimeType});
          downloadBlob(blob,current.name+'.'+(blob.type.includes('mp4')?'mp4':'webm'));
        } else if(current.complete && mounted.current)setError('浏览器没有返回视频数据，请重新录制。');
        if(session.current===current){finish(false);if(mounted.current)setError('视频录制已中断');}
      };
      recorder.onerror=()=>{if(session.current===current){finish(false);setError('浏览器视频编码失败');}};
      current.startupTimeout = window.setTimeout(() => {
        if (session.current === current && current.start === null) {
          finish(false);
          setError('3D 舞台尚未完成渲染，请在预览可见后重试。');
        }
      }, 15000);
      session.current=current;setError('');setFrame(0);return true;
    } catch(err) {
      stream?.getTracks().forEach(t=>t.stop());
      setError(err instanceof Error?err.message:'无法开始录制');return false;
    }
  }
  function rendered(source:HTMLCanvasElement,at:number,texts:SimText[]) {
    const current=session.current;
    if(!current || current.frame!==at)return;
    try {
      const ctx=current.context;
      ctx.drawImage(source,0,0,ctx.canvas.width,ctx.canvas.height);
      drawTexts(ctx,texts);
      const now=performance.now();
      if (current.start === null) {
        clearTimeout(current.startupTimeout);
        current.recorder.start(250);
        current.start = now;
        return;
      }
      const elapsed=Math.floor((now-current.start)*FPS/1000);
      if(at===current.duration && elapsed>at){finish(true);return;}
      const next=Math.min(current.duration,elapsed);
      if(next!==at){current.frame=next;setFrame(next);}
    } catch(err){finish(false);setError(err instanceof Error?err.message:'画布录制失败');}
  }
  return {frame,error,setError,start,rendered,cancel:()=>finish(false)};
}
