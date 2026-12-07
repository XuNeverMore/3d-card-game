/** 播放时钟：与 React 渲染解耦，保证 3D 动画 60fps 平滑 */
import { useEffect } from 'react';
import { useStudio } from './store';

export const transport = {
  time: 0,
  playing: false,
  speed: 1,
  duration: 0,
  loop: false,
};

const listeners = new Set<(t: number) => void>();

export function onTick(fn: (t: number) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

let raf = 0;
let last = performance.now();
let uiLast = 0;

function loop(now: number) {
  const dt = Math.min(0.12, (now - last) / 1000);
  last = now;
  const state = useStudio.getState();
  transport.speed = state.speed;
  if (state.timeline) transport.duration = state.timeline.duration;

  if (state.playing) {
    transport.time += dt * transport.speed;
    if (transport.time >= transport.duration) {
      if (transport.loop) transport.time = 0;
      else {
        transport.time = transport.duration;
        useStudio.setState({ playing: false, time: transport.duration });
      }
    }
    // UI 每 100ms 同步一次，避免高频 re-render
    if (now - uiLast > 100) {
      uiLast = now;
      useStudio.setState({ time: transport.time });
    }
  } else {
    transport.time = state.time;
  }
  for (const fn of listeners) fn(transport.time);
  raf = requestAnimationFrame(loop);
}

export function Player() {
  // 进度条拖动 / 点击 beat 后同步时钟
  useEffect(() => {
    const unsub = useStudio.subscribe((s, prev) => {
      if (s.time !== prev.time && !s.playing) transport.time = s.time;
      if (s.timeline && s.timeline.duration !== transport.duration) transport.duration = s.timeline.duration;
      if (s.playing !== transport.playing) {
        transport.playing = s.playing;
        if (s.playing) last = performance.now();
      }
    });
    raf = requestAnimationFrame(loop);
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}

export function seek(t: number) {
  const dur = useStudio.getState().timeline?.duration ?? 0;
  const clamped = Math.max(0, Math.min(dur, t));
  transport.time = clamped;
  useStudio.setState({ time: clamped });
}

export function play() {
  const s = useStudio.getState();
  if (!s.timeline) return;
  if (transport.time >= s.timeline.duration - 0.02) transport.time = 0;
  useStudio.setState({ playing: true, time: transport.time });
}

export function pause() {
  useStudio.setState({ playing: false, time: transport.time });
}

export function toggle() {
  if (useStudio.getState().playing) pause();
  else play();
}
