import { useEffect, useState } from 'react';
import { useStudio } from '../store';
import { fmt } from '../three/StageView';
import { saveProjectToServer } from '../ui/persist';
import { toast } from './toast';

interface Props {
  tab: 'card' | 'stage' | 'script';
  onTab: (t: 'card' | 'stage' | 'script') => void;
}

export function TopBar({ tab, onTab }: Props) {
  const project = useStudio((s) => s.project);
  const mode = useStudio((s) => s.mode);
  const setMode = useStudio((s) => s.setMode);
  const dirty = useStudio((s) => s.dirty);
  const saving = useStudio((s) => s.saving);
  const lastSavedAt = useStudio((s) => s.lastSavedAt);
  const patchDeck = useStudio((s) => s.patchDeck);
  const setPanel = useStudio((s) => s.setPanel);
  const ui = useStudio((s) => s.ui);
  const setUi = useStudio((s) => s.setUi);
  const recording = useStudio((s) => s.recording);
  const duration = useStudio((s) => s.timeline?.duration ?? 0);
  const [title, setTitle] = useState(project?.title ?? '');

  useEffect(() => setTitle(project?.title ?? ''), [project?.id, project?.title]);

  const save = async () => {
    if (!project) return;
    useStudio.getState().setSaving(true);
    try {
      await saveProjectToServer(project);
      useStudio.getState().markSaved(new Date().toISOString());
      toast('已保存到项目库', 'ok');
    } catch (err) {
      toast(`保存失败：${(err as Error).message}`, 'error');
    } finally {
      useStudio.getState().setSaving(false);
    }
  };

  useEffect(() => {
    const handler = () => void save();
    document.addEventListener('stagecraft:save', handler);
    return () => document.removeEventListener('stagecraft:save', handler);
  });

  return (
    <div className="topbar">
      <div className="brand">
        <span className="brand-mark">史卡</span>
        <span className="brand-en">Stagecraft</span>
      </div>

      <input
        className="title-input"
        value={title}
        placeholder="未命名短片"
        onChange={(e) => {
          setTitle(e.target.value);
          patchDeck({ title: e.target.value });
        }}
        title="片名"
      />

      <span className="status-line">
        <span className={`dot ${dirty ? 'dirty' : ''}`} />
        {saving ? '保存中…' : dirty ? '有未保存修改' : lastSavedAt ? `已保存 ${new Date(lastSavedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}` : '本地草稿'}
      </span>

      <div className="seg" style={{ marginLeft: 6 }}>
        <button className={mode === 'compose' ? 'on' : ''} onClick={() => setMode('compose')}>编排</button>
        <button className={mode === 'present' ? 'on' : ''} onClick={() => setMode('present')}>放映</button>
      </div>

      <div className="spacer" />

      {mode === 'compose' && project && (
        <div className="seg">
          <button className={tab === 'card' ? 'on' : ''} onClick={() => onTab('card')}>卡牌</button>
          <button className={tab === 'stage' ? 'on' : ''} onClick={() => onTab('stage')}>舞台</button>
          <button className={tab === 'script' ? 'on' : ''} onClick={() => onTab('script')}>剧本</button>
        </div>
      )}

      <button className="btn" onClick={() => setPanel('agentOpen', true)} title="粘贴脚本，调用 agent 自动分镜 (Ctrl+G)">
        ✦ AI 拆解
      </button>
      <button className="btn" onClick={() => setPanel('libraryOpen', true)} title="牌库 / 导入导出 (Ctrl+K)">
        ❐ 牌库
      </button>
      <button className="btn" onClick={() => setUi({ inspector: !ui.inspector })} title="显示/隐藏检查器">
        {ui.inspector ? '◧' : '◨'}
      </button>
      <button className="btn" onClick={() => setUi({ timeline: !ui.timeline })} title="显示/隐藏时间轴">
        {ui.timeline ? '▤' : '▥'}
      </button>
      <button className="btn primary" disabled={!project} onClick={() => setPanel('exportOpen', true)}>
        导出
      </button>
      <button className="btn" disabled={!project || saving} onClick={save} title="保存 (Ctrl+S)">
        保存
      </button>
      <span className="badge" style={{ marginLeft: 2 }}>{fmt(duration)}</span>
      {recording && <span className="badge warn">录制中</span>}
    </div>
  );
}
