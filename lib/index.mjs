/**
 * 服务端逻辑的统一入口。
 *
 * 这些模块是**普通 JS（.mjs）**，可以被 Next 的 Route Handler、命令行脚本、
 * 以及 vitest 直接导入——不需要经过打包器，也就不需要 tsx 之外的任何转译步骤。
 *
 * （卡面绘制 `src/cards/cardArt.ts` 是唯一的 TS 依赖，由 Node 的 tsx loader 负责。）
 */
export { ROOT, DATA_DIR, store } from './store.mjs';
export { buildPrompt, DEFAULT_RULES, detectAgents, generateWithCli, generateWithHttp } from './agent.mjs';
export { localGenerate } from './local-generator.mjs';
export { samples, sampleById } from './samples.mjs';
export { renderCardPng, renderBackPng } from './card-render.mjs';
export { registerFonts, FONT_SERIF, FONT_SANS } from './fonts.mjs';
