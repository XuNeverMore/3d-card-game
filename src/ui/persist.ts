import { api } from '../api';
import type { Project } from '../core/schema';
import { parseProject } from '../core/validate';
import { useStudio } from '../store';

/** 保存当前项目：服务端 + localStorage 双写；服务端不可用时不阻塞创作 */
export async function saveProjectToServer(project: Project) {
  try {
    return await api.saveProject(project);
  } catch (err) {
    // 纯浏览器模式：localStorage 已由 store 写入
    console.warn('[stagecraft] 服务端保存失败，已保留本地草稿', err);
    throw err;
  }
}

export function openProject(payload: unknown, opts: { savedToLibrary?: boolean } = {}) {
  const res = parseProject(payload);
  if (!res.ok || !res.project) {
    return { ok: false as const, issues: res.issues };
  }
  useStudio.getState().setProject(res.project);
  if (!opts.savedToLibrary) {
    useStudio.getState().setSaving(false);
  }
  return { ok: true as const, project: res.project, warnings: res.warnings };
}
