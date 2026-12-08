import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(store.getSettings());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) ?? {};
  return NextResponse.json(store.saveSettings(body));
}
