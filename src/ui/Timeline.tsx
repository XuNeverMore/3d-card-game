import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudio } from '../store';
import { seek, pause, toggle, transport } from '../player';
import { BEAT_META, type Beat } from '../core/schema';
import { fmt } from '../three/StageView';
import { beatLabel } from './beatLabel';

const BASE_PX_PER_SEC = 46;

export function Timeline() {
  const timeline = useStudio((s) => s.timeline);
  const project = useStudio((s) => s.project);
  const selectedBeatId = useStudio((s) => s.selectedBeatId);
  const selectBeat = useStudio((s) => s.selectBeat);
  const playing = useStudio((s) => s.playing);
  const speed = useStudio((s) => s.speed);
  const setSpeed = useStudio((s) => s.setSpeed);
  const addBeat = useStudio((s) => s.addBeat);
  const [time, setTimeLocal] = useState(transport.time);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [lanes, setLanes] = useState(false);
  // 时间刻度缩放：1 = 默认；可选 0.5 / 1.5 / 2，或「一屏显示全部」自适应容器宽度
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(false);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setTimeLocal(transport.time);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const duration = timeline?.duration ?? 0;
  const containerW = scrollRef.current?.clientWidth ?? 900;
  // 「一屏显示全部」时，把全部幕的宽度压进当前可视区；否则按选定的缩放倍数展开
  const fitPxPerSec = duration > 0 ? Math.max(12, (containerW - 160) / duration) : BASE_PX_PER_SEC;
  const pxPerSec = fitWidth ? fitPxPerSec : BASE_PX_PER_SEC * zoom;
  const width = Math.max(600, duration * pxPerSec + 160);
  const ticks = useMemo(() => {
    const total = timeline?.duration ?? 0;
    const step = total > 120 ? 15 : total > 60 ? 10 : total > 30 ? 5 : 2;
    const out: number[] = [];
    for (let t = 0; t <= total + 0.001; t += step) out.push(t);
    return out;
  }, [timeline?.duration]);

  // 在刻度尺上按住拖动 = 连续擦洗（比"点击一次定位一次"顺手得多）
  const onRulerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const inner = scrollRef.current?.querySelector('.timeline-inner') as HTMLElement | null;
    if (!inner) return;
    pause();
    const at = (clientX: number) => seek((clientX - inner.getBoundingClientRect().left) / pxPerSec);
    at(e.clientX);
    const move = (ev: PointerEvent) => at(ev.clientX);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onDragHead = (e: React.PointerEvent) => {
    e.preventDefault();
    pause();
    const move = (ev: PointerEvent) => {
      const inner = scrollRef.current?.querySelector('.timeline-inner') as HTMLElement | null;
      if (!inner) return;
      const rect = inner.getBoundingClientRect();
      seek((ev.clientX - rect.left) / pxPerSec);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // 自动跟随播放
  useEffect(() => {
    if (!playing || !scrollRef.current) return;
    const cont = scrollRef.current;
    const x = time * pxPerSec;
    const view = cont.scrollLeft + cont.clientWidth;
    if (x > view - 100 || x < cont.scrollLeft + 40) {
      cont.scrollLeft = Math.max(0, x - cont.clientWidth * 0.35);
    }
  }, [time, playing]);

  if (!project || !timeline) return null;
  return (
    <div className="timeline">
      <div className="timeline-toolbar">
        <div className="transport">
          <button onClick={() => { pause(); seek(0); }} title="回到开头">⏮</button>
          <button onClick={() => seek(transport.time - 2)} title="后退 2 秒">‹‹</button>
          <button className="play" onClick={toggle} title="播放/暂停 (空格)">{playing ? '❚❚' : '▶'}</button>
          <button onClick={() => seek(transport.time + 2)} title="前进 2 秒">››</button>
        </div>
        <span className="time-readout">{fmt(time)} / {fmt(timeline.duration)}</span>
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: 76 }}>
          <option value={0.5}>0.5×</option>
          <option value={1}>1×</option>
          <option value={1.5}>1.5×</option>
          <option value={2}>2×</option>
        </select>
        <select
          value={fitWidth ? 'fit' : String(zoom)}
          onChange={(e) => {
            const v = e.target.value;
            if (v === 'fit') { setFitWidth(true); setZoom(1); }
            else { setFitWidth(false); setZoom(Number(v)); }
          }}
          style={{ width: 150 }}
          title="时间刻度缩放"
        >
          <option value="fit">一屏显示全部（自适应宽度）</option>
          <option value="0.5">0.5× 刻度</option>
          <option value="1">1× 刻度</option>
          <option value="1.5">1.5× 刻度</option>
          <option value="2">2× 刻度</option>
        </select>
        <button className={`btn small ${lanes ? 'active' : ''}`} onClick={() => setLanes((v) => !v)} title="按类型分轨显示">
          分轨
        </button>
        <button className="btn small" onClick={() => addBeat(undefined, { type: 'caption', text: '新的旁白' } as Partial<Beat>)}>＋ 旁白</button>
        <button className="btn small" onClick={() => addBeat(undefined, { type: 'effect', effect: 'rain' } as Partial<Beat>)}>＋ 特效</button>
        <div className="spacer" />
        <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>
          {project.script.beats.length} 幕 · 平均 {((timeline.duration / project.script.beats.length) || 0).toFixed(1)}s
        </span>
      </div>

      <div className="timeline-scroll" ref={scrollRef}>
        <div className="timeline-inner" style={{ width }}>
          <div
            className="timeline-ruler"
            style={{ width, cursor: 'ew-resize' }}
            onPointerDown={onRulerDown}
          >
            {ticks.map((t) => (
              <div key={t} className="tick" style={{ left: t * pxPerSec }}>{t}s</div>
            ))}
          </div>

          {!lanes ? (
            <div className="beat-row" style={{ height: 156, width }}>
              {timeline.beats.map((cb) => {
                const meta = BEAT_META[cb.beat.type];
                const w = Math.max(22, (cb.end - cb.start) * pxPerSec - 3);
                return (
                  <div
                    key={cb.beat.id}
                    className={`beat-block ${selectedBeatId === cb.beat.id ? 'sel' : ''}`}
                    style={{
                      left: cb.start * pxPerSec,
                      width: w,
                      height: 148,
                      top: 4,
                      background: `linear-gradient(160deg, ${meta.color}32, ${meta.color}14)`,
                      borderColor: `${meta.color}55`,
                    }}
                    onClick={() => selectBeat(cb.beat.id)}
                    title={`${beatLabel(cb.beat)} · ${(cb.end - cb.start).toFixed(1)}s`}
                  >
                    <div className="beat-block-type" style={{ color: meta.color }}>● {meta.label}</div>
                    <div className="beat-block-label" style={{ writingMode: w < 60 ? 'vertical-rl' : undefined, maxHeight: w < 60 ? 100 : undefined }}>
                      {shortLabel(cb.beat, project.deck.cards)}
                    </div>
                    <div className="beat-block-dur">{(cb.end - cb.start).toFixed(1)}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              {(['prologue', 'scene', 'card', 'caption', 'effect', 'layout', 'move', 'outro'] as const).map((type) => {
                const rows = timeline.beats.filter((b) => b.beat.type === type);
                if (!rows.length) return null;
                return (
                  <div key={type} style={{ display: 'flex', alignItems: 'center', height: 30 }}>
                    <div style={{ width: 54, fontSize: 10, color: BEAT_META[type].color, paddingLeft: 6, flex: '0 0 auto' }}>
                      {BEAT_META[type].label}
                    </div>
                    <div style={{ position: 'relative', flex: 1, height: 26, width: width - 54 }}>
                      {rows.map((cb) => {
                        const meta = BEAT_META[cb.beat.type];
                        return (
                          <div
                            key={cb.beat.id}
                            className={`beat-block ${selectedBeatId === cb.beat.id ? 'sel' : ''}`}
                            style={{
                              left: cb.start * pxPerSec, width: Math.max(14, (cb.end - cb.start) * pxPerSec - 2),
                              height: 22, top: 2,
                              background: `linear-gradient(160deg, ${meta.color}45, ${meta.color}18)`,
                              flexDirection: 'row', alignItems: 'center', padding: '0 5px',
                            }}
                            onClick={() => selectBeat(cb.beat.id)}
                            title={beatLabel(cb.beat)}
                          >
                            <span className="beat-block-label" style={{ fontSize: 10 }}>{shortLabel(cb.beat, project.deck.cards)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          <div className="playhead" style={{ left: time * pxPerSec }} />
          {/* 播放头把手：56px 命中区（4px 的线太难抓，触摸屏尤其） */}
          <div
            title="拖动调整播放位置"
            style={{
              position: 'absolute', top: -4, left: time * pxPerSec - 26, width: 52, height: 26,
              cursor: 'ew-resize', zIndex: 8, display: 'grid', placeItems: 'end center', touchAction: 'none',
            }}
            onPointerDown={onDragHead}
          >
            <span style={{
              width: 12, height: 12, borderRadius: 3, background: 'var(--gold)',
              transform: 'rotate(45deg)', boxShadow: '0 0 0 3px rgba(10,8,6,.7)',
            }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function shortLabel(b: Beat, cards: { id: string; name: string }[]): string {
  switch (b.type) {
    case 'card': return cards.find((c) => c.id === b.cardId)?.name ?? b.cardId;
    case 'caption': return b.text.slice(0, 16);
    case 'scene': return `${b.weather ?? '—'} / ${b.terrain ?? '—'}`;
    case 'effect': return b.effect;
    case 'layout': return b.preset;
    case 'move': return cards.find((c) => c.id === b.cardId)?.name ?? b.cardId;
    case 'prologue': return b.title;
    case 'outro': return b.title;
    default: return '';
  }
}

