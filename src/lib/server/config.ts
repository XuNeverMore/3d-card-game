/**
 * 移植模块的根目录约定。
 * 目标项目是单包 Next 应用，projectRoot 即进程工作目录；
 * 保留 getConfig() 形状，供从 FXLab 移植的图片库等模块直接使用。
 */
export interface FxlabConfig {
  projectRoot: string;
}

export function getConfig(): FxlabConfig {
  return { projectRoot: process.cwd() };
}
