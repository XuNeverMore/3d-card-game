import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useStudio } from '../store';
import { onTick, toggle, transport } from '../player';
import { SceneContents } from './Scene';
import { frameBus } from './bus';
import { type FrameState } from '../core/timeline';
import { ASPECT_META } from '../core/schema';
import { briefIntro } from '../core/cardText';
import { toast } from '../ui/toast';
import { InfoPanel } from './InfoPanel';
import { InfoHint } from './InfoHint';
import { focusBus } from './bus';
import { resolveCardArt, subscribeDeckStyles } from './cardTexture';

/**
 * 舞台视口：
 * - 每帧编译一次 FrameState，写入 frameBus 供 3D 子系统读取
 * - 在 DOM 层绘制字幕 / 标题卡 / 讲解面板，保证中文文字清晰锐利（不经过 3D 贴图）
 */
export function StageView() {
  const timeline = useStudio((s) => s.timeline);
  const project = useStudio((s) => s.project);
  const ui = useStudio((s) => s.ui);
  const recording = useStudio((s) => s.recording);
  const mode = useStudio((s) => s.mode);
  const [frame, setFrame] = useState<FrameState | null>(null);
  // ⓘ 面板开着时，时间轴那套讲解面板让位（否则两块简介会叠在一起）
  const [infoOpen, setInfoOpen] = useState(false);
  // 牌库索引到位后，讲解面板里的卡牌文字要换成牌库版本
  const [, setDeckTick] = useState(0);
  useEffect(() => subscribeDeckStyles(() => setDeckTick((t) => t + 1)), []);
  useEffect(() => {
    const sync = () => setInfoOpen(Boolean(focusBus.request));
    sync();
    return focusBus.subscribe(sync);
  }, []);
  const frameRef = useRef(0);
  const focusCard = useMemo(() => {
    if (!frame?.focus.cardId || !project) return null;
    return project.deck.cards.find((c) => c.id === frame.focus.cardId) ?? null;
  }, [frame?.focus.cardId, project]);

  // 每帧更新（节流到 ~30Hz 用于 DOM 字幕，足够顺滑且不浪费）
  useEffect(() => {
    if (!timeline) return;
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      if (now - frameRef.current > 32) {
        frameRef.current = now;
        const st = timeline.stateAt(transport.time);
        frameBus.state = st;
        frameBus.time = transport.time;
        setFrame(st);
      } else {
        frameBus.state = timeline.stateAt(transport.time);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timeline]);

  // 时间轴 seek 后立刻刷新一帧
  useEffect(() => onTick((t) => {
    if (!timeline) return;
    if (!useStudio.getState().playing) {
      frameBus.state = timeline.stateAt(t);
    }
  }), [timeline]);

  const showSubs = ui.captions;
  const isPresent = mode === 'present' || recording;
  // 画幅：舞台框按项目设定裁切，录制抓的正是这个框，所以成片比例就是选的比例
  const aspectId = project?.deck.stage.aspect ?? '16:9';
  const ratio = ASPECT_META[aspectId]?.ratio ?? 16 / 9;

  return (
    <div className="stage-area">
      <div
        className="stage-frame"
        data-aspect={aspectId}
        style={{ ['--ar' as string]: String(ratio) }}
      >
      <div className="canvas-wrap">
        {timeline && <StageCanvas />}
      </div>

      {/* 叠层：黑场 / letterbox */}
      <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: frame?.fade ?? 0, pointerEvents: 'none', zIndex: 3 }} />
      {ui.letterbox && (
        <>
          <div className="letterbox-bar top" />
          <div className="letterbox-bar bottom" />
        </>
      )}

      {/* 章节 / 标题卡 */}
      {frame?.title && frame.title.alpha > 0.01 && (
        <div className="title-card" style={{ opacity: frame.title.alpha }}>
          <div className="title-card-inner">
            <h1>{frame.title.title}</h1>
            {frame.title.subtitle && <div className="sub">{frame.title.subtitle}</div>}
            <div className="rule" />
            {frame.title.lines?.length ? (
              <div className="lines">
                {frame.title.lines.map((l, i) => <div key={i}>{l}</div>)}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* 字幕 */}
      {showSubs && frame?.caption && frame.caption.alpha > 0.01 && (
        <div className="subtitle-layer">
          <div className={`subtitle ${frame.caption.style}`} style={{ opacity: frame.caption.alpha }}>
            {frame.caption.text}
          </div>
        </div>
      )}

      {/* 讲解面板：卡牌被运镜推到左半边后，右侧展开完整简介（放映/录制时同样出现） */}
      {!infoOpen && focusCard && frame && frame.focus.panel > 0.01 && (
        <FocusPanel card={resolveCardArt(focusCard)} progress={frame.focus.panel} readonly={isPresent} portrait={ratio < 1} />
      )}
      {/* 点 ⓘ 手动讲解：不依赖时间轴，直接接管右侧简介 */}
      {!isPresent && <InfoPanel portrait={ratio < 1} />}
      {!isPresent && <InfoHint />}

      {isPresent && <PresentHud frame={frame} />}
      {recording && (
        <div style={{ position: 'absolute', top: 16, right: 18, display: 'flex', alignItems: 'center', gap: 8, color: '#fff', zIndex: 9, fontSize: 12 }}>
          <span className="rec-dot" /> REC
        </div>
      )}
      </div>
    </div>
  );
}

function FocusPanel({ card, progress, readonly, portrait }: { card: import('../core/schema').Card; progress: number; readonly?: boolean; portrait?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const detailsRef = useRef<HTMLDivElement>(null);
  const scrollRaf = useRef(0);
  // 竖屏时文字必须落到卡牌下方，否则会盖住刚放大的那张卡
  // 放大展示时，人物介绍过长则自动向下滚动，录制视频能把完整简介展示给观众
  useEffect(() => {
    const body = detailsRef.current;
    if (!body) return;
    const textLen = (card.details || card.summary || "").length;
    if (textLen < 50) return;
    const durMs = Math.min(9000, Math.max(4000, textLen * 20));
    body.scrollTop = 0;
    const end = Math.max(0, body.scrollHeight - body.clientHeight);
    const t0 = performance.now();
    let running = true;
    const animate = () => {
      if (!running) return;
      const u = Math.min(1, (performance.now() - t0) / durMs);
      body.scrollTop = end * u;
      if (u < 1) scrollRaf.current = requestAnimationFrame(animate);
    };
    scrollRaf.current = requestAnimationFrame(animate);
    return () => { running = false; };
  }, [card.id, card.details, card.summary]);
  const placement = portrait
    ? { left: '8%', right: '8%', bottom: '15%', top: 'auto', maxWidth: 'none', transform: `translateY(${(1 - progress) * 18}px)` }
    : { left: 'auto', right: '6%', top: '50%', bottom: 'auto', maxWidth: 380, transform: `translate(0, -50%) translateY(${(1 - progress) * 24}px)` };
  return (
    <div
      className="detail-panel"
      style={{
        ...placement,
        opacity: progress,
        pointerEvents: progress > 0.9 ? 'auto' : 'none',
      }}
    >
      <div style={{
        borderLeft: '1px solid rgba(232,201,138,.45)',
        padding: '14px 0 14px 20px',
        background: 'linear-gradient(90deg, rgba(10,8,6,.55), rgba(10,8,6,0))',
      }}>
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 26, letterSpacing: 2, color: '#f2e7d2', marginBottom: 6 }}>
          {card.name}
        </div>
        {card.subtitle && (
          <div style={{ fontSize: 12, color: 'var(--gold)', letterSpacing: 2, marginBottom: 12 }}>{card.subtitle}</div>
        )}
        {card.era && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 12, letterSpacing: 1 }}>{card.era}</div>}
        <div ref={detailsRef} style={{
          fontSize: 13.5, lineHeight: 1.85, color: 'rgba(236,228,212,.88)',
          maxHeight: expanded ? 420 : 150, overflow: 'auto',
          maskImage: expanded ? 'none' : 'linear-gradient(180deg, #000 62%, transparent)',
          WebkitMaskImage: expanded ? 'none' : 'linear-gradient(180deg, #000 62%, transparent)',
          whiteSpace: 'pre-wrap',
        }}>
          {briefIntro(card.details || card.summary)}
        </div>
        {(card.details?.length ?? 0) > 90 && !readonly && (
          <button
            className="btn small ghost"
            style={{ marginTop: 8, paddingLeft: 0, color: 'var(--gold)', border: 'none' }}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? '收起 ↑' : '展开全文 ↓'}
          </button>
        )}
        {card.stats?.length ? (
          <div style={{ display: 'flex', gap: 18, marginTop: 16 }}>
            {card.stats.map((s) => (
              <div key={s.label}>
                <div style={{ fontSize: 10, color: 'var(--text-faint)', letterSpacing: 1 }}>{s.label}</div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 18, color: '#efe2c5' }}>{s.value}</div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PresentHud({ frame }: { frame: FrameState | null }) {
  const playing = useStudio((s) => s.playing);
  const setMode = useStudio((s) => s.setMode);
  const [hidden, setHidden] = useState(false);
  const hideTimer = useRef<number | null>(null);

  const poke = useCallback(() => {
    setHidden(false);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setHidden(true), 2600);
  }, []);

  useEffect(() => {
    poke();
    window.addEventListener('mousemove', poke);
    return () => {
      window.removeEventListener('mousemove', poke);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [poke]);

  const beatLabel = frame ? frame.beatIndex + 1 : 0;
  return (
    <div className={`present-hud ${hidden && playing ? 'hidden' : ''}`} style={{ bottom: 22 }}>
      <span className="time-readout" style={{ color: 'rgba(240,230,210,.8)' }}>
        {fmt(frame?.time ?? 0)} / {fmt(frame?.duration ?? 0)}
      </span>
      <div className="transport">
        <button className="play" onClick={toggle} title="播放/暂停 (空格)">
          {playing ? '❚❚' : '▶'}
        </button>
        <button
          onClick={() => { useStudio.getState().setPlaying(false); useStudio.getState().setTime(0); }}
          title="回到开头"
        >⟲</button>
      </div>
      <span className="badge">第 {beatLabel} 幕</span>
      <button className="btn small ghost" onClick={() => setMode('compose')}>退出放映</button>
    </div>
  );
}

/** 独立成 memo 组件：字幕的 30Hz 刷新不应触发 3D 场景重渲染 */
const StageCanvas = memo(function StageCanvas() {
  return (
    <Canvas
      shadows
      dpr={[1, 1.8]}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 11, 13], fov: 34, near: 0.1, far: 200 }}
      // 点空白处 = 退出讲解（回到时间轴镜头）
      onPointerMissed={() => focusBus.clear()}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        // WebGL 上下文丢失（切显卡、驱动崩溃、显存不足）时提示用户，而不是白屏
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          toast('图形上下文丢失：请刷新页面继续创作（项目已存本地草稿）', 'error');
        });
      }}
    >
      <SceneContents />
    </Canvas>
  );
});

export function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
