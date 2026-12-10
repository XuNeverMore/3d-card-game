import { saveJsonSchema } from '../../../../src/simulator/saveContract';

export function GET(request: Request) {
  return Response.json({
    ...saveJsonSchema(), $id:new URL(request.url).origin + '/api/simulator/schema', title:'模拟器 JSON 存档 v1',
  }, {headers:{'Content-Type':'application/schema+json; charset=utf-8'}});
}
