/**
 * 从「卡牌汇聚 · 扇形展开」里拆出两个可复用的分镜存档：
 *
 *   1) 网格阵列（待机）  开场那一拍：5×2 正面阵列，统一间距，轻微上下浮动
 *   2) 扇形阵列（待机）  收尾那一拍：十张卡扇形落位，同款浮动，前后分层
 *
 * 都是**纯待机循环**：192 帧 / 6.4 秒，浮动与镜头呼吸都取 96 帧周期（整两个周期），
 * 首尾无缝 → 在模拟器里循环播放不会跳。可以直接当素材反复取用，也可以在上面继续加戏。
 *
 * 布局数值全部来自 scripts/lib/card-layout.mjs，与主存档同一份。
 *
 * 用法：node --import tsx scripts/build-layout-saves.mjs [--dry]
 */
import { store } from '../lib/store.mjs';
import { normalizeAnimation, sample } from '../src/simulator/animation.ts';
import { validateSave } from '../src/simulator/saveContract.ts';
import {
  GRID_S, LANE_GRID_GAIN, CY,
  buildCards, bob, bake, pushTrack, checkFraming, loopDrift,
} from './lib/card-layout.mjs';

const FOLDER = '可复用分镜';
const DURATION = 192;     // 6.4 秒
const IDLE_P = 96;        // 浮动 / 镜头呼吸周期：192 = 2 个整周期，首尾可无缝接上
const CAM_PZ = 7.60;
const CAM_FOV = 33.7;
const CAM_BREATH = 0.05;  // 镜头极轻微的推拉呼吸

/** 与主存档完全同色调，方便三个分镜直接剪在一起 */
const ENV = {
  terrain: 'plain',
  weather: 'clear',
  timeOfDay: 'dusk',
  palette: 'slate',
  stageTexture: 'stage:ink-wash',
  stageTextureMix: 1,
};

/** 开场阵列落位：平整网格 + 一点深度厚度（车道 0.12×） */
const placeGrid = (c) => ({
  x: c.gx, y: c.gy, z: c.gz + c.laneZ * LANE_GRID_GAIN,
  ry: 0, rz: 0, s: GRID_S, o: 1,
});

/** 扇形落位：与主存档展开到位的那一帧完全一致 */
const placeFan = (c) => ({
  x: c.fanPose.x, y: c.fanPose.y, z: c.fanPose.z,
  ry: 0, rz: c.fanPose.rz, s: c.fanPose.s, o: c.fanPose.o,
});

/** 常值轨道：两个 hold 关键帧，方便在模拟器里看到时间范围 */
const constant = (value) => [
  { frame: 0, value, curve: 'hold' },
  { frame: DURATION, value, curve: 'hold' },
];

function buildSave({ id, title, place }) {
  const cards = buildCards();
  const tracks = [];

  for (const c of cards) {
    const pose = place(c);
    const target = 'card:' + c.id;
    // 只有 y 在动（待机浮动），其余参数恒定 → 只需常数轨道
    pushTrack(tracks, target, 'x', constant(pose.x));
    pushTrack(tracks, target, 'y', bake((f) => pose.y + bob(f, c.fan, IDLE_P), [[0, DURATION, 6]]));
    pushTrack(tracks, target, 'z', constant(pose.z));
    pushTrack(tracks, target, 'ry', constant(pose.ry));
    pushTrack(tracks, target, 'rz', constant(pose.rz));
    pushTrack(tracks, target, 's', constant(pose.s));
    pushTrack(tracks, target, 'o', constant(pose.o));
  }

  /* 主角的冷色轮廓光，和主存档一致 */
  pushTrack(tracks, 'card:actor-wang', 'cardFx', [{ frame: 0, value: 'blue-aura', curve: 'hold' }]);

  /* 镜头：固定景别 + 极轻的前后呼吸（与浮动同周期，循环无缝） */
  pushTrack(tracks, 'camera', 'pz', bake(
    (f) => CAM_PZ + CAM_BREATH * Math.sin((2 * Math.PI * f) / IDLE_P),
    [[0, DURATION, 4]],
  ));
  pushTrack(tracks, 'camera', 'fov', constant(CAM_FOV));

  const state = {
    cards: cards.map((c) => {
      const p = place(c);
      return {
        id: c.id, card: c.card,
        x: p.x, y: p.y, z: p.z,
        rx: 0, ry: p.ry, rz: p.rz,
        s: p.s, o: p.o, selected: false,
      };
    }),
    libraryCards: [],
    animation: { version: 1, duration: DURATION, aspect: '16:9', tracks, excluded: [] },
    env: { ...ENV },
    camera: { px: 0, py: CY, pz: CAM_PZ, tx: 0, ty: CY, tz: 0, fov: CAM_FOV, orbit: false },
    texts: [],
    effects: [],
    playing: false,
    speed: 1,
    selectedCardId: null,
    showControls: true,
    scalePreset: 1,
  };

  state.animation = normalizeAnimation(state);
  const doc = { id, title, folder: FOLDER, automatic: false, state };

  const issues = validateSave(doc);
  if (issues.length) {
    console.error(`存档「${title}」校验未通过：`);
    for (const issue of issues) console.error(' -', issue.path.join('.'), issue.message);
    process.exit(1);
  }
  return doc;
}

/* ------------------------------- 生成两个存档 ------------------------------- */

const SAVES = [
  buildSave({ id: 'wang-zhongsi-grid-idle', title: '王忠嗣 · 网格阵列（待机）', place: placeGrid }),
  buildSave({ id: 'wang-zhongsi-fan-idle', title: '王忠嗣 · 扇形阵列（待机）', place: placeFan }),
];

for (const doc of SAVES) {
  const st = doc.state;
  const { worst } = checkFraming(st, sample);
  const drift = loopDrift(st, sample);
  const keys = st.animation.tracks.reduce((a, t) => a + t.keys.length, 0);
  console.log(`\n${doc.title}  (${doc.id})`);
  console.log(`  ${st.cards.length} 张卡 / ${st.animation.tracks.length} 轨 / ${keys} 关键帧 / ${st.animation.duration} 帧（${(st.animation.duration / 30).toFixed(1)} 秒）`);
  console.log(`  取景最坏 ${worst.ndc.toFixed(2)}（帧 ${worst.frame} · ${worst.id}）`);
  console.log(`  循环首尾漂移 ${drift.drift.toFixed(4)}（${drift.prop || '恒定'}）`);
}

if (process.argv.includes('--dry')) {
  console.log('\n[dry] 未写入存档');
} else {
  store.createSimulatorSaveFolder(FOLDER);
  for (const doc of SAVES) {
    const record = store.saveSimulatorSave({
      id: doc.id, title: doc.title, folder: FOLDER, automatic: false,
      state: structuredClone(doc.state),
    });
    console.log(`已保存：${record.id} · ${record.title} · ${record.state.cards.length} 张卡 / ${record.folder}`);
  }
}
