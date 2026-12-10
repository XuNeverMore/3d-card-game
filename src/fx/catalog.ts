/**
 * 特效目录：页面列表、筛选与调用示例都从这里生成。
 *
 * 新增特效只需要两步：
 *   1) 场景粒子特效：在 core/schema.ts 的 EFFECTS / EFFECT_META 注册，目录会自动收录；
 *   2) 卡牌自身特效：在 CARD_FX 里加一项，并在 EffectPreview 里补一个预览分支。
 */
import { EFFECTS, EFFECT_META, type EffectId } from '../core/schema';

export const FOCUS_DETAIL_ID = 'focus-detail' as const;
export const PARTICLE_DISSOLVE_ID = 'particle-dissolve' as const;
export const SAND_SWEEP_ID = 'sand-sweep' as const;
export const BURN_AWAY_ID = 'burn-away' as const;
export const ICE_SHATTER_ID = 'ice-shatter' as const;
export const BLOOD_SPLASH_ID = 'blood-splash' as const;
export const BLOOD_FLOW_ID = 'blood-flow' as const;
export const ARROW_PIERCE_ID = 'arrow-pierce' as const;
export const BLUE_AURA_ID = 'blue-aura' as const;
export const RAGE_BURST_ID = 'rage-burst' as const;
export type CardFxId = typeof FOCUS_DETAIL_ID | typeof PARTICLE_DISSOLVE_ID | typeof SAND_SWEEP_ID | typeof BURN_AWAY_ID | typeof ICE_SHATTER_ID | typeof BLOOD_SPLASH_ID | typeof BLOOD_FLOW_ID | typeof ARROW_PIERCE_ID | typeof BLUE_AURA_ID | typeof RAGE_BURST_ID;
export type FxId = EffectId | CardFxId;
export type FxGroup = 'card' | 'weather' | 'battle' | 'ambient';

export interface FxMeta {
  id: FxId;
  label: string;
  group: FxGroup;
  hint: string;
  detail: string;
  usage: string;
}

export const FX_GROUP_META: Record<FxGroup, { label: string; hint: string }> = {
  card: { label: '卡牌特效', hint: '作用在卡面与查看交互上，可独立嵌入任意页面' },
  weather: { label: '天气', hint: '改变舞台氛围，也可作为单幕的瞬时特效' },
  battle: { label: '战场', hint: '火焰、烟柱、战旗等，可指定卡牌为发射点' },
  ambient: { label: '环境', hint: '贴地或漂浮的环境粒子，用于铺陈气氛' },
};

const KIND_GROUP: Record<string, FxGroup> = {
  天气: 'weather',
  战场: 'battle',
  环境: 'ambient',
};

/** 场景特效的完整说明，补充 EFFECT_META 里的一行提示 */
const SCENE_DETAILS: Record<EffectId, string> = {
  rain: '细密雨丝自上而下穿过舞台，强度越高雨越密；常与雾、暗色天光叠用。',
  storm: '在降雨基础上叠加斜吹的风压与偶发闪电，适合危机推进的段落。',
  fog: '贴地流动的雾层，遮住卡牌底部与地形边界，让画面更有纵深。',
  snow: '缓慢飘落的雪片，速度低、覆盖广，适合静默或肃杀的场景。',
  fire: '可指定某张卡作为燃烧点，火苗跳动并伴随上升余烬；火焰跟随卡牌位置。',
  embers: '橙色火星从地面缓缓升起，用于战斗后的余温与暗场过渡。',
  smoke: '翻滚上升的烟柱，可与火焰同挂在一张卡上，形成燃烧现场。',
  dust: '贴地飞掠的尘土，低角度镜头下最能看出颗粒速度。',
  leaves: '带旋转的落叶飘过画面，适合秋景、行军与时间流逝。',
  motes: '金色微尘在光柱里缓慢浮动，给静态镜头增加呼吸感。',
  lightning: '瞬时照亮整个舞台的雷击，天然适合作为转场重音。',
  banners: '四周翻飞的旌旗，随舞台边缘排布，强化战场规模感。',
};

