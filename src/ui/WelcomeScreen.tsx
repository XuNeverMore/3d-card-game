import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, type ProjectSummary, type SampleSummary, type SimulatorSaveSummary } from '../api';
import { openProject } from './persist';
import { deleteLocalDraft, listLocalDrafts, useStudio } from '../store';
import type { Project } from '../core/schema';
import { toast } from './toast';
import { localDemo } from '../core/demo';

export function WelcomeScreen() {
  const router = useRouter();
  const [samples, setSamples] = useState<SampleSummary[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [drafts, setDrafts] = useState<Project[]>([]);
  const [loading, setLoading] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [recentSave, setRecentSave] = useState<SimulatorSaveSummary | null>(null);
  const setPanel = useStudio((s) => s.setPanel);

  useEffect(() => {
    api.samples().then(setSamples).catch(() => setSamples([]));
    api.listProjects().then(setProjects).catch(() => setProjects([]));
    setDrafts(listLocalDrafts());
    // 最近修改过的一份存档：首页单独一张卡，点开即继续上次的舞台
    api.listSimulatorSaves()
      .then((list) => setRecentSave(list.length
        ? [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
        : null))
      .catch(() => setRecentSave(null));
  }, []);

  const loadProject = async (id: string, getPayload: () => Promise<unknown>) => {
    if (loading) return;
    setLoading(id);
    try {
      const payload = await getPayload();
      const res = openProject(payload);
      if (!res.ok) {
        toast(`项目载入失败：${res.issues[0]}`, 'error');
        return;
      }
      // 项目页是独立地址：载入后直接跳到 /project/[id]
      router.push(`/project/${encodeURIComponent(res.project!.id)}`);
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

  /** 删除首页项目：已保存的连服务端记录一起删，本机草稿一并清掉 */
  const removeProject = async (p: { id: string; title: string; saved: boolean }) => {
    if (deleting) return;
    const hint = p.saved ? '服务端项目与本机草稿都会移除' : '本机草稿将被移除';
    if (!confirm(`删除「${p.title}」？${hint}。`)) return;
    setDeleting(p.id);
    try {
      if (p.saved) {
        await api.deleteProject(p.id);
        setProjects((prev) => prev.filter((x) => x.id !== p.id));
      }
      deleteLocalDraft(p.id);
      setDrafts(listLocalDrafts());
      toast('已删除', 'ok');
    } catch (err) {
      toast(`删除失败：${(err as Error).message}`, 'error');
    } finally {
      setDeleting(null);
    }
  };

  // 服务端已保存项目 + 本机尚未保存的草稿（去重），都能从首页进入自己的独立页
  const savedIds = new Set(projects.map((p) => p.id));
  const myProjects = [
    ...projects.map((p) => ({
      id: p.id,
      title: p.title,
      blurb: `${p.cardCount} 张卡 · ${p.beatCount} 幕 · 约 ${Math.round(p.duration)} 秒`,
      badge: '已保存',
      saved: true,
      updatedAt: p.updatedAt ?? '',
    })),
    ...drafts.filter((d) => !savedIds.has(d.id)).map((d) => ({
      id: d.id,
      title: d.deck?.title || '未命名短片',
      blurb: `${d.deck?.cards?.length ?? 0} 张卡 · 本机草稿`,
      badge: '本地草稿',
      saved: false,
      updatedAt: d.updatedAt ?? '',
    })),
  ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'auto', background: 'radial-gradient(ellipse at 50% -10%, #241d13 0%, #0a0908 55%)' }}>
      <div style={{ maxWidth: 1080, margin: '0 auto', padding: '7vh 24px 60px' }}>
        <div>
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

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(188px, 1fr))', gap: 12, marginBottom: 36 }}>
          <ActionCard
            title="最近存档"
            desc={recentSave
              ? `继续「${recentSave.title}」· ${recentSave.cardCount} 张卡 · ${new Date(recentSave.updatedAt).toLocaleString('zh-CN', { hour12: false }).slice(5, 16)}`
              : '还没有模拟器存档，进入模拟器保存一份后会出现在这里'}
            glyph="↻"
            onClick={() => router.push(recentSave ? `/simulator/${encodeURIComponent(recentSave.id)}` : '/simulator')}
            accent="#7fb6a4"
          />
          <ActionCard
            title="模板库"
            desc="复用舞台母本：载入时自动复制一份新存档二次创作，模板本体永不被改写"
            glyph="✧"
            onClick={() => router.push('/templates')}
            accent="#9b8fd4"
          />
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
          <ActionCard
            title="卡面样式"
            desc="编辑卡牌正面：金线边框、右下角装饰物、姓名印章的位置与大小"
            glyph="◈"
            onClick={() => router.push('/styles')}
            accent="#9b8fd4"
          />
          <ActionCard
            title="程序插画"
            desc="程序化插画系列：极地星轨卡背代码预设、水墨配色与动态效果，应用到卡牌正反面、卡背或舞台背景"
            glyph="≋"
            onClick={() => router.push('/ink')}
            accent="#7fb6a4"
          />
          <ActionCard
            title="卡牌特效"
            desc="总览全部可复用特效，实时预览放大查看介绍与天气、战场粒子效果"
            glyph="✧"
            onClick={() => router.push('/effects')}
            accent="#c9a86a"
          />
          <ActionCard
            title="舞台模拟器"
            desc="独立的卡牌预览与特效运镜沙盘，适合快速试看卡牌、天气、白天黑夜与运镜"
            glyph="🎬"
            onClick={() => router.push('/simulator')}
            accent="#e0894f"
          />
          <ActionCard
            title="文字编辑器"
            desc="在模拟器舞台中预览文字：12 款字体、颜色字号、横竖排、描边阴影底色与出入场动画，保存为文字模板"
            glyph="文"
            onClick={() => router.push('/text-editor')}
            accent="#d4794a"
          />
          <ActionCard
            title="字体库"
            desc="Fontsource 简体中文 12 款字体：试排、分类筛选、复制导入语句与 CSS 片段"
            glyph="字"
            onClick={() => router.push('/fonts')}
            accent="#c9a86a"
          />
          <ActionCard
            title="图片库"
            desc="管理 16:9 / 3:4 / 4:3 / 2:3 画幅的封面、卡背与分镜背景图，可在模拟器中选用"
            glyph="▣"
            onClick={() => router.push('/images')}
            accent="#7fb6a4"
          />
        </div>

        <div className="panel-title" style={{ marginBottom: 12 }}>我的项目</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px,1fr))', gap: 14, marginBottom: 44 }}>
          {myProjects.map((p) => (
            <div key={p.id} className="deck-card" onClick={() => router.push(`/project/${encodeURIComponent(p.id)}`)}>
              <div className="deck-cover" style={{ background: 'linear-gradient(140deg,#2c2638,#101018 70%)' }}>
                <div className="deck-cover-title">{p.title}</div>
              </div>
              <div className="deck-meta">
                <div className="deck-name">{p.title}</div>
                <div className="deck-sub">{p.blurb}</div>
                <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                  <span className={`badge ${p.badge === '已保存' ? 'ok' : 'warn'}`}>{p.badge}</span>
                </div>
              </div>
              <div className="deck-actions" style={{ display: 'flex', gap: 8 }}>
                <button className="btn small primary">打开项目 →</button>
                <button className="btn small danger" disabled={deleting === p.id}
                  onClick={(e) => { e.stopPropagation(); void removeProject(p); }}>
                  {deleting === p.id ? '删除中…' : '删除'}
                </button>
              </div>
            </div>
          ))}
          {myProjects.length === 0 && (
            <div className="empty" style={{ gridColumn: '1/-1' }}>
              还没有项目。从上面的入口开始创作，项目会自动出现在这里。
            </div>
          )}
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
  </div>
  );
}

function ActionCard({ title, desc, glyph, onClick, accent }: { title: string; desc: string; glyph: string; onClick: () => void; accent: string }) {
  return (
    <div
      onClick={onClick}
      style={{
        border: '1px solid var(--line)', borderRadius: 12, padding: '16px 15px', cursor: 'pointer',
        background: 'linear-gradient(160deg, rgba(255,255,255,.025), rgba(0,0,0,.2))',
        transition: 'all .18s',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = accent; e.currentTarget.style.transform = 'translateY(-2px)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--line)'; e.currentTarget.style.transform = 'none'; }}
    >
      <div style={{ fontSize: 19, color: accent, marginBottom: 8 }}>{glyph}</div>
      <div style={{ fontFamily: 'var(--font-serif)', fontSize: 14.5, letterSpacing: 1.5, marginBottom: 5 }}>{title}</div>
      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', lineHeight: 1.6 }}>{desc}</div>
    </div>
  );
}
