/**
 * Mail summary generation for Mailbrief.
 *
 * The preferred path sends one email body through DSH's configured model
 * service. When no model is available, the user switched AI summaries off, or
 * the provider fails, a local extractive summary keeps the brief useful
 * without another network call.
 */

const MAX_MODEL_INPUT_CHARS = 12_000;
const MAX_SUMMARY_CHARS = 2_000;
const LOCAL_BUDGET_CHARS = 320;

const SYSTEM_PROMPT = [
  '你是一名邮件简报助理。请用简体中文总结邮件，帮助用户快速判断是否需要处理。',
  '只输出摘要正文；不要编造邮件里没有的事实；不要输出 Markdown 标题或代码块。',
].join('');

function clip(value, max) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n');
  return text.length > max ? text.slice(0, max) + '…' : text;
}

function trimModelSummary(value) {
  let text = String(value ?? '').replace(/\r\n?/g, '\n').trim();
  text = text.replace(/^```[a-zA-Z]*\s*/u, '').replace(/\s*```$/u, '').trim();
  text = text.replace(/^(?:以下是|这里是)?(?:邮件)?摘要[：:]\s*/u, '');
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return clip(text, MAX_SUMMARY_CHARS);
}

/** Ask the currently selected DSH model to summarize one email. */
export async function summarizeWithModel({ llm, selection, email, signal }) {
  if (!llm || typeof llm.stream !== 'function') {
    throw new Error('模型服务不可用');
  }
  if (!selection || !selection.provider || !selection.model) {
    throw new Error('尚未配置默认模型');
  }
  const body = clip(email.text || '', MAX_MODEL_INPUT_CHARS);
  if (!body.trim()) throw new Error('邮件没有可总结的正文');
  const from = email.from?.name ? `${email.from.name} <${email.from.email}>` : (email.from?.email || '未知发件人');
  const prompt = [
    '请总结下面这封邮件。要求：',
    '1. 第一行用一句话概括核心内容。',
    '2. 若邮件包含需要处理的事项或关键细节，再用 2–4 条要点说明（每条以“• ”开头），保留明确的时间、金额、人名和行动项；没有则不必凑要点。',
    '3. 总字数不超过 220 个汉字；邮件很短时直接精炼为一两句。',
    '',
    `发件人：${from}`,
    `主题：${email.subject || '(无主题)'}`,
    `时间：${email.date || '未知'}`,
    '',
    '正文：',
    body,
  ].join('\n');

  let text = '';
  let finish = null;
  for await (const chunk of llm.stream({
    provider: selection.provider,
    model: selection.model,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
    temperature: 0.2,
    maxTokens: 520,
    signal,
  })) {
    if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text;
    else if (chunk?.type === 'finish') finish = chunk.reason;
  }
  if (finish && (finish.kind === 'error' || finish.kind === 'aborted')) {
    throw new Error(finish.failure?.message || '模型请求未完成');
  }
  const summary = trimModelSummary(text);
  if (!summary) throw new Error('模型没有返回摘要内容');
  return summary;
}

const STOPWORDS = new Set([
  '的', '了', '和', '是', '在', '我', '有', '不', '人', '都', '一', '一个', '上', '也', '很',
  '到', '说', '要', '去', '你', '会', '着', '没有', '看', '好', '自己', '这', '那', '与', '及',
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'you', 'your', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'will', 'can', 'our', 'their', 'they', 'there', 'here',
  'been', 'being', 'into', 'about', 'would', 'could', 'should', 'than', 'then', 'when', 'what',
  'which', 'who', 'whom', 'how', 'why', 'all', 'any', 'each', 'more', 'most', 'some', 'such',
  'only', 'also', 'just', 'very', 'please', 'thanks', 'thank', 'regards', 'best', 'dear',
]);

