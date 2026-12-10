/**
 * 卡牌文案的展示层裁剪：牌库里保留完整资料，展示位只取前几句，
 * 避免列表缩略图和讲解面板里出现被截断的半句话。
 */
export function briefIntro(text?: string, maxSentences = 2, maxChars = 96): string {
  if (!text) return '';
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const sentences = clean
    .split(/(?<=[。！？!?；;])/)
    .map((s) => s.trim())
    .filter(Boolean);
  const picked: string[] = [];
  let length = 0;
  for (const sentence of sentences) {
    if (picked.length >= maxSentences) break;
    const n = [...sentence].length;
    if (picked.length && length + n > maxChars) break;
    picked.push(sentence);
    length += n;
  }
  let out = picked.join('');
  if (!out) out = [...clean].slice(0, maxChars).join('');
  if ([...out].length > maxChars) out = `${[...out].slice(0, maxChars).join('')}…`;
  return out;
}
