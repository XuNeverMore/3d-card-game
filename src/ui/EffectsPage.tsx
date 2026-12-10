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
import { FX_CATALOG, FX_GROUP_META, findFx, isCardFx, type CardFxId, type FxGroup, type FxId } from '../fx/catalog';
import { colorParam, formatFxParam, resolveFxParams, fxParamSpecs, type FxParamValues } from '../fx/params';
import { clearFxDefault, fxDefaults, setFxDefault, useFxDefaults } from '../fx/fxDefaults';

type Filter = 'all' | FxGroup;
const FILTERS: Filter[] = ['all', 'card', 'weather', 'battle', 'ambient'];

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
  // 预览卡优先用内置样例里的真实卡；服务端不可用时退回本地兜底样例
  const [cards, setCards] = useState<Card[]>(() => localDemo().deck.cards as Card[]);
  const [cardId, setCardId] = useState('caocao');

  useEffect(() => {
    api.sample('chibi').then((s) => {
      const deck = (s.project as { deck?: { cards?: Card[] } })?.deck;
      if (deck?.cards?.length) setCards(deck.cards);
    }).catch(() => { /* 离线时用兜底卡 */ });
  }, []);

  const meta = findFx(selected) ?? FX_CATALOG[0];
  const specs = useMemo(() => (isCardFx(selected) ? fxParamSpecs(selected) : []), [selected]);
  const card = cards.find((c) => c.id === cardId) ?? cards[0];
  const list = useMemo(() => FX_CATALOG.filter((fx) => {
    if (filter !== 'all' && fx.group !== filter) return false;
    const q = query.trim().toLowerCase();
    return !q || `${fx.label} ${fx.hint} ${fx.symbolism} ${fx.scene} ${fx.id}`.toLowerCase().includes(q);
  }), [filter, query]);

  const choose = (id: FxId) => {
    setSelected(id);
    setStrength(1);
    setPaused(false);
    setReplayKey((k) => k + 1);
    setCopied(false);
    setDefaultsSaved(false);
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
  const copyUsage = () => {
    void navigator.clipboard?.writeText(meta.usage).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => setCopied(false));
  };

  return (
    <main className="library-page fx-page">
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <BrandHome />
          <h1 className="modal-title">卡牌特效</h1>
          <span className="badge">{FX_CATALOG.length} 种可复用效果 · 实时预览</span>
        </div>
      </div>

      <div className="fx-toolbar">
        {isCardFx(selected) && (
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
            <button key={f} className={`btn small ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
              {f === 'all' ? '全部' : FX_GROUP_META[f].label}
              <span className="fx-count">{f === 'all' ? FX_CATALOG.length : FX_CATALOG.filter((x) => x.group === f).length}</span>
            </button>
          ))}
        </div>
        <div className="spacer" />
        <Link className="btn small" href="/styles">卡面样式</Link>
        <Link className="btn small" href="/ink">程序插画</Link>
        <Link className="btn small" href="/library">前往牌库</Link>
      </div>

      <div className="fx-body">
        <aside className="fx-list">
          {(['card', 'weather', 'battle', 'ambient'] as FxGroup[]).map((group) => {
            const items = list.filter((fx) => fx.group === group);
            if (!items.length) return null;
            return (
              <div key={group} className="fx-list-group">
                <div className="fx-list-title">
                  {FX_GROUP_META[group].label}
                  <span>{items.length}</span>
                </div>
                {items.map((fx) => (
                  <button key={fx.id} className={`fx-item ${selected === fx.id ? 'active' : ''}`} onClick={() => choose(fx.id)}>
                    <span className="fx-item-label">{fx.label}</span>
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
              <div className="fx-detail-kicker">{FX_GROUP_META[meta.group].label}</div>
              {/* 说明从左侧列表搬到标题右边：列表只留名字，扫一眼就知道这个特效长什么样 */}
              <div className="fx-detail-title">
                <h2>{meta.label}</h2>
                {meta.hint && <p className="fx-detail-hint">{meta.hint}</p>}
              </div>
            </div>
            <div className="fx-detail-actions">
              <button className="btn small" onClick={() => setPaused((p) => !p)}>{paused ? '继续' : '暂停'}</button>
              <button className="btn small" onClick={() => { setReplayKey((k) => k + 1); setPaused(false); }}>重播</button>
            </div>
          </div>

          {/* 预览与参数面板左右并排：左画框、右参数；无参数的特效自动单列 */}
          <div className={`fx-split${specs.length > 0 ? '' : ' fx-split-solo'}`}>
            <div className="fx-stage">
              <EffectPreview id={meta.id} card={card} transform={transform} strength={strength} paused={paused}
                replayKey={replayKey} params={isCardFx(meta.id) ? params : undefined} />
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
                <p className="fx-params-note">
                  滑块区间即允许范围，超出会被收敛。「设为默认」后，之后挂上该特效的卡牌（含模拟器）默认使用这套数值。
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
            <pre><code>{meta.usage}</code></pre>
          </div>
        </section>
      </div>
    </main>
  );
}
