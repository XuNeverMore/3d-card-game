/** POST /api/simulator/layouts/resolve —— 只读计算位姿，不碰任何存档 */
import { resolveRequest } from '@/core/layoutService';
import { customLayouts, failure, NO_STORE, readBody } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const read = await readBody(req);
  if (!read.ok) return read.response;
  const result = resolveRequest(read.body, customLayouts());
  if (!result.ok) return failure(result);
  return Response.json(result.value, { headers: NO_STORE });
}
