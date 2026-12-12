'use client';

/** 卡牌特效总览：目录、筛选、实时预览与调用示例，全部来自 src/fx 注册表。 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Card } from '../core/schema';
import { api } from '../api';
import { localDemo } from '../core/demo';
import { BrandHome } from './BrandHome';
import { CardTransformFields, type CardTransform } from '../simulator/CardTransformFields';
import { EffectPreview } from '../fx/EffectPreview';
import { FX_CATALOG, FX_GROUP_META, isCardFx, type CardFxId, type FxGroup, type FxId, type FxMeta } from '../fx/catalog';
import { colorParam, formatFxParam, resolveFxParams, fxParamSpecs, type FxParamValues } from '../fx/params';
import { clearFxDefault, fxDefaults, setFxDefault, useFxDefaults } from '../fx/fxDefaults';
import { hiddenFxIds, loadFxTrash, restoreFx, trashFx, useFxTrash } from '../fx/fxTrash';
import { cardFxKind, isLoopCardFx } from '../fx/cardFx';

type Filter = 'all' | FxGroup;
const FILTERS: Filter[] = ['all', 'card', 'weather', 'battle', 'ambient'];
/** 列表分组顺序：第一个分组默认展开 */
const GROUP_ORDER: FxGroup[] = ['card', 'weather', 'battle', 'ambient'];

