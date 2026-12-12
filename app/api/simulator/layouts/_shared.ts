/** layouts 路由共用：JSON 读取、配额、错误码（设计文档 §8.4） */
import { store, MAX_CUSTOM_LAYOUTS } from '../../../../lib/store.mjs';
import { MAX_REQUEST_BYTES, type CustomLayout } from '@/core/layoutCatalog';
import type { ServiceError } from '@/core/layoutService';

export const NO_STORE = { 'cache-control': 'no-store' } as const;
export const MAX_QUOTA = MAX_CUSTOM_LAYOUTS;

export function customLayouts(): CustomLayout[] {
  return store.listLayouts() as CustomLayout[];
}

export async function readBody(req: Request): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) {
    return { ok: false, response: Response.json({ error: '请求体超过 256 KB' }, { status: 400, headers: NO_STORE }) };
  }
  let text: string;
  try { text = await req.text(); }
  catch { return { ok: false, response: Response.json({ error: '请求体读取失败' }, { status: 400, headers: NO_STORE }) }; }
  if (text.length > MAX_REQUEST_BYTES) {
    return { ok: false, response: Response.json({ error: '请求体超过 256 KB' }, { status: 400, headers: NO_STORE }) };
  }
  try { return { ok: true, body: JSON.parse(text) as unknown }; }
  catch { return { ok: false, response: Response.json({ error: '请求体必须是 JSON' }, { status: 400, headers: NO_STORE }) }; }
}

export function failure(err: ServiceError | { status: number; error: string; issues?: { path: (string | number)[]; message: string }[] }) {
  const body: Record<string, unknown> = { error: err.error };
  if (err.status === 422) { body.valid = false; body.issues = err.issues ?? []; }
  else if (err.issues) body.issues = err.issues;
  return Response.json(body, { status: err.status, headers: NO_STORE });
}
