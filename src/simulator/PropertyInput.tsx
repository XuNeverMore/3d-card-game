import { fields, targetKind, type Value } from './animation';
import type { SimCard } from './types';
import { NumericSlider } from '../components/NumericSlider';
import { hiddenFxIds, useFxTrash } from '../fx/fxTrash';

export function PropertyInput({target, property: p, value, cards = [], label, commit}: {
  target: string; property: string; value: Value; cards?: SimCard[]; label?: string; commit: (value: Value) => void;
}) {
    const f = fields[targetKind(target)][p];
    // 特效被删掉后不再出现在下拉里；但当前卡正在用的那个要留着，否则显示成空白
    useFxTrash();
    const hidden = p === 'cardFx' ? hiddenFxIds() : null;
    const baseOpts = p==='target'?{'':'舞台中心',...Object.fromEntries(cards.map(c=>[c.id,c.card.name]))}:f.options;
    const opts = hidden && baseOpts
      ? Object.fromEntries(Object.entries(baseOpts).filter(([id]) => !hidden.has(id) || id === String(value ?? '')))
      : baseOpts;
    const rotation=targetKind(target)==='card'&&['rx','ry','rz'].includes(p);
    if (f.kind === 'number') {
      const displayed = typeof value === 'number' ? Number((rotation ? value * 180 / Math.PI : value).toFixed(5)) : null;
      const step = rotation || p === 'weight' ? 1 : 0.01;
      return <NumericSlider label={label ?? f.label} value={displayed} min={f.min} max={f.max}
        rangeMin={rotation ? -180 : -20} rangeMax={rotation ? 180 : p === 's' ? 4 : 20} step={step}
        onChange={n => commit(rotation ? n * Math.PI / 180 : n)}/>;
    }
    if(f.kind==='choice') return <select aria-label={f.label} value={String(value??'')} onChange={ev=>commit(ev.target.value||null)}>
      {Object.entries(opts??{}).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>;
    if(f.kind==='boolean') return <input aria-label={f.label} type="checkbox" checked={Boolean(value)} onChange={ev=>commit(ev.target.checked)}/>;
    return <input aria-label={f.label} type={f.kind==='color'?'color':'text'}
      value={String(value??(f.kind==='color'?'#ffffff':''))} onChange={ev=>commit(ev.target.value)}/>;
  }
