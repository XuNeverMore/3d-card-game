import { NextResponse } from 'next/server';
import { detectAgents, DEFAULT_RULES } from '../../../../lib/agent.mjs';
import { store } from '../../../../lib/store.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const detected = await detectAgents();
  const settings = store.getSettings();
  return NextResponse.json({
    candidates: detected,
    preferred: settings.agentProvider || 'auto',
    rules: settings.rules ?? DEFAULT_RULES,
  });
}
