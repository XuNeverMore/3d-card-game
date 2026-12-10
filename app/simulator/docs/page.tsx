import type { Metadata } from 'next';
import { capabilities, exampleSave } from '../../../src/simulator/capabilities';
import styles from './guide.module.css';
import { DownloadGuide } from './DownloadGuide';

export const metadata: Metadata = {
  title: '时间轴关键帧 JSON 编写手册 · 史卡',
  description: '供 Agent 和服务编辑模拟器存档的对象、属性、单位、插值规则和可播放示例。',
};

const catalog = capabilities();
const example = exampleSave();
const names: Record<string,string> = {card:'卡牌', camera:'镜头', text:'文字', env:'舞台', effect:'舞台特效'};
const units: Record<string,string> = {
  degrees:'度', radians:'弧度', worldUnits:'舞台坐标单位', fractionOfWidth:'画面宽度比例，从左起',
  fractionOfHeight:'画面高度比例，从上起', pixelsAt1080Height:'以画面高 1080 为基准的像素',
  scaleFactor:'倍数', fraction:'比例', lightIntensity:'平行光强度', EV:'曝光档',
};
const types = {number:'数值', color:'十六进制颜色', text:'字符串', choice:'选项', boolean:'布尔值'};
const sections = [
  ['edit','编辑一份存档'], ['time','时间与过渡'], ['properties','对象与属性'],
  ['examples','动画示例'], ['export','录制选择'], ['check','检查与预览'],
];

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
          <p>用 <code>aspect</code> 选择横屏 <code>16:9</code> 或竖屏 <code>9:16</code>。<code>excluded</code> 保存录制时排除的对象，空数组会录入全部对象。</p>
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
          </ul>
        </section>
      </main>
    </div>
  </div>;
}
