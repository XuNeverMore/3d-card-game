import './animation.css';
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
 *   · 存档：顶部浮层浏览并载入已有存档，也可将当前舞台另存到项目
 *   · 左侧控制面板可关闭；顶部提供返回首页入口
 *
 * 本组件完全独立于「项目/时间轴」体系，只依赖 React + @react-three/fiber，
 * 可直接拷贝 `src/simulator/` 目录到其他项目使用。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useSimulator } from './useSimulator';
import { AnimationTimeline } from './AnimationTimeline';
import { evaluate, FPS, normalizeAnimation, objects, recordingSpeed, type Patch } from './animation';
import { stageWidthCss, aspectRatio } from './aspect';
import { useAnimationEditor } from './useAnimationEditor';
import { SpeedOptions } from './SpeedOptions';
import { NumericSlider } from '../components/NumericSlider';
import { clipVisibleAt } from './effectClips';
import { useAnimationRecording } from './recording';
import { SimulatorStage } from './SimulatorStage';
import { SimulatorControls } from './SimulatorControls';
import { textStyle } from '@/lib/text-template/textStyle';
import { visualAt as templateVisualAt } from '@/lib/text-template/animation';
import { PALACE_STAGE, palaceShots } from './palacePresets';
import type { Card } from '../core/schema';
import { DEFAULT_SIM_STATE, type SimulatorState } from './types';
import { SavesPage } from '../ui/SavesPage';
import { TemplatesPage } from '../ui/TemplatesPage';
import { toast, useToast } from '../ui/toast';
import { parseStageSource, paintStage, stageCanvasSize } from '../cards/stageArt';
import { api } from '../api';
import { useRouter } from 'next/navigation';

/** 浏览器端兜底临时存档；正式存档由服务端写入 data/store.json */
const SIM_TEMP_KEY = 'stagecraft.sim.temp.v1';
const SIM_AUTOSAVE_ID = 'sim-autosave';

type Backup = { state: SimulatorState; pendingId?: string };
function readBackup(key: string): Backup | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); }
  catch { return null; }
}
function writeBackup(key: string, backup: Backup) {
  try {
    localStorage.setItem(key, JSON.stringify(backup));
    return true;
  } catch { return false; }
}

