import { useEffect, useRef, useState } from 'react';
import { downloadBlob } from '../ui/download';
import { elapsedFrames, FPS, type Animation } from './animation';
import { videoSize } from './aspect';
import type { SimText } from './types';
import { textBoxAnchor } from '../lib/text-template/anchor';

export { videoSize };

/** 录制导出：按画面短边百分比绘制文字，与编辑器/预览使用同一套属性 */
export function drawTexts(ctx:CanvasRenderingContext2D,texts:SimText[]) {
  const {width,height}=ctx.canvas;
  const unit=Math.min(width,height)/100;
  for(const t of texts) {
    const alpha=t.opacity ?? 1;
    if(!t.visible || alpha<=0) continue;
    ctx.save();
    ctx.globalAlpha=alpha;
    const fontPx=unit*t.size;
    ctx.font=`${t.fontVariant==='italic'?'italic ':''}${t.weight} ${fontPx.toFixed(1)}px "${t.fontFamily}", sans-serif`;
    ctx.textBaseline='middle';
    const lines=t.text.split('\n');
    const lineHeight=fontPx*1.25;
    const vertical=t.direction==='vertical';
    const spacing=unit*t.letterSpacing;
    let blockW=0, blockH=0;
    if(vertical){
      const cols=lines.map(line=>Array.from(line));
      blockW=cols.length*lineHeight;
      for(const chars of cols) blockH=Math.max(blockH,chars.length ? (chars.length-1)*(fontPx+spacing)+fontPx : fontPx);
    }else{
      for(const line of lines) blockW=Math.max(blockW,ctx.measureText(line).width+spacing*Math.max(0,line.length-1));
      blockH=lineHeight*lines.length;
    }
    const direction: 'horizontal' | 'vertical' = t.direction === 'vertical' ? 'vertical' : 'horizontal';
    const align: 'left' | 'center' | 'right' = t.align === 'left' || t.align === 'right' ? t.align : 'center';
    const anchor=textBoxAnchor(align,direction);
    const cx=t.x/100*width, cy=t.y/100*height;
    ctx.translate(cx,cy);
    if(t.textBg){
      const padX=unit*t.textBgPadding, padY=padX*0.6;
      ctx.fillStyle=t.textBgColor;
      ctx.beginPath();
      ctx.roundRect(-anchor.x*blockW-padX,-anchor.y*blockH-padY,blockW+padX*2,blockH+padY*2,unit*t.textBgRadius);
      ctx.fill();
    }
    if(t.shadow){
      const c=t.shadowColor.replace('#','');
      const hex=c.length===8?c:c.length===3?c.split('').map(x=>x+x).join(''):c+'ff';
      ctx.shadowColor=`rgba(${parseInt(hex.slice(0,2),16)||0},${parseInt(hex.slice(2,4),16)||0},${parseInt(hex.slice(4,6),16)||0},${(t.shadowOpacity/100*(parseInt(hex.slice(6,8),16)||255)/255).toFixed(2)})`;
      ctx.shadowOffsetX=unit*t.shadowX; ctx.shadowOffsetY=unit*t.shadowY; ctx.shadowBlur=unit*t.shadowBlur;
    }
    ctx.fillStyle=t.color;
    if(t.stroke){ctx.strokeStyle=t.strokeColor;ctx.lineWidth=Math.max(.1,unit*t.strokeWidth);ctx.lineJoin='round';}
    const paint=(glyph:string,x:number,y:number)=>{
      if(t.stroke){const saved=ctx.shadowColor;ctx.shadowColor='transparent';ctx.strokeText(glyph,x,y);ctx.shadowColor=saved;}
      ctx.fillText(glyph,x,y);
    };
    if(vertical){
      ctx.textAlign='center';
      lines.map(line=>Array.from(line)).forEach((chars,col)=>{
        const colH=(chars.length-1)*(fontPx+spacing)+fontPx;
        const startY=-anchor.y*colH;
        const x=(0.5-anchor.x)*blockW-(col+0.5)*lineHeight;
        chars.forEach((ch,i)=>paint(ch,x,startY+fontPx/2+i*(fontPx+spacing)));
      });
    }else{
      ctx.textAlign=align;
      lines.forEach((line,i)=>{
        const y=-blockH/2+lineHeight*(i+0.5);
        if(spacing && 'letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & {letterSpacing:string}).letterSpacing=`${spacing.toFixed(2)}px`;
        paint(line,0,y);
      });
    }
    ctx.restore();
  }
}

type Session = {
  recorder:MediaRecorder; stream:MediaStream; context:CanvasRenderingContext2D; duration:number;
  start:number|null; startupTimeout:number; complete:boolean; frame:number; name:string; speed:number;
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
  function start(a:Animation,name:string,speed:number) {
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
      const current:Session={recorder,stream,context,duration:a.duration,start:null,startupTimeout:0,frame:0,complete:false,name,speed};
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
      const elapsed = now - current.start;
      const endMs = current.duration * 1000 / (FPS * current.speed);
      if (at === current.duration && elapsed >= endMs + 1000 / FPS) { finish(true); return; }
      const next = Math.min(current.duration, elapsedFrames(elapsed, current.speed));
      if(next!==at){current.frame=next;setFrame(next);}
    } catch(err){finish(false);setError(err instanceof Error?err.message:'画布录制失败');}
  }
  return {frame,error,setError,start,rendered,cancel:()=>finish(false)};
}
