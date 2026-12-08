import { useCallback, useEffect, useState } from 'react';
import { useStudio } from './store';
import { Player, toggle, seek, pause, transport } from './player';
import { StageView } from './three/StageView';
import { TopBar } from './ui/TopBar';
import { CardListPanel } from './ui/CardListPanel';
import { Inspector } from './ui/Inspector';
import { Timeline } from './ui/Timeline';
import { LibraryModal } from './ui/LibraryModal';
import { AgentModal } from './ui/AgentModal';
import { ExportModal } from './ui/ExportModal';
import { ShortcutsModal } from './ui/ShortcutsModal';
import { WelcomeScreen } from './ui/WelcomeScreen';
import { useToast } from './ui/toast';
import { bindSaveShortcut } from './ui/saveShortcut';
import { parseProject } from './core/validate';
import { focusBus } from './three/bus';

export function App() {
  const project = useStudio((s) => s.project);
  const hasProject = Boolean(project);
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
  const [homeProjectId, setHomeProjectId] = useState<string | null>(null);
  const showHome = !project || homeProjectId === project.id;

  // 首次进入：恢复本地草稿（关闭浏览器也不会丢创作）
  useEffect(() => {
    if (useStudio.getState().project) return;
    try {
      const raw = localStorage.getItem('stagecraft.project.v1');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const res = parseProject(parsed);
      if (res.ok && res.project) {
        useStudio.getState().setProject(res.project);
        useStudio.setState({ dirty: false });
      }
    } catch {
      /* 草稿损坏则忽略 */
    }
  }, []);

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
        document.dispatchEvent(new CustomEvent('stagecraft:save'));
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
          if (!showHome) toggle();
          break;
        case 'ArrowRight':
          e.preventDefault();
          seek(transport.time + (e.shiftKey ? 5 : 1));
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seek(transport.time - (e.shiftKey ? 5 : 1));
          break;
        case 'Home':
          seek(0);
          break;
        case 'End':
          seek(useStudio.getState().timeline?.duration ?? 0);
          break;
        case 'p':
        case 'P':
          setMode(mode === 'present' ? 'compose' : 'present');
          break;
        case 'f':
        case 'F':
          if (!hasProject) return;
          if (document.fullscreenElement) document.exitFullscreen();
          else document.documentElement.requestFullscreen?.();
          break;
        case 'Escape':
          if (shortcutsOpen) {
            setPanel('shortcutsOpen', false);
            break;
          }
          // 逐个关掉最上面的一层：先收简介，再退全屏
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
  }, [mode, setMode, hasProject, showHome, shortcutsOpen, setPanel]);

  useEffect(() => {
    document.body.classList.toggle('recording', recording);
    return () => document.body.classList.remove('recording');
  }, [recording]);

  // 保存快捷键：放映/全屏时 TopBar 不在，由 App 统一兜住
  useEffect(() => bindSaveShortcut(), []);

  // 讲解（ⓘ）打开时暂停播放：用户要看的是这一张卡的简介，不该让时间轴把镜头抢走
  useEffect(() => focusBus.subscribe(() => {
    if (focusBus.request && useStudio.getState().playing) useStudio.getState().setPlaying(false);
  }), []);

  const closeAll = useCallback(() => {
    setPanel('libraryOpen', false);
    setPanel('agentOpen', false);
    setPanel('exportOpen', false);
    setPanel('shortcutsOpen', false);
  }, [setPanel]);

  return (
    <div className="app">
      <Player />
      <TopBar
        onTab={setInspectorTab}
        tab={inspectorTab}
        onHome={!showHome && project ? () => {
          pause();
          focusBus.clear();
          setMode('compose');
          setHomeProjectId(project.id);
        } : undefined}
        onResume={showHome && project ? () => setHomeProjectId(null) : undefined}
      />
      {!showHome ? (
        mode === 'present' ? (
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
        )
      ) : (
        <WelcomeScreen />
      )}

      {libraryOpen && <LibraryModal onClose={closeAll} />}
      {agentOpen && <AgentModal onClose={closeAll} />}
      {exportOpen && <ExportModal onClose={closeAll} />}
      {shortcutsOpen && <ShortcutsModal onClose={closeAll} />}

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
    </div>
  );
}
