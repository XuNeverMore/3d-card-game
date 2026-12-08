import { useRef } from 'react';
import { useStudio } from '../store';
import {
  ASPECTS, ASPECT_META,
  CAMERA_META, CAMERA_PRESETS, LAYOUT_META, LAYOUTS, PALETTE_META, PALETTES,
  TERRAIN_META, TERRAINS, TIME_META, TIMES, WEATHER_META, WEATHERS,
  type Card, type CardKind, type Stage,
} from '../core/schema';
import { CARD_KIND_META, CARD_KINDS, KIND_GLYPH } from './kindMeta';
import { BeatEditor } from './BeatEditor';
import { beatLabel } from './beatLabel';
import { toast } from './toast';

interface Props {
  tab: 'card' | 'stage' | 'script';
  onTab: (t: 'card' | 'stage' | 'script') => void;
}

export function Inspector({ tab, onTab }: Props) {
  const project = useStudio((s) => s.project);
  const selectedCardId = useStudio((s) => s.selectedCardId);
  const selectedBeatId = useStudio((s) => s.selectedBeatId);
  const card = project?.deck.cards.find((c) => c.id === selectedCardId) ?? null;
  const beat = project?.script.beats.find((b) => b.id === selectedBeatId) ?? null;

  return (
    <div className="panel right">
      <div className="panel-head">
        <div className="seg" style={{ width: '100%' }}>
          <button className={tab === 'card' ? 'on' : ''} style={{ flex: 1 }} onClick={() => onTab('card')}>卡牌</button>
          <button className={tab === 'stage' ? 'on' : ''} style={{ flex: 1 }} onClick={() => onTab('stage')}>舞台</button>
          <button className={tab === 'script' ? 'on' : ''} style={{ flex: 1 }} onClick={() => onTab('script')}>剧本</button>
        </div>
      </div>
      <div className="panel-body" style={{ padding: 0 }}>
        {tab === 'card' && (card ? <CardEditor card={card} /> : <div className="empty">未选中卡牌<br />在左侧选择一张卡开始编辑</div>)}
        {tab === 'stage' && <StageEditor />}
        {tab === 'script' && (beat ? <BeatEditor beat={beat} /> : <ScriptOverview />)}
      </div>
    </div>
  );
}

/* ------------------------------ 卡牌编辑 ------------------------------ */

