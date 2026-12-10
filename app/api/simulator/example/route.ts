import { exampleSave } from '../../../../src/simulator/capabilities';

export function GET(request: Request) {
  return Response.json({$schema:new URL('/api/simulator/schema', request.url).href, ...exampleSave()});
}
