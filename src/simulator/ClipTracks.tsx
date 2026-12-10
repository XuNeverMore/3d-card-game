import { useRef, useState, type PointerEvent } from 'react';
import { EFFECT_META, EFFECTS, type EffectId } from '../core/schema';
import { FPS } from './animation';
import { adjustClip, type ClipEdit, type EffectClip } from './effectClips';
import type { AnimationEditor } from './useAnimationEditor';
import { NumericSlider } from '../components/NumericSlider';
import { hiddenFxIds, useFxTrash } from '../fx/fxTrash';

const seconds = (frames: number) => Number((frames / FPS).toFixed(3));

type Drag = {
  id: string; pointer: number; x: number; width: number; mode: ClipEdit; original: EffectClip;
};

export function ClipTracks({ editor, kind, selected, onSelect }: {
  kind: 'text' | 'effect';
  editor: AnimationEditor; selected: string; onSelect: (target: string) => void;
}) {
  const { frame, animation: { duration }, view } = editor;
  const isText = kind === 'text';
  const label = isText ? '文字' : '特效';
  const entries = isText
    ? view.texts.map(t => ({id:t.id, clip:t.clip, label:t.text || '文字', kind:'文字'}))
    : view.effects.map(e => ({id:e.id, clip:e.clip, ...EFFECT_META[e.effect]}));
  const setClip = isText ? editor.setTextClip : editor.setEffectClip;
  const removeClip = isText ? editor.removeTextClip : editor.removeEffectClip;
  // 已删除（假删）的特效不再出现在「添加特效片段」里
  useFxTrash();
  const hidden = hiddenFxIds();
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<{ id: string; clip: EffectClip } | null>(null);
  const full = { startFrame: 0, endFrame: duration };
  const current = entries.find(item => kind + ':' + item.id === selected);
  const range = preview && preview.id === current?.id ? preview.clip : current?.clip ?? full;

  function begin(event: PointerEvent<HTMLButtonElement>, id: string, clip: EffectClip) {
    if (event.button !== 0) return;
    editor.play(false);
    onSelect(kind + ':' + id);
    const el = event.currentTarget;
    const width = el.parentElement!.getBoundingClientRect().width;
    if (!width) return;
    const handle = (event.target as HTMLElement).dataset.handle;
    const mode = handle === 'start' || handle === 'end' ? handle : 'move';
    drag.current = { id, original: clip, mode, x: event.clientX, width, pointer: event.pointerId };
    el.setPointerCapture(event.pointerId);
  }
  function track(event: PointerEvent<HTMLButtonElement>, finish: boolean) {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointer) return;
    const delta = Math.round((event.clientX - d.x) * duration / d.width);
    const clip = adjustClip(d.original, d.mode, delta, duration);
    if (!finish) { setPreview({ id: d.id, clip }); return; }
    if (clip.startFrame !== d.original.startFrame || clip.endFrame !== d.original.endFrame)
      setClip(d.id, clip);
    cancel();
  }
  function cancel() { drag.current = null; setPreview(null); }

  return <section className="sim-effect-tracks" aria-label={label + '轨道'}>
    <div className="sim-clip-tools">
      <strong>{label}轨道</strong>
      {isText ? <button aria-label="添加文字片段" onClick={()=>editor.addTextClip()}>＋ 添加文字</button> : <select aria-label="添加特效片段" value="" onChange={event => {
        editor.addEffectClip({ effect: event.target.value as EffectId, strength: 0.7, visible: true });
      }}>
        <option value="" disabled>＋ 添加特效</option>
        {['天气', '战场', '环境'].map(kind => <optgroup key={kind} label={kind}>
          {EFFECTS.filter(id => EFFECT_META[id].kind === kind && !hidden.has(id)).map(id =>
            <option key={id} value={id}>{EFFECT_META[id].label}</option>)}
        </optgroup>)}
      </select>}
      {current && <>
        {(['start', 'end'] as const).map(mode => {
          const at = mode === 'start' ? range.startFrame : range.endFrame;
          return <span className="sim-time-field" key={current.id + mode}>{mode === 'start' ? '开始' : '结束'}
            <NumericSlider label={mode === 'start' ? '片段开始时间（秒）' : '片段结束时间（秒）'}
              commitOnBlur step={1 / FPS} min={seconds(mode === 'start' ? 0 : range.startFrame + 1)}
              max={seconds(mode === 'start' ? range.endFrame - 1 : duration)} value={seconds(at)}
              onChange={value => {
                const clip = adjustClip(range, mode, Math.round(value * FPS) - at, duration);
                if (clip.startFrame !== range.startFrame || clip.endFrame !== range.endFrame) {
                  editor.play(false);
                  setClip(current.id, clip);
                }
              }} />秒
          </span>;
        })}
        <button onClick={() => removeClip(current.id)}>删除片段</button>
      </>}
    </div>
    {!!entries.length && <div className="sim-clip-rows">
      {entries.map(item => {
        const clip = preview?.id === item.id ? preview.clip : item.clip ?? full;
        const title = item.label + ' · ' + seconds(clip.startFrame) + '–' + seconds(clip.endFrame) + ' 秒';
        return <div className="sim-clip-row" key={item.id}>
          <span title={title}>{item.label}</span>
          <div className="sim-clip-lane">
            <button className="sim-effect-clip" data-kind={item.kind} aria-pressed={selected === kind + ':' + item.id}
              aria-label={title} title={title + '，拖动移动片段，两端可裁剪'}
              style={{ left: clip.startFrame / duration * 100 + '%', width: (clip.endFrame - clip.startFrame) / duration * 100 + '%' }}
              onPointerDown={event => begin(event, item.id, clip)} onPointerMove={event => track(event, false)}
              onPointerUp={event => track(event, true)} onPointerCancel={cancel} onLostPointerCapture={cancel}
              onClick={() => onSelect(kind + ':' + item.id)}
              onKeyDown={event => {
                if (event.key === 'Delete') { removeClip(item.id); return; }
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                editor.play(false);
                onSelect(kind + ':' + item.id);
                setClip(item.id, adjustClip(clip, 'move', event.key === 'ArrowLeft' ? -1 : 1, duration));
              }}>
              <i data-handle="start" /><span>{item.label}</span><i data-handle="end" />
            </button>
            <i className="sim-clip-playhead" style={{ left: frame / duration * 100 + '%' }} />
          </div>
        </div>;
      })}
    </div>}
  </section>;
}
