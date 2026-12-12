/** GET / DELETE /api/simulator/layouts/{id} */
import { store } from '../../../../../lib/store.mjs';
import { getCatalogEntry, isBuiltinLayout } from '@/core/layoutCatalog';
import { customLayouts, failure, NO_STORE } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const entry = getCatalogEntry(id, customLayouts());
  if (!entry) return failure({ status: 404, error: `布局不存在：${id}` });
  return Response.json(entry, { headers: NO_STORE });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (isBuiltinLayout(id)) return failure({ status: 409, error: '内置布局不可修改' });
  if (!store.deleteLayout(id)) return failure({ status: 404, error: `布局不存在：${id}` });
  return Response.json({ ok: true, id }, { headers: NO_STORE });
}
