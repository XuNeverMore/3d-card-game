import { useEffect, useState } from 'react';
import { api, type SampleSummary } from '../api';
import { openProject, saveProjectToServer } from './persist';
import { useStudio } from '../store';
import { toast } from './toast';
import { localDemo } from '../core/demo';

export function WelcomeScreen() {
  const [samples, setSamples] = useState<SampleSummary[]>([]);
  const [loading, setLoading] = useState<string | null>(null);
  const setPanel = useStudio((s) => s.setPanel);

  useEffect(() => {
    api.samples().then(setSamples).catch(() => setSamples([]));
  }, []);

  const loadProject = async (id: string, getPayload: () => Promise<unknown>) => {
    if (loading) return;
    setLoading(id);
    const current = useStudio.getState();
    const previous = current.project;
    try {
      const payload = await getPayload();
      if (useStudio.getState().project !== previous) return;
      if (previous && (current.dirty || !current.lastSavedAt)) {
        try {
          await saveProjectToServer(previous);
        } catch {
          toast('当前草稿保存失败，请重试，或点「继续编辑」返回草稿', 'error');
          return;
        }
      }
      if (useStudio.getState().project !== previous) return;
      const res = openProject(payload);
      if (!res.ok) toast(`项目载入失败：${res.issues[0]}`, 'error');
    } catch {
      toast('项目载入失败，请重试', 'error');
    } finally {
      setLoading(null);
    }
  };
  const openSample = (id: string) => loadProject(id, async () => {
    const sample = await api.sample(id);
    return { ...(sample.project as object), id: `proj-${id}-${Date.now().toString(36)}` };
  });

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'auto', background: 'radial-gradient(ellipse at 50% -10%, #241d13 0%, #0a0908 55%)' }}>
      <div style={{ maxWidth: 1080, margin: '0 auto', padding: '7vh 28px 60px' }}>
        <div style={{ textAlign: 'center', marginBottom: 54 }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 64, letterSpacing: '0.3em', background: 'linear-gradient(100deg,#f0d9a8,#c9a86a 50%,#8b6b39)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', marginBottom: 10 }}>
            史卡
          </div>
          <div style={{ letterSpacing: '0.55em', fontSize: 12, color: 'var(--text-faint)', textTransform: 'uppercase', marginBottom: 22 }}>
            Stagecraft · 历史卡牌短片工作台
          </div>
          <p style={{ maxWidth: 620, margin: '0 auto', color: 'var(--text-dim)', lineHeight: 1.9, fontSize: 13.5 }}>
            把历史脚本拆成一张张卡牌，在俯瞰的 3D 沙盘上排布、放大讲解、下雨点火的，
            最后录成一条可以直接发布的短片。
          </p>
          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text-faint)' }}>
            {['脚本 → 卡牌 → 分镜', '点头牌放大看长简介', '12 种可复用特效', '横屏 / 竖屏一键切', '录完直接发'].map((x) => (
              <span key={x} className="badge">{x}</span>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, marginBottom: 44 }}>
          <ActionCard
            title="从脚本开始"
            desc="粘贴一段历史脚本，调用 codex / claude 自动拆成卡牌与分镜"
            glyph="✦"
            onClick={() => setPanel('agentOpen', true)}
            accent="#c9a86a"
          />
          <ActionCard
            title="从牌库开始"
            desc="使用已复用的牌组：赤壁之战、玄武门、甲午海战…"
            glyph="❐"
            onClick={() => setPanel('libraryOpen', true)}
            accent="#7fb6a4"
          />
          <ActionCard
            title="空白新片"
            desc="自己一张张摆卡，适合已经想好构图的人"
            glyph="＋"
            onClick={() => void loadProject('blank', async () => localDemo())}
            accent="#d4794a"
          />
        </div>

        <div className="panel-title" style={{ marginBottom: 12 }}>内置样例</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px,1fr))', gap: 14 }}>
          {samples.map((s) => (
            <div key={s.id} className="deck-card" onClick={() => openSample(s.id)}>
              <div className="deck-cover" style={{ background: 'linear-gradient(140deg,#4a2a1c,#1a0f0a 70%)' }}>
                <div className="deck-cover-title">{s.title}</div>
              </div>
              <div className="deck-meta">
                <div className="deck-name">{s.title}</div>
                <div className="deck-sub">{s.blurb}</div>
                <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                  <span className="badge">{s.cards} 张卡</span>
                  <span className="badge">{s.beats} 幕</span>
                </div>
              </div>
              <div className="deck-actions">
                <button className="btn small primary" disabled={loading === s.id}>
                  {loading === s.id ? '载入中…' : '载入样例'}
                </button>
              </div>
            </div>
          ))}
          {samples.length === 0 && (
            <div className="empty" style={{ gridColumn: '1/-1' }}>
              服务端未连接。仍可使用「空白新片」或导入 JSON 开始。
            </div>
          )}
        </div>

        <div style={{ marginTop: 48, display: 'flex', gap: 18, justifyContent: 'center', fontSize: 11.5, color: 'var(--text-faint)' }}>
          <span><span className="kbd">空格</span> 播放</span>
          <span><span className="kbd">P</span> 放映</span>
          <span><span className="kbd">Ctrl</span>+<span className="kbd">K</span> 牌库</span>
          <span><span className="kbd">Ctrl</span>+<span className="kbd">G</span> AI 拆解</span>
          <span><span className="kbd">?</span> 全部快捷键</span>
        </div>
      </div>
    </div>
  );
}

function ActionCard({ title, desc, glyph, onClick, accent }: { title: string; desc: string; glyph: string; onClick: () => void; accent: string }) {
  return (
    <div
      onClick={onClick}
      style={{
        border: '1px solid var(--line)', borderRadius: 14, padding: '22px 20px', cursor: 'pointer',
        background: 'linear-gradient(160deg, rgba(255,255,255,.025), rgba(0,0,0,.2))',
        transition: 'all .18s',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = accent; e.currentTarget.style.transform = 'translateY(-2px)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--line)'; e.currentTarget.style.transform = 'none'; }}
    >
      <div style={{ fontSize: 24, color: accent, marginBottom: 10 }}>{glyph}</div>
      <div style={{ fontFamily: 'var(--font-serif)', fontSize: 17, letterSpacing: 2, marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.7 }}>{desc}</div>
    </div>
  );
}