export function EffectsPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FxId>(FX_CATALOG[0].id);
  const [strength, setStrength] = useState(1);
  const [transform, setTransform] = useState<CardTransform>({ x: 0, y: 3, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1 });
  const updateTransform = (patch: Partial<CardTransform>) => setTransform((previous) => ({ ...previous, ...patch }));
  const [paused, setPaused] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [copied, setCopied] = useState(false);
  // 参数默认值存在 localStorage：这里订阅，保存/恢复后控件与预览同步刷新
  const savedDefaults = useFxDefaults();
  const [params, setParams] = useState<FxParamValues>(
    () => resolveFxParams(FX_CATALOG[0].id as CardFxId, undefined, fxDefaults()),
  );
  const [defaultsSaved, setDefaultsSaved] = useState(false);
  const [duration, setDuration] = useState<number | undefined>();
  const [repeat, setRepeat] = useState(1);
  // 预览卡优先用内置样例里的真实卡；服务端不可用时退回本地兜底样例
  const [cards, setCards] = useState<Card[]>(() => localDemo().deck.cards as Card[]);
  const [cardId, setCardId] = useState('caocao');
  // 分组折叠：默认只展开第一个分组，其余收起
  const [openGroups, setOpenGroups] = useState<Record<FxGroup, boolean>>(
    () => ({ card: true, weather: false, battle: false, ambient: false }),
  );
  // 删除走「先弹浮层再确认」：pendingDelete 非空时浮层打开
  const [pendingDelete, setPendingDelete] = useState<FxMeta | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  // 软删除记录：删除/恢复后列表与所有选择器一起刷新
  const trashed = useFxTrash();
  const hidden = hiddenFxIds();

  useEffect(() => {
    api.sample('chibi').then((s) => {
      const deck = (s.project as { deck?: { cards?: Card[] } })?.deck;
      if (deck?.cards?.length) setCards(deck.cards);
    }).catch(() => { /* 离线时用兜底卡 */ });
  }, []);

  useEffect(() => { void loadFxTrash(); }, []);

  const visible = useMemo(() => FX_CATALOG.filter((fx) => !hidden.has(fx.id)), [hidden]);
  // 选中的那个可能刚被删掉，回落到第一个还在的
  const meta = visible.find((fx) => fx.id === selected) ?? visible[0] ?? FX_CATALOG[0];
  const specs = useMemo(() => (isCardFx(meta.id) ? fxParamSpecs(meta.id) : []), [meta.id]);
  const card = cards.find((c) => c.id === cardId) ?? cards[0];
  const list = useMemo(() => visible.filter((fx) => {
    if (filter !== 'all' && fx.group !== filter) return false;
    const q = query.trim().toLowerCase();
    return !q || `${fx.label} ${fx.hint} ${fx.symbolism} ${fx.scene} ${fx.id}`.toLowerCase().includes(q);
  }), [visible, filter, query]);
  const groups = GROUP_ORDER
    .map((group) => ({ group, items: list.filter((fx) => fx.group === group) }))
    .filter((entry) => entry.items.length > 0);

  const toggleGroup = (group: FxGroup) =>
    setOpenGroups((previous) => ({ ...previous, [group]: !previous[group] }));

  /** 切筛选时保证「第一个分组」是展开的，否则筛完只剩一个标题 */
  const pickFilter = (next: Filter) => {
    setFilter(next);
    const first = GROUP_ORDER.find((group) => next === 'all' || group === next);
    if (first) setOpenGroups((previous) => (previous[first] ? previous : { ...previous, [first]: true }));
  };

  // 搜索时把有命中的分组自动摊开，免得结果都藏在收起的组里
  useEffect(() => {
    if (!query.trim()) return;
    const matched = new Set(list.map((fx) => fx.group));
    if (!matched.size) return;
    setOpenGroups((previous) => {
      if (![...matched].some((group) => !previous[group])) return previous;
      const next = { ...previous };
      for (const group of matched) next[group] = true;
      return next;
    });
    // list 由 query 派生，跟着 query 变即可
  }, [query]);

  const choose = (id: FxId) => {
    setSelected(id);
    setStrength(1);
    setPaused(false);
    setReplayKey((k) => k + 1);
    setCopied(false);
    setDefaultsSaved(false);
    setDuration(undefined);
    setRepeat(1);
    // 切到另一个特效时，参数回到「已保存的默认值 → 参数表默认值」
    setParams(resolveFxParams(isCardFx(id) ? id : undefined, undefined, savedDefaults));
  };
  const setParam = (key: string, value: number | string) => {
    setParams((previous) => ({ ...previous, [key]: value }));
    setDefaultsSaved(false);
  };
  const saveDefaults = () => {
    if (!isCardFx(meta.id)) return;
    setFxDefault(meta.id, params);
    setDefaultsSaved(true);
    window.setTimeout(() => setDefaultsSaved(false), 1600);
  };
  const resetDefaults = () => {
    if (!isCardFx(meta.id)) return;
    clearFxDefault(meta.id);
    setParams(resolveFxParams(meta.id, undefined, fxDefaults()));
    setDefaultsSaved(false);
  };
  const usage = isCardFx(meta.id)
    ? cardFxKind(meta.id) === 'loop'
      ? `setCard(instanceId, { cardLoopFx: [{ id: '${meta.id}', duration: 5 }] })`
      : `setCard(instanceId, { cardSingleFx: { id: '${meta.id}', repeat: 1 } })`
    : meta.usage;
  const copyUsage = () => {
    void navigator.clipboard?.writeText(usage).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => setCopied(false));
  };

  const askDelete = () => { setDeleteError(''); setPendingDelete(meta); };

  const confirmDelete = async () => {
    const target = pendingDelete;
    if (!target) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await trashFx({ id: target.id, label: target.label, group: target.group });
      const rest = visible.filter((fx) => fx.id !== target.id);
      if (rest.length) choose(rest[0].id);
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(`删除失败：${(err as Error).message}`);
    } finally {
      setDeleting(false);
    }
  };

  const doRestore = async (id: string) => {
    setRestoreError('');
    try {
      await restoreFx(id);
    } catch (err) {
      setRestoreError(`恢复失败：${(err as Error).message}`);
    }
  };

  // 浮层打开时按 Esc 关掉
  useEffect(() => {
    if (!pendingDelete && !restoreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (pendingDelete) { if (!deleting) setPendingDelete(null); }
      else setRestoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingDelete, restoreOpen, deleting]);

  return (
    <main className="library-page fx-page">
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <BrandHome />
          <h1 className="modal-title">卡牌特效</h1>
          <span className="badge">{visible.length} 种可复用效果 · 实时预览</span>
        </div>
      </div>

      <div className="fx-toolbar">
        {isCardFx(meta.id) && (
          <label className="fx-field fx-card-size">
            <span>卡牌大小 <b>{Math.round(transform.s * 100)}%</b></span>
            <input type="range" min={1} max={Math.max(150, Math.round(transform.s * 100))} step={1}
              aria-label="卡牌大小" value={Math.round(transform.s * 100)}
              onChange={(e) => updateTransform({ s: Number(e.target.value) / 100 })} />
          </label>
        )}
        <input className="fx-search" placeholder="搜索特效名称 / 关键词" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="fx-filters">
          {FILTERS.map((f) => (
            <button key={f} className={`btn small ${filter === f ? 'active' : ''}`} onClick={() => pickFilter(f)}>
              {f === 'all' ? '全部' : FX_GROUP_META[f].label}
              <span className="fx-count">{f === 'all' ? visible.length : visible.filter((x) => x.group === f).length}</span>
            </button>
          ))}
        </div>
        {trashed.length > 0 && (
          <button className="btn small" onClick={() => { setRestoreError(''); setRestoreOpen(true); }}>
            已删除 {trashed.length} · 恢复
          </button>
        )}
        <div className="spacer" />
        <Link className="btn small" href="/styles">卡面样式</Link>
        <Link className="btn small" href="/ink">程序插画</Link>
        <Link className="btn small" href="/library">前往牌库</Link>
      </div>

      <div className="fx-body">
        <aside className="fx-list">
          {groups.map(({ group, items }) => {
            const open = Boolean(openGroups[group]);
            return (
              <div key={group} className="fx-list-group">
                <button type="button" className="fx-list-title" aria-expanded={open}
                  onClick={() => toggleGroup(group)}>
                  <span className="fx-list-title-name">
                    <i className="fx-caret" aria-hidden />
                    {FX_GROUP_META[group].label}
                  </span>
                  <span className="fx-list-title-count">{items.length}</span>
                </button>
                {open && items.map((fx) => (
                  <button key={fx.id} className={`fx-item ${meta.id === fx.id ? 'active' : ''}`} onClick={() => choose(fx.id)}>
                    <span className="fx-item-label">{fx.label}</span>
                    {group === 'card' && <span className="fx-item-kind">{cardFxKind(fx.id as CardFxId) === 'loop' ? '循环' : '单次'}</span>}
                  </button>
                ))}
              </div>
            );
          })}
          {list.length === 0 && <div className="empty">没有匹配的特效。</div>}
        </aside>

        <section className="fx-detail">
          <div className="fx-detail-head">
            <div className="fx-detail-title-block">
              <div className="fx-detail-kicker">{FX_GROUP_META[meta.group].label}{isCardFx(meta.id) ? ` · ${cardFxKind(meta.id) === 'loop' ? '循环特效' : '单次特效'}` : ''}</div>
              {/* 说明从左侧列表搬到标题右边：列表只留名字，扫一眼就知道这个特效长什么样 */}
              <div className="fx-detail-title">
                <h2>{meta.label}</h2>
                {meta.hint && <p className="fx-detail-hint">{meta.hint}</p>}
              </div>
            </div>
            <div className="fx-detail-actions">
              <button className="btn small" onClick={() => setPaused((p) => !p)}>{paused ? '继续' : '暂停'}</button>
              <button className="btn small" onClick={() => { setReplayKey((k) => k + 1); setPaused(false); }}>重播</button>
              <button className="btn small danger" onClick={askDelete}>删除</button>
            </div>
          </div>

          {/* 预览与参数面板左右并排：左画框、右参数；无参数的特效自动单列 */}
          <div className={`fx-split${specs.length > 0 ? '' : ' fx-split-solo'}`}>
            <div className="fx-stage">
              <EffectPreview id={meta.id} card={card} transform={transform} strength={strength} paused={paused}
                replayKey={replayKey} params={isCardFx(meta.id) ? params : undefined}
                duration={isCardFx(meta.id) ? duration : undefined} repeat={isCardFx(meta.id) ? repeat : undefined} />
            </div>

            {specs.length > 0 && (
              <div className="fx-params">
                <div className="fx-params-head">
                  <span>特效参数</span>
                  <div className="fx-params-actions">
                    <button className="btn small" onClick={saveDefaults}>{defaultsSaved ? '已设为默认' : '设为默认'}</button>
                    <button className="btn small ghost" onClick={resetDefaults}>恢复默认</button>
                  </div>
                </div>
                {specs.map((spec) => spec.kind === 'color' ? (
                  <label key={spec.key} className="fx-param fx-param-color">
                    <span className="fx-param-label">{spec.label}</span>
                    <input type="color" aria-label={spec.label}
                      value={colorParam(params, spec.key, spec.default)}
                      onChange={(e) => setParam(spec.key, e.target.value)} />
                    <input className="fx-param-hex" aria-label={`${spec.label}色值`}
                      value={String(params[spec.key] ?? spec.default)}
                      onChange={(e) => setParam(spec.key, e.target.value)} />
                  </label>
                ) : (
                  <label key={spec.key} className="fx-param">
                    <span className="fx-param-label">{spec.label}</span>
                    <input type="range" aria-label={spec.label}
                      min={spec.min} max={spec.max} step={spec.step}
                      value={Number(params[spec.key] ?? spec.default)}
                      onChange={(e) => setParam(spec.key, Number(e.target.value))} />
                    <b className="fx-param-value">{formatFxParam(spec, params[spec.key])}</b>
                  </label>
                ))}
                {isCardFx(meta.id) && (isLoopCardFx(meta.id) ? (
                  <label className="fx-param">
                    <span className="fx-param-label">持续时长</span>
                    <input type="range" aria-label="持续时长" min={0.5} max={30} step={0.5}
                      value={duration ?? 30} onChange={(e) => setDuration(e.target.value === '30' && duration === undefined ? undefined : Number(e.target.value))} />
                    <b className="fx-param-value">{duration === undefined ? '一直循环' : `${duration.toFixed(1)}s`}</b>
                  </label>
                ) : (
                  <label className="fx-param">
                    <span className="fx-param-label">播放次数</span>
                    <input type="range" aria-label="播放次数" min={1} max={10} step={1} value={repeat}
                      onChange={(e) => setRepeat(Number(e.target.value))} />
                    <b className="fx-param-value">{repeat} 次</b>
                  </label>
                ))}
                <p className="fx-params-note">
                  滑块区间即允许范围，超出会被收敛。循环特效可设置持续时长；单次特效按自身参数计算一轮时长，播放设定次数后结束。
                </p>
              </div>
            )}
          </div>

          <div className="fx-controls">
            {isCardFx(meta.id) ? (
              <label className="fx-field">
                <span>预览卡牌</span>
                <select value={card.id} onChange={(e) => setCardId(e.target.value)}>
                  {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            ) : (
              <label className="fx-field fx-strength">
                <span>强度 <b>{strength.toFixed(2)}</b></span>
                <input type="range" min={0.1} max={1.5} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
              </label>
            )}
            {isCardFx(meta.id) && (
              <div className="fx-transform-fields">
                <CardTransformFields value={transform} onChange={updateTransform} />
              </div>
            )}
            <p className="fx-detail-text">{meta.detail}</p>
            <dl className="fx-narrative">
              <dt>象征含义</dt><dd>{meta.symbolism}</dd>
              <dt>适用场景</dt><dd>{meta.scene}</dd>
            </dl>
          </div>

          <div className="fx-usage">
            <div className="fx-usage-head">
              <span>调用方式</span>
              <button className="btn small ghost" onClick={copyUsage}>{copied ? '已复制' : '复制'}</button>
            </div>
            <pre><code>{usage}</code></pre>
          </div>
        </section>
      </div>

      {/* 删除确认：页面中间弹浮层，确认后才真的从库里摘掉 */}
      {pendingDelete && (
        <div className="overlay" onClick={() => { if (!deleting) setPendingDelete(null); }}>
          <div className="modal fx-confirm" role="dialog" aria-modal="true" aria-labelledby="fx-delete-title"
            onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h2 className="modal-title" id="fx-delete-title">删除特效</h2>
            </div>
            <div className="modal-body fx-confirm-body">
              <p className="fx-confirm-lead">确定删除「{pendingDelete.label}」？</p>
              <p className="fx-confirm-note">
                删除后它会从特效总览、模拟器「特效库」和卡牌「添加特效」里一起消失；
                已经挂上这个特效的卡牌和存档不受影响，照旧播放。
                删除只是假删，记录写在 <code>data/trash/effects.json</code>，之后可以在「已删除 · 恢复」里取回。
              </p>
              {deleteError && <p className="fx-confirm-error" role="alert">{deleteError}</p>}
              <div className="fx-confirm-actions">
                <button className="btn small" onClick={() => setPendingDelete(null)} disabled={deleting} autoFocus>取消</button>
                <button className="btn small danger" onClick={() => void confirmDelete()} disabled={deleting}>
                  {deleting ? '删除中…' : '确认删除'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 回收站：列出假删的特效，可逐个恢复 */}
      {restoreOpen && (
        <div className="overlay" onClick={() => setRestoreOpen(false)}>
          <div className="modal fx-confirm" role="dialog" aria-modal="true" aria-labelledby="fx-restore-title"
            onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <h2 className="modal-title" id="fx-restore-title">已删除的特效 · {trashed.length}</h2>
              <button className="btn small" onClick={() => setRestoreOpen(false)}>关闭</button>
            </div>
            <div className="modal-body fx-confirm-body">
              {trashed.length === 0 ? (
                <div className="empty">回收站是空的。</div>
              ) : (
                <ul className="fx-trash-list">
                  {trashed.map((item) => (
                    <li key={item.id}>
                      <div>
                        <b>{item.label}</b>
                        <span>
                          {FX_GROUP_META[item.group as FxGroup]?.label ?? (item.group || '特效')}
                          {item.deletedAt ? ` · ${new Date(item.deletedAt).toLocaleString('zh-CN')}` : ''}
                        </span>
                      </div>
                      <button className="btn small" onClick={() => void doRestore(item.id)}>恢复</button>
                    </li>
                  ))}
                </ul>
              )}
              {restoreError && <p className="fx-confirm-error" role="alert">{restoreError}</p>}
              <p className="fx-confirm-note">
                要彻底清掉这些记录，直接删项目里的 <code>data/trash</code> 目录即可。
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
