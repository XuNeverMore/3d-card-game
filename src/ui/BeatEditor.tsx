import { useStudio } from '../store';
import {
  CAMERA_META, CAMERA_PRESETS, CAPTION_STYLE_META, EFFECT_META, EFFECTS, LAYOUT_META, LAYOUTS,
  POSE_META, WEATHER_META, WEATHERS, type Beat, type BeatType, type CardPose,
} from '../core/schema';
import { beatLabel } from './beatLabel';
import { hiddenFxIds, useFxTrash } from '../fx/fxTrash';

interface Props { beat: Beat }

const TYPES: { id: BeatType; label: string }[] = [
  { id: 'card', label: '出牌' },
  { id: 'caption', label: '旁白' },
  { id: 'scene', label: '场景' },
  { id: 'effect', label: '特效' },
  { id: 'layout', label: '调度' },
  { id: 'move', label: '走位' },
  { id: 'prologue', label: '片头' },
  { id: 'outro', label: '片尾' },
];

export function BeatEditor({ beat }: Props) {
  const project = useStudio((s) => s.project);
  const patchBeat = useStudio((s) => s.patchBeat);
  const removeBeat = useStudio((s) => s.removeBeat);
  const addBeat = useStudio((s) => s.addBeat);
  const moveBeat = useStudio((s) => s.moveBeat);
  const selectCard = useStudio((s) => s.selectCard);
  const set = (p: Record<string, unknown>) => patchBeat(beat.id, p as Partial<Beat>);
  const cards = project?.deck.cards ?? [];
  // 已删除（假删）的特效不再出现在「特效类型」下拉里
  useFxTrash();
  const hidden = hiddenFxIds();

  const changeType = (type: BeatType) => {
    const base = { id: beat.id, duration: beat.duration, transition: beat.transition, caption: beat.caption };
    const next = (() => {
      switch (type) {
        case 'card': return { ...base, type, cardId: cards[0]?.id ?? '', pose: 'enter' };
        case 'caption': return { ...base, type, text: '新的旁白', style: 'subtitle' };
        case 'scene': return { ...base, type, weather: undefined, terrain: undefined, timeOfDay: undefined };
        case 'effect': return { ...base, type, effect: 'rain', intensity: 1 };
        case 'layout': return { ...base, type, preset: 'arc' };
        case 'move': return { ...base, type, cardId: cards[0]?.id ?? '', x: 0, z: 0 };
        case 'prologue': return { ...base, type, title: project?.title ?? '片名', subtitle: '' };
        case 'outro': return { ...base, type, title: '结语', subtitle: '', lines: [] };
        default: return { ...base, type };
      }
    })();
    patchBeat(beat.id, next as Partial<Beat>);
  };

  return (
    <>
      <div className="section">
        <div className="section-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span className="section-title" style={{ marginBottom: 0 }}>{beatLabel(beat)}</span>
          <span className="badge">{beat.id}</span>
        </div>
        <div className="field">
          <div className="field-label">分镜类型</div>
          <div className="chip-grid">
            {TYPES.map((t) => (
              <button key={t.id} className={`chip ${beat.type === t.id ? 'on' : ''}`} onClick={() => changeType(t.id)}>{t.label}</button>
            ))}
          </div>
        </div>
        <div className="grid-2">
          <div className="field">
            <div className="field-label">时长（秒）</div>
            <input
              type="number"
              min={0.3}
              max={60}
              step={0.5}
              value={beat.duration}
              onChange={(e) => set({ duration: Math.max(0.3, Math.min(60, Number(e.target.value) || 1)) })}
            />
          </div>
          <div className="field">
            <div className="field-label">转场</div>
            <select value={beat.transition ?? 'fade'} onChange={(e) => set({ transition: e.target.value })}>
              <option value="fade">淡入</option>
              <option value="cut">硬切</option>
              <option value="sweep">扫描</option>
              <option value="rise">升起</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn small" onClick={() => moveBeat(beat.id, -1)}>↑ 提前</button>
          <button className="btn small" onClick={() => moveBeat(beat.id, 1)}>↓ 延后</button>
          <button className="btn small" onClick={() => addBeat(beat.id)}>＋ 复制新幕</button>
          <button className="btn small danger" onClick={() => removeBeat(beat.id)}>删除</button>
        </div>
      </div>

      {beat.type === 'card' && (
        <div className="section">
          <div className="section-title">出牌</div>
          <div className="field">
            <div className="field-label">卡牌</div>
            <select value={beat.cardId} onChange={(e) => set({ cardId: e.target.value })}>
              {cards.map((c) => <option key={c.id} value={c.id}>{c.name}（{c.id}）</option>)}
            </select>
          </div>
          <div className="field">
            <div className="field-label">动作</div>
            <div className="chip-grid">
              {(Object.keys(POSE_META) as CardPose[]).map((p) => (
                <button
                  key={p}
                  className={`chip ${beat.pose === p ? 'on' : ''}`}
                  title={POSE_META[p].hint}
                  onClick={() => set({ pose: p, detail: p === 'focus' })}
                >{POSE_META[p].label}</button>
              ))}
            </div>
            <div className="hint">{POSE_META[beat.pose].hint}</div>
          </div>
          <div className="field">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-dim)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(beat.detail)}
                onChange={(e) => set({ detail: e.target.checked })}
                style={{ width: 14, height: 14, accentColor: '#c9a86a' }}
              />
              展开详细讲解面板（卡牌飞到镜头前）
            </label>
          </div>
          <div className="field">
            <div className="field-label">机位</div>
            <select value={beat.camera ?? ''} onChange={(e) => set({ camera: (e.target.value || undefined) as never })}>
              <option value="">自动</option>
              {CAMERA_PRESETS.map((c) => <option key={c} value={c}>{CAMERA_META[c].label}</option>)}
            </select>
          </div>
          <button className="btn small" onClick={() => selectCard(beat.cardId)}>编辑这张卡</button>
        </div>
      )}

      {beat.type === 'caption' && (
        <div className="section">
          <div className="section-title">旁白</div>
          <div className="field">
            <div className="field-label">文字 <span style={{ color: 'var(--text-faint)' }}>{beat.text.length}/120</span></div>
            <textarea rows={4} value={beat.text} onChange={(e) => set({ text: e.target.value })} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <div className="field-label">样式</div>
            <div className="chip-grid">
              {(['subtitle', 'quote', 'chapter'] as const).map((s) => (
                <button key={s} className={`chip ${(beat.style ?? 'subtitle') === s ? 'on' : ''}`} onClick={() => set({ style: s })}>
                  {CAPTION_STYLE_META[s].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {beat.type === 'scene' && (
        <div className="section">
          <div className="section-title">场景</div>
          <div className="field">
            <div className="field-label">天气</div>
            <select value={beat.weather ?? ''} onChange={(e) => set({ weather: (e.target.value || undefined) as never })}>
              <option value="">保持当前</option>
              {WEATHERS.map((w) => <option key={w} value={w}>{WEATHER_META[w].label}</option>)}
            </select>
          </div>
          <div className="field">
            <div className="field-label">地形</div>
            <select value={beat.terrain ?? ''} onChange={(e) => set({ terrain: (e.target.value || undefined) as never })}>
              <option value="">保持当前</option>
              <option value="plain">平原</option>
              <option value="ridge">山岭</option>
              <option value="river">江岸</option>
              <option value="sea">海面</option>
              <option value="desert">沙海</option>
              <option value="city">城池</option>
            </select>
          </div>
          <div className="field">
            <div className="field-label">时间</div>
            <select value={beat.timeOfDay ?? ''} onChange={(e) => set({ timeOfDay: (e.target.value || undefined) as never })}>
              <option value="">保持当前</option>
              <option value="dawn">拂晓</option>
              <option value="day">白昼</option>
              <option value="dusk">黄昏</option>
              <option value="night">长夜</option>
            </select>
          </div>
          <div className="field">
            <div className="field-label">机位</div>
            <select value={beat.camera ?? ''} onChange={(e) => set({ camera: (e.target.value || undefined) as never })}>
              <option value="">自动</option>
              {CAMERA_PRESETS.map((c) => <option key={c} value={c}>{CAMERA_META[c].label}</option>)}
            </select>
          </div>
        </div>
      )}

      {beat.type === 'effect' && (
        <div className="section">
          <div className="section-title">特效</div>
          <div className="field">
            <div className="field-label">类型</div>
            <select value={beat.effect} onChange={(e) => set({ effect: e.target.value as never })}>
              {EFFECTS.filter((e) => !hidden.has(e)).map((e) => <option key={e} value={e}>{EFFECT_META[e].label} · {EFFECT_META[e].kind}</option>)}
            </select>
            <div className="hint">{EFFECT_META[beat.effect].hint}</div>
          </div>
          {(beat.effect === 'fire' || beat.effect === 'smoke') && (
            <div className="field">
              <div className="field-label">作用卡牌（火焰/烟的出生点）</div>
              <select value={beat.target ?? ''} onChange={(e) => set({ target: e.target.value || undefined })}>
                <option value="">画面中心</option>
                {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          <div className="field" style={{ marginBottom: 0 }}>
            <div className="field-label">强度 <span style={{ color: 'var(--text-faint)' }}>{(beat.intensity ?? 1).toFixed(2)}</span></div>
            <input type="range" min={0.2} max={2} step={0.05} value={beat.intensity ?? 1} onChange={(e) => set({ intensity: Number(e.target.value) })} />
          </div>
        </div>
      )}

      {beat.type === 'layout' && (
        <div className="section">
          <div className="section-title">调度</div>
          <div className="chip-grid">
            {LAYOUTS.map((l) => (
              <button key={l} className={`chip ${beat.preset === l ? 'on' : ''}`} onClick={() => set({ preset: l })}>{LAYOUT_META[l].label}</button>
            ))}
          </div>
        </div>
      )}

      {beat.type === 'move' && (
        <div className="section">
          <div className="section-title">走位</div>
          <div className="field">
            <div className="field-label">卡牌</div>
            <select value={beat.cardId} onChange={(e) => set({ cardId: e.target.value })}>
              {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="grid-3">
            <div className="field">
              <div className="field-label">X</div>
              <input type="number" step={0.5} value={beat.x} onChange={(e) => set({ x: Number(e.target.value) })} />
            </div>
            <div className="field">
              <div className="field-label">Z</div>
              <input type="number" step={0.5} value={beat.z} onChange={(e) => set({ z: Number(e.target.value) })} />
            </div>
            <div className="field">
              <div className="field-label">旋转°</div>
              <input type="number" step={5} value={beat.rot ?? 0} onChange={(e) => set({ rot: Number(e.target.value) })} />
            </div>
          </div>
        </div>
      )}

      {(beat.type === 'prologue' || beat.type === 'outro') && (
        <div className="section">
          <div className="section-title">{beat.type === 'prologue' ? '片头' : '片尾'}</div>
          <div className="field">
            <div className="field-label">标题</div>
            <input value={beat.title} onChange={(e) => set({ title: e.target.value })} />
          </div>
          <div className="field">
            <div className="field-label">副标题</div>
            <input value={beat.subtitle ?? ''} onChange={(e) => set({ subtitle: e.target.value })} />
          </div>
          {beat.type === 'outro' && (
            <div className="field" style={{ marginBottom: 0 }}>
              <div className="field-label">要点行（每行一条）</div>
              <textarea
                rows={3}
                value={(beat.lines ?? []).join('\n')}
                onChange={(e) => set({ lines: e.target.value.split('\n').filter(Boolean).slice(0, 8) })}
              />
            </div>
          )}
        </div>
      )}

      <div className="section">
        <div className="section-title">字幕 / 备注</div>
        <div className="field">
          <div className="field-label">本幕字幕（叠加在画面下方）</div>
          <input value={beat.caption ?? ''} placeholder="留空则不显示" onChange={(e) => set({ caption: e.target.value })} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <div className="field-label">导演备注（不渲染）</div>
          <textarea rows={2} value={beat.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
        </div>
      </div>
    </>
  );
}
