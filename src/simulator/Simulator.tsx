/**
 * 舞台模拟器（Stage Simulator）—— 可复用组件
 *
 * 用法：
 *   import { Simulator } from '@/src/simulator/Simulator';
 *   <Simulator initialState={{ env: { timeOfDay: 'night' } }} />
 *
 * 特性：
 *   · 从牌库导入卡牌到菜单（左侧面板），以小图展示；可拖入舞台，也可从舞台移除
 *   · 舞台环境：地形（平原/山岭/江岸/海面/沙海/城池）、天气、白天黑夜、调色板
 *   · 舞台贴图：更换背景贴图，支持混合强度
 *   · 运镜：相机位置、注视点、视场角、轨道控制（鼠标拖拽旋转、滚轮缩放）
 *   · 特效：雨/雪/雾/火焰/余烬/烟/沙尘/落叶/光尘/闪电/战旗
 *   · 文字：在舞台上添加任意文字，可调字体/颜色/大小/位置/透明度
 *   · 元素位移：选中卡牌后可调整 X/Y/Z 位置、缩放、旋转、不透明度
 *   · 缩放预设：预设几个卡牌在舞台中的大小，统一修改缩放
 *   · 存档：将当前舞台状态保存为 JSON 文件，或存入本地存档；下次可继续游玩
 *   · 左侧控制面板可关闭；顶部提供返回首页入口
 *
 * 本组件完全独立于「项目/时间轴」体系，只依赖 React + @react-three/fiber，
 * 可直接拷贝 `src/simulator/` 目录到其他项目使用。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useSimulator } from './useSimulator';
import { SceneSimulator } from './SceneSimulator';
import { SimulatorControls } from './SimulatorControls';
import type { Card } from '../core/schema';
import { DEFAULT_SIM_STATE, type SimulatorState } from './types';
import { api } from '../api';
import { useRouter } from 'next/navigation';

/** 浏览器端兜底临时存档；正式存档由服务端写入 data/store.json */
const SIM_TEMP_KEY = 'stagecraft.sim.temp.v1';
const SIM_AUTOSAVE_ID = 'sim-autosave';

