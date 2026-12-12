/** GET /api/simulator/layouts（目录） · POST（新增 / 覆盖自定义布局） */
import { store } from '../../../../lib/store.mjs';
import { LAYOUT_FAMILIES } from '@/core/cardLayouts';
import { isBuiltinLayout, layoutCatalog, validateCustomLayout } from '@/core/layoutCatalog';
import { customLayouts, failure, MAX_QUOTA, NO_STORE, readBody } from './_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  const custom = customLayouts();
  const items = layoutCatalog(custom);
  return Response.json({
    version: 1,
    count: items.length,
    builtinCount: items.filter((i) => i.builtin).length,
    customCount: items.filter((i) => !i.builtin).length,
    quota: MAX_QUOTA,
    families: LAYOUT_FAMILIES,
    layouts: items,
  }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  const read = await readBody(req);
  if (!read.ok) return read.response;
  const { value, issues } = validateCustomLayout(read.body);
  if (!value) return failure({ status: 422, error: '布局定义校验失败', issues });
  if (isBuiltinLayout(value.id)) {
    return failure({ status: 409, error: '内置布局不可修改' });
  }
  const saved = store.saveLayout(value);
  if (!saved.ok) return failure({ status: 429, error: `自定义布局已达配额 ${MAX_QUOTA} 条` });
  const entry = layoutCatalog(customLayouts()).find((e) => e.id === value.id);
  return Response.json({ ok: true, created: saved.created, layout: entry }, {
    status: saved.created ? 201 : 200, headers: NO_STORE,
  });
}
