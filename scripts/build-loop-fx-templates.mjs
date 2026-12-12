/**
 * 创建「循环类卡牌特效」试看模板（一组）。
 *
 * 公共底子：
 *   · 单卡：王忠嗣·盛年（wang_zhongsi_general）
 *   · 舞台：程序插画「水墨远山」（stage:ink-wash，动态，按帧重绘）
 *   · 2D 正交舞台，卡牌正对镜头居中，90 帧 / 3 秒无关键帧，特效常驻循环
 *
 * 每个模板只差一个 cardLoopFx，方便横向对比同一条循环特效的观感。
 *
 * 注意：这里刻意没有做「卡牌 = 画面短边 75%」的自动适配——模拟器没有这层逻辑，
 * 卡牌占比是按 16:9 的正交视口手算后写死的（卡高 ≈ 画面高 70%），换画幅不会跟随。
 * 若要按任意画幅反解占比，需要另加取景纯函数。
 *
 * 用法：node --import tsx scripts/build-loop-fx-templates.mjs
 */
import { store } from '../lib/store.mjs';
import { normalizeAnimation } from '../src/simulator/animation.ts';
import { validateSave } from '../src/simulator/saveContract.ts';

const CARD_ID = 'wang_zhongsi_general';
const FOLDER = '循环特效模板';
const FPS = 30;
const DURATION = 90;
const SERVER = process.env.STAGECRAFT_SERVER ?? 'http://localhost:3300';

const card = store.listDecks()
  .flatMap((deck) => deck.cards ?? [])
  .find((item) => item.id === CARD_ID);
if (!card) throw new Error(`找不到卡牌：${CARD_ID}`);

/** 6 个代表性的循环特效 */
const TEMPLATES = [
  {
    id: 'tpl-loop-fx-float',
    title: '循环特效 · 上下浮动',
    fx: 'float',
    params: { amplitude: 0.12, speed: 1 },
    description: '王忠嗣·盛年悬停在水墨远山前，卡身按 0.12 世界单位上下起伏。最适合「人物登场前的悬停」或静态卡阵的呼吸感；浮动幅度可直接在卡牌特效面板里调。',
  },
  {
    id: 'tpl-loop-fx-focus-detail',
    title: '循环特效 · 放大查看介绍',
    fx: 'focus-detail',
    params: { speed: 1, size: 1, density: 1 },
    description: '浅金色微光沿牌边缓缓散开，持续提示「这张卡有点开的价值」。用作讲解位之前的定点提示，或片头把视线聚到主卡上。',
  },
  {
    id: 'tpl-loop-fx-blue-aura',
    title: '循环特效 · 蓝光聚气',
    fx: 'blue-aura',
    params: { speed: 1, intensity: 0.95 },
    description: '克制的蓝色粒子沿卡牌轮廓聚拢，适合临阵蓄力、统帅定计、守军稳住阵脚的镜头；火势（intensity）与速度单独可调。',
  },
  {
    id: 'tpl-loop-fx-rage-burst',
    title: '循环特效 · 怒意爆发',
    fx: 'rage-burst',
    params: { speed: 1.1, intensity: 1 },
    description: '被压住的怒意从卡面往外顶，节奏比蓝光更快、火势更满。用于复仇反击、背水一战，或人物情绪失控的持续镜头。',
  },
  {
    id: 'tpl-loop-fx-black-blue-flame',
    title: '循环特效 · 黑蓝焰',
    fx: 'black-blue-flame',
    params: { speed: 1, intensity: 1 },
    description: '偏冷偏暗的火焰裹着卡牌烧，暗示潜伏的危险。夜袭前夕、刺客现身，或暗线人物在边镇阴影里登场。',
  },
  {
    id: 'tpl-loop-fx-green-cyan-flame',
    title: '循环特效 · 青绿焰',
    fx: 'green-cyan-flame',
    params: { speed: 0.9, intensity: 0.95 },
    description: '青绿色火焰比其它焰色更「活」，读作生机复苏或援军抵达；也能当禁术、异象的暗示，用在伤后归队、力量重聚的段落。',
  },
];

/** 单个模板的完整 state：机位与卡位固定，只有特效不同 */
function buildState({ fx, params }) {
  const state = {
    cards: [{
      id: 'actor-wang',
      card,
      // 2D 正交：视口高 2·10.72·tan10° ≈ 3.78，卡高 2.34×1.076 ≈ 2.518 → 占画面高 66.6%
      // 卡心略低于画面中心（-0.15），把上方余量留到 0.78 世界单位给火焰外溢；
      // 火焰主要向上、向下分量很小，底部余量 0.48 足够
      x: 0, y: -0.15, z: 0,
      rx: 0, ry: 0, rz: 0,
      s: 1.076, o: 1,
      selected: false,
      cardLoopFx: [{ id: fx, params }],
      cardFxSpeed: 1,
    }],
    libraryCards: [],
    layers: [],
    grounds: [],
    texts: [],
    effects: [],
    env: {
      // 2D 正交舞台：卡面按原样直出，不加雾、地形与 bloom
      renderMode: '2d', terrain: 'plain', weather: 'clear', timeOfDay: 'day', palette: 'ink',
      // 程序插画：水墨远山（动态，按模拟器帧相位重绘）
      stageTexture: 'stage:ink-wash', stageTextureMix: 1,
      cameraFillEnabled: true, cameraFillIntensity: 1.1, cameraFillColor: '#ffffff',
      exposureEV: 0, stageBlur: 0,
    },
    // 正交取景：视口高 = 2·|p−t|·tan(fov/2)，与 2D 人物卡模板同一套参数
    camera: { px: 0, py: 0, pz: 10.72, tx: 0, ty: 0, tz: 0, fov: 20, orbit: false },
    animation: { version: 1, duration: DURATION, aspect: '16:9', tracks: [], excluded: [] },
    playing: true,
    speed: 1,
    selectedCardId: 'actor-wang',
    showControls: true,
    scalePreset: 1,
  };
  state.animation = normalizeAnimation(state);
  return state;
}

store.createSimulatorSaveFolder(FOLDER);

let saved = 0;
for (const spec of TEMPLATES) {
  const state = buildState(spec);
  const issues = validateSave({ id: spec.id, title: spec.title, state });
  if (issues.length) {
    console.error(`✗ ${spec.title} 校验失败：`);
    for (const issue of issues) console.error('   -', issue.path.join('.'), issue.message);
    continue;
  }
  const record = store.saveSimulatorTemplate({
    id: spec.id,
    title: spec.title,
    folder: FOLDER,
    description: spec.description,
    state,
  });
  saved += 1;
  console.log(`✓ ${record.title}`);
  console.log(`   ID: ${record.id}`);
  console.log(`   模板编辑: ${SERVER}/simulator/template/${record.id}`);
  console.log(`   直接预览: ${SERVER}/simulator/${record.id}`);
}

console.log(`\n共写入 ${saved}/${TEMPLATES.length} 个模板 · ${DURATION} 帧 / ${(DURATION / FPS).toFixed(1)} 秒 · 文件夹「${FOLDER}」`);
