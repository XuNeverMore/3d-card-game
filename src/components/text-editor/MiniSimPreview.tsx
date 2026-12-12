'use client';

/**
 * 文字编辑器的模拟器内预览：复用舞台模拟器的 3D 渲染层，
 * 文字层由编辑器配置驱动，字号按画面短边百分比计算。
 * 不接模拟器控制面板，也不修改模拟器存档。
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Canvas } from '@react-three/fiber';
import { SceneSimulator } from '../../simulator/SceneSimulator';
import { DEFAULT_SIM_STATE, type SimulatorState } from '../../simulator/types';
import { aspectRatio, type Aspect } from '../../simulator/aspect';
import type { TextTemplateConfig } from '@/lib/text-template/types';
import { textStyle } from '@/lib/text-template/textStyle';
import { visualAt } from '@/lib/text-template/animation';
import { transformOf } from '@/lib/animation/core';

export type PreviewBgMode = 'dark' | 'light' | 'transparent' | 'custom';

export const BG_PRESETS = [
  { name: '墨黑', value: '#0b0d13' },
  { name: '米白', value: '#f5f6fa' },
  { name: '朱红', value: '#7c2b24' },
  { name: '胭脂', value: '#8b3248' },
  { name: '墨绿', value: '#234539' },
  { name: '靛蓝', value: '#243a62' },
  { name: '天青', value: '#37677a' },
  { name: '米黄', value: '#ded1a8' },
] as const;

export function bgValue(mode: PreviewBgMode, color: string): string {
  if (mode === 'dark') return '#0b0d13';
  if (mode === 'light') return '#f5f6fa';
  if (mode === 'custom') return color;
  return 'transparent';
}

interface Props {
  config: TextTemplateConfig;
  time: number;
  aspect: Aspect;
  bg: PreviewBgMode;
  bgColor: string;
  onMove: (x: number, y: number) => void;
}

export function MiniSimPreview({ config, time, aspect, bg, bgColor, onMove }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sceneState = useMemo<SimulatorState>(() => ({
    ...DEFAULT_SIM_STATE,
    env: { ...DEFAULT_SIM_STATE.env, terrain: 'plain', weather: 'clear', timeOfDay: 'day' },
    camera: { ...DEFAULT_SIM_STATE.camera, orbit: false },
    cards: [], effects: [], texts: [], playing: false,
  }), []);

  const shortEdge = Math.min(size.w, size.h);
  const visual = visualAt(config.anim, config.hold, time);
  const style = textStyle(config, shortEdge, visual);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: config.x, oy: config.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!d || !rect || !rect.width || !rect.height) return;
    onMove(
      Math.min(100, Math.max(0, d.ox + ((e.clientX - d.sx) / rect.width) * 100)),
      Math.min(100, Math.max(0, d.oy + ((e.clientY - d.sy) / rect.height) * 100)),
    );
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <div className="te-preview-wrap">
      <div
        ref={stageRef}
        data-testid="text-stage"
        className="te-preview-stage"
        style={{
          aspectRatio: aspect.replace(':', ' / '),
          maxWidth: aspectRatio(aspect) < 1 ? 'min(100%, 300px)' : 'min(100%, 640px)',
          maxHeight: 'min(58vh, 540px)',
        }}
      >
        <div className="te-preview-scene">
          <Canvas dpr={[1, 1.75]} gl={{ antialias: true, preserveDrawingBuffer: true }}>
            <SceneSimulator state={sceneState} />
          </Canvas>
        </div>
        {/* 背景色作为舞台之上的预览遮罩，深色/浅色/自定义均不写入模板 */}
        {bg !== 'transparent' && <div className="te-preview-bg" style={{ background: bgValue(bg, bgColor) }} />}
        <div className="te-safe-area" />
        <div
          data-testid="text-layer"
          className="te-preview-text"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{
            ...style,
            outline: dragging ? '1px dashed var(--gold-bright)' : '1px dashed transparent',
            outlineOffset: 6,
          }}
        >{config.text}</div>
        <span className="te-preview-label">模拟器预览 · {aspect}</span>
      </div>
      <p className="hint" style={{ textAlign: 'center', marginTop: 8 }}>
        画布 {Math.round(size.w)}×{Math.round(size.h)} · 短边 {shortEdge.toFixed(0)}px · 字号 短边 {config.size}% = {((shortEdge / 100) * config.size).toFixed(1)}px
      </p>
    </div>
  );
}

/** 供 CSS 导出使用的相对变换（与编辑器文字层一致） */
export function visualTransform(visual: Parameters<typeof transformOf>[0]) {
  return transformOf(visual);
}
