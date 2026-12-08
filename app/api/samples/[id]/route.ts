import { NextResponse } from 'next/server';
import { sampleById } from '../../../../lib/samples.mjs';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sample = sampleById(id);
  if (!sample) return NextResponse.json({ error: '样例不存在' }, { status: 404 });
  return NextResponse.json(sample);
}
