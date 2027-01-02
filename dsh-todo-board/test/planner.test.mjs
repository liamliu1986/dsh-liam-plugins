import assert from 'node:assert/strict';
import {
  GRANULARITIES,
  PLAN_MAX_CHARS,
  __test__ as internals,
  buildPlanPrompt,
  extractJsonValue,
  parsePlanTasks,
  splitPlanWithModel,
} from '../lib/planner.js';
import { TodoBoardError } from '../lib/board.js';

const selection = { provider: 'mock-provider', model: 'mock-model' };

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof TodoBoardError, `expected TodoBoardError, got ${error}`);
    assert.equal(error.code, code);
    return true;
  });
}

function makeLlm(chunks, options = {}) {
  const calls = [];
  return {
    calls,
    stream(request) {
      calls.push(request);
      if (options.throwError) return (async function* () { throw options.throwError; })();
      return (async function* () {
        for (const chunk of chunks) {
          if (chunk && chunk.waitForAbort) {
            await new Promise((resolve) => {
              if (request.signal.aborted) resolve();
              else request.signal.addEventListener('abort', resolve, { once: true });
            });
            continue;
          }
          yield chunk;
        }
      })();
    },
  };
}

function textChunks(text, finish = { kind: 'stop' }) {
  const chunks = [];
  for (let index = 0; index < text.length; index += 37) {
    chunks.push({ type: 'text-delta', text: text.slice(index, index + 37) });
  }
  chunks.push({ type: 'finish', reason: finish });
  return chunks;
}

const plan = '下周五前上线团队知识库 v1：先梳理需求，再设计页面和开发搜索，完成权限校验与内部试用，最后发布并复盘。';

// Prompt construction keeps the plan, output contract, and granularity limits visible.
const briefPrompt = buildPlanPrompt(plan, 'brief');
const standardPrompt = buildPlanPrompt(plan, 'standard');
const detailedPrompt = buildPlanPrompt(plan, 'detailed');
assert.match(briefPrompt, /最多 5 张/);
assert.match(standardPrompt, /最多 10 张/);
assert.match(detailedPrompt, /最多 20 张/);
assert.ok(standardPrompt.includes(plan));
assert.match(standardPrompt, /"tasks"/);
assert.match(standardPrompt, /priority/);
assert.equal(GRANULARITIES.brief.maxTasks, 5);
assert.equal(GRANULARITIES.standard.maxTasks, 10);
assert.equal(GRANULARITIES.detailed.maxTasks, 20);

// Input validation on the pure helpers.
assert.throws(() => internals.normalizePlan(123), (error) => error.code === 'bad-request');
assert.throws(() => internals.normalizePlan('短'), (error) => error.code === 'bad-request');
assert.throws(() => internals.normalizePlan('x'.repeat(PLAN_MAX_CHARS + 1)), (error) => error.code === 'bad-request');
assert.throws(() => internals.normalizeGranularity('huge'), (error) => error.code === 'bad-request');
assert.equal(internals.normalizeGranularity(undefined), 'standard');
assert.equal(internals.normalizeGranularity(''), 'standard');

// Model call round-trip: fenced JSON with a preamble, numbering, duplicate titles, alias priorities.
const reply = [
  '好的，以下是拆解结果：',
  '```json',
  JSON.stringify({
    tasks: [
      { title: '1. 梳理需求与验收标准', notes: '确认范围与负责人', priority: '高' },
      { title: '2、设计知识库页面', priority: 'P1' },
      { title: '开发搜索功能', notes: '支持标题与正文检索', priority: 'medium' },
      { title: '开发搜索功能', notes: '重复项应被移除', priority: 'high' },
      { title: '完成权限校验', notes: '覆盖三类角色', priority: 'low' },
    ],
  }, null, 2),
  '```',
  '以上任务可直接执行。',
].join('\n');
const llm = makeLlm(textChunks(reply));
const result = await splitPlanWithModel({ llm, selection, plan, granularity: 'standard' });
assert.equal(result.tasks.length, 4, 'duplicate titles are removed');
assert.deepEqual(result.tasks.map(task => task.title), ['梳理需求与验收标准', '设计知识库页面', '开发搜索功能', '完成权限校验']);
assert.deepEqual(result.tasks.map(task => task.priority), ['high', 'high', 'medium', 'low']);
assert.equal(result.tasks[0].notes, '确认范围与负责人');
assert.equal(result.tasks[1].notes, '');
assert.deepEqual(result.model, { provider: 'mock-provider', model: 'mock-model' });
assert.equal(result.granularity, 'standard');
assert.equal(llm.calls.length, 1);
assert.equal(llm.calls[0].provider, 'mock-provider');
assert.equal(llm.calls[0].model, 'mock-model');
assert.equal(llm.calls[0].temperature, 0.2);
assert.equal(llm.calls[0].maxTokens, GRANULARITIES.standard.maxTokens);
assert.equal(llm.calls[0].messages.length, 1);
assert.equal(llm.calls[0].messages[0].content[0].type, 'text');
assert.ok(llm.calls[0].messages[0].content[0].text.includes(plan));
assert.match(llm.calls[0].system, /只输出严格 JSON/);
assert.ok(llm.calls[0].signal, 'model call receives an abort signal');

