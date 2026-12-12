/** POST /api/simulator/layouts/apply —— 把布局应用到某份存档 */
import { store } from '../../../../../lib/store.mjs';
import { applyLayoutToState, type ApplyInput } from '@/core/layoutService';
import { customLayouts, failure, NO_STORE, readBody } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const read = await readBody(req);
  if (!read.ok) return read.response;
  const body = read.body as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || typeof body.saveId !== 'string' || !body.layout || typeof body.layout !== 'object') {
    return failure({ status: 400, error: '缺少 saveId 或 layout' });
  }
  const save = store.getSimulatorSave(body.saveId);
  if (!save) return failure({ status: 404, error: `存档不存在：${body.saveId}` });
  if (save.kind === 'template') return failure({ status: 423, error: '模板为只读' });
  if (!save.state || typeof save.state !== 'object') return failure({ status: 422, error: '存档缺少 state' });

  const input: ApplyInput = {
    saveId: body.saveId,
    layout: body.layout as ApplyInput['layout'],
    ...(body.target !== undefined ? { target: body.target as ApplyInput['target'] } : {}),
    ...(body.mode !== undefined ? { mode: body.mode as ApplyInput['mode'] } : {}),
    ...(body.order !== undefined ? { order: body.order as ApplyInput['order'] } : {}),
    ...(body.fit !== undefined ? { fit: body.fit as ApplyInput['fit'] } : {}),
  };
  const result = applyLayoutToState(save.state, input, customLayouts());
  if (!result.ok) return failure(result);

  const record = store.saveSimulatorSave({ ...save, state: result.value.state });
  const output = { ...result.value.output, save: { id: record.id, updatedAt: record.updatedAt } };
  return Response.json(output, { headers: NO_STORE });
}