function newSimId() { return `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }

function mergeSimulatorState(saved: Partial<SimulatorState>): SimulatorState {
  const state = {
    ...DEFAULT_SIM_STATE,
    ...saved,
    env: { ...DEFAULT_SIM_STATE.env, ...saved.env },
    camera: { ...DEFAULT_SIM_STATE.camera, ...saved.camera },
    cards: saved.cards ?? [],
    libraryCards: saved.libraryCards ?? [],
    texts: saved.texts ?? [],
    effects: saved.effects ?? [],
  };
  return { ...state, animation: normalizeAnimation(state) };
}

export interface SimulatorProps {
  saveId?: string;
  /** 以「编辑模板本体」模式打开：所有保存写回该模板，而不是复制到新存档 */
  editTemplate?: boolean;
  presetTitle?: string;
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
  saveId,
  editTemplate = false,
  presetTitle,
  onCardClick,
  onCardDoubleClick,
  className,
}: SimulatorProps) {
  const router = useRouter();
  const sim = useSimulator(initialState);
  const { state, addCard, setSpeed,
    addManyToLibrary:addManyToLibraryAction, dragToStage:dragToStageAction, removeFromStage:removeFromStageAction,
    setScalePreset:setScalePresetAction, loadState:loadStateAction } = sim;
  const editor=useAnimationEditor(sim);
  const exportSpeed = recordingSpeed(state.speed, editor.animation.recordingSpeed);
  const exportSeconds = editor.animation.duration / FPS / exportSpeed;
  const capture=useAnimationRecording();
  const recording=capture.frame !== null;
  const [recordDialog,setRecordDialog]=useState(false);
  const resume=useRef(false);
  const wasRecording=useRef(false);
  useEffect(()=>{
    if(wasRecording.current && !recording && resume.current) editor.play(true);
    wasRecording.current=recording;
  },[recording]);
  const view=useMemo(()=>{
    if(capture.frame===null)return editor.view;
    const result=evaluate(state,capture.frame);
    return {...result, playing:true,speed:exportSpeed,selectedCardId:null,cards:result.cards.map(c=>({...c,selected:false})),
      texts:result.texts.filter(t=>!editor.animation.excluded.includes('text:'+t.id))};
  },[state,editor.view,editor.animation.excluded,capture.frame,exportSpeed]);
  function openRecording() {
    resume.current=editor.playing;
    editor.play(false);capture.setError('');setRecordDialog(true);
  }
  function closeRecordingDialog() {
    setRecordDialog(false);if(resume.current)editor.play(true);
  }

  const [compactInspector, setCompactInspector] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [saveBrowserOpen, setSaveBrowserOpen] = useState(false);
  /** 载入浮层的页签：普通存档 / 可复用模板 */
  const [saveBrowserTab, setSaveBrowserTab] = useState<'saves' | 'templates'>('saves');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const toasts = useToast((s) => s.items);
  const [importingFromLibrary, setImportingFromLibrary] = useState(false);
  const [libraryDecks, setLibraryDecks] = useState<{ deckId: string; deckTitle: string; card: Card }[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [saveTitle, setSaveTitle] = useState(presetTitle ?? '');
  /** 存档说明：顶部点标题弹出的浮层里展示与编辑 */
  const [saveDescription, setSaveDescription] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTitle, setInfoTitle] = useState('');
  const [infoDesc, setInfoDesc] = useState('');
  const [infoLoading, setInfoLoading] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoMeta, setInfoMeta] = useState<{
    createdAt?: string; updatedAt?: string; folder?: string; automatic?: boolean;
  } | null>(null);
  const infoSeq = useRef(0);
  const [loadError, setLoadError] = useState('');
  const [tempHydrated, setTempHydrated] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'loading' | 'saving' | 'saved' | 'error'>('loading');
  const [isSavingProject, setIsSavingProject] = useState(false);
  const hasInitialState = useRef(Boolean(initialState)).current;
  const destination = useRef<{ id: string; title: string; automatic: boolean; description?: string }>(
    {id: saveId ?? SIM_AUTOSAVE_ID, title: '模拟器自动存档', automatic: true});
  const backupKey = presetTitle ? SIM_TEMP_KEY + ':preset:' + presetTitle
    : saveId && saveId !== SIM_AUTOSAVE_ID ? SIM_TEMP_KEY + ':' + saveId : SIM_TEMP_KEY;
  const skipRestoredState = useRef(false);
  const pendingWrite = useRef<(Backup & { writing?: Promise<void> }) | null>(null);
  const autoWrites = useRef(Promise.resolve());
  const persistAuto = useCallback((keepalive = false) => {
    const pending = pendingWrite.current;
    if (!pending) return Promise.resolve();
    if (pending.writing) return pending.writing;
    const payload = {...destination.current, state: pending.state};
    const write = autoWrites.current.then(async () => {
      if (editTemplate) {
        // 编辑模板本体：直接把舞台内容写回该模板，绝不落到普通存档集合
        await api.updateTemplate(destination.current.id, { state: pending.state });
      } else {
        await api.saveSimulatorSave(payload, keepalive);
      }
      if (pendingWrite.current !== pending) return;
      pendingWrite.current = null;
      if (readBackup(backupKey)?.pendingId === pending.pendingId) writeBackup(backupKey, { state: pending.state });
      setAutoSaveStatus('saved');
    }).catch(() => {
      pending.writing = undefined;
      if (pendingWrite.current === pending) setAutoSaveStatus('error');
    });
    pending.writing = write;
    autoWrites.current = write;
    return write;
  }, [backupKey, editTemplate]);

  const [textures,setTextures]=useState<Map<string,THREE.Texture>>(new Map());
  const textureSources=useMemo(()=>[...new Set([state.env.stageTexture,
    ...editor.animation.tracks.filter(t=>t.target==='env' && t.property==='stageTexture').flatMap(t=>t.keys.map(k=>k.value))
    ].filter((v):v is string=>typeof v==='string' && !!v))],[state.env.stageTexture,editor.animation.tracks]);
  const sourceKey=JSON.stringify(textureSources);

  /* ---------- 载入存档浮层：选中后进入对应存档的模拟器页面 ---------- */
  useEffect(() => {
    if (!saveBrowserOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSaveBrowserOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveBrowserOpen]);


  const pickSave = useCallback(async (id: string) => {
    setSaveBrowserOpen(false);
    await persistAuto();
    router.push('/simulator/' + encodeURIComponent(id));
  }, [persistAuto, router]);
  /* ---------- 返回首页 ---------- */
  const goHome = useCallback(async () => {
    await persistAuto();
    router.push('/');
  }, [router, persistAuto]);

  /* ---------- 舞台贴图：普通 URL 加载 + 程序插画离屏绘制 ---------- */
  // 程序插画的贴图画布要跟当前画幅一致，否则铺满视口时会被拉伸
  const stageAspect = aspectRatio(editor.animation.aspect);
  useEffect(()=>{
    let active=true;
    const loaded=new Map<string,THREE.Texture>();
    setTextures(new Map());
    const { width, height } = stageCanvasSize(stageAspect);

    for(const source of textureSources) {
      if (source === PALACE_STAGE) continue;
      const preset=parseStageSource(source);
      if(preset) {
        // 程序插画：离屏 canvas 按画幅现画一张贴图
        const canvas=document.createElement('canvas');
        canvas.width=width; canvas.height=height;
        const ctx=canvas.getContext('2d');
        if(!ctx) continue;
        paintStage(ctx,preset,canvas.width,canvas.height,0);
        const tex=new THREE.CanvasTexture(canvas);
        tex.colorSpace=THREE.SRGBColorSpace;
        loaded.set(source,tex);
        continue;
      }
      new THREE.TextureLoader().load(source,texture=>{
        if(!active){texture.dispose();return;}
        texture.colorSpace=THREE.SRGBColorSpace;
        loaded.set(source,texture);setTextures(new Map(loaded));
      },undefined,err=>console.warn('[Simulator] 背景贴图读取失败',err));
    }

    setTextures(new Map(loaded));
    return ()=>{
      active=false;
      loaded.forEach(t=>t.dispose());
    };
  },[sourceKey, stageAspect]);

  const stageFrame = capture.frame ?? editor.frame;
  // space: 'world' 的文字由 3D 场景渲染（贴图文字），不再走屏幕叠加层，也不进录制合成
  const visibleTexts = view.texts.filter(text => text.space !== 'world' && clipVisibleAt(text, stageFrame));
  const stagePreset = parseStageSource(view.env.stageTexture);
  const backgroundTexture = textures.get(view.env.stageTexture ?? '');
  useLayoutEffect(() => {
    if (!stagePreset?.animated || !(backgroundTexture instanceof THREE.CanvasTexture)) return;
    const canvas: HTMLCanvasElement = backgroundTexture.image;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    paintStage(ctx, stagePreset, canvas.width, canvas.height, stageFrame / FPS);
    backgroundTexture.needsUpdate = true;
  }, [backgroundTexture, stagePreset, stageFrame]);

  /* ---------- 优先恢复首页点选的存档，其次服务端自动存档，再回退浏览器临时存档 ---------- */
  useEffect(() => {
    const backup = readBackup(backupKey);
    if (presetTitle) {
      // Consume a legacy one-shot link only after its dedicated preview mounts.
      const pending = sessionStorage.getItem('stagecraft.sim.load');
      if (palaceShots.some(s => s.id === pending)) sessionStorage.removeItem('stagecraft.sim.load');
      if (backup?.state) loadStateAction(mergeSimulatorState(backup.state));
      skipRestoredState.current = true;
      setTempHydrated(true);
      return;
    }
    let cancelled = false;
    let restored = true;
    const restore = async () => {
      try {
        if (saveId) {
          try {
            const record = await api.getSimulatorSave(saveId);
            if (!cancelled) {
              const unsynced = backup?.pendingId && backup.state;
              loadStateAction(mergeSimulatorState(unsynced || record.state));
              skipRestoredState.current = !unsynced;
              destination.current = {
                id: saveId, title: record.title, automatic: record.automatic ?? false,
                description: record.description ?? '',
              };
              setSaveTitle(record.title);
              setSaveDescription(record.description ?? '');
              if (sessionStorage.getItem('stagecraft.sim.load') === saveId) sessionStorage.removeItem('stagecraft.sim.load');
            }
          } catch (err) {
            restored = false;
            if (!cancelled) setLoadError(err instanceof Error && err.message.startsWith('404 ')
              ? '这个存档不存在或已删除。' : '读取存档失败，请刷新重试。');
          }
          return;
        }
        const pending = sessionStorage.getItem('stagecraft.sim.load');
        if (pending) {
          restored = false;
          router.replace(palaceShots.some(s => s.id === pending) ? '/simulator?preset=' + pending : '/simulator/' + encodeURIComponent(pending));
          return;
        }
        if (!hasInitialState) {
          try {
            const record = await api.getSimulatorSave(SIM_AUTOSAVE_ID);
            if (!cancelled) {
              const unsynced = backup?.pendingId && backup.state;
              loadStateAction(mergeSimulatorState(unsynced || record.state));
              skipRestoredState.current = !unsynced;
              destination.current = {
                ...destination.current, title: record.title || destination.current.title,
                description: record.description ?? '',
              };
              setSaveTitle(record.title || '');
              setSaveDescription(record.description ?? '');
            }
            return;
          } catch { /* 服务端存档不可用时回退到本地临时备份 */ }
          if (backup?.state && !cancelled) loadStateAction(mergeSimulatorState(backup.state));
        }
      } finally {
        if (!cancelled && restored) {
          setTempHydrated(true);
        }
      }
    };
    void restore();
    return () => { cancelled = true; };
  }, [backupKey, hasInitialState, loadStateAction, presetTitle, router, saveId]);

  /* ---------- 每次编辑后写本机备份，并将完整 JSON 自动保存到项目数据 ---------- */
  useEffect(() => {
    if (!tempHydrated) return;
    if (skipRestoredState.current) {
      skipRestoredState.current = false;
      setAutoSaveStatus('saved');
      return;
    }
    if (presetTitle) {
      setAutoSaveStatus(writeBackup(backupKey, {state}) ? 'saved' : 'error');
      return;
    }
    const backup = { state, pendingId: newSimId() };
    pendingWrite.current = backup;
    writeBackup(backupKey, backup);
    setAutoSaveStatus('saving');
    const timer = window.setTimeout(() => void persistAuto(), 350);
    return () => window.clearTimeout(timer);
  }, [backupKey, state, tempHydrated, persistAuto, presetTitle]);

  /* ---------- 页面刷新/关闭时兜底写入本机和项目自动存档 ---------- */
  useEffect(() => {
    const saveOnExit = () => { void persistAuto(true); };
    window.addEventListener('pagehide', saveOnExit);
    return () => {
      window.removeEventListener('pagehide', saveOnExit);
      void persistAuto();
    };
  }, [persistAuto]);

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

  const applyScalePreset = () => {
    view.cards.forEach(c=>editor.edit('card:'+c.id,{s:state.scalePreset}));
  };

  /* ---------- 舞台画布拖入：把拖拽中的卡牌加到舞台 ---------- */
  const handleCanvasDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragCardId;
    if (id) {
      dragToStage(id);
      setDragCardId(null);
    }
  }, [dragCardId, dragToStage]);

  /* ---------- 手动保存：普通模式新建项目存档；模板编辑模式写回模板本体 ---------- */
  const saveToProject = useCallback(async () => {
    setIsSavingProject(true);
    try {
      if (editTemplate) {
        // 编辑模板本体：不新建存档、不跳转，直接把舞台内容写回当前模板
        await api.updateTemplate(destination.current.id, {
          title: saveTitle.trim() || destination.current.title,
          description: saveDescription,
          state,
        });
        setAutoSaveStatus('saved');
        toast('模板内容已保存', 'ok');
        return;
      }
      const record = await api.saveSimulatorSave({
        id: newSimId(),
        title: saveTitle.trim() || '舞台模拟器存档',
        description: saveDescription,
        automatic: false,
        state,
      });
      setAutoSaveStatus('saved');
      router.replace('/simulator/' + encodeURIComponent(record.id));
    } catch (err) {
      console.warn('[Simulator] 保存失败', err);
      setAutoSaveStatus('error');
      toast(`保存失败：${(err as Error).message}`, 'error');
    } finally {
      setIsSavingProject(false);
    }
  }, [state, saveTitle, saveDescription, router, editTemplate]);

  /* ---------- 顶部标题 → 存档说明浮层（说明 + 时长等基本信息） ---------- */
  const openSaveInfo = useCallback(() => {
    const seq = ++infoSeq.current;
    setInfoTitle(saveTitle.trim() || destination.current.title);
    setInfoDesc(saveDescription);
    setInfoMeta(null);
    setInfoOpen(true);
    // 预设预览不写库，只展示当前舞台的基本信息
    if (presetTitle) return;
    setInfoLoading(true);
    api.getSimulatorSave(destination.current.id).then(record => {
      if (seq !== infoSeq.current) return;
      setInfoTitle(record.title || destination.current.title);
      setInfoDesc(record.description ?? '');
      setInfoMeta({
        createdAt: record.createdAt, updatedAt: record.updatedAt,
        folder: record.folder, automatic: record.automatic,
      });
    }).catch(() => { /* 新工作区还没写过存档：按“尚未保存”展示 */ })
      .finally(() => { if (seq === infoSeq.current) setInfoLoading(false); });
  }, [presetTitle, saveDescription, saveTitle]);

  const closeSaveInfo = useCallback(() => {
    infoSeq.current += 1;
    setInfoOpen(false);
    setInfoLoading(false);
  }, []);

  const commitSaveInfo = useCallback(async () => {
    if (savingInfo || presetTitle) return;
    const title = infoTitle.trim() || destination.current.title;
    const description = infoDesc.trim();
    setSavingInfo(true);
    try {
      if (editTemplate) {
        // 模板编辑模式：标题/说明也写回模板本体
        await api.updateTemplate(destination.current.id, { title, description });
      } else {
        try {
          await api.updateSimulatorSave(destination.current.id, { title, description });
        } catch {
          // 还没有任何存档记录时先落一条：说明跟着当前舞台一起写入
          await api.saveSimulatorSave({
            id: destination.current.id, title, description,
            automatic: destination.current.automatic, state,
          });
        }
      }
      destination.current = { ...destination.current, title, description };
      setSaveTitle(title);
      setSaveDescription(description);
      setInfoMeta(meta => ({ ...(meta ?? {}), updatedAt: new Date().toISOString() }));
      setAutoSaveStatus('saved');
      toast('存档说明已保存', 'ok');
      setInfoOpen(false);
    } catch (err) {
      toast(`说明保存失败：${(err as Error).message}`, 'error');
    } finally {
      setSavingInfo(false);
    }
  }, [infoDesc, infoTitle, presetTitle, savingInfo, state, editTemplate]);

  /* ---------- 存档说明浮层：Esc 关闭 ---------- */
  useEffect(() => {
    if (!infoOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSaveInfo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [infoOpen, closeSaveInfo]);

  /* ---------- 把当前舞台存为可复用模板（模板本体，之后只读） ---------- */
  const saveAsTemplate = useCallback(async () => {
    if (savingTemplate) return;
    const title = window.prompt('模板名称', saveTitle.trim() || '舞台模板');
    if (title === null) return;
    setSavingTemplate(true);
    try {
      const record = await api.createTemplate({ title: title.trim() || '未命名模板', state });
      toast(`模板「${record.title}」已保存，可在 /templates 复用`, 'ok');
    } catch (err) {
      console.warn('[Simulator] 模板保存失败', err);
      toast(`模板保存失败：${(err as Error).message}`, 'error');
    } finally {
      setSavingTemplate(false);
    }
  }, [state, saveTitle, savingTemplate]);

  if (loadError) return <div role="alert">{loadError} <a href="/">返回首页</a></div>;
  if (!tempHydrated) return <span role="status">正在载入存档…</span>;

  /* ---------- 顶部标题与说明浮层要用的摘要信息 ---------- */
  const displayTitle = saveTitle.trim() || destination.current.title;
  const durationSeconds = editor.animation.duration / FPS;
  const keyframeCount = editor.animation.tracks.reduce((sum, track) => sum + track.keys.length, 0);
  const durationLabel = `${durationSeconds.toFixed(2)} 秒 · ${editor.animation.duration} 帧`;
  const stamp = (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';

  return (
    <div
      className={`simulator ${showControls ? 'with-docks' : ''} ${compactInspector ? 'inspect-mode' : ''} ${className ?? ''}`}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: '#050505',
        overflow: 'hidden',
      }}
    >
      {/* 顶部操作栏：返回首页、存档标题（点开看说明）、载入/保存、开关面板 */}
      <header className="simulator-topbar" inert={recordDialog || recording || saveBrowserOpen || infoOpen}>
        <button
          className="btn small ghost"
          onClick={goHome}
          title="返回首页"
        >
          ← 返回首页
        </button>
        <button
          type="button"
          className="sim-title-btn"
          onClick={openSaveInfo}
          title="查看这份存档的说明与基本信息"
        >
          <span className="sim-title-text">{displayTitle}</span>
          <span className="sim-title-tag">{editTemplate ? '✎ 模板本体' : presetTitle ? '宫殿预设' : '存档说明'}</span>
        </button>
        <span className="spacer" />
        <span className={`sim-autosave-status ${autoSaveStatus}`} role="status">
          {presetTitle ? (autoSaveStatus === 'error' ? '本机保存失败' : '修改只保存在本机')
            : editTemplate
              ? (autoSaveStatus === 'loading' ? '模板准备中…' : autoSaveStatus === 'saving' ? '写回模板中…' : autoSaveStatus === 'saved' ? '✓ 已写回模板' : '模板保存失败')
              : (autoSaveStatus === 'loading' ? '自动存档准备中…' : autoSaveStatus === 'saving' ? '项目 JSON 保存中…' : autoSaveStatus === 'saved' ? '✓ 已保存到项目' : '项目存档失败')}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            className="btn small ghost"
            onClick={() => { setSaveBrowserTab('saves'); setSaveBrowserOpen(true); }}
            title="打开存档列表浮层，选择后载入该存档"
          >
            载入存档
          </button>
          <button
            className="btn small ghost"
            onClick={() => { setSaveBrowserTab('templates'); setSaveBrowserOpen(true); }}
            title="打开模板列表浮层，载入时复制副本修改，模板本体不变"
          >
            载入模板
          </button>
          <button
            className="btn small primary"
            onClick={() => void saveToProject()}
            disabled={isSavingProject}
            title={editTemplate ? '把编辑后的舞台内容直接写回当前模板本体' : '将模拟器 JSON 保存到项目数据，并显示在首页存档列表'}
          >
            {isSavingProject ? '保存中…' : editTemplate ? '💾 保存模板' : '💾 保存到项目'}
          </button>
          {!editTemplate && (
            <button
              className="btn small ghost"
              onClick={() => void saveAsTemplate()}
              disabled={savingTemplate}
              title="把当前舞台存为可复用模板，之后通过复制副本进行二次创作"
            >
              {savingTemplate ? '保存模板中…' : '存为模板'}
            </button>
          )}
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
      <div className="sim-stage-area" inert={recordDialog || recording || saveBrowserOpen || infoOpen}>
      <div
        className="simulator-canvas-wrap"
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleCanvasDrop}
        style={{aspectRatio:editor.animation.aspect.replace(':',' / '),
          width:stageWidthCss(editor.animation.aspect),height:'auto'}}
        tabIndex={-1}
      >
        {tempHydrated ? <SimulatorStage
          state={view}
          frame={stageFrame}
          excluded={recording ? editor.animation.excluded : undefined}
          onRendered={capture.frame===null ? undefined : canvas=>capture.rendered(canvas,capture.frame!,visibleTexts)}
          backgroundTexture={backgroundTexture}
          onCardClick={(cardId) => {
            if(recording)return;
            editor.select('card:'+cardId);
            setCompactInspector(true);
            onCardClick?.(cardId);
          }}
          onCardDoubleClick={onCardDoubleClick}
          onCameraChange={camera=>editor.edit('camera',camera)}
        /> : <span role="status">正在载入舞台…</span>}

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
            // cqmin = 容器短边的 1%，字号与所有尺寸字段按短边百分比计算
            containerType: 'size',
          }}
        >
          {visibleTexts.map((t) => (
            <div
              key={t.id}
              className="simulator-text"
              onClick={()=>{if(!recording){editor.select('text:'+t.id);setCompactInspector(true);}}}
              style={{
                ...textStyle(t, '1cqmin', templateVisualAt(t.anim, t.hold, stageFrame / FPS)),
                opacity: (t.opacity ?? 1) * templateVisualAt(t.anim, t.hold, stageFrame / FPS).opacity,
                pointerEvents: 'auto',
                cursor: 'default',
              }}
            >
              {t.text}
            </div>
          ))}
        </div>
      </div>

      </div>
      <AnimationTimeline editor={editor} onRecord={openRecording} disabled={recordDialog || recording || saveBrowserOpen || infoOpen}/>
      {/* 控制面板（可关闭） */}
      {showControls && (
        <div inert={recordDialog || recording || saveBrowserOpen || infoOpen}>
          <div className="sim-compact-tabs">
            <button aria-pressed={!compactInspector} onClick={() => setCompactInspector(false)}>场景与素材</button>
            <button aria-pressed={compactInspector} onClick={() => setCompactInspector(true)}>属性</button>
          </div>
          <SimulatorControls
            state={view}
            addManyToLibrary={addManyToLibrary}
            dragToStage={dragToStage}
            removeFromStage={removeFromStage}
            replaceStageCard={sim.replaceStageCard}
            setScalePreset={setScalePreset}
            applyScalePreset={applyScalePreset}
            setDragCardId={setDragCardId}
            loadLibrary={loadLibrary}
            importingFromLibrary={importingFromLibrary}
            libraryDecks={libraryDecks}
            libraryError={libraryError}
            addCard={addCard}
            select={editor.select}
            selectCards={editor.selectCards}
            spaceCards={editor.spaceCards}
            setCardsParam={editor.setCardsParam}
            applyLayout={editor.applyLayout}
            reflowLayout={editor.reflowLayout}
            setAutoReflow={(value) => {
              const layout = sim.state.layout;
              if (layout) sim.setLayout({ ...layout, autoReflow: value });
            }}
            restoreLayout={editor.restoreLayout}
            selection={editor.selection}
            edit={editor.edit}
            showInspector={() => setCompactInspector(true)}
            saveTitle={saveTitle} setSaveTitle={setSaveTitle}
            // cardFxParams 是参数包（对象），不在关键帧字段表里，edit 会原样落到 setCard
            setCard={(id,patch)=>editor.edit('card:'+id,patch as Patch)}
            setEnv={patch=>editor.edit('env',patch)}
            setCamera={patch=>editor.edit('camera',patch)}
            addText={editor.addTextClip}
            removeText={editor.removeTextClip}
            addLayer={sim.addLayer}
            removeLayer={sim.removeLayer}
            addGround={sim.addGround}
            removeGround={sim.removeGround}
            addEffect={editor.addEffectClip}
            removeEffect={editor.removeEffectClip}
            setSpeed={setSpeed}
            onReplayCardEffect={editor.replayEffect}
            reset={()=>{sim.reset();editor.resetTime();}}
          />
        </div>
      )}
      {saveBrowserOpen && <div className="sim-save-mask" onClick={(event) => {
        if (event.target === event.currentTarget) setSaveBrowserOpen(false);
      }}>
        <section className="sim-save-dialog" role="dialog" aria-modal="true" aria-label={saveBrowserTab === 'saves' ? '载入存档' : '载入模板'}>
          <div className="sim-save-tabs">
            <button className={saveBrowserTab === 'saves' ? 'on' : ''} onClick={() => setSaveBrowserTab('saves')}>存档</button>
            <button className={saveBrowserTab === 'templates' ? 'on' : ''} onClick={() => setSaveBrowserTab('templates')}>模板（复制副本）</button>
          </div>
          {saveBrowserTab === 'saves'
            ? <SavesPage embedded onPickSave={(id) => void pickSave(id)} onClose={() => setSaveBrowserOpen(false)} />
            : <TemplatesPage embedded onPickSave={(id) => void pickSave(id)} onClose={() => setSaveBrowserOpen(false)} />}
        </section>
      </div>}
      {infoOpen && <div className="sim-save-mask" onClick={(event) => {
        if (event.target === event.currentTarget) closeSaveInfo();
      }}>
        <section className="sim-meta-dialog" role="dialog" aria-modal="true" aria-label="存档说明">
          <header className="sim-meta-head">
            <div>
              <div className="sim-meta-kicker">{editTemplate ? '模板本体编辑' : presetTitle ? '宫殿运镜预设' : destination.current.automatic ? '自动存档' : '项目存档'}</div>
              <h2 className="sim-meta-title">{displayTitle}</h2>
            </div>
            <button className="btn small ghost" onClick={closeSaveInfo} autoFocus aria-label="关闭存档说明">关闭</button>
          </header>

          <div className="sim-meta-body">
            <label className="sim-meta-field">
              <span>标题</span>
              <input value={infoTitle} disabled={Boolean(presetTitle) || infoLoading} maxLength={120}
                placeholder="给这份存档起个名字"
                onChange={(event) => setInfoTitle(event.target.value)} />
            </label>
            <label className="sim-meta-field">
              <span>说明</span>
              <textarea value={infoDesc} rows={5} maxLength={2000}
                disabled={Boolean(presetTitle) || infoLoading}
                placeholder={presetTitle ? '宫殿预设预览不写入说明' : '写清这份存档拍的是什么镜头、下一步要改哪里，方便下次直接接着做'}
                onChange={(event) => setInfoDesc(event.target.value)} />
            </label>

            <dl className="sim-meta-grid">
              <div><dt>时长</dt><dd>{durationLabel}</dd></div>
              <div><dt>画幅</dt><dd>{editor.animation.aspect}</dd></div>
              <div><dt>卡牌</dt><dd>{state.cards.length} 张</dd></div>
              <div><dt>文字</dt><dd>{state.texts.length} 条</dd></div>
              <div><dt>特效</dt><dd>{state.effects.length} 个</dd></div>
              <div><dt>关键帧</dt><dd>{keyframeCount} 个 · {editor.animation.tracks.length} 条轨道</dd></div>
              {infoMeta?.folder ? <div><dt>文件夹</dt><dd>{infoMeta.folder}</dd></div> : null}
              <div><dt>创建</dt><dd>{infoMeta ? stamp(infoMeta.createdAt) : '—'}</dd></div>
              <div><dt>最近保存</dt><dd>{infoMeta ? stamp(infoMeta.updatedAt) : '尚未保存到项目'}</dd></div>
            </dl>

            <p className="sim-meta-hint">
              {presetTitle
                ? '这只是宫殿运镜预览，说明与标题不会写进存档；需要长期保存请点「保存到项目」。'
                : infoLoading ? '正在读取存档信息…' : '说明随存档一起保存，首页与存档列表里都能看到。'}
            </p>
          </div>

          <footer className="sim-meta-foot">
            {!presetTitle && <>
              <span className="sim-meta-count">{infoDesc.length}/2000</span>
              <button className="btn small primary" onClick={() => void commitSaveInfo()}
                disabled={savingInfo || infoLoading}>
                {savingInfo ? '保存中…' : '保存说明'}
              </button>
            </>}
          </footer>
        </section>
      </div>}
      {(recordDialog || recording) && <div className="sim-record-mask">
        <section className="sim-record-dialog" role="dialog" aria-modal="true" aria-label="录制动画">
          <h2>{recording?'正在录制':'录制动画'}</h2>
          {recording ? <>
            <progress max={editor.animation.duration} value={capture.frame??0}/>
            <p>{exportSpeed}× · {((capture.frame??0)/FPS/exportSpeed).toFixed(2)} / {exportSeconds.toFixed(2)} 秒</p>
            <button onClick={capture.cancel}>取消录制</button>
          </> : <>
            <label>录制倍速 <select value={editor.animation.recordingSpeed ?? 'follow'} onChange={ev=>{
              const value = ev.target.value;
              editor.update(a => ({...a, recordingSpeed:value === 'follow' ? undefined : Number(value)}));
            }}>
              <option value="follow">{state.speed > 0 ? '跟随播放' : '静止时按原速'}（{recordingSpeed(state.speed)}×）</option>
              <SpeedOptions value={editor.animation.recordingSpeed}/>
            </select></label>
            <div className="sim-time-field">自定义倍速
              <NumericSlider label="自定义录制倍速" value={exportSpeed} min={Math.min(0.01, exportSpeed)} rangeMax={4} step={0.01}
                onChange={speed => editor.update(a => ({...a, recordingSpeed:speed}))}/> ×
            </div>
            <p>{editor.animation.aspect} · 1080p · 30 fps · 预计成片 {exportSeconds.toFixed(2)} 秒</p>
            <fieldset><legend>参与录制的对象</legend>{objects(state).filter(o=>o.id!=='camera').map(o=><label key={o.id}>
              <input type="checkbox" checked={!editor.animation.excluded.includes(o.id)} onChange={ev=>{
                const include=ev.target.checked;
                editor.update(a=>({...a,excluded:include?a.excluded.filter(id=>id!==o.id):[...a.excluded,o.id]}));
              }}/>{o.id==='env'?'舞台背景':o.label}
            </label>)}</fieldset>
            <p>镜头跟随关键帧，从头播放到片尾。</p>
            <button onClick={closeRecordingDialog}>返回编辑</button>
            <button className="btn primary" onClick={()=>{
              if(capture.start(editor.animation,saveTitle.trim()||'舞台动画',exportSpeed))setRecordDialog(false);
            }}>开始录制</button>
          </>}
        </section>
      </div>}
      {capture.error && <div className="sim-record-error" role="alert">{capture.error} <button onClick={()=>capture.setError('')}>关闭</button></div>}
      <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </div>
  );
}
