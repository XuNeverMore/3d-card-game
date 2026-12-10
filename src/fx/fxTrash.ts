/**
 * 特效的「删除」= 软删除（假删）。
 *
 * 特效是代码里注册的目录项，运行时删不掉源码；这里把删除动作记成一条记录，
 * 存在服务端 data/trash/effects.json，所有列表/选择器都按这份记录过滤。
 * 已经挂上该特效的卡牌、存档不受影响 —— 只影响「还能不能选到它」。
 */
import { useSyncExternalStore } from 'react';
import { api, type TrashedFx } from '../api';

const EMPTY: TrashedFx[] = [];
let items: TrashedFx[] | null = null;
let hiddenCache: Set<string> | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function normalize(raw: Partial<TrashedFx> | null | undefined): TrashedFx {
  return {
    id: String(raw?.id ?? ''),
    label: String(raw?.label || raw?.id || ''),
    group: String(raw?.group ?? ''),
    deletedAt: String(raw?.deletedAt ?? ''),
  };
}

function commit(next: TrashedFx[]) {
  items = next;
  hiddenCache = null; // 下次取 hiddenFxIds() 时重算
  for (const listener of listeners) listener();
}

/** 已删除的特效列表；引用稳定，只有变化时才换新数组 */
export function trashedFx(): TrashedFx[] {
  return items ?? EMPTY;
}

/** 被删掉（隐藏）的特效 id 集合；同样保持引用稳定 */
export function hiddenFxIds(): Set<string> {
  hiddenCache ??= new Set((items ?? EMPTY).map((item) => item.id));
  return hiddenCache;
}

export function subscribeFxTrash(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 订阅回收站变化：删除/恢复后所有选择器一起刷新 */
export function useFxTrash(): TrashedFx[] {
  return useSyncExternalStore(subscribeFxTrash, trashedFx, () => EMPTY);
}

/** 拉取一次回收站记录；force 用于删除/恢复后强制重读 */
export function loadFxTrash(force = false): Promise<void> {
  if (!force && items) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await api.listTrashEffects();
      commit((res.items ?? []).map(normalize));
    } catch {
      // 服务端不可用：按「没有删除过」处理，不阻塞页面
    } finally {
      loading = null;
    }
  })();
  return loading;
}

export async function trashFx(entry: { id: string; label?: string; group?: string }): Promise<void> {
  const res = await api.trashFx(entry);
  commit((res.items ?? []).map(normalize));
}

export async function restoreFx(id: string): Promise<void> {
  const res = await api.restoreFx(id);
  commit((res.items ?? []).map(normalize));
}
