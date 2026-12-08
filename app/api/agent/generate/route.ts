import { NextResponse } from 'next/server';
import { buildPrompt, detectAgents, generateWithCli, generateWithHttp } from '../../../../lib/agent.mjs';
import { localGenerate } from '../../../../lib/local-generator.mjs';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** 从 agent 的输出里抠出第一个 JSON 对象（CLI 常常会带前言/```json 围栏） */
function tryJson(text: string) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) ?? {};
  const { script, provider = 'auto', catalog = [], title, rules } = body as {
    script?: string;
    provider?: string;
    catalog?: { id: string; kind: string; name: string; summary?: string }[];
    title?: string;
    rules?: string;
  };
  if (!script || String(script).trim().length < 20) {
    return NextResponse.json({ error: '脚本太短，至少给 agent 一段 20 字以上的历史叙述' }, { status: 400 });
  }

  const prompt = buildPrompt({ script, rules, catalog, title });
  const trace: { provider: string; status: string; ms?: number; message?: string }[] = [];
  const detected = await detectAgents();
  const available = new Set(detected.filter((d) => d.available).map((d) => d.id));
  const order = provider === 'auto' ? ['codex', 'claude', 'custom', 'openai'] : [provider];

  let payload: unknown = null;
  let source = 'local';
  for (const p of order) {
    if (!available.has(p)) {
      trace.push({ provider: p, status: 'skipped', message: '未安装或未配置' });
      continue;
    }
    const t0 = Date.now();
    const result = p === 'openai' ? await generateWithHttp(prompt) : await generateWithCli(p, prompt);
    trace.push({
      provider: p,
      status: result.ok ? 'ok' : 'error',
      ms: Date.now() - t0,
      message: result.ok ? '' : result.stderr.slice(0, 400),
    });
    if (result.ok && result.stdout.trim()) {
      const json = tryJson(result.stdout);
      if (json) {
        payload = json;
        source = p;
        break;
      }
      trace.push({ provider: p, status: 'invalid-json', message: result.stdout.slice(0, 300) });
    }
  }

  if (!payload) {
    payload = localGenerate(script, { title });
    source = 'local';
  }
  return NextResponse.json({ ok: true, source, payload, trace, prompt });
}
