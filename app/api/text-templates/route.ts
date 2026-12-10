import { addTemplate, listTemplates } from '@/lib/server/text-templates-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' } as const;

export async function GET() {
  return Response.json({ ok: true, templates: listTemplates() }, { headers: NO_STORE });
}

/** POST { config: TextTemplateConfig } —— 保存一份完整文字配置 */
export async function POST(req: Request) {
  let body: { config?: unknown };
  try {
    body = await req.json() as { config?: unknown };
  } catch {
    return Response.json({ ok: false, error: '请求不是合法 JSON' }, { status: 400, headers: NO_STORE });
  }
  try {
    const record = addTemplate(body.config);
    return Response.json({ ok: true, template: record }, { headers: NO_STORE });
  } catch (err) {
    return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 400, headers: NO_STORE });
  }
}
