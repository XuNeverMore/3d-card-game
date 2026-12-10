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

/** localStorage 键前缀：模拟器存档 */
const SIM_LS_PREFIX = 'stagecraft.sim.v1.';
/** 自动临时存档：不显示在用户的命名存档列表中 */
const SIM_TEMP_KEY = 'stagecraft.sim.temp.v1';

function simLsKey(id: string) { return `${SIM_LS_PREFIX}${id}`; }

function newSimId() { return `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }

/** 扫描本机所有模拟器存档（供首页列表展示） */
export function listSimSaves(): { id: string; title: string; updatedAt: string; cardCount: number }[] {
  const out: { id: string; title: string; updatedAt: string; cardCount: number }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(SIM_LS_PREFIX)) continue;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const data = JSON.parse(raw) as { id?: string; title?: string; updatedAt?: string; state?: SimulatorState };
        if (data.id && data.state) {
          out.push({
            id: data.id,
            title: data.title || '未命名存档',
            updatedAt: data.updatedAt ?? '',
            cardCount: data.state.cards?.length ?? 0,
          });
        }
      } catch { /* 忽略损坏的存档 */ }
    }
  } catch { /* localStorage 不可用时返回空 */ }
  return out.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

/** 读取某个模拟器存档的完整状态 */
export function readSimSave(id: string): SimulatorState | null {
  try {
    const raw = localStorage.getItem(simLsKey(id));
    if (!raw) return null;
    const data = JSON.parse(raw) as { state?: SimulatorState };
    return data.state ?? null;
  } catch {
    return null;
  }
}

/** 删除某个模拟器存档 */
export function deleteSimSave(id: string) {
  try { localStorage.removeItem(simLsKey(id)); } catch { /* ignore */ }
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
  const [autoSaveStatus, setAutoSaveStatus] = useState<'loading' | 'saved' | 'error'>('loading');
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

  /* ---------- 自动临时存档恢复（显式传入 initialState 时由调用方优先控制） ---------- */
  useEffect(() => {
    try {
      if (!hasInitialState) {
        const raw = localStorage.getItem(SIM_TEMP_KEY);
        if (raw) {
          const payload = JSON.parse(raw) as { state?: Partial<SimulatorState> };
          if (payload.state) {
            const saved = payload.state;
            const restored: SimulatorState = {
              ...DEFAULT_SIM_STATE,
              ...saved,
              env: { ...DEFAULT_SIM_STATE.env, ...saved.env },
              camera: { ...DEFAULT_SIM_STATE.camera, ...saved.camera },
              cards: saved.cards ?? [],
              libraryCards: saved.libraryCards ?? [],
              texts: saved.texts ?? [],
              effects: saved.effects ?? [],
            };
            loadStateAction(restored);
          }
        }
      }
    } catch (err) {
      console.warn('[Simulator] 自动临时存档读取失败', err);
    } finally {
      tempHydratedRef.current = true;
      setTempHydrated(true);
    }
  }, [hasInitialState, loadStateAction]);

  /* ---------- 首页点击存档后恢复状态 ---------- */
  useEffect(() => {
    // 通过 sessionStorage 传递待加载的存档 id（首页点击存档后设置）
    try {
      const pending = sessionStorage.getItem('stagecraft.sim.load');
      if (pending) {
        sessionStorage.removeItem('stagecraft.sim.load');
        const saved = readSimSave(pending);
        if (saved) {
          loadStateAction(saved);
        }
      }
    } catch { /* ignore */ }
  }, [loadStateAction]);

  /* ---------- 每次编辑后立即更新自动临时存档 ---------- */
  useEffect(() => {
    if (!tempHydrated) return;
    try {
      localStorage.setItem(SIM_TEMP_KEY, JSON.stringify({ updatedAt: new Date().toISOString(), state }));
      setAutoSaveStatus('saved');
    } catch (err) {
      console.warn('[Simulator] 自动临时存档写入失败', err);
      setAutoSaveStatus('error');
    }
  }, [state, tempHydrated]);

  /* ---------- 页面刷新/关闭时兜底写入最新已提交状态 ---------- */
  useEffect(() => {
    const saveOnExit = () => {
      if (!tempHydratedRef.current) return;
      try {
        localStorage.setItem(SIM_TEMP_KEY, JSON.stringify({ updatedAt: new Date().toISOString(), state: latestStateRef.current }));
      } catch (err) {
        console.warn('[Simulator] 离开页面时临时存档失败', err);
      }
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

  /* ---------- 存档为 JSON 文件（下载） ---------- */
  const exportToJson = useCallback(() => {
    const payload = {
      id: newSimId(),
      title: saveTitle || '模拟器存档',
      updatedAt: new Date().toISOString(),
      state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stagecraft-sim-${new Date().toISOString().slice(0, 16).replace(/:/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [state, saveTitle]);

  /* ---------- 从 JSON 文件加载 ---------- */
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

  /* ---------- 保存到本地存档（localStorage） ---------- */
  const saveToLocal = useCallback(() => {
    const id = newSimId();
    const payload = {
      id,
      title: saveTitle || '模拟器存档',
      updatedAt: new Date().toISOString(),
      state,
    };
    try {
      localStorage.setItem(simLsKey(id), JSON.stringify(payload));
    } catch (err) {
      console.warn('[Simulator] 本地存档失败', err);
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
          {autoSaveStatus === 'loading' ? '自动存档准备中…' : autoSaveStatus === 'saved' ? '✓ 已自动保存' : '自动保存失败'}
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
            className="btn small ghost"
            onClick={exportToJson}
            title="存档为 JSON 文件"
          >
            💾 存档
          </button>
          <button
            className="btn small ghost"
            onClick={() => { setSaveTitle(''); saveToLocal(); }}
            title="保存到本地存档列表"
          >
            📋 本地存档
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