/** 卡牌自身的特效（与场景粒子分开，便于将来独立扩展） */
export const CARD_FX: FxMeta[] = [
  {
    id: FOCUS_DETAIL_ID,
    label: '放大查看介绍',
    group: 'card',
    hint: '卡牌推近、翻面查看，右侧同步展开称号与详细简介',
    detail: '从内置样例「赤壁之战」的放大讲解交互中拆出的独立特效：卡牌以高分辨率卡面重新绘制，支持拖动旋转、滚轮缩放、翻面与复位；介绍区直接读取卡牌的 summary / details / stats，复用同一份数据，不再依赖 3D 场景与播放器。',
    usage: '<FocusDetailEffect card={card} />',
  },
  {
    id: PARTICLE_DISSOLVE_ID,
    label: '粒子消散',
    group: 'card',
    hint: '卡面逐点蚀空，化为原色粒子上浮后消失',
    detail: '从卡面画布直接采样颜色：蚀空点随时间扩大，被吞掉的像素变成带原色的粒子向上飘散，末段整张卡淡出并循环播放。可单独设置时长与粒子密度，适合卡片退场、转场或回忆消散。',
    usage: '<ParticleDissolveEffect card={card} duration={3} />',
  },
  {
    id: SAND_SWEEP_ID,
    label: '沙化',
    group: 'card',
    hint: '卡面自左向右松成沙粒，被风吹出画面右侧',
    detail: '风自左侧剥起：侵蚀前缘按噪声阈值自左向右扫过卡面，被扫到的像素连同周边小块一起剥落；每处像素同时变成一粒带原色的沙，速度被阵风调制后一路向右、只加速不回头，越过画缘即出画。最后一块散尽后整张卡消失，风继续从卡位卷起残沙穿场，直到循环重开。可单独设置时长与沙粒密度，适合卡牌退场、时间侵蚀或记忆崩解。',
    usage: '<SandSweepEffect card={card} duration={4} />',
  },
  {
    id: BURN_AWAY_ID,
    label: '烧尽',
    group: 'card',
    hint: '中央蚀空后燃起火焰，焦黑边缘向外扩散，灰烬升空',
    detail: '卡牌中央先出现不规则蚀孔，随后火焰沿孔洞边缘向上翻动，燃烧前缘缓慢向四周推进。残留卡面边缘逐渐发黑焦化，脱落的灰烬与少量余烬随热流旋转升空，直到边角烧尽，余灰消散后循环播放。支持设置时长与灰烬密度。',
    usage: '<BurnAwayEffect card={card} duration={8} />',
  },
  {
    id: ICE_SHATTER_ID,
    label: '结冰破碎',
    group: 'card',
    hint: '雪花落到中央，冰霜蔓延全卡，冰块带着卡面翻转碎裂',
    detail: '一片六角雪花飘落至卡牌中央，冰霜与晶纹从接触点向四周扩展，完全冻结后裂纹显现。卡面按不规则多边形分割，每块保留对应的原始卡面纹理，带冰层厚度与冷色反光，在统一透视相机下前后飞散、翻转下坠，最后消失并循环播放。',
    usage: '<IceShatterEffect card={card} duration={4} />',
  },
  {
    id: BLOOD_SPLASH_ID,
    label: '溅血',
    group: 'card',
    hint: '血沿抛物线高速甩溅，形成上大下小的水滴状血迹',
    detail: '五滴血带弯曲短拖影沿抛物线高速洒向卡面，落点从左上向右下弯曲错开，体积逐滴递减。卡牌受击轻微倾斜并回弹，水滴状血迹上部饱满、下端收尖，随后沿弯曲流痕向下延伸。血迹与卡面整体透视变形，默认四秒循环，支持暂停与重播。',
    usage: '<BloodSplashEffect card={card} duration={4} />',
  },
  {
    id: BLOOD_FLOW_ID,
    label: '流血',
    group: 'card',
    hint: '血液从牌顶渗出，沿不规则流痕浸染大部分牌面',
    detail: '多股血液从卡牌顶部同时渗出，粗细不一地向下分叉流动，形成半透明的红色浸染层。浸染覆盖约七成牌面，保留局部原始画面与边角细节，末端凝成缓慢下坠的血滴，默认五秒循环。',
    usage: '<BloodFlowEffect card={card} duration={5} />',
  },
  {
    id: ARROW_PIERCE_ID,
    label: '中箭',
    group: 'card',
    hint: '立体箭矢从后方飞入，射穿卡牌后停留并回弹',
    detail: 'Three.js 立体箭矢从卡牌后方高速飞入，箭杆、金属箭头与红色羽尾通过真实深度遮挡依次穿过卡面。命中瞬间卡牌轻微震动，穿刺点留下短暂的焦红环光，箭矢停在镜头前并循环播放。',
    usage: '<ArrowPierceEffect card={card} duration={3.8} />',
  },
  {
    id: BLUE_AURA_ID,
    label: '蓝焰斗气',
    group: 'card',
    hint: '蓝色火焰环绕卡牌，能量流光与微粒向上翻涌',
    detail: '卡牌四周燃起蓝色斗气，火舌持续向上翻卷，蓝白色边缘光与上升的能量微粒随火焰闪动。卡面保持可辨识，可暂停和重播。',
    usage: '<BlueAuraEffect card={card} />',
  },
  {
    id: RAGE_BURST_ID,
    label: '怒气爆发',
    group: 'card',
    hint: '火红斗气环绕卡牌，火焰与赤色能量向上翻涌',
    detail: '火红色斗气环绕卡牌，火舌持续向上翻卷，赤金边缘光与上升的能量微粒随火焰闪动。卡面保持可辨识，可暂停和重播。',
    usage: '<BlueAuraEffect card={card} color="rage" />',
  },
];

export const FX_CATALOG: FxMeta[] = [
  ...CARD_FX,
  ...EFFECTS.map((id): FxMeta => {
    const meta = EFFECT_META[id];
    return {
      id,
      label: meta.label,
      group: KIND_GROUP[meta.kind] ?? 'ambient',
      hint: meta.hint,
      detail: SCENE_DETAILS[id],
      usage: `<EffectLayer instances={[{ key: 'preview', effect: '${id}', intensity: 1, strength: 1 }]} />`,
    };
  }),
];

export function isCardFx(id: FxId): id is CardFxId {
  return CARD_FX.some((fx) => fx.id === id);
}

export function isSceneFx(id: FxId): id is EffectId {
  return isCardFx(id) ? false : EFFECTS.includes(id as EffectId);
}

export function findFx(id: FxId): FxMeta | undefined {
  return FX_CATALOG.find((fx) => fx.id === id);
}
