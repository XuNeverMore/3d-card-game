/**
 * 特效参数的「默认值」存储。
 *
 * 预览页调好参数后点「设为默认」，这里把该特效的一组数值写进 localStorage；
 * 之后新挂上这个特效的卡牌（预览页 / 模拟器 / 主场景）在未显式设置参数时，
 * 都会先用这套默认值。属于本地偏好，不进项目存档。
 */
import { useSyncExternalStore } from 'react';
import type { FxParamValues } from './params';

const KEY = 'fx-defaults-v1';
export type Defaults = Record<string, FxParamValues>;

const EMPTY: Defaults = {};
let cache: Defaults | null = null;
const listeners = new Set<() => void>();

function read(): Defaults {
  if (typeof window === 'undefined') return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return EMPTY;
    const out: Defaults = {};
    for (const [id, values] of Object.entries(parsed as Record<string, unknown>)) {
      if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
      const clean: FxParamValues = {};
      for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
        if (typeof value === 'number' || typeof value === 'string') clean[key] = value;
      }
      if (Object.keys(clean).length) out[id] = clean;
    }
    return out;
  } catch {
    return EMPTY;
  }
}

/** 当前默认值快照；引用稳定，写入时才换新对象（供 useSyncExternalStore 使用）。 */
export function fxDefaults(): Defaults {
  cache ??= read();
  return cache;
}

function commit(next: Defaults) {
  cache = next;
  if (typeof window !== 'undefined') {
    try {
      if (Object.keys(next).length) window.localStorage.setItem(KEY, JSON.stringify(next));
      else window.localStorage.removeItem(KEY);
    } catch { /* 隐私模式下写不进去，忽略即可 */ }
  }
  for (const listener of listeners) listener();
}

export function setFxDefault(id: string, values: FxParamValues) {
  commit({ ...fxDefaults(), [id]: { ...values } });
}

export function clearFxDefault(id: string) {
  const current = fxDefaults();
  if (!(id in current)) return;
  const next = { ...current };
  delete next[id];
  commit(next);
}

export function subscribeFxDefaults(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 订阅默认值变化；SSR 阶段返回空表，保证首屏一致。 */
export function useFxDefaults(): Defaults {
  return useSyncExternalStore(subscribeFxDefaults, fxDefaults, () => EMPTY);
}
