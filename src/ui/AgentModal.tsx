import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, type AgentResult, type AgentStatus } from '../api';
import { useStudio } from '../store';
import { openProject } from './persist';
import { toast } from './toast';
import { parseProject } from '../core/validate';
import { DEFAULT_RULES_TEXT } from '../core/schemaText';

interface Props { onClose: () => void }

const DEMO_SCRIPT = `【玄武门之变】

武德九年六月初四，长安城的天还没亮。
秦王李世民带着长孙无忌、尉迟敬德等人，埋伏在玄武门之内。
太子李建成与齐王李元吉奉诏入宫，行至临湖殿，忽觉气氛不对，拨马欲回。
李世民纵马而出，一箭射穿了兄长的喉咙。
尉迟敬德率骑兵赶到，将李元吉斩于马下。
三天后，李世民被立为太子；两个月后，高祖禅位，贞观之治自此开始。
史书写下四个字：玄武门，血。`;

type Phase = 'idle' | 'running' | 'done' | 'error';

export function AgentModal({ onClose }: Props) {
  const router = useRouter();
  const [script, setScript] = useState(DEMO_SCRIPT);
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('auto');
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [rules, setRules] = useState(DEFAULT_RULES_TEXT);
  const [showRules, setShowRules] = useState(false);
  const [reuseLibrary, setReuseLibrary] = useState(true);
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<AgentResult | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ cards: number; beats: number; title: string; seconds: number } | null>(null);
  const [pending, setPending] = useState<unknown>(null);
  const started = useRef(0);

  useEffect(() => {
    api.agentStatus()
      .then((s) => {
        setStatus(s);
        if (s.rules) setRules(s.rules);
        const best = s.candidates.find((c) => c.available);
        if (best) setProvider(best.id);
      })
      .catch(() => setStatus({ candidates: [], preferred: 'auto', rules: DEFAULT_RULES_TEXT }));
  }, []);

  const run = async () => {
    if (script.trim().length < 20) {
      toast('脚本太短了', 'warn');
      return;
    }
    setPhase('running');
    setIssues([]);
    setResult(null);
    started.current = Date.now();
    try {
      let catalog: { id: string; kind: string; name: string; summary?: string }[] = [];
      if (reuseLibrary) {
        try {
          const decks = await api.listDecks();
          catalog = decks.flatMap((d) => d.cards.map((c) => ({ id: c.id, kind: c.kind, name: c.name, summary: c.summary }))).slice(0, 60);
        } catch { /* 牌库不可用则忽略 */ }
      }
      const res = await api.agentGenerate({ script, provider, catalog, title: title || undefined, rules: showRules ? rules : undefined });
      setResult(res);
      const parsed = parseProject(res.payload);
      setPending(res.payload);
      if (parsed.ok && parsed.project) {
        setPreview({
          cards: parsed.project.deck.cards.length,
          beats: parsed.project.script.beats.length,
          title: parsed.project.deck.title,
          seconds: parsed.project.script.beats.reduce((s, b) => s + b.duration, 0),
        });
        setPhase('done');
      } else {
        setIssues(parsed.issues);
        setPhase('error');
      }
    } catch (err) {
      toast(`生成失败：${(err as Error).message}`, 'error');
      setPhase('error');
      setIssues([(err as Error).message]);
    }
  };

  const apply = (replace: boolean) => {
    if (!pending) return;
    const payload = structuredClone(pending) as Record<string, unknown>;
    const cur = useStudio.getState().project;
    if (!replace && cur) {
      // 保留当前剧本，只替换牌组；仍留在同一个项目页
      (payload as { script?: unknown }).script = cur.script;
      payload.id = cur.id;
    } else {
      payload.id = `proj-${Date.now().toString(36)}`;
    }
    const res = openProject(payload);
    if (res.ok) {
      toast('已生成短片，正在打开项目…', 'ok');
      onClose();
      router.push(`/project/${encodeURIComponent(res.project!.id)}`);
    } else {
      setIssues(res.issues);
      setPhase('error');
    }
  };

  const saveDeckOnly = async () => {
    if (!pending) return;
    const p = pending as { deck?: unknown };
    if (!p.deck) return;
    try {
      await api.saveDeck(p.deck);
      toast('牌组已存入牌库，可复用', 'ok');
    } catch (err) {
      toast(`入库存失败：${(err as Error).message}`, 'error');
    }
  };

  const providers = status?.candidates ?? [];
  const anyAvailable = providers.some((p) => p.available);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="modal-title">用脚本生成卡牌短片</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 4 }}>
              粘贴历史脚本 → 调用本地 agent 拆解成卡牌与分镜 → 一键进入 3D 沙盘
            </div>
          </div>
          <button className="close-x" onClick={onClose}>×</button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 20 }}>
            <div>
              <div className="field">
                <div className="field-label">片名（可选，留空由脚本推断）</div>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：玄武门之变" />
              </div>
              <div className="field">
                <div className="field-label">
                  历史脚本
                  <span style={{ color: 'var(--text-faint)' }}>{script.length} 字</span>
                </div>
                <textarea
                  rows={13}
                  value={script}
                  onChange={(e) => setScript(e.target.value)}
                  placeholder="把整段脚本粘进来：人物、时间、地点、关键事件。" 
                />
                <div className="hint">脚本越具体（人名、地名、时间、关键动作），拆出的卡牌越准确。</div>
              </div>
            </div>

            <div>
              <div className="field-label">执行引擎</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {providers.map((p) => (
                  <label
                    key={p.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 9, padding: '8px 10px', borderRadius: 7,
                      border: `1px solid ${provider === p.id ? 'var(--gold)' : 'var(--line)'}`,
                      background: provider === p.id ? '#231c12' : 'var(--panel-2)',
                      cursor: p.available ? 'pointer' : 'not-allowed', opacity: p.available ? 1 : 0.5,
                    }}
                  >
                    <input
                      type="radio"
                      checked={provider === p.id}
                      disabled={!p.available}
                      onChange={() => setProvider(p.id)}
                      style={{ width: 13, height: 13, accentColor: '#c9a86a' }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5 }}>{p.label}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.detail || '—'}
                      </div>
                    </div>
                    <span className={`badge ${p.available ? 'ok' : ''}`}>{p.available ? '可用' : '不可用'}</span>
                  </label>
                ))}
                {providers.length === 0 && (
                  <div className="hint">正在检测本地 CLI…（codex / claude / AGENT_BIN）</div>
                )}
              </div>

              {!anyAvailable && (
                <div style={{
                  marginTop: 10, padding: '10px 12px', borderRadius: 8, border: '1px solid #3d3320',
                  background: '#1b160e', fontSize: 11.5, lineHeight: 1.75, color: '#c9b896',
                }}>
                  没有检测到 agent 也能用：会自动走<strong>本地规则拆解器</strong>，生成一份结构正确、可直接播放的草稿。
                  想接 codex / claude：在服务器环境里安装 CLI 并登录，或设置
                  <code style={{ color: 'var(--gold)' }}> AGENT_API_KEY</code>（OpenAI 兼容接口）。
                </div>
              )}

              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--text-dim)', alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={reuseLibrary} onChange={(e) => setReuseLibrary(e.target.checked)} style={{ width: 13, height: 13, accentColor: '#c9a86a' }} />
                  复用牌库中已有的卡（同名人物不会重复造卡）
                </label>
                <button className="btn small ghost" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => setShowRules((v) => !v)}>
                  {showRules ? '收起提示词规则 ↑' : '查看 / 编辑 agent 提示词规则 ↓'}
                </button>
                {showRules && (
                  <textarea
                    rows={10}
                    value={rules}
                    onChange={(e) => setRules(e.target.value)}
                    style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11, lineHeight: 1.6 }}
                  />
                )}
              </div>
            </div>
          </div>

          {phase === 'running' && (
            <div style={{ marginTop: 18, padding: 14, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel-2)', display: 'flex', gap: 12, alignItems: 'center' }}>
              <span className="spin" style={{ display: 'inline-block', fontSize: 16 }}>◌</span>
              <div>
                <div style={{ fontSize: 12.5 }}>正在拆解剧本…</div>
                <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>本地 CLI 通常 20–90 秒；离线规则引擎 &lt;1 秒。</div>
              </div>
            </div>
          )}

          {phase === 'done' && preview && result && (
            <div style={{ marginTop: 18 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                <span className="badge ok">来源：{sourceLabel(result.source)}</span>
                <span className="badge">{preview.cards} 张卡</span>
                <span className="badge">{preview.beats} 幕</span>
                <span className="badge">约 {Math.round(preview.seconds)} 秒</span>
                {result.trace?.filter((t) => t.status === 'error').map((t, i) => (
                  <span key={i} className="badge warn">{t.provider} 失败</span>
                ))}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-dim)' }}>「{preview.title}」已就绪。</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button className="btn primary" onClick={() => apply(true)}>载入并播放 →</button>
                <button className="btn" onClick={saveDeckOnly}>只存入牌库</button>
              </div>
            </div>
          )}

          {phase === 'error' && (
            <div style={{ marginTop: 18, padding: 12, border: '1px solid #4a2a26', background: '#1e1210', borderRadius: 8 }}>
              <div style={{ fontSize: 12.5, color: '#f0b2a8', marginBottom: 6 }}>生成的 JSON 没有通过校验</div>
              {issues.slice(0, 6).map((is, i) => (
                <div key={i} style={{ fontSize: 11, color: '#c9a094', fontFamily: 'ui-monospace, monospace' }}>{is}</div>
              ))}
              <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                <button className="btn small" onClick={run}>重试</button>
                {pending !== null && <button className="btn small" onClick={() => apply(true)}>仍然尝试载入</button>}
              </div>
            </div>
          )}

          {result?.trace?.length ? (
            <details style={{ marginTop: 14 }}>
              <summary style={{ fontSize: 11, color: 'var(--text-faint)', cursor: 'pointer' }}>执行日志</summary>
              <pre className="code" style={{ marginTop: 8 }}>
                {result.trace.map((t) => `${t.provider.padEnd(8)} ${t.status.padEnd(12)} ${t.ms ? `${t.ms}ms` : ''} ${t.message ?? ''}`).join('\n')}
              </pre>
            </details>
          ) : null}

          {result?.prompt ? (
            <details style={{ marginTop: 8 }}>
              <summary style={{ fontSize: 11, color: 'var(--text-faint)', cursor: 'pointer' }}>发给 agent 的完整提示词</summary>
              <pre className="code" style={{ marginTop: 8 }}>{result.prompt}</pre>
            </details>
          ) : null}
        </div>

        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" onClick={run} disabled={phase === 'running'}>
            {phase === 'running' ? '生成中…' : '开始生成'}
          </button>
        </div>
      </div>
    </div>
  );
}

function sourceLabel(src: string): string {
  return { codex: 'Codex CLI', claude: 'Claude Code', custom: '自定义 CLI', openai: 'HTTP 接口', local: '本地规则引擎' }[src] ?? src;
}