function CardEditor({ card }: { card: Card }) {
  const patchCard = useStudio((s) => s.patchCard);
  const removeCard = useStudio((s) => s.removeCard);
  const duplicateCard = useStudio((s) => s.duplicateCard);
  const jumpToCard = useStudio((s) => s.jumpToCard);
  const setPanel = useStudio((s) => s.setPanel);
  const project = useStudio((s) => s.project);
  const set = (patch: Partial<Card>) => patchCard(card.id, patch);
  const usedInScript = (project?.script.beats ?? []).some((b) => (b as { cardId?: string }).cardId === card.id);

  return (
    <>
      <div className="section">
        <div className="section-title">身份</div>
        <div className="field">
          <div className="field-label">卡名 <span style={{ color: 'var(--text-faint)' }}>{card.name.length}/12</span></div>
          <input value={card.name} maxLength={12} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="grid-2">
          <div className="field">
            <div className="field-label">类型</div>
            <select value={card.kind} onChange={(e) => set({ kind: e.target.value as CardKind })}>
              {CARD_KINDS.map((k) => (
                <option key={k} value={k}>{KIND_GLYPH[k]} {CARD_KIND_META[k].label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <div className="field-label">强调色</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="color"
                value={card.color ?? '#8a5a3b'}
                onChange={(e) => set({ color: e.target.value })}
                style={{ width: 38, height: 34, padding: 2, cursor: 'pointer' }}
              />
              <input value={card.color ?? ''} placeholder="自动" onChange={(e) => set({ color: e.target.value || undefined })} />
            </div>
          </div>
        </div>
        <div className="field">
          <div className="field-label">副标题 / 官职</div>
          <input value={card.subtitle ?? ''} maxLength={24} placeholder="例如：汉丞相 · 魏王" onChange={(e) => set({ subtitle: e.target.value })} />
        </div>
        <div className="field">
          <div className="field-label">年代</div>
          <input value={card.era ?? ''} maxLength={22} placeholder="例如：东汉 · 155—220 年" onChange={(e) => set({ era: e.target.value })} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <div className="field-label">标签（逗号分隔，最多 4 个显示）</div>
          <input
            value={(card.tags ?? []).join('、')}
            placeholder="枭雄、统帅"
            onChange={(e) => set({ tags: e.target.value.split(/[、,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 6) })}
          />
        </div>
      </div>

      <div className="section">
        <div className="section-title">卡面文字</div>
        <div className="field">
          <div className="field-label">一句话 <span style={{ color: 'var(--text-faint)' }}>{(card.summary ?? '').length}/60</span></div>
          <textarea
            rows={2}
            value={card.summary ?? ''}
            maxLength={60}
            placeholder="18~34 字最佳，会显示在卡面中央"
            onChange={(e) => set({ summary: e.target.value })}
          />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <div className="field-label">详细简介（放大讲解时显示）<span style={{ color: 'var(--text-faint)' }}>{(card.details ?? '').length}</span></div>
          <textarea
            rows={7}
            value={card.details ?? ''}
            placeholder="120~320 字。支持换行分段；史实要准确。"
            onChange={(e) => set({ details: e.target.value })}
          />
          <div className="hint">这段文字会在「讲解位」出现时显示在卡牌右侧，是短视频的信息主体。</div>
        </div>
      </div>

      <div className="section">
        <div className="section-title">数值条（最多 3 条）</div>
        {(card.stats ?? []).map((s, i) => (
          <div key={i} className="field-row" style={{ marginBottom: 6 }}>
            <input
              value={s.label}
              placeholder="标签"
              onChange={(e) => {
                const stats = [...(card.stats ?? [])];
                stats[i] = { ...stats[i], label: e.target.value };
                set({ stats });
              }}
            />
            <input
              value={s.value}
              placeholder="数值"
              onChange={(e) => {
                const stats = [...(card.stats ?? [])];
                stats[i] = { ...stats[i], value: e.target.value };
                set({ stats });
              }}
            />
            <button className="btn small" style={{ flex: '0 0 auto' }} onClick={() => set({ stats: (card.stats ?? []).filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        {(card.stats?.length ?? 0) < 3 && (
          <button className="btn small" onClick={() => set({ stats: [...(card.stats ?? []), { label: '新属性', value: '—' }] })}>＋ 添加数值</button>
        )}
      </div>

      <div className="section">
        <div className="section-title">立绘</div>
        <PortraitField card={card} onChange={(v) => set({ portrait: v })} />
      </div>

      <div className="section">
        <div className="section-title">出场</div>
        <div className="field">
          <div className="field-label">默认天气（可选）</div>
          <select value={card.weather ?? ''} onChange={(e) => set({ weather: (e.target.value || undefined) as never })}>
            <option value="">跟随剧本</option>
            {WEATHERS.map((w) => <option key={w} value={w}>{WEATHER_META[w].label}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn small primary" onClick={() => jumpToCard(card.id)}>▶ 在片中放大讲解</button>
          <button className="btn small" onClick={() => duplicateCard(card.id)}>复制</button>
          <button
            className="btn small"
            onClick={() => { useStudio.getState().setPanel('libraryOpen', true); }}
            title="保存牌组到牌库"
          >入牌库</button>
          <button className="btn small danger" onClick={() => {
            if (usedInScript && !confirm('这张卡在剧本中被使用，删除会同时移除相关分镜。继续？')) return;
            removeCard(card.id);
            toast('已删除', 'ok');
          }}>删除</button>
        </div>
      </div>
    </>
  );
}

function PortraitField({ card, onChange }: { card: Card; onChange: (v: string | undefined) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const uploaded = card.portrait?.startsWith('data:') ?? false;
  const pick = (file: File) => {
    if (file.size > 3.2 * 1024 * 1024) {
      toast('图片过大（>3MB），请先压缩', 'warn');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onChange(String(reader.result));
      toast('立绘已载入（随牌组 JSON 一起保存）', 'ok');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <div style={{
          width: 74, height: 96, borderRadius: 6, border: '1px solid var(--line)', flex: '0 0 auto',
          background: card.portrait ? `center/cover url(${card.portrait})` : 'var(--panel-3)',
          display: 'grid', placeItems: 'center', color: 'var(--text-faint)', fontSize: 10, overflow: 'hidden',
        }}>
          {!card.portrait && '无立绘'}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input
            placeholder="图片 URL / 上传本地图片"
            value={uploaded ? '（已上传本地图片）' : (card.portrait ?? '')}
            onChange={(e) => onChange(e.target.value || undefined)}
            readOnly={uploaded}
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn small" onClick={() => fileRef.current?.click()}>上传</button>
            {card.portrait && <button className="btn small" onClick={() => onChange(undefined)}>清除</button>}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ''; }}
          />
        </div>
      </div>
      <div className="hint">留空则使用程序化纹章（推荐：先用纹章出片，之后再补立绘）。</div>
    </div>
  );
}

/* ------------------------------ 舞台编辑 ------------------------------ */

function StageEditor() {
  const project = useStudio((s) => s.project);
  const patchStage = useStudio((s) => s.patchStage);
  const patchDeck = useStudio((s) => s.patchDeck);
  if (!project) return null;
  const stage = project.deck.stage;
  const set = (p: Partial<Stage>) => patchStage(p);

  return (
    <>
      <div className="section">
        <div className="section-title">排布</div>
        <div className="field">
          <div className="field-label">样式</div>
          <select value={stage.layout} onChange={(e) => set({ layout: e.target.value as never })}>
            {LAYOUTS.map((l) => <option key={l} value={l}>{LAYOUT_META[l].label}</option>)}
          </select>
        </div>
        <div className="field">
          <div className="field-label">间距 <span style={{ color: 'var(--text-faint)' }}>{(stage.spacing ?? 1).toFixed(2)}×</span></div>
          <input type="range" min={0.5} max={2.2} step={0.05} value={stage.spacing ?? 1} onChange={(e) => set({ spacing: Number(e.target.value) })} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <div className="field-label">卡牌大小 <span style={{ color: 'var(--text-faint)' }}>{(stage.cardScale ?? 1).toFixed(2)}×</span></div>
          <input type="range" min={0.6} max={1.8} step={0.05} value={stage.cardScale ?? 1} onChange={(e) => set({ cardScale: Number(e.target.value) })} />
        </div>
      </div>

      <div className="section">
        <div className="section-title">镜头</div>
        <div className="field">
          <div className="field-label">默认机位</div>
          <select value={stage.camera} onChange={(e) => set({ camera: e.target.value as never })}>
            {CAMERA_PRESETS.map((c) => <option key={c} value={c}>{CAMERA_META[c].label} · {CAMERA_META[c].hint}</option>)}
          </select>
        </div>
        <div className="hint">每个分镜还可以单独指定机位，这里只是默认值。</div>
      </div>

      <div className="section">
        <div className="section-title">天气</div>
        <div className="chip-grid">
          {WEATHERS.map((w) => (
            <button key={w} className={`chip ${stage.weather === w ? 'on' : ''}`} onClick={() => set({ weather: w })} title={WEATHER_META[w].hint}>
              {WEATHER_META[w].label}
            </button>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-title">地形</div>
        <div className="chip-grid">
          {TERRAINS.map((t) => (
            <button key={t} className={`chip ${stage.terrain === t ? 'on' : ''}`} onClick={() => set({ terrain: t })} title={TERRAIN_META[t].hint}>
              {TERRAIN_META[t].label}
            </button>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-title">时间</div>
        <div className="chip-grid">
          {TIMES.map((t) => (
            <button key={t} className={`chip ${stage.timeOfDay === t ? 'on' : ''}`} onClick={() => set({ timeOfDay: t })}>
              {TIME_META[t].label}
            </button>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-title">色系</div>
        <div className="chip-grid">
          {PALETTES.map((p) => (
            <button key={p} className={`chip ${stage.palette === p ? 'on' : ''}`} onClick={() => set({ palette: p })}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: PALETTE_META[p].accent, display: 'inline-block' }} />
              {PALETTE_META[p].label}
            </button>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-title">画幅与观感</div>
        <div className="field">
          <div className="field-label">画幅比例 <span style={{ color: 'var(--text-faint)' }}>（录制与导出按此构图）</span></div>
          <div className="chip-grid">
            {ASPECTS.map((a) => (
              <button
                key={a}
                className={`chip ${(stage.aspect ?? '16:9') === a ? 'on' : ''}`}
                onClick={() => set({ aspect: a } as Partial<Stage>)}
              >
                {ASPECT_META[a].label}
              </button>
            ))}
          </div>
        </div>
        <div className="field-label" style={{ marginTop: 10 }}>画面开关</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 6 }}>
          {([
            ['showLabels', '卡牌名字浮标'],
            ['vignette', '暗角（把注意力压到中心）'],
          ] as const).map(([k, label]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-dim)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(stage[k])}
                onChange={(e) => set({ [k]: e.target.checked } as Partial<Stage>)}
                style={{ width: 13, height: 13, accentColor: '#c9a86a' }}
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-title">牌组信息</div>
        <div className="field">
          <div className="field-label">牌组名</div>
          <input value={project.deck.title} onChange={(e) => patchDeck({ title: e.target.value })} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <div className="field-label">副标题</div>
          <input value={project.deck.subtitle ?? ''} onChange={(e) => patchDeck({ subtitle: e.target.value })} />
        </div>
      </div>
    </>
  );
}

/* ------------------------------ 剧本概览 ------------------------------ */

function ScriptOverview() {
  const project = useStudio((s) => s.project);
  const selectBeat = useStudio((s) => s.selectBeat);
  const timeline = useStudio((s) => s.timeline);
  if (!project) return null;
  return (
    <>
      <div className="section">
        <div className="section-title">分镜列表</div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 8, lineHeight: 1.6 }}>
          点击选中后可在下方编辑；也可直接拖动时间轴。
        </div>
        {project.script.beats.map((b, i) => (
          <div key={b.id} className="card-row" style={{ padding: 6 }} onClick={() => selectBeat(b.id)}>
            <div className="kind-pill" style={{ width: 34, textAlign: 'center' }}>{i + 1}</div>
            <div className="card-row-main">
              <div className="card-row-name" style={{ fontSize: 12 }}>{beatLabel(b)}</div>
              <div className="card-row-sub">{b.caption || b.note || '—'}</div>
            </div>
            <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>{b.duration?.toFixed(1)}s</span>
          </div>
        ))}
        <div className="hint" style={{ marginTop: 8 }}>总时长 {timeline?.duration.toFixed(1)} 秒</div>
      </div>
      <div className="section">
        <div className="section-title">提示</div>
        <div className="hint" style={{ lineHeight: 1.9 }}>
          · 双击左侧卡牌 = 立刻跳到它在片中的讲解<br />
          · 需要全新分镜？点顶部「AI 拆解」粘贴脚本<br />
          · 按 <span className="kbd">P</span> 进入放映模式，<span className="kbd">F</span> 全屏
        </div>
      </div>
    </>
  );
}
