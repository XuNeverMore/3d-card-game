import { capabilities } from '../../../../src/simulator/capabilities';
import { store } from '../../../../lib/store.mjs';
import type { CustomLayout } from '../../../../src/core/layoutCatalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const catalog = capabilities(store.listLayouts() as CustomLayout[]);
  const kind = new URL(request.url).searchParams.get('target');
  if (kind === null) return Response.json(catalog);
  if (!Object.hasOwn(catalog.targets, kind)) {
    return Response.json({error:'未知对象类型', available:Object.keys(catalog.targets)}, {status:400});
  }
  return Response.json({version:catalog.version, kind, ...catalog.targets[kind]});
}
