import { useMemo, useState, type ReactNode } from 'react';
import { parseStageSource, STAGE_PRESETS, stageSource, stageThumb } from '../cards/stageArt';
import { TERRAINS, TERRAIN_META, WEATHER_META, TIME_META, PALETTE_META } from '../core/schema';
import { PanelTabs } from './PanelTabs';
import { NumericSlider } from '../components/NumericSlider';
import { CAMERA_FILL_DEFAULTS, type SimStageEnv } from './types';
import { PALACE_STAGE } from './palacePresets';
import { ImagePickerDialog } from '@/components/images/ImagePickerDialog';

const sections = ['舞台', '天气', '时间', '色调', '灯光'] as const;
const categories = ['地形', '程序插画', '混合布景', '自定义图片'] as const;
const hybridSets = [{ source: PALACE_STAGE, name: '宫殿庭院' }];
type Props = { env: SimStageEnv; edit: (patch: Partial<SimStageEnv>) => void; upload: ReactNode };

export function StageInspector(props: Props) {
  const [section, setSection] = useState<typeof sections[number]>('舞台');
  const { env, edit } = props;
  const hybrid = hybridSets.find(set => set.source === env.stageTexture);
  const category = hybrid ? '混合布景' : parseStageSource(env.stageTexture) ? '程序插画' : env.stageTexture ? '自定义图片' : '地形';
  const settings = {
    天气: { field: 'weather', options: WEATHER_META },
    时间: { field: 'timeOfDay', options: TIME_META },
    色调: { field: 'palette', options: PALETTE_META },
  } as const;
  const setting = section === '舞台' || section === '灯光' ? null : settings[section];
  const intensity = env.cameraFillIntensity ?? CAMERA_FILL_DEFAULTS.cameraFillIntensity;
  const fillColor = env.cameraFillColor ?? CAMERA_FILL_DEFAULTS.cameraFillColor;
  return <>
    <PanelTabs label="舞台属性分类" tabs={sections} value={section} onChange={setSection} />
    {section === '舞台' && <label className="sim-inspector-field">显示模式
      <select aria-label="显示模式" value={env.renderMode ?? '3d'} onChange={e => edit({renderMode:e.target.value === '2d' ? '2d' : '3d'})}>
        <option value="3d">3D 透视</option><option value="2d">2D 正交</option>
      </select>
    </label>}
    {section === '灯光' ? <>
      <div className="sim-inspector-field">保色提亮 (EV)
        <NumericSlider label="保色提亮 (EV)" min={0} max={3} step={0.05} value={env.exposureEV ?? 0}
          onChange={exposureEV => edit({exposureEV})}/>
      </div>
      <div className="sim-inspector-field">画面模糊
        <NumericSlider label="画面模糊" min={0} max={40} step={0.5} value={env.stageBlur ?? 0}
          onChange={stageBlur => edit({stageBlur})}/>
      </div>
      <label className="sim-inspector-field">镜头补光<input type="checkbox" disabled={env.renderMode === '2d'} checked={!!env.cameraFillEnabled}
        onChange={e => edit({cameraFillEnabled:e.target.checked})}/></label>
      <label className="sim-inspector-field">补光颜色
        <input type="color" value={fillColor.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3')} disabled={!env.cameraFillEnabled || env.renderMode === '2d'}
          onChange={e => edit({cameraFillColor:e.target.value})}/>
      </label>
      <div className="sim-inspector-field">补光强度
        <NumericSlider label="补光强度" min={0} max={4} step={0.1} value={intensity}
          disabled={!env.cameraFillEnabled || env.renderMode === '2d'} onChange={cameraFillIntensity => edit({cameraFillIntensity})}/>
      </div>
    </> : setting ? <label className="sim-inspector-field">{section}
      <select aria-label={section} value={env[setting.field]} onChange={e => edit({ [setting.field]: e.target.value })}>
        {Object.entries(setting.options).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
      </select>
    </label> : <StagePicker key={category} {...props} category={category} hybridName={hybrid?.name} />}
  </>;
}

function StagePicker({ env, edit, upload, category, hybridName }: Props & { category: typeof categories[number]; hybridName?: string }) {
  const [tab, setTab] = useState(category);
  const [pickerOpen, setPickerOpen] = useState(false);
  const preset = parseStageSource(env.stageTexture);
  const thumbs = useMemo(() => tab === '程序插画'
    ? Object.fromEntries(STAGE_PRESETS.map(p => [p.id, stageThumb(p)])) : {}, [tab]);
  return <>
    <p className="sim-current-stage">当前舞台 <strong>{hybridName ?? preset?.name ?? (env.stageTexture ? '自定义图片' : TERRAIN_META[env.terrain].label)}</strong></p>
    <PanelTabs label="舞台类型" tabs={categories} value={tab} onChange={setTab} />
    {tab === '地形' && <div className="sim-stage-grid">{TERRAINS.map(id =>
      <button className="sim-stage-chip" key={id} aria-pressed={!env.stageTexture && env.terrain === id}
        onClick={() => edit({ terrain: id, stageTexture: undefined })} title={TERRAIN_META[id].hint}>{TERRAIN_META[id].label}</button>)}</div>}
    {tab === '混合布景' && <div className="sim-stage-grid">{hybridSets.map(set =>
      <button className="sim-stage-chip" key={set.source} aria-pressed={env.stageTexture === set.source}
        onClick={() => edit({ stageTexture: set.source })}>{set.name}</button>)}</div>}
    {tab === '程序插画' && <div className="sim-stage-grid">{STAGE_PRESETS.map(p =>
      <button className="sim-stage-chip" key={p.id} aria-pressed={preset?.id === p.id}
        onClick={() => edit({ stageTexture: stageSource(p.id) })} title={p.hint}>
        <span className="sim-stage-thumb" style={{ background: p.accent }}>{thumbs[p.id] && <img src={thumbs[p.id]} alt="" />}</span>
        {p.name}{p.animated && <span className="sim-stage-tag">动态</span>}
      </button>)}</div>}
    {tab === '自定义图片' && <div className="sim-inspector-fields">
      <label>图片地址<input aria-label="图片地址" type="text" key={env.stageTexture} placeholder="URL 或 Data URI"
        defaultValue={category === tab ? env.stageTexture : ''} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        onBlur={e => { const url = e.target.value.trim(); if (url && url !== env.stageTexture) edit({ stageTexture: url }); }} /></label>
      {upload}
      <button className="btn small" type="button" onClick={() => setPickerOpen(true)}>从图片库选</button>
      <ImagePickerDialog open={pickerOpen} title="选择舞台背景" onClose={() => setPickerOpen(false)}
        onPick={(image) => edit({ stageTexture: image.url, stageTextureMix: 1 })} />
    </div>}
    {env.stageTexture && category !== '混合布景' && category === tab && <div className="sim-inspector-field">背景强度
      <NumericSlider label="背景强度" min={0} max={1} step={0.05} value={env.stageTextureMix}
        onChange={stageTextureMix => edit({stageTextureMix})} />
    </div>}
  </>;
}
