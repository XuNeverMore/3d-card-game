import type { Metadata } from 'next';
import { capabilities, exampleSave } from '../../../src/simulator/capabilities';
import { store } from '../../../lib/store.mjs';
import type { CustomLayout } from '../../../src/core/layoutCatalog';
import styles from './guide.module.css';
import { DownloadGuide } from './DownloadGuide';

export const metadata: Metadata = {
  title: '时间轴关键帧 JSON 编写手册 · 史卡',
  description: '供 Agent 和服务编辑模拟器存档的对象、属性、单位、插值规则、排列布局和可播放示例。',
};
/** 布局目录含自定义布局，随 store 变化，不能静态生成 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const catalog = capabilities(store.listLayouts() as CustomLayout[]);
const example = exampleSave();
const names: Record<string,string> = {card:'卡牌', camera:'镜头', text:'文字', env:'舞台', effect:'舞台特效'};
const units: Record<string,string> = {
  degrees:'度', radians:'弧度', worldUnits:'舞台坐标单位', fractionOfWidth:'画面宽度比例，从左起',
  fractionOfHeight:'画面高度比例，从上起', pixelsAt1080Height:'以画面高 1080 为基准的像素',
  scaleFactor:'倍数', fraction:'比例', lightIntensity:'平行光强度', EV:'曝光档',
  pixelsAt1080p:'以 1080p 画面为基准的模糊半径（像素）',
};
const types = {number:'数值', color:'十六进制颜色', text:'字符串', choice:'选项', boolean:'布尔值'};
const sections = [
  ['edit','编辑一份存档'], ['time','时间与过渡'], ['properties','对象与属性'],
  ['layouts','排列布局'], ['examples','动画示例'], ['export','录制选择'], ['check','检查与预览'],
];
const layoutUnits: Record<string,string> = {
  worldUnits:'世界坐标单位', cardWidths:'卡牌宽度倍数', radians:'弧度', fraction:'比例',
  count:'个', degrees:'度',
};
const layoutKinds = {number:'数值', boolean:'布尔值', choice:'选项'};

function TrackCode({target}: {target:string}) {
  const track = example.state.animation!.tracks.find(t => t.target === target)!;
  return <pre><code>{JSON.stringify(track, null, 2).replace(/\{\n\s+"frame": (\d+),\n\s+"value": ([^\n]+),\n\s+"curve": ("\w+")\n\s+\}/g,
    '{ "frame": $1, "value": $2, "curve": $3 }')}</code></pre>;
}

export default function TimelineGuide() {
  return <div className={styles.page} data-timeline-guide>
    <header className={styles.header}><a href="/simulator">← 舞台模拟器</a><span>存档格式 v{catalog.version}</span></header>
    <div className={styles.layout}>
      <nav aria-label="手册目录"><strong>关键帧编写手册</strong>
        {sections.map(([anchor, label]) => <a key={anchor} href={'#'+anchor}>{label}</a>)}
      </nav>
      <main>
        <h1>时间轴关键帧 JSON 编写手册</h1>
        <p className={styles.intro}>给 Agent 或服务一份模拟器存档和一条动画指令。读取舞台实例，修改它们的属性轨道，交回完整 JSON，就可以在模拟器中回放。</p>
        <div className={styles.actions}>
          <a href={catalog.links.example} download="舞台动画示例.json">下载可播放示例 ↓</a>
          <a href={catalog.links.schema}>查看 JSON Schema</a>
          <DownloadGuide/>
        </div>

        <section id="edit"><h2>编辑一份存档</h2>
          <ol>
            <li>读取顶层 <code>state</code>。在 <code>cards</code>、<code>texts</code>、<code>effects</code> 中按实例的 <code>id</code> 找到目标。卡牌内容在 <code>card</code> 内，同一张牌可以在舞台上出现多次，轨道引用外层实例 ID。<code>libraryCards</code> 是待上场的素材。</li>
            <li>要修改全程固定的属性，直接编辑对象上的基础值。要让属性随时间变化，在 <code>state.animation</code> 中编辑轨道。旧存档可加入下面的空时间轴。模拟器会自动保存属性面板的修改：已有轨道的属性写入当前帧，其他可动画属性在开启「自动打点」时创建轨道。</li>
            <li>在 <code>tracks</code> 中按 <code>target + property</code> 查找轨道，缺少时新增。按 <code>frame</code> 更新或插入关键帧，并按帧号升序排列。保留其他轨道、对象、素材地址和未涉及的设置。</li>
            <li>返回包含 <code>state</code> 的完整存档。新建场景时可以复制示例中的对象，给每个舞台实例一个稳定的 ID，再修改对应轨道。</li>
          </ol>
          <pre><code>{JSON.stringify({version:1,duration:90,aspect:'16:9',tracks:[],excluded:[]},null,2)}</code></pre>
          <p>例如，指令是“把主角在第 3 秒的位置改成 X = 5”。在示例中找到 <code>card:actor</code> 的 <code>x</code> 轨道，将 <code>frame: 90</code> 对应的 <code>value</code> 改为 <code>5</code>。若要复制这段动作给另一张牌，只复制该轨道，替换其中的实例 ID。</p>
        </section>

        <section id="time"><h2>时间与过渡</h2>
          <p>每秒 {catalog.timeline.fps} 帧，帧号从 0 开始。1.5 秒是第 45 帧。<code>duration</code> 表示片尾的帧号；编排 3 秒动画写 <code>90</code>。末点超过原片尾时，载入存档会延长时间轴。移动末点或删除点后，如需缩短成片，应同时调整 <code>duration</code>。</p>
          <dl>
            <dt><code>linear</code></dt><dd>匀速插值。例如 X 从 −3 到 3，中点为 0。</dd>
            <dt><code>smooth</code></dt><dd>缓入缓出，适用于卡牌移动、旋转和镜头推移。</dd>
            <dt><code>hold</code></dt><dd>保持当前值，到下一关键帧才切换，适用于切镜、改字和更换天气。</dd>
          </dl>
          <p>过渡方式写在区间的<strong>起点</strong>。数值与颜色支持插值，颜色按 RGB 通道过渡。文字、枚举和布尔值在关键帧处切换。首点之前取对象的基础值；末点之后保持末值。若要从片头就开始移动，请明确写入第 0 帧。</p>
        </section>

        <section id="properties"><h2>对象与属性</h2>
          <p>每条轨道控制一个属性。下面列出可直接写入 JSON 的属性名、单位和选项。颜色可写成 <code>#RGB</code> 或 <code>#RRGGBB</code>。卡牌旋转值用弧度，90° 写作 <code>1.5707963268</code>；镜头视场角用度。</p>
          {Object.entries(catalog.targets).map(([kind, target]) => <article key={kind} id={'target-'+kind}>
            <h3>{names[kind]} <code>{target.target}</code></h3>
            <p>基础属性位置 <code>{target.source}</code></p>
            {kind==='env' && <p><code>state.env.renderMode</code> 可设为 <code>"2d"</code> 或 <code>"3d"</code>，默认使用 3D。2D 沿 Z 轴正视 XY 平面，卡面按贴图原色绘制。镜头 tx、ty 决定画面中心，机位到注视点的距离与 fov 决定取景大小。Z 决定遮挡顺序。用保持型关键帧可在同一段动画中切换模式。</p>}
            {kind==='env' && <p>用 <code>state.env.exposureEV</code> 提亮整个 3D 舞台。范围为 0 至 3 EV，默认 0。三色通道按相同比例提亮，高光增益逐渐减小。字幕独立叠加。关键帧使用 <code>target: "env"</code> 和 <code>property: "exposureEV"</code>。</p>}
            {kind==='env' && <p>用 <code>state.env.stageBlur</code> 虚化整个 3D 画面，半径以 1080p 像素计，范围 0 至 40，默认 0。只虚化画面，文字层保持清晰，适合「镜头虚化后压上大字」的收尾。关键帧使用 <code>target: "env"</code> 和 <code>property: "stageBlur"</code>。</p>}
            {kind==='env' && <p>将 <code>cameraFillEnabled</code> 设为 <code>true</code>，可从镜头方向给卡面补光。<code>cameraFillIntensity</code> 范围为 0 至 4，默认 1.5。<code>cameraFillColor</code> 默认为白色 <code>#ffffff</code>。三项均支持关键帧，预览和录制使用同一设置。旧存档默认关闭补光。</p>}
            {kind==='text' && <p>在文字对象上设置 <code>{'"clip": {"startFrame": 30, "endFrame": 90}'}</code>，文字会在第 1 秒出现，第 3 秒消失。省略 <code>clip</code> 时覆盖整个时间轴。文字的可见性、透明度等关键帧仍按时间轴的绝对帧号求值。录制使用同一显示区间。</p>}
            {kind==='camera' && <p>用 px、py、pz 设置机位，tx、ty、tz 设置注视点。调整两组坐标可改变镜头角度；推近时缩短机位到注视点的距离，或减小 fov。</p>}
            {kind==='effect' && <p>用 <code>effect</code> 指定场景特效类型。<code>target</code> 值引用卡牌实例的原始 ID，例如 <code>actor</code>。清除绑定时在关键帧写 <code>null</code>。</p>}
            {kind==='card' && <p><code>cardFx</code> 绑定到该卡牌，写入特效 ID 可切换，关键帧值 <code>null</code> 可清除。特效从对应关键帧开始计时。</p>}
            <table><thead><tr><th>属性</th><th>含义</th><th>值与单位</th></tr></thead><tbody>
              {Object.entries(target.properties).map(([property,field]) => <tr key={property}>
                <td><code>{property}</code></td><td>{field.label}</td><td>{types[field.kind]}
                  {field.unit && ' · '+units[field.unit]}
                  {field.min !== undefined && (field.max !== undefined ? ' · '+field.min+' 至 '+field.max : ' · ≥ '+field.min)}
                  {field.options && <div className={styles.options}>{Object.entries(field.options).filter(([id])=>id).map(([id,label]) =>
                    <span key={id}><code>{id}</code>{label!==id && ' '+label}</span>)}</div>}
                </td>
              </tr>)}
            </tbody></table>
          </article>)}
          <article id="target-layout">
            <h3>布局状态 <code>state.layout</code></h3>
            <p>非关键帧字段，只记「用了哪个布局」与重排依据：<code>id / builder / params / order / autoReflow / ids / anchorId / fit / baseScale / appliedAt</code>。卡牌实际位姿仍在 <code>state.cards[]</code> 的 x/y/z/… 上，手动微调不会被它覆盖；旧存档可省略该字段，载入行为不变。</p>
            <p><code>builder</code> 与已收敛的 <code>params</code> 是生成器快照：自定义布局定义删除后，存档仍能复现同一套位姿。字段规则以<a href={catalog.links.schema}>存档 JSON Schema</a>为准，参数最多 32 个键、数值必须有限。</p>
          </article>
        </section>

        <section id="layouts"><h2>排列布局</h2>
          <p>把一批卡牌按某种形态排开，是<strong>编辑期</strong>动作：算出位置、旋转、缩放、透明度后写进卡牌字段，不生成关键帧动画。属性面板顶部「排列」区提供缩略图、参数、一键重排与撤销；下面说明它的数据口径。</p>

          <h3>布局 / 模板 / 动效的区别</h3>
          <p><strong>布局</strong>只回答「第 i 张卡放在哪」，是参数化生成器与一份纯数据；<code>state.layout</code> 记住用的是哪个布局及其参数，位姿落在卡牌字段上。改布局不会改卡牌内容、样式与特效。</p>
          <p><strong>模板</strong>是一份完整存档母本，复制出新存档后再编辑；它和布局不在一个层级，布局不会保存成模板。现有两个「布局示例」存档只是展示了布局结果的成品。</p>
          <p><strong>动效</strong>是时间轴上的关键帧或卡牌特效：待机浮动、聚拢、翻面属于动效预设。布局不生成关键帧，也不按帧执行；需要运动就在轨道上编排，或用「全部关键帧」模式整体换排列。</p>

          <h3>取景、安全框与 2D / 3D 差异</h3>
          <p>布局内核只输出世界坐标，不做 2D / 3D 分支。调用方按镜头算出安全框后传进来：<code>halfH = distance × tan(fov/2)</code>，<code>halfW = halfH × aspect</code>，安全框再乘 <code>margin 0.94</code>。默认机位 <code>pz 7.6 / fov 33.7 / 16:9</code>，画面中心 <code>[0, 1.68]</code>；参数数值在这个基准画幅下等于世界单位，换其他画幅时按比例换算（竖屏收窄、4:3 收窄横宽）。</p>
          <table><thead><tr><th>项目</th><th>2D 正交</th><th>3D 透视</th></tr></thead><tbody>
            <tr><td>布局内核</td><td colSpan={2}>同一份 <code>resolveLayout()</code>，只输出世界坐标</td></tr>
            <tr><td>取景</td><td>按 Z 轴正视 XY 平面</td><td>由机位与 fov 推同一公式</td></tr>
            <tr><td>z 的含义</td><td>遮挡顺序，叠压类必须随序号单调</td><td>真实深度，同样要求单调防穿模</td></tr>
            <tr><td>默认机位</td><td>—</td><td>俯视 <code>py 12 / pz 14</code>；面板「正视机位」可切到与 2D 等价角度</td></tr>
          </tbody></table>
          <p><code>fit</code> 决定整组大小：<code>contain</code> 等比缩到安全框内（加间距会让卡变小）、<code>fixed</code> 固定卡大小、<code>fill</code> 撑满画幅。参数 <code>spacing / spacingX / spacingY</code> 是围绕中心缩放相对偏移的倍数，不改变卡大小，也不改 z。</p>

          <h3>布局目录</h3>
          <p>内置 {catalog.layouts.catalog.filter((l)=>l.builtin).length} 种，另有自定义布局；六族为 {Object.entries(catalog.layouts.families).map(([id,name])=>`${name}（${id}）`).join('、')}。下表由 <code>capabilities.layouts.catalog</code> 自动生成，参数表紧随其后。</p>
          <table><thead><tr><th>布局</th><th>名称 / 族</th><th>说明</th><th>批次</th></tr></thead><tbody>
            {catalog.layouts.catalog.map((l)=><tr key={l.id}>
              <td><code>{l.id}</code></td>
              <td>{l.name}<div className={styles.options}><span>{catalog.layouts.families[l.family]}</span></div></td>
              <td>{l.description || (l.builtin ? '内置生成器' : '自定义布局')}</td>
              <td>{l.builtin ? l.priority : '自定义'}</td>
            </tr>)}
          </tbody></table>

          <h3>参数表（自动生成）</h3>
          <p>与「对象与属性」同一套渲染逻辑，来源是 <code>capabilities.layouts.catalog[].params</code>；<code>defaults</code> 是已收敛并补齐默认值的完整参数。自定义布局复用其 builder 的参数表。</p>
          {catalog.layouts.catalog.map((l)=><article key={l.id} id={'layout-'+l.id}>
            <h4><code>{l.id}</code> · {l.name}</h4>
            {l.params.length ? <table><thead><tr><th>参数</th><th>含义</th><th>值与范围</th></tr></thead><tbody>
              {l.params.map((p)=><tr key={p.name}>
                <td><code>{p.name}</code></td><td>{p.label}</td>
                <td>{layoutKinds[p.kind]} · 默认 <code>{String(p.default)}</code>
                  {p.unit && ' · '+layoutUnits[p.unit]}
                  {p.min !== undefined && (p.max !== undefined ? ' · '+p.min+' 至 '+p.max : ' · ≥ '+p.min)}
                  {p.options && <div className={styles.options}>{p.options.map((o)=><span key={o}><code>{o}</code></span>)}</div>}
                </td>
              </tr>)}
            </tbody></table> : <p>explicit 布局用固定槽位，无参数表。</p>}
          </article>)}

          <h3>排序、间距、增删卡与轨道的关系</h3>
          <p><code>order</code> 决定谁占第几位：<code>stage</code> 按舞台数组顺序，<code>x</code> 从左到右，<code>id</code> 按实例 id 字典序。重排时<strong>先排序、再按序取位</strong>，不做「每张卡找最近位置」，否则动画会跳。</p>
          <table><thead><tr><th>情形</th><th>重排范围</th><th>其余卡</th></tr></thead><tbody>
            <tr><td>全选后套布局</td><td>全部舞台卡</td><td>—</td></tr>
            <tr><td>只选中部分</td><td>仅选区，中心用选区包围盒中心</td><td>位姿不变，重叠时给 overlap 警告</td></tr>
            <tr><td>删除若干卡</td><td>剩余卡重新占位，序号连续化</td><td>stack / hand 的 z 车道同步重算</td></tr>
          </tbody></table>
          <p>最终位姿的优先级：<strong>轨道采样值 → 布局位姿 → 卡牌基础值</strong>。应用布局有两种写入模式：<code>base</code> 只写基础值；<code>allKeys</code>（默认）同时改写该属性<strong>所有</strong>关键帧，否则播放到片尾会跳回原样。</p>
          <p><code>autoReflow</code> 默认开启：增删卡后只写基础值并同步常量轨道；若被重排的卡上存在<strong>非常量</strong>位姿轨道则暂停自动重排，面板提示「该卡有动画，重排需手动确认」，点「一键重排」确认后按 allKeys 执行。</p>

          <h3>界面操作步骤</h3>
          <ol>
            <li>在 2D 正交或 3D 正视机位下，用「全选」选中要排的卡；不选则作用于全部舞台卡。</li>
            <li>点一个布局缩略图，参数控件展开后调整列距、弧度、间距等，拖动即时重排。</li>
            <li>选「全部关键帧」或「仅基础值」；面板实时显示实际卡尺寸与取景比、出画与重叠警告。</li>
            <li>卡数变化后可用「一键重排」，或点「撤销这次排列」整组还原；「增删卡自动重排」开关随存档保存。</li>
          </ol>
        </section>

        <section id="examples"><h2>动画示例</h2>
          <p>以下片段来自同一份可播放存档，每段都是 <code>state.animation.tracks</code> 数组中的一条轨道。它们共用一个播放头。</p>
          <h3>卡牌平移，同时移动镜头</h3><p>主角从 X = −3 移到 X = 3，镜头向右平移并继续看向舞台中央。第 45 帧卡牌 X 为 0，镜头 X 为 2。</p>
          <TrackCode target="card:actor"/><TrackCode target="camera"/>
          <h3>文字淡入、余烬增强和黄昏切换</h3><p>标题在第 1 秒完全显现；余烬在 3 秒内逐渐增强；环境在第 2 秒切换到黄昏。</p>
          <TrackCode target="text:caption"/><TrackCode target="effect:sparks"/><TrackCode target="env"/>
          <details><summary>展开完整 JSON 存档示例</summary><pre><code data-example-json>{JSON.stringify(example,null,2)}</code></pre></details>
        </section>

        <section id="export"><h2>录制选择</h2>
          <p>用 <code>state.speed</code> 设置播放倍速。录制默认跟随播放，播放倍速为 0 时按 1× 录制。可用正数 <code>state.animation.recordingSpeed</code> 单独指定录制倍速。例如 90 帧动画按 2× 录制约为 1.5 秒，按 0.5× 约为 6 秒。关键帧仍按每秒 30 帧编排。</p>
          <p>用 <code>aspect</code> 选择画幅：横屏 <code>16:9</code> / <code>4:3</code>，竖屏 <code>9:16</code> / <code>3:4</code>。比例同时决定舞台框、取景安全框与录制分辨率（16:9 为 1920×1080、4:3 为 1440×1080、竖屏为 1080×1920 / 1080×1440）。<code>excluded</code> 保存录制时排除的对象，空数组会录入全部对象。</p>
          <pre><code>{'"excluded": ["env", "text:caption"]'}</code></pre>
          <p>这会在成片中隐藏舞台背景和标题。镜头始终按关键帧播放。录制选择随 JSON 保存，在模拟器点击「录制动画」即可生成视频。</p>
        </section>

        <section id="check"><h2>检查与预览</h2>
          <p>完整 JSON 用于说明存档结构；在模拟器点「载入存档」，从浮层选择已有存档后，可拖到第 45 帧核对中间姿态，再点「保存到项目」另存。若 Agent 需要自动检查，可使用以下同源地址。</p>
          <ul>
            <li><a href={catalog.links.self}>查询全部属性和特效目录</a>。也可以单独<a href={catalog.links.self+'?target=camera'}>查询镜头属性</a>，target 可取 camera、card、text、env 或 effect。</li>
            <li><a href={catalog.links.schema}>存档 JSON Schema</a> 可供编辑器补全和结构检查。<a href={catalog.links.example}>完整示例 JSON</a> 包含五类轨道。</li>
            <li><code>POST {catalog.links.validate.path}</code>，以 <code>application/json</code> 提交整份存档。成功返回 <code>{'{"valid":true,"issues":[]}'}</code>；字段或引用无效时返回 HTTP 422，<code>issues[].path</code> 定位到待修改的字段。此操作只检查数据。</li>
            <li>需要存到当前模拟器服务时，将同一份 JSON 提交至 <code>POST /api/simulator-saves</code>。省略顶层 <code>id</code> 会创建新存档，指定已有 <code>id</code> 会更新对应存档。<code>GET /api/simulator-saves/{'{id}'}</code> 可取回完整内容。</li>
            <li><a href={catalog.layouts.path}>排列布局目录</a>列出全部布局、参数表与默认值；<a href={catalog.layouts.path+'/fan'}>单个布局定义</a>可单独查询。<code>capabilities.layouts</code> 与目录同源，本页参数表由它自动生成。</li>
            <li><code>POST {catalog.layouts.resolve.path}</code> 只读算位姿，用于预览与校验；<code>POST {catalog.layouts.apply.path}</code> 把布局写进指定存档。新增自定义布局用 <code>POST {catalog.layouts.path}</code>，删除用 <code>DELETE {catalog.layouts.path}/{'{id}'}</code>；内置布局不可修改或删除。</li>
          </ul>
          <pre><code>{JSON.stringify({
            layout: { id: 'grid', params: { cols: 4, gapX: 1.2 } }, count: 9,
            cards: ['a','b','c','d','e','f','g','h','i'],
            frame: { aspect: '16:9', fov: 33.7, distance: 7.6, center: [0, 1.68] },
            fit: 'contain', order: 'stage',
          }, null, 2)}</code></pre>
          <p>响应含 <code>placements[]</code>（已带卡牌 id 与世界坐标 x/y/z/…）、<code>fit</code>、<code>warnings</code>；返回的 y 已含画面中心，可直接写回 <code>state.cards</code>。</p>
        </section>
      </main>
    </div>
  </div>;
}
