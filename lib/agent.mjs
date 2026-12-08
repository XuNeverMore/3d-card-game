/**
 * Agent 桥：把剧本 + 规则交给本地 CLI agent（codex / claude / 自定义命令），拿回结构化牌组。
 *
 * 设计要点
 * - 服务端独占：系统的 API key 只在服务端；浏览器只发送剧本文本。
 * - 渐进式降级：CLI 不可用 → 分别尝试 CLI 与 HTTP 兼容接口 → 最终用内置本地生成器（离线可用）。
 * - 输出契约固定：agent 必须输出一个 JSON 对象，字段见 buildPrompt()。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_RULES = `你是「史卡 STAGECRAFT」的历史卡牌导演。把用户提供的历史短视频脚本拆解成可复用的卡牌与分镜。

输出必须是一个 JSON 对象，不要输出 markdown、解释或注释：
{
  "deck": {
    "title": "牌组名（<=20字）",
    "subtitle": "一句话副标题",
    "era": "年代，如「东汉末年」",
    "theme": { "name": "水墨·竹简", "palette": "ink|ember|jade|gold|slate|violet", "preset": "ink|scroll|bronze|night", "accent": "#c9a86a", "paper": "#efe6d2" },
    "stage": { "layout": "arc|line|circle|twin|scatter", "camera": "overhead|hero|march|duel|chronicle|crown",
               "weather": "clear|rain|storm|snow|fog|sand|embers", "terrain": "plain|ridge|river|sea|desert|city",
               "timeOfDay": "dawn|day|dusk|night", "palette": "ink|ember|jade|gold|slate|violet" },
    "cards": [{
      "id": "小写英文/拼音短 ID，如 caocao",
      "kind": "person|event|place|faction|artifact|concept",
      "name": "卡名",
      "subtitle": "官职或称号",
      "era": "东汉 · 155–220",
      "tags": ["丞相", "魏"],
      "summary": "卡面一句话，18–34字",
      "details": "放大讲解用的详细简介，120–320字，可分段。史实必须准确，不确定的不要编。",
      "stats": [{ "label": "统率", "value": "92" }, { "label": "兵力", "value": "20万" }],
      "portrait": "",
      "color": "#8a5a3b"
    }],
  },
  "script": {
    "title": "片名",
    "logline": "一句话主旨",
    "beats": [ { "type": "...", "duration": 4, ... } ]
  }
}

分镜 beat 类型（duration 单位秒，0.3~60）：
- { "type":"prologue", "title":"片名", "subtitle":"副题", "duration":5, "transition":"fade" }
- { "type":"scene", "weather":"rain", "terrain":"river", "timeOfDay":"night", "palette":"ember", "camera":"chronicle", "duration":3 }
- { "type":"card", "cardId":"caocao", "pose":"slam|enter|focus|stack|aside|return", "detail":true, "caption":"字幕", "duration":6, "camera":"hero" }
- { "type":"caption", "text":"旁白文字", "style":"subtitle|quote|chapter", "duration":4 }
- { "type":"effect", "effect":"rain|storm|fog|snow|fire|embers|smoke|dust|leaves|motes|lightning|banners", "target":"卡牌ID(可选)", "intensity":1, "duration":4 }
- { "type":"layout", "preset":"arc|line|circle|twin|scatter", "duration":2 }
- { "type":"move", "cardId":"caocao", "x":-2, "z":1.5, "rot":15, "duration":2 }
- { "type":"outro", "title":"结语", "lines":["要点一","要点二"], "duration":6 }

编导规则：
1. 每张人物/事件卡至少出现一次；介绍核心人物时用 pose:"focus" 或 detail:true，并在该 beat 写 caption。
2. 卡片总数 6–18 张，宁可少而精；每个 beat 都要有信息量。
3. 全片 45–120 秒；片头之后先用一个 scene 定调，再逐张出牌。
4. 每 2–3 个 card beat 插一个 caption 或 effect，避免画面单调；下雨/火焰等特效要服务叙事。
5. 只能引用 deck.cards 中存在的 cardId。所有文字使用简体中文。
6. 不得虚构史实；不确定的细节用笼统表述。`;

function runCli(command, args, { input, timeoutMs = 180000, env } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd: process.env.AGENT_CWD || process.cwd(),
        env: { ...process.env, ...(env ?? {}) },
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
      });
    } catch (err) {
      resolve({ ok: false, stdout: '', stderr: String(err), code: -1 });
      return;
    }
    let stdout = '';
    let stderr = '';
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        child.kill('SIGKILL');
        resolve({ ok: false, stdout, stderr: `${stderr}\n[timeout after ${timeoutMs}ms]`, code: -1 });
      }
    }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: false, stdout, stderr: `${stderr}\n${String(err)}`, code: -1 });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout, stderr, code });
    });
    if (input !== undefined) {
      child.stdin.write(input);
      child.stdin.end();
    } else {
      child.stdin.end();
    }
  });
}

export async function detectAgents() {
  const candidates = [
    { id: 'codex', command: process.env.CODEX_BIN || 'codex', versionArgs: ['--version'], label: 'Codex CLI' },
    { id: 'claude', command: process.env.CLAUDE_BIN || 'claude', versionArgs: ['--version'], label: 'Claude Code' },
    { id: 'custom', command: process.env.AGENT_BIN || '', versionArgs: ['--version'], label: '自定义 CLI (AGENT_BIN)' },
    { id: 'openai', command: '', versionArgs: [], label: 'OpenAI 兼容接口 (HTTP)' },
  ];
  const out = [];
  for (const c of candidates) {
    if (c.id === 'openai') {
      out.push({ ...c, available: Boolean(process.env.AGENT_API_KEY || process.env.OPENAI_API_KEY), detail: process.env.AGENT_BASE_URL || 'https://api.openai.com/v1' });
      continue;
    }
    if (!c.command) {
      out.push({ ...c, available: false, detail: '未配置' });
      continue;
    }
    const res = await runCli(c.command, c.versionArgs, { timeoutMs: 8000 });
    out.push({ ...c, available: res.ok, detail: res.ok ? firstLine(res.stdout || res.stderr) : '未安装或不可执行' });
  }
  return out;
}

function firstLine(s) {
  return (s || '').trim().split('\n')[0].slice(0, 120);
}

export function buildPrompt({ script, rules, catalog, title }) {
  const parts = [`# 任务\n${title || '把下面的历史短视频脚本做成卡牌短片'}`, '\n# 输出契约\n' + (rules || DEFAULT_RULES)];
  if (catalog?.length) {
    parts.push(
      `\n# 可复用牌库（若合适可直接沿用 id 与卡面，避免重复造卡）\n` +
        catalog.slice(0, 60).map((c) => `- ${c.id} | ${c.kind} | ${c.name} | ${c.summary ?? ''}`).join('\n'),
    );
  }
  parts.push(`\n# 剧本原文\n<SCRIPT>\n${script}\n</SCRIPT>\n\n只输出 JSON。`);
  return parts.join('\n');
}

export async function generateWithCli(provider, prompt, timeoutMs = Number(process.env.AGENT_TIMEOUT_MS || 180000)) {
  const tmp = path.join(os.tmpdir(), `stagecraft-prompt-${Date.now()}.txt`);
  fs.writeFileSync(tmp, prompt, 'utf8');
  try {
    if (provider === 'codex') {
      // codex exec 读取文件内容作为提示，跳过交互确认
      const res = await runCli(process.env.CODEX_BIN || 'codex', ['exec', '--skip-git-repo-check', '-s', 'read-only', prompt], { timeoutMs });
      return res;
    }
    if (provider === 'claude') {
      const res = await runCli(process.env.CLAUDE_BIN || 'claude', ['-p', prompt, '--output-format', 'text'], { timeoutMs });
      return res;
    }
    if (provider === 'custom') {
      const bin = process.env.AGENT_BIN;
      if (!bin) return { ok: false, stdout: '', stderr: 'AGENT_BIN 未配置', code: -1 };
      const args = (process.env.AGENT_ARGS || '').split(' ').filter(Boolean);
      return runCli(bin, [...args, prompt], { timeoutMs });
    }
    return { ok: false, stdout: '', stderr: `未知 provider: ${provider}`, code: -1 };
  } finally {
    fs.rm(tmp, { force: true }, () => {});
  }
}

export async function generateWithHttp(prompt, timeoutMs = Number(process.env.AGENT_TIMEOUT_MS || 120000)) {
  const key = process.env.AGENT_API_KEY || process.env.OPENAI_API_KEY;
  if (!key) return { ok: false, stdout: '', stderr: '未配置 AGENT_API_KEY', code: -1 };
  const base = (process.env.AGENT_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.AGENT_MODEL || 'gpt-4.1-mini';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: '你只输出符合契约的 JSON，不输出任何其他文字。' },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.7,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, stdout: '', stderr: `HTTP ${res.status}: ${(await res.text()).slice(0, 400)}`, code: res.status };
    const json = await res.json();
    const text = json.choices?.[0]?.message?.content ?? '';
    return { ok: true, stdout: text, stderr: '', code: 0 };
  } catch (err) {
    return { ok: false, stdout: '', stderr: String(err), code: -1 };
  }
}
