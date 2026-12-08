import { api } from '../api';
import type { Project } from '../core/schema';
import { parseProject } from '../core/validate';
import { readLocalProject, useStudio } from '../store';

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

/**
 * 按项目 id 载入：本地草稿优先（未保存的修改不丢），没有草稿再取服务端版本。
 * 项目页用它恢复自己的那一份，各项目互不干扰。
 */
export async function loadProjectById(id: string): Promise<{
  ok: boolean;
  issues: string[];
  source?: 'local' | 'server';
}> {
  const local = readLocalProject(id);
  if (local) {
    const res = openProject(local);
    if (res.ok) {
      useStudio.setState({ dirty: true });
      return { ok: true, issues: [], source: 'local' };
    }
    // 本地草稿损坏时不直接失败，继续尝试服务端版本
  }
  try {
    const remote = await api.getProject(id);
    const res = openProject(remote);
    if (!res.ok) return { ok: false, issues: res.issues };
    useStudio.setState({
      dirty: false,
      lastSavedAt: (remote as { updatedAt?: string }).updatedAt ?? null,
    });
    return { ok: true, issues: [], source: 'server' };
  } catch (err) {
    return { ok: false, issues: [`项目不存在或服务端不可用：${(err as Error).message}`] };
  }
}