function normalizeWhitespace(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanLocalBody(text) {
  const lines = normalizeWhitespace(text).split('\n').filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    if (/^>/.test(trimmed)) return false;
    if (/^--\s*$/.test(trimmed)) return false;
    if (/^(unsubscribe|退订|点击退订)/i.test(trimmed)) return false;
    return true;
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function splitSentences(text) {
  const candidates = [];
  for (const block of text.split(/\n+/)) {
    const line = block.trim();
    if (!line) continue;
    const pieces = line.match(/[^。！？!?]+[。！？!?]?/g) || [line];
    for (const piece of pieces) {
      const sentence = piece.trim();
      if (sentence.length >= 4) candidates.push(sentence);
    }
  }
  return candidates;
}

function tokenize(text) {
  const tokens = [];
  const lower = text.toLowerCase();
  for (const word of lower.match(/[a-z0-9][a-z0-9._%+-]*/g) || []) {
    if (word.length >= 3 && !STOPWORDS.has(word)) tokens.push(word);
  }
  for (const run of lower.match(/[\u3400-\u9fff]+/g) || []) {
    for (let i = 0; i < run.length - 1; i++) {
      const gram = run.slice(i, i + 2);
      if (!STOPWORDS.has(gram)) tokens.push(gram);
    }
  }
  return tokens;
}

function isBoilerplateSentence(sentence) {
  const text = sentence.trim();
  if (text.length > 320) return true;
  if (/^(hi|hello|hey|dear|good morning|good afternoon|good evening)\b[^.!?]{0,40}$/i.test(text)) return true;
  if (/^(您好|你好|尊敬的)[^。！？]{0,24}[：:，,!！]?$/u.test(text)) return true;
  if (/^(此致|敬礼|顺祝商祺|thanks|thank you|best regards|kind regards|regards)[,，!！.]*$/i.test(text)) return true;
  return false;
}

/** Build a deterministic extractive summary without any external request. */
export function summarizeLocally(text) {
  const body = cleanLocalBody(text);
  if (!body) return '（这封邮件没有可提取的纯文本正文。）';
  if (body.length <= LOCAL_BUDGET_CHARS) return body;

  const sentences = splitSentences(body).filter(sentence => !isBoilerplateSentence(sentence));
  if (sentences.length === 0) return clip(body, LOCAL_BUDGET_CHARS);

  const frequencies = new Map();
  for (const sentence of sentences) {
    for (const token of tokenize(sentence)) frequencies.set(token, (frequencies.get(token) || 0) + 1);
  }
  const scored = sentences.map((sentence, index) => {
    const tokens = tokenize(sentence);
    let score = 0;
    for (const token of tokens) score += frequencies.get(token) || 0;
    score /= Math.sqrt(Math.max(tokens.length, 4));
    if (index === 0) score += 3;
    if (index === 1) score += 1.2;
    if (/\d{1,4}[-/年]\d{1,2}|\d{1,2}[:：]\d{2}|截止|deadline|到期|务必|请于|回复|确认|金额|支付|发票|会议|邀请/u.test(sentence)) score += 3;
    if (index === sentences.length - 1) score -= 0.4;
    return { sentence, index, score };
  });
  const chosen = scored
    .filter(item => item.sentence.length <= 220)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .sort((a, b) => a.index - b.index);

  const lines = [];
  let used = 0;
  for (const item of chosen) {
    const remaining = LOCAL_BUDGET_CHARS - used;
    if (remaining <= 24) break;
    const sentence = item.sentence.length > remaining ? clip(item.sentence, remaining - 2) : item.sentence;
    lines.push('• ' + sentence);
    used += sentence.length + 2;
  }
  if (lines.length === 0) return clip(body, LOCAL_BUDGET_CHARS);
  return lines.join('\n');
}

/**
 * Produce a summary using AI when allowed and available, else local fallback.
 * Never throws: a failed model call degrades to the local summary.
 */
export async function summarizeEmail({ email, llm, selection, useAi = true, signal }) {
  const modelError = [];
  if (useAi) {
    try {
      const summary = await summarizeWithModel({ llm, selection, email, signal });
      return { summary, summaryKind: 'ai' };
    } catch (error) {
      if (signal?.aborted) {
        modelError.push('模型请求已取消');
      } else {
        modelError.push(error instanceof Error ? error.message : String(error));
      }
    }
  }
  const summary = summarizeLocally(email.text || '');
  return {
    summary,
    summaryKind: 'local',
    fallbackReason: useAi ? clip(modelError[0] || 'AI 摘要不可用', 180) : '',
  };
}

/** Extract a short plain-text excerpt for the detail view's "original" foldout. */
export function excerptOf(text, maxChars = 1200) {
  const clean = cleanLocalBody(text);
  if (!clean) return '';
  return clean.length > maxChars ? clean.slice(0, maxChars).trimEnd() + '…' : clean;
}
