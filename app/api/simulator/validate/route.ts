import { validateSave } from '../../../../src/simulator/saveContract';

export async function POST(request: Request) {
  let document: unknown;
  try { document = await request.json(); }
  catch { return Response.json({valid:false,issues:[{path:[],message:'请求体必须是 JSON'}]}, {status:400}); }
  const issues = validateSave(document);
  return Response.json({valid:issues.length === 0, issues}, {status:issues.length ? 422 : 200});
}
