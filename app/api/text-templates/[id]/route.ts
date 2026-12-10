import { getTemplate, removeTemplate, updateTemplate } from '@/lib/server/text-templates-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' } as const;
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const template = getTemplate(id);
  if (!template) return Response.json({ ok: false, error: '模板不存在' }, { status: 404, headers: NO_STORE });
  return Response.json({ ok: true, template }, { headers: NO_STORE });
}

export async function PUT(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!getTemplate(id)) return Response.json({ ok: false, error: '模板不存在' }, { status: 404, headers: NO_STORE });
  let body: { config?: unknown };
  try {
    body = await req.json() as { config?: unknown };
  } catch {
    return Response.json({ ok: false, error: '请求不是合法 JSON' }, { status: 400, headers: NO_STORE });
  }
  try {
    const template = updateTemplate(id, body.config);
    return Response.json({ ok: true, template }, { headers: NO_STORE });
  } catch (err) {
    return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 400, headers: NO_STORE });
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const removed = removeTemplate(id);
  if (!removed) return Response.json({ ok: false, error: '模板不存在' }, { status: 404, headers: NO_STORE });
  return Response.json({ ok: true, removed: removed.id }, { headers: NO_STORE });
}
