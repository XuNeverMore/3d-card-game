import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStudio } from './store';
import { Player, toggle, seek, pause, transport } from './player';
import { StageView } from './three/StageView';
import { TopBar } from './ui/TopBar';
import { BrandHome } from './ui/BrandHome';
import { CardListPanel } from './ui/CardListPanel';
import { Inspector } from './ui/Inspector';
import { Timeline } from './ui/Timeline';
import { AgentModal } from './ui/AgentModal';
import { ExportModal } from './ui/ExportModal';
import { ShortcutsModal } from './ui/ShortcutsModal';
import { WelcomeScreen } from './ui/WelcomeScreen';
import { useToast } from './ui/toast';
import { bindSaveShortcut } from './ui/saveShortcut';
import { loadProjectById } from './ui/persist';
import { focusBus } from './three/bus';

/** 首页传空 projectId；项目页由 /project/[id] 传入，各自独立地址 */
export function App({ projectId }: { projectId?: string }) {
  const router = useRouter();
  const ui = useStudio((s) => s.ui);
  const mode = useStudio((s) => s.mode);
  const setMode = useStudio((s) => s.setMode);
  const toasts = useToast((s) => s.items);
  const libraryOpen = useStudio((s) => s.libraryOpen);
  const agentOpen = useStudio((s) => s.agentOpen);
  const exportOpen = useStudio((s) => s.exportOpen);
  const shortcutsOpen = useStudio((s) => s.shortcutsOpen);
  const setPanel = useStudio((s) => s.setPanel);
  const recording = useStudio((s) => s.recording);
  const [inspectorTab, setInspectorTab] = useState<'card' | 'stage' | 'script'>('card');
  const [loadState, setLoadState] = useState<'home' | 'loading' | 'ready' | 'error'>(projectId ? 'loading' : 'home');
  const [loadIssues, setLoadIssues] = useState<string[]>([]);
  const editable = loadState === 'ready';

  // 项目页按 id 恢复自己的草稿/服务端版本；首页不加载任何项目
  useEffect(() => {
    if (!projectId) {
      setLoadState('home');
      return;
    }
    let alive = true;
    setLoadState('loading');
    setLoadIssues([]);
    void loadProjectById(projectId).then((res) => {
      if (!alive) return;
      if (res.ok) setLoadState('ready');
      else {
        setLoadIssues(res.issues);
        setLoadState('error');
      }
    });
    return () => { alive = false; };
  }, [projectId]);

  useEffect(() => {
    if (!libraryOpen) return;
    pause();
    setPanel('libraryOpen', false);
    router.push('/library');
  }, [libraryOpen, router, setPanel]);

  // 键盘快捷键
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable;
      if (typing) {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (editable) document.dispatchEvent(new CustomEvent('stagecraft:save'));
        return;
      }
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPanel('libraryOpen', true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setPanel('agentOpen', true);
        return;
      }
      switch (e.key) {
        case ' ':
          e.preventDefault();
          if (editable) toggle();
          break;
        case 'ArrowRight':
          if (!editable) break;
          e.preventDefault();
          seek(transport.time + (e.shiftKey ? 5 : 1));
          break;
        case 'ArrowLeft':
          if (!editable) break;
          e.preventDefault();
          seek(transport.time - (e.shiftKey ? 5 : 1));
          break;
        case 'Home':
          if (editable) seek(0);
          break;
        case 'End':
          if (editable) seek(useStudio.getState().timeline?.duration ?? 0);
          break;
        case 'p':
        case 'P':
          if (editable) setMode(mode === 'present' ? 'compose' : 'present');
          break;
        case 'f':
        case 'F':
          if (!editable) return;
          if (document.fullscreenElement) document.exitFullscreen();
          else document.documentElement.requestFullscreen?.();
          break;
        case 'Escape':
          if (shortcutsOpen) {
            setPanel('shortcutsOpen', false);
            break;
          }
          if (focusBus.request) {
            focusBus.clear();
            break;
          }
          break;
        case '?':
          setPanel('shortcutsOpen', true);
          break;
        case '1':
          setInspectorTab('card');
          break;
        case '2':
          setInspectorTab('stage');
          break;
        case '3':
          setInspectorTab('script');
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, setMode, editable, shortcutsOpen, setPanel]);

  useEffect(() => {
    document.body.classList.toggle('recording', recording);
    return () => document.body.classList.remove('recording');
  }, [recording]);

  // 保存快捷键：放映/全屏时 TopBar 不在，由 App 统一兜住
  useEffect(() => bindSaveShortcut(), []);

  // 讲解（ⓘ）打开时暂停播放
  useEffect(() => focusBus.subscribe(() => {
    if (focusBus.request && useStudio.getState().playing) useStudio.getState().setPlaying(false);
  }), []);

  const closeAll = useCallback(() => {
    setPanel('libraryOpen', false);
    setPanel('agentOpen', false);
    setPanel('exportOpen', false);
    setPanel('shortcutsOpen', false);
  }, [setPanel]);

  // 返回主页的清理动作：BrandHome 负责跳转，这里只收拾播放/聚焦/模式状态
  const goHome = useCallback(() => {
    pause();
    focusBus.clear();
    setMode('compose');
  }, [setMode]);

  const toastsView = (
    <div className="toast-wrap">
      {toasts.map((t) => (
        <div key={t.id} className="toast" style={{
          borderColor: t.tone === 'error' ? '#5a2b26' : t.tone === 'warn' ? '#4a3a22' : t.tone === 'ok' ? '#2c4a3f' : '#3b342a',
          color: t.tone === 'error' ? '#f0b2a8' : t.tone === 'ok' ? '#b7e3d2' : undefined,
        }}>
          <span>{t.text}</span>
          {t.action && (
            <button
              className="btn ghost small"
              style={{ marginLeft: 10 }}
              onClick={() => { t.action?.run(); useToast.getState().drop(t.id); }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );

  // 首页：功能入口页，没有项目上下文
  if (loadState === 'home') {
    return (
      <div className="app">
        <TopBar home tab={inspectorTab} onTab={setInspectorTab} />
        <WelcomeScreen />
        {agentOpen && <AgentModal onClose={closeAll} />}
        {shortcutsOpen && <ShortcutsModal onClose={closeAll} />}
        {toastsView}
      </div>
    );
  }

  if (loadState === 'loading') {
    return (
      <div className="boot-screen">
        <div className="boot-glyph">史</div>
        <div className="boot-text">正在展开项目…</div>
      </div>
    );
  }

  if (loadState === 'error') {
    return (
      <div className="boot-screen">
        <div className="boot-glyph">!</div>
        <div className="boot-text">项目载入失败</div>
        {loadIssues.slice(0, 3).map((issue, i) => (
          <div key={i} style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 8 }}>{issue}</div>
        ))}
        <BrandHome onNavigate={goHome} />
      </div>
    );
  }

  return (
    <div className="app">
      <Player />
      <TopBar onTab={setInspectorTab} tab={inspectorTab} onHome={goHome} />
      {mode === 'present' ? (
        <div className="workspace present">
          <StageView />
        </div>
      ) : (
        <div className={`workspace ${ui.inspector ? '' : 'no-inspector'} ${ui.timeline ? '' : 'no-timeline'}`}>
          <CardListPanel />
          <StageView />
          {ui.inspector && <Inspector tab={inspectorTab} onTab={setInspectorTab} />}
          {ui.timeline && <Timeline />}
        </div>
      )}

      {agentOpen && <AgentModal onClose={closeAll} />}
      {exportOpen && <ExportModal onClose={closeAll} />}
      {shortcutsOpen && <ShortcutsModal onClose={closeAll} />}

      {toastsView}
    </div>
  );
}