function newSimId() { return `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }

function mergeSimulatorState(saved: Partial<SimulatorState>): SimulatorState {
  return {
    ...DEFAULT_SIM_STATE,
    ...saved,
    env: { ...DEFAULT_SIM_STATE.env, ...saved.env },
    camera: { ...DEFAULT_SIM_STATE.camera, ...saved.camera },
    cards: saved.cards ?? [],
    libraryCards: saved.libraryCards ?? [],
    texts: saved.texts ?? [],
    effects: saved.effects ?? [],
  };
}

export interface SimulatorProps {
  /** 初始状态（部分覆盖默认值） */
  initialState?: Partial<SimulatorState>;
  /** 卡牌被点击时的回调 */
  onCardClick?: (cardId: string) => void;
  /** 卡牌双击时的回调（可用于进入放大/讲解模式） */
  onCardDoubleClick?: (cardId: string) => void;
  /** 额外的 CSS 类名 */
  className?: string;
}

/** 舞台模拟器主组件 */
export function Simulator({
  initialState,
  onCardClick,
  onCardDoubleClick,
  className,
}: SimulatorProps) {
  const router = useRouter();
  const {
    state,
    addCard,
    removeCard,
    setCard,
    selectCard,
    // 菜单卡牌库
    addManyToLibrary: addManyToLibraryAction,
    dragToStage: dragToStageAction,
    removeFromStage: removeFromStageAction,
    setScalePreset: setScalePresetAction,
    applyScalePreset: applyScalePresetAction,
    loadState: loadStateAction,
    // 环境
    setEnv,
    // 相机
    setCamera,
    // 文字
    addText,
    removeText,
    setText,
    // 特效
    addEffect,
    removeEffect,
    setEffect,
    // 播放
    setPlaying,
    setSpeed,
    reset,
  } = useSimulator(initialState);

  const [showControls, setShowControls] = useState(true);
  const [importingFromLibrary, setImportingFromLibrary] = useState(false);
  const [libraryDecks, setLibraryDecks] = useState<{ deckId: string; deckTitle: string; card: Card }[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [saveTitle, setSaveTitle] = useState('');
  const [tempHydrated, setTempHydrated] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'loading' | 'saving' | 'saved' | 'error'>('loading');
  const [isSavingProject, setIsSavingProject] = useState(false);
  const hasInitialState = useRef(Boolean(initialState)).current;
  const tempHydratedRef = useRef(false);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const bgTextureRef = useRef<THREE.Texture | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  /* ---------- 返回首页 ---------- */
  const goHome = useCallback(() => {
    router.push('/');
  }, [router]);

  /* ---------- 舞台贴图：加载并设为 Three 背景 ---------- */
  useEffect(() => {
    if (!state.env.stageTexture) {
      bgTextureRef.current?.dispose();
      bgTextureRef.current = null;
      return;
    }
    const loader = new THREE.TextureLoader();
    loader.load(
      state.env.stageTexture,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        bgTextureRef.current = tex;
      },
      undefined,
      (err) => {
        console.warn('[Simulator] Failed to load stage texture', err);
      },
    );
    return () => {
      bgTextureRef.current?.dispose();
      bgTextureRef.current = null;
    };
  }, [state.env.stageTexture]);

  /* ---------- 优先恢复首页点选的存档，其次服务端自动存档，再回退浏览器临时存档 ---------- */
  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      try {
        const pending = sessionStorage.getItem('stagecraft.sim.load');
        if (pending) sessionStorage.removeItem('stagecraft.sim.load');
        if (pending) {
          try {
            const record = await api.getSimulatorSave(pending);
            if (!cancelled) loadStateAction(mergeSimulatorState(record.state));
            return;
          } catch (err) {
            console.warn('[Simulator] 项目存档读取失败', err);
          }
        } else if (!hasInitialState) {
          try {
            const record = await api.getSimulatorSave(SIM_AUTOSAVE_ID);
            if (!cancelled) loadStateAction(mergeSimulatorState(record.state));
            return;
          } catch { /* 服务端存档不可用时回退到本地临时备份 */ }
          try {
            const raw = localStorage.getItem(SIM_TEMP_KEY);
            const payload = raw ? JSON.parse(raw) as { state?: Partial<SimulatorState> } : null;
            if (payload?.state && !cancelled) loadStateAction(mergeSimulatorState(payload.state));
          } catch (err) {
            console.warn('[Simulator] 本地临时存档读取失败', err);
          }
        }
      } finally {
        if (!cancelled) {
          tempHydratedRef.current = true;
          setTempHydrated(true);
        }
      }
    };
    void restore();
    return () => { cancelled = true; };
  }, [hasInitialState, loadStateAction]);

  /* ---------- 每次编辑后写本机备份，并将完整 JSON 自动保存到项目数据 ---------- */
  useEffect(() => {
    if (!tempHydrated) return;
    let cancelled = false;
    const payload = { id: SIM_AUTOSAVE_ID, title: '模拟器自动存档', automatic: true, state };
    try {
      localStorage.setItem(SIM_TEMP_KEY, JSON.stringify({ updatedAt: new Date().toISOString(), state }));
    } catch (err) {
      console.warn('[Simulator] 浏览器临时备份写入失败', err);
    }
    setAutoSaveStatus('saving');
    const timer = window.setTimeout(() => {
      api.saveSimulatorSave(payload)
        .then(() => { if (!cancelled) setAutoSaveStatus('saved'); })
        .catch((err) => {
          console.warn('[Simulator] 项目自动存档写入失败', err);
          if (!cancelled) setAutoSaveStatus('error');
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state, tempHydrated]);

  /* ---------- 页面刷新/关闭时兜底写入本机和项目自动存档 ---------- */
  useEffect(() => {
    const saveOnExit = () => {
      if (!tempHydratedRef.current) return;
      const payload = { id: SIM_AUTOSAVE_ID, title: '模拟器自动存档', automatic: true, state: latestStateRef.current };
      try {
        localStorage.setItem(SIM_TEMP_KEY, JSON.stringify({ updatedAt: new Date().toISOString(), state: payload.state }));
      } catch { /* ignore local fallback failure */ }
      void fetch('/api/simulator-saves', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener('pagehide', saveOnExit);
    return () => window.removeEventListener('pagehide', saveOnExit);
  }, []);

  /* ---------- 从牌库导入卡牌（入菜单，不直接上舞台） ---------- */
  const loadLibrary = useCallback(async () => {
    setImportingFromLibrary(true);
    setLibraryError(null);
    try {
      const decks = await api.listDecks();
      const items: { deckId: string; deckTitle: string; card: Card }[] = [];
      for (const d of decks) {
        for (const c of d.cards ?? []) {
          items.push({ deckId: d.id, deckTitle: d.title, card: c });
        }
      }
      setLibraryDecks(items);
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : '牌库加载失败');
    } finally {
      setImportingFromLibrary(false);
    }
  }, []);

  const addManyToLibrary = useCallback((cards: Card[]) => {
    addManyToLibraryAction(cards);
    setLibraryDecks([]);
  }, [addManyToLibraryAction]);

  const dragToStage = useCallback((cardId: string) => {
    dragToStageAction(cardId);
    setDragCardId(null);
  }, [dragToStageAction]);

  const removeFromStage = useCallback((id: string) => {
    removeFromStageAction(id);
  }, [removeFromStageAction]);

  const setScalePreset = useCallback((value: number) => {
    setScalePresetAction(value);
  }, [setScalePresetAction]);

  const applyScalePreset = useCallback(() => {
    applyScalePresetAction();
  }, [applyScalePresetAction]);

  /* ---------- 舞台画布拖入：把拖拽中的卡牌加到舞台 ---------- */
  const handleCanvasDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragCardId;
    if (id) {
      dragToStage(id);
      setDragCardId(null);
    }
  }, [dragCardId, dragToStage]);

  /* ---------- 从 JSON 文件加载（兼容用户备份导入） ---------- */
  const handleJsonImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target!.result as string) as { state?: SimulatorState };
        if (data.state) {
          loadStateAction(data.state);
        }
      } catch (err) {
        console.warn('[Simulator] 存档文件格式错误', err);
      }
    };
    reader.readAsText(f);
    e.target.value = '';
  }, [loadStateAction]);

  /* ---------- 手动创建项目内 JSON 存档，首页可查看 ---------- */
  const saveToProject = useCallback(async () => {
    setIsSavingProject(true);
    try {
      await api.saveSimulatorSave({
        id: newSimId(),
        title: saveTitle.trim() || '舞台模拟器存档',
        automatic: false,
        state,
      });
      setSaveTitle('');
      setAutoSaveStatus('saved');
    } catch (err) {
      console.warn('[Simulator] 项目存档写入失败', err);
      setAutoSaveStatus('error');
    } finally {
      setIsSavingProject(false);
    }
  }, [state, saveTitle]);

  return (
    <div
      className={`simulator ${className ?? ''}`}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: '#050505',
        overflow: 'hidden',
      }}
    >
      {/* 顶部操作栏：返回首页、存档/读档、开关控制面板 */}
      <header className="simulator-topbar">
        <button
          className="btn small ghost"
          onClick={goHome}
          title="返回首页"
        >
          ← 返回首页
        </button>
        <span className="spacer" />
        <span className={`sim-autosave-status ${autoSaveStatus}`} role="status">
          {autoSaveStatus === 'loading' ? '自动存档准备中…' : autoSaveStatus === 'saving' ? '项目 JSON 保存中…' : autoSaveStatus === 'saved' ? '✓ 已保存到项目' : '项目存档失败（本机有备份）'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            hidden
            onChange={handleJsonImport}
          />
          <button
            className="btn small ghost"
            onClick={() => jsonInputRef.current?.click()}
            title="从 JSON 文件读档"
          >
            📂 读档
          </button>
          <button
            className="btn small primary"
            onClick={() => void saveToProject()}
            disabled={isSavingProject}
            title="将模拟器 JSON 保存到项目数据，并显示在首页存档列表"
          >
            {isSavingProject ? '保存中…' : '💾 保存到项目'}
          </button>
          <button
            className="btn small ghost"
            onClick={() => setShowControls((v) => !v)}
            title={showControls ? '关闭控制面板' : '打开控制面板'}
          >
            {showControls ? '隐藏面板' : '显示面板'}
          </button>
        </div>
      </header>

      {/* 3D 舞台画布 */}
      <div
        ref={canvasWrapRef}
        className="simulator-canvas-wrap"
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleCanvasDrop}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          outline: 'none',
        }}
        tabIndex={-1}
      >
        <Canvas
          shadows
          dpr={[1, 1.8]}
          gl={{
            antialias: true,
            alpha: false,
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance',
          }}
          camera={{
            position: [state.camera.px, state.camera.py, state.camera.pz],
            fov: state.camera.fov,
          }}
        >
          <SceneSimulator
            state={state}
            backgroundTexture={bgTextureRef.current ?? undefined}
            onCardClick={(cardId) => {
              selectCard(cardId);
              onCardClick?.(cardId);
            }}
            onCardDoubleClick={onCardDoubleClick}
            onCameraChange={(camera) => setCamera(camera)}
          />
        </Canvas>

        {/* 文字元素 DOM 层（叠加在 3D 画布之上，按屏幕百分比定位） */}
        <div
          className="simulator-text-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {state.texts.map((t) => (
            <div
              key={t.id}
              className="simulator-text"
              style={{
                position: 'absolute',
                left: `${Math.round(t.x * 10000) / 100}%`,
                top: `${Math.round(t.y * 10000) / 100}%`,
                transform: 'translate(-50%, -50%)',
                fontSize: t.fontSize + 'px',
                color: t.color,
                fontFamily: t.fontFamily,
                fontWeight: t.fontWeight,
                opacity: t.opacity,
                textAlign: t.align,
                whiteSpace: 'nowrap',
                pointerEvents: 'auto',
                userSelect: 'none',
                cursor: 'default',
                display: t.visible ? 'block' : 'none',
              }}
            >
              {t.text}
            </div>
          ))}
        </div>
      </div>

      {/* 控制面板（可关闭） */}
      {showControls && (
        <div className="simulator-controls-wrap">
          <div style={{ padding: 8, borderBottom: '1px solid var(--line)', display: 'flex', gap: 6 }}>
            <label style={{ fontSize: 11, color: 'var(--text-faint)', flex: 1 }}>存档标题</label>
            <input
              type="text"
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder="可选"
              style={{
                width: 90, fontSize: 11, padding: '2px 4px',
                background: 'var(--panel-2)', color: 'var(--text)',
                border: '1px solid var(--line)', borderRadius: 3,
              }}
            />
          </div>
          <SimulatorControls
            state={state}
            addManyToLibrary={addManyToLibrary}
            dragToStage={dragToStage}
            removeFromStage={removeFromStage}
            setScalePreset={setScalePreset}
            applyScalePreset={applyScalePreset}
            setDragCardId={setDragCardId}
            loadLibrary={loadLibrary}
            importingFromLibrary={importingFromLibrary}
            libraryDecks={libraryDecks}
            libraryError={libraryError}
            onCardClick={onCardClick}
            onCardDoubleClick={onCardDoubleClick}
            addCard={addCard}
            removeCard={removeCard}
            setCard={setCard}
            selectCard={selectCard}
            setEnv={setEnv}
            setCamera={setCamera}
            addText={addText}
            removeText={removeText}
            setText={setText}
            addEffect={addEffect}
            removeEffect={removeEffect}
            setEffect={setEffect}
            setPlaying={setPlaying}
            setSpeed={setSpeed}
            reset={reset}
          />
        </div>
      )}
    </div>
  );
}
