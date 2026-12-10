import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useStudio } from '../store';
import { fmt } from '../three/StageView';
import { BrandHome } from './BrandHome';
import { saveProject } from './saveShortcut';

interface Props {
  tab: 'card' | 'stage' | 'script';
  onTab: (t: 'card' | 'stage' | 'script') => void;
  onHome?: () => void;
  /** 首页态：只保留品牌与全局功能入口，隐藏全部编辑控件 */
  home?: boolean;
}

export function TopBar({ tab, onTab, onHome, home = false }: Props) {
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

  // 首页是功能入口页：不展示任何与“当前项目编辑”相关的控件
  if (home) {
    return (
      <div className="topbar">
        <BrandHome />
        <button className="btn" onClick={() => setPanel('agentOpen', true)} title="粘贴脚本，调用 agent 自动分镜 (Ctrl+G)">
          ✦ AI 拆解
        </button>
        <Link className="btn" href="/library" title="牌库 / 导入导出 (Ctrl+K)">❐ 牌库</Link>
        <Link className="btn" href="/saves" title="浏览、整理、打开模拟器存档">▣ 存档</Link>
        <Link className="btn" href="/templates" title="浏览可复用模板，载入时自动复制副本">✧ 模板</Link>
        <Link className="btn" href="/styles" title="浏览和编辑卡牌正面样式">◈ 卡面样式</Link>
        <Link className="btn" href="/backs" title="按势力管理卡背">▦ 卡背</Link>
        <Link className="btn" href="/effects" title="浏览与预览全部可复用特效">✧ 卡牌特效</Link>
        <div className="spacer" />
        {/* 模拟器关键帧手册：入口放在首页顶部，不再占用模拟器舞台的顶栏 */}
        <a
          className="btn"
          href="/simulator/docs"
          target="_blank"
          rel="noreferrer"
          title="关键帧 JSON 手册：每种对象支持的属性、单位、取值与轨道示例"
        >
          ▤ 关键帧手册
        </a>
      </div>
    );
  }

  return (
    <div className="topbar">
      <BrandHome onNavigate={onHome} />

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
      <Link className="btn" href="/backs" title="按势力管理卡背">▦ 卡背</Link>
      <button className="btn" onClick={() => setUi({ inspector: !ui.inspector })} title="显示/隐藏检查器">
        {ui.inspector ? '◧' : '◨'}
      </button>
      <button className="btn" onClick={() => setUi({ timeline: !ui.timeline })} title="显示/隐藏时间轴">
        {ui.timeline ? '▤' : '▥'}
      </button>
      <button className="btn primary" disabled={!project} onClick={() => setPanel('exportOpen', true)}>
        导出
      </button>
      <button className="btn" disabled={!project || saving} onClick={() => void saveProject()} title="保存 (Ctrl+S)">
        保存
      </button>
      <span className="badge" style={{ marginLeft: 2 }}>{fmt(duration)}</span>
      {recording && <span className="badge warn">录制中</span>}
    </div>
  );
}
