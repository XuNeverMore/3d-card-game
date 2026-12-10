/**
 * 文字模板本地存储：data/text-templates.json（原子写）。
 * 与 FXLab 的 template.json 不同，目标项目把全部模板收在一份索引里，便于备份与迁移。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { normalizeConfig, type TextTemplateConfig } from '@/lib/text-template/types';
import { getConfig } from './config';

export interface TextTemplateRecord {
  id: string;
  name: string;
  config: TextTemplateConfig;
  createdAt: number;
  updatedAt: number;
}

interface TemplateIndex {
  version: 1;
  templates: TextTemplateRecord[];
}

const ID_RE = /^tpl-[a-z0-9]+-[a-f0-9]{6}$/;

function indexPath(): string {
  return path.join(getConfig().projectRoot, 'data', 'text-templates.json');
}

function readAll(): TextTemplateRecord[] {
  const file = indexPath();
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<TemplateIndex>;
    if (!raw || !Array.isArray(raw.templates)) return [];
    return raw.templates.filter((item): item is TextTemplateRecord =>
      !!item && typeof item === 'object' && typeof item.id === 'string' && ID_RE.test(item.id)
      && typeof item.name === 'string' && !!item.config && typeof item.config === 'object');
  } catch {
    return [];
  }
}

function writeAll(items: TextTemplateRecord[]): void {
  const file = indexPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.text-templates-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
  const payload: TemplateIndex = { version: 1, templates: items };
  try {
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* 忽略清理失败 */ }
    throw err;
  }
}

export function listTemplates(): TextTemplateRecord[] {
  return readAll().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getTemplate(id: string): TextTemplateRecord | null {
  return ID_RE.test(id) ? readAll().find((item) => item.id === id) ?? null : null;
}

export function addTemplate(input: unknown): TextTemplateRecord {
  const config = normalizeConfig(input);
  const now = Date.now();
  const record: TextTemplateRecord = {
    id: `tpl-${now.toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    name: config.name,
    config,
    createdAt: now,
    updatedAt: now,
  };
  writeAll([record, ...readAll()]);
  return record;
}

export function updateTemplate(id: string, input: unknown): TextTemplateRecord | null {
  const old = getTemplate(id);
  if (!old) return null;
  const config = normalizeConfig(input);
  const next: TextTemplateRecord = { ...old, name: config.name, config, updatedAt: Date.now() };
  writeAll(readAll().map((item) => (item.id === id ? next : item)));
  return next;
}

export function removeTemplate(id: string): TextTemplateRecord | null {
  const old = getTemplate(id);
  if (!old) return null;
  writeAll(readAll().filter((item) => item.id !== id));
  return old;
}