// Top-level arrays, plain strings, unknown priorities, and braces inside quoted text.
const arrayReply = JSON.stringify([
  '  调研竞品  ',
  { title: '实现导出', notes: '支持 {json} 与 "引号"', priority: '紧急' },
  { title: '无优先级任务', priority: 'whatever' },
  { name: '别名标题', description: '来自 description' },
  null,
  { title: '   ' },
]);
assert.deepEqual(parsePlanTasks(arrayReply, 'brief'), [
  { title: '调研竞品', notes: '', priority: 'medium' },
  { title: '实现导出', notes: '支持 {json} 与 "引号"', priority: 'high' },
  { title: '无优先级任务', notes: '', priority: 'medium' },
  { title: '别名标题', notes: '来自 description', priority: 'medium' },
]);

// Unfenced JSON surrounded by prose is still recovered.
const proseValue = extractJsonValue('当然可以：\n{"tasks":[{"title":"检查日志"}]}\n如需调整请告诉我。');
assert.deepEqual(proseValue, { tasks: [{ title: '检查日志' }] });
assert.deepEqual(extractJsonValue('```json\n[1,2,3]\n```'), [1, 2, 3]);
assert.equal(extractJsonValue(''), undefined);
assert.equal(extractJsonValue('没有 JSON'), undefined);
assert.deepEqual(extractJsonValue('prefix {"text":"a } b ] c","nested":{"ok":true}} suffix'), { text: 'a } b ] c', nested: { ok: true } });

// Granularity caps are enforced on parsed cards.
const many = JSON.stringify({ tasks: Array.from({ length: 28 }, (_, index) => ({ title: `任务 ${index + 1}` })) });
assert.equal(parsePlanTasks(many, 'brief').length, 5);
assert.equal(parsePlanTasks(many, 'standard').length, 10);
assert.equal(parsePlanTasks(many, 'detailed').length, 20);

// Long model text is clipped to board field limits.
const longTitle = '超长标题'.repeat(60);
const longNotes = '备注内容'.repeat(1100);
const clipped = parsePlanTasks(JSON.stringify({ tasks: [{ title: `1. ${longTitle}`, notes: longNotes, priority: 42 }] }), 'standard')[0];
assert.equal(clipped.title.length, 200);
assert.ok(clipped.title.endsWith('…'));
assert.equal(clipped.notes.length, 4000);
assert.ok(clipped.notes.endsWith('…'));
assert.equal(clipped.priority, 'medium');

// Empty, malformed, or unhelpful replies produce explicit errors.
assert.throws(() => parsePlanTasks('no json here', 'standard'), (error) => error.code === 'ai-format');
assert.throws(() => parsePlanTasks('{"result":[]}', 'standard'), (error) => error.code === 'ai-format');
assert.throws(() => parsePlanTasks('{"tasks":[]}', 'standard'), (error) => error.code === 'ai-empty');
assert.throws(() => parsePlanTasks('{"tasks":[{"title":"  "}, null]}', 'standard'), (error) => error.code === 'ai-empty');

// Missing model/llm and invalid plan inputs fail before any provider call.
await rejectsWith(splitPlanWithModel({ llm: undefined, selection, plan }), 'ai-unavailable');
await rejectsWith(splitPlanWithModel({ llm, selection: null, plan }), 'ai-unavailable');
await rejectsWith(splitPlanWithModel({ llm, selection: { provider: '', model: 'x' }, plan }), 'ai-unavailable');
await rejectsWith(splitPlanWithModel({ llm, selection, plan: '短' }), 'bad-request');
await rejectsWith(splitPlanWithModel({ llm, selection, plan, granularity: 'giant' }), 'bad-request');
await rejectsWith(splitPlanWithModel({ llm, selection, plan: 'x'.repeat(PLAN_MAX_CHARS + 1) }), 'bad-request');
assert.equal(llm.calls.length, 1, 'invalid requests never reach the model');

// Provider-reported failures and thrown errors become ai-failed.
await rejectsWith(splitPlanWithModel({
  llm: makeLlm([{ type: 'finish', reason: { kind: 'error', failure: { message: 'quota exceeded' } } }]),
  selection,
  plan,
}), 'ai-failed');
await rejectsWith(splitPlanWithModel({ llm: makeLlm([], { throwError: new Error('socket closed') }), selection, plan, timeoutMs: 1000 }), 'ai-failed');
await rejectsWith(splitPlanWithModel({
  llm: makeLlm([{ type: 'finish', reason: { kind: 'aborted', failure: { message: 'cancelled upstream' } } }]),
  selection,
  plan,
}), 'ai-failed');
await rejectsWith(splitPlanWithModel({
  llm: makeLlm([{ type: 'text-delta', text: '   ' }, { type: 'finish', reason: { kind: 'stop' } }]),
  selection,
  plan,
}), 'ai-format');

// A timeout aborts the model call and is reported as ai-timeout.
const slow = makeLlm([{ waitForAbort: true }]);
await rejectsWith(splitPlanWithModel({ llm: slow, selection, plan, timeoutMs: 25 }), 'ai-timeout');
assert.equal(slow.calls[0].signal.aborted, true);

// An already-aborted outer signal is respected before calling the provider.
const outer = new AbortController();
outer.abort();
const untouched = makeLlm(textChunks('{"tasks":[{"title":"x"}]}'));
await rejectsWith(splitPlanWithModel({ llm: untouched, selection, plan, signal: outer.signal }), 'ai-cancelled');
assert.equal(untouched.calls.length, 0);

console.log('PASS plan prompt, AI decomposition, JSON recovery, normalization, granularity limits and failure mapping');
