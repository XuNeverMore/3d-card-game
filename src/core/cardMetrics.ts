/**
 * 卡片几何全局常量 —— 比例的唯一真相来源。
 *
 * 改卡面比例只改这里的 CARD_ASPECT，以下全部自动跟随：
 *   · 贴图尺寸 TEX_W / TEX_H（浏览器与服务端共用）
 *   · 3D 卡牌世界尺寸 CARD_WORLD_W / CARD_WORLD_H
 *   · 卡面绘制 cardArt、布局 layout、离线脚本、测试断言
 *
 * CARD_ASPECT = 宽 / 高。2/3 即竖版 2:3（1024×1536）。
 */
export const CARD_ASPECT = 2 / 3;

/** 卡面贴图基准宽度（像素） */
export const CARD_TEX_W = 1024;
/** 卡面贴图高度，按全局比例推导 */
export const CARD_TEX_H = Math.round(CARD_TEX_W / CARD_ASPECT);

/** 3D 世界中的卡牌宽度 */
export const CARD_WORLD_W = 1.56;
/** 3D 世界中的卡牌高度，按全局比例推导 */
export const CARD_WORLD_H = CARD_WORLD_W / CARD_ASPECT;

/** 3D 卡牌实体厚度（世界单位）。改这里即可整体调整卡片厚薄 */
export const CARD_THICKNESS = 0.0093;

/** 卡面圆角占卡宽比例（与生成素材 36px@1024 一致）。cardArt 与 CSS 都按它统一 */
export const CARD_CORNER_RATIO = 36 / 1024;

/**
 * 内边框金线距卡边的比例，取自当前 Qwen 正面框素材（1024×1536 实测）。
 * 换边框素材时只需改这两个值，贴边元素（如姓名印章）会自动跟随。
 */
export const CARD_INNER_TOP = 36.5 / 1024;
export const CARD_INNER_RIGHT = 26.5 / 1024;

/** 按任意宽度推导卡面尺寸（保持全局比例） */
export function cardSize(width = CARD_TEX_W) {
  return { w: width, h: Math.round(width / CARD_ASPECT) };
}
