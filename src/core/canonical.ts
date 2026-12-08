/** 稳定序列化 & 简易 hash，用于缓存与"是否修改"判断 */

export function stableStringify(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) out[key] = sortDeep(obj[key]);
    return out;
  }
  return value;
}

export function hashString(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** 可读的 slug：保留中文会导致 URL 编码问题，因此中文转拼音风格不可行时退化为 hash */
export function slugify(input: string, fallbackPrefix = 'card'): string {
  const ascii = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const latin = ascii.replace(/[^a-z0-9-]+/g, '');
  if (latin.length >= 3) return latin.slice(0, 42);
  return `${fallbackPrefix}-${hashString(input)}`;
}
