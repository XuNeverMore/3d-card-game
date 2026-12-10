import { capabilities } from '../../../../src/simulator/capabilities';

export function GET(request: Request) {
  const catalog = capabilities();
  const kind = new URL(request.url).searchParams.get('target');
  if (kind === null) return Response.json(catalog);
  if (!Object.hasOwn(catalog.targets, kind)) {
    return Response.json({error:'未知对象类型', available:Object.keys(catalog.targets)}, {status:400});
  }
  return Response.json({version:catalog.version, kind, ...catalog.targets[kind]});
}
