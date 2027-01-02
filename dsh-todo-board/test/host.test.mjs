import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
  MAX_REQUEST_BYTES,
  TODO_BOARD_PARAMETERS,
  apply,
  createTodoBoardHost,
  createTodoBoardTool,
  isTrustedRequest,
} from '../index.js';
import { TodoBoardError } from '../lib/board.js';

function makeLlm(reply) {
  const calls = [];
  let currentReply = reply;
  return {
    calls,
    setReply(next) { currentReply = next; },
    stream(options) {
      calls.push(options);
      return (async function* () {
        yield { type: 'text-delta', text: currentReply };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

async function jsonRequest(base, path, options = {}) {
  const init = {
    method: options.method || 'GET',
    headers: { Accept: 'application/json', ...(options.headers || {}) },
  };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }
  if (options.signal) init.signal = options.signal;
  const response = await fetch(base + path, init);
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { status: response.status, data, headers: response.headers, text };
}

async function startServer(host) {
  const server = http.createServer((request, response) => host.handleRequest(request, response));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return { server, base: `http://127.0.0.1:${address.port}`, port: address.port };
}

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof TodoBoardError, `expected TodoBoardError, got ${error}`);
    assert.equal(error.code, code);
    return true;
  });
}

// Same-origin guard unit checks.
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456' } }), true);
assert.equal(isTrustedRequest({ headers: { host: 'localhost:23456' } }), true);
assert.equal(isTrustedRequest({ headers: { host: '[::1]:23456' } }), true);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', origin: 'http://127.0.0.1:23456' } }), true);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', origin: 'http://localhost:23456' } }), true);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', origin: 'dsh-app://local' } }), true);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', origin: 'https://evil.example' } }), false);
assert.equal(isTrustedRequest({ headers: { host: 'evil.example:23456' } }), false);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', 'sec-fetch-site': 'cross-site' } }), false);
assert.equal(isTrustedRequest({ headers: {} }), false);

// Static tool schema checks.
assert.equal(TODO_BOARD_PARAMETERS.type, 'object');
assert.equal(TODO_BOARD_PARAMETERS.additionalProperties, false);
assert.deepEqual(TODO_BOARD_PARAMETERS.required, ['action']);
assert.deepEqual(TODO_BOARD_PARAMETERS.properties.action.enum, ['list', 'create', 'update', 'delete']);
assert.deepEqual(TODO_BOARD_PARAMETERS.properties.status.enum, ['todo', 'doing', 'done']);
assert.deepEqual(TODO_BOARD_PARAMETERS.properties.tasks.items.required, ['title']);
assert.equal(TODO_BOARD_PARAMETERS.properties.tasks.items.additionalProperties, false);
assert.equal(TODO_BOARD_PARAMETERS.properties.limit.type, 'integer');

const root = await mkdtemp(join(tmpdir(), 'todo-board-host-test-'));
let serverBundle = null;
try {
  let tick = Date.parse('2027-01-02T03:00:00.000Z');
  let sequence = 0;
  let splitReply = JSON.stringify({
    tasks: [
      { title: '梳理知识库范围', notes: '确认栏目与负责人', priority: 'high' },
      { title: '实现全文搜索', notes: '支持标题与正文', priority: 'medium' },
      { title: '完成内部试用', notes: '收集反馈并修复阻断问题', priority: 'low' },
    ],
  });
  const llm = makeLlm(splitReply);
  const filePath = join(root, 'board.json');
  const host = createTodoBoardHost({
    filePath,
    ctx: undefined,
    llm,
    getSelection: () => ({ provider: 'mock-provider', model: 'mock-model' }),
    now: () => (tick += 1000),
    generateId: () => `task_${String(++sequence).padStart(3, '0')}`,
  });
  serverBundle = await startServer(host);
  const { base, port } = serverBundle;

  // Empty board endpoint and response hardening headers.
  const initial = await jsonRequest(base, '/todo-board/board');
  assert.equal(initial.status, 200);
  assert.equal(initial.data.ok, true);
  assert.deepEqual(initial.data.board.tasks, []);
  assert.equal(initial.headers.get('cache-control'), 'no-store');
  assert.match(initial.headers.get('content-type'), /application\/json/);
  assert.equal(initial.headers.get('x-content-type-options'), 'nosniff');

  // Cross-site and wrong-method requests are blocked.
  let response = await jsonRequest(base, '/todo-board/tasks', {
    method: 'POST',
    headers: { Origin: 'https://evil.example' },
    body: { title: '不应写入' },
  });
  assert.equal(response.status, 403);
  assert.equal(response.data.error.code, 'forbidden');
  assert.equal((await jsonRequest(base, '/todo-board/board')).data.board.tasks.length, 0);

  response = await jsonRequest(base, '/todo-board/board', { method: 'POST', body: {} });
  assert.equal(response.status, 405);
  assert.equal(response.data.error.code, 'method-not-allowed');
  response = await jsonRequest(base, '/todo-board/not-here');
  assert.equal(response.status, 404);
  response = await jsonRequest(base, '/todo-board/board', { headers: { Origin: 'https://evil.example' } });
  assert.equal(response.status, 403, 'reads are origin-fenced too');

  // Manual create.
  response = await jsonRequest(base, '/todo-board/tasks', {
    method: 'POST',
    body: { title: '  手动创建的任务  ', notes: '来自看板', priority: 'high' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.data.task.title, '手动创建的任务');
  assert.equal(response.data.task.source, 'manual');
  assert.equal(response.data.task.status, 'todo');
  const manualId = response.data.task.id;
  assert.equal(response.data.board.tasks.length, 1);

  response = await jsonRequest(base, '/todo-board/tasks', { method: 'POST', body: { title: '   ' } });
  assert.equal(response.status, 400);
  assert.equal(response.data.error.code, 'bad-request');

  // Dates over HTTP: set, validate, and clear.
  response = await jsonRequest(base, '/todo-board/tasks/update', {
    method: 'POST',
    body: { id: manualId, startDate: '2027-01-05', endDate: '2027-01-09' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.data.task.startDate, '2027-01-05');
  assert.equal(response.data.task.endDate, '2027-01-09');
  response = await jsonRequest(base, '/todo-board/tasks', { method: 'POST', body: { title: '日期无效', startDate: '2027-02-30' } });
  assert.equal(response.status, 400);
  assert.equal(response.data.error.code, 'bad-request');
  response = await jsonRequest(base, '/todo-board/tasks', { method: 'POST', body: { title: '只有结束日期', endDate: '2027-01-09' } });
  assert.equal(response.status, 400);
  response = await jsonRequest(base, '/todo-board/tasks/update', { method: 'POST', body: { id: manualId, endDate: '2027-01-01' } });
  assert.equal(response.status, 400);
  response = await jsonRequest(base, '/todo-board/tasks/update', { method: 'POST', body: { id: manualId, startDate: '', endDate: '' } });
  assert.equal(response.status, 200);
  assert.equal(response.data.task.startDate, null);
  assert.equal(response.data.task.endDate, null);

  // AI plan split returns drafts only; nothing is persisted before confirmation.
  response = await jsonRequest(base, '/todo-board/plan/split', {
    method: 'POST',
    body: { plan: '上线团队知识库：梳理范围、实现搜索、完成内部试用。', granularity: 'standard' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.data.draft.tasks.length, 3);
  assert.equal(response.data.draft.tasks[0].title, '梳理知识库范围');
  assert.deepEqual(response.data.draft.tasks.map(task => task.priority), ['high', 'medium', 'low']);
  assert.deepEqual(response.data.model, { provider: 'mock-provider', model: 'mock-model' });
  assert.equal(response.data.granularity, 'standard');
  assert.equal(llm.calls.length, 1);
  assert.match(llm.calls[0].messages[0].content[0].text, /上线团队知识库/);
  assert.equal((await jsonRequest(base, '/todo-board/board')).data.board.tasks.length, 1, 'drafts are not persisted');

  response = await jsonRequest(base, '/todo-board/plan/split', {
    method: 'POST',
    body: { plan: '短', granularity: 'brief' },
  });
  assert.equal(response.status, 400);
  assert.equal(response.data.error.code, 'bad-request');

  // Batch add the confirmed drafts; the host marks them as AI plan tasks.
  response = await jsonRequest(base, '/todo-board/tasks/batch', {
    method: 'POST',
    body: { tasks: response.data ? [
      { title: '梳理知识库范围', notes: '确认栏目', priority: 'high' },
      { title: '实现全文搜索', notes: '标题与正文', priority: 'medium' },
      { title: '完成内部试用', priority: 'low', status: 'doing' },
    ] : [] },
  });
  assert.equal(response.status, 200);
  assert.equal(response.data.tasks.length, 3);
  assert.ok(response.data.tasks.every(task => task.source === 'ai-plan'));
  assert.equal(response.data.board.tasks.length, 4);
  const created = response.data.tasks;
  const searchTask = created.find(task => task.title === '实现全文搜索');

  response = await jsonRequest(base, '/todo-board/tasks/batch', { method: 'POST', body: { tasks: 'nope' } });
  assert.equal(response.status, 400);
  response = await jsonRequest(base, '/todo-board/tasks/batch', { method: 'POST', body: {} });
  assert.equal(response.status, 400);

  // Update, optimistic conflict, and completion state.
  response = await jsonRequest(base, '/todo-board/tasks/update', {
    method: 'POST',
    body: { id: searchTask.id, status: 'done', expectedUpdatedAt: searchTask.updatedAt },
  });
  assert.equal(response.status, 200);
  assert.equal(response.data.task.status, 'done');
  assert.ok(response.data.task.completedAt);
  const completedAt = response.data.task.completedAt;
  const completedRevision = response.data.task.updatedAt;

  response = await jsonRequest(base, '/todo-board/tasks/update', {
    method: 'POST',
    body: { id: searchTask.id, title: '过期修改', expectedUpdatedAt: searchTask.updatedAt },
  });
  assert.equal(response.status, 409);
  assert.equal(response.data.error.code, 'conflict');
  assert.equal(host.__test__.service.getBoard ? true : false, true);
  assert.equal((await jsonRequest(base, '/todo-board/board')).data.board.tasks.find(task => task.id === searchTask.id).title, '实现全文搜索');

  response = await jsonRequest(base, '/todo-board/tasks/update', {
    method: 'POST',
    body: { id: searchTask.id, notes: '验收通过', expectedUpdatedAt: completedRevision },
  });
  assert.equal(response.status, 200);
  assert.equal(response.data.task.completedAt, completedAt, 'editing notes keeps the original completion time');
  assert.equal(response.data.task.notes, '验收通过');

  response = await jsonRequest(base, '/todo-board/tasks/update', { method: 'POST', body: { id: 'missing', title: 'x' } });
  assert.equal(response.status, 404);
  assert.equal(response.data.error.code, 'not-found');

  // Delete.
  response = await jsonRequest(base, '/todo-board/tasks/delete', { method: 'POST', body: { id: manualId } });
  assert.equal(response.status, 200);
  assert.equal(response.data.deleted, true);
  assert.equal(response.data.board.tasks.some(task => task.id === manualId), false);
  response = await jsonRequest(base, '/todo-board/tasks/delete', { method: 'POST', body: { id: manualId } });
  assert.equal(response.status, 404);
  assert.equal(response.data.error.code, 'not-found');

  // AI unavailable is explicit and does not mutate the board.
  const unavailableHost = createTodoBoardHost({
    filePath,
    llm: null,
    getSelection: () => null,
    now: () => (tick += 1000),
  });
  const unavailableServer = await startServer(unavailableHost);
  try {
    response = await jsonRequest(unavailableServer.base, '/todo-board/plan/split', {
      method: 'POST',
      body: { plan: '这是一段足够长的计划内容。' },
    });
    assert.equal(response.status, 503);
    assert.equal(response.data.error.code, 'ai-unavailable');
  } finally {
    await new Promise(resolve => unavailableServer.server.close(resolve));
  }

  // A client disconnect aborts the in-flight model request instead of leaving it running.
  let abortedByDisconnect = false;
  const hangingLlm = {
    stream(options) {
      return (async function* () {
        await new Promise((resolve) => {
          if (options.signal.aborted) resolve();
          else options.signal.addEventListener('abort', resolve, { once: true });
        });
        abortedByDisconnect = true;
        yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'client disconnected' } } };
      })();
    },
  };
  const hangingHost = createTodoBoardHost({
    filePath,
    llm: hangingLlm,
    getSelection: () => ({ provider: 'mock-provider', model: 'mock-model' }),
  });
  const hangingServer = await startServer(hangingHost);
  try {
    const controller = new AbortController();
    const pending = jsonRequest(hangingServer.base, '/todo-board/plan/split', {
      method: 'POST',
      body: { plan: '这是一个会被客户端取消的计划内容。' },
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 40);
    await assert.rejects(pending, (error) => error && error.name === 'AbortError');
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(abortedByDisconnect, true, 'disconnect aborts the in-flight model request');
  } finally {
    await new Promise(resolve => hangingServer.server.close(resolve));
  }

  // AI provider failure maps to 502 and a declared error code.
  llm.setReply('not json at all');
  response = await jsonRequest(base, '/todo-board/plan/split', {
    method: 'POST',
    body: { plan: '这是一段足够长的计划内容。' },
  });
  assert.equal(response.status, 502);
  assert.equal(response.data.error.code, 'ai-format');

  // Oversized JSON is rejected before parsing/writing.
  const oversized = JSON.stringify({ title: 'x', notes: 'x'.repeat(MAX_REQUEST_BYTES + 2048) });
  response = await jsonRequest(base, '/todo-board/tasks', { method: 'POST', body: oversized });
  assert.equal(response.status, 413);
  assert.equal(response.data.error.code, 'too-large');

  // Invalid JSON body.
  response = await jsonRequest(base, '/todo-board/tasks', { method: 'POST', body: '{bad json' });
  assert.equal(response.status, 400);
  assert.equal(response.data.error.code, 'bad-request');

  // Agent tool shares the same persistent board as HTTP.
  const tool = createTodoBoardTool(host);
  assert.equal(tool.name, 'todo_board');
  assert.equal(tool.host, 'independent');
  assert.match(tool.description, /持久化/);
  assert.match(tool.description, /create/);
  assert.match(tool.description, /不要只在回复里列清单而不创建卡片/);
  assert.equal(tool.output.schema.type, 'object');
  assert.equal(tool.output.render({}, { ok: true }).length, 1);
  assert.equal(tool.isConcurrencySafe({ action: 'list' }), true);
  assert.equal(tool.isConcurrencySafe({ action: 'create' }), false);
  assert.match(tool.presentCall({ action: 'create', tasks: [{ title: 'a' }, { title: 'b' }] }).title, /2/);

  const listed = await tool.execute({ action: 'list' });
  assert.equal(listed.ok, true);
  assert.equal(listed.action, 'list');
  assert.equal(listed.tasks.length, 3);
  assert.equal(listed.total, 3);
  assert.equal(listed.counts.done, 1);
  assert.ok(listed.tasks.every(task => Object.prototype.hasOwnProperty.call(task, 'id')));
  assert.ok(listed.tasks.every(task => task.source === 'ai-plan'));

  const longNotes = '这是一段很长的备注。'.repeat(80);
  const agentCreated = await tool.execute({
    action: 'create',
    tasks: [
      { title: '对话生成的高优先级任务', notes: longNotes, priority: 'high', status: 'todo', startDate: '2027-01-05', endDate: '2027-01-08' },
      { title: '对话生成的进行中任务', notes: '短备注', priority: 'low', status: 'doing' },
    ],
  });
  assert.equal(agentCreated.ok, true);
  assert.equal(agentCreated.tasks.length, 2);
  assert.ok(agentCreated.tasks.every(task => task.source === 'agent'));
  assert.equal(agentCreated.counts.total, 5);
  assert.equal(agentCreated.counts.todo, 2);
  assert.equal(agentCreated.counts.doing, 2);
  assert.equal(agentCreated.counts.done, 1);
  const longTask = agentCreated.tasks.find(task => task.title === '对话生成的高优先级任务');
  assert.equal(longTask.startDate, '2027-01-05');
  assert.equal(longTask.endDate, '2027-01-08');
  assert.equal(agentCreated.tasks.find(task => task.title === '对话生成的进行中任务').startDate, null);
  assert.equal(longTask.notesTruncated, true);
  assert.ok(longTask.notes.length < longNotes.length);
  assert.ok(longTask.notes.endsWith('…'));
  const fullTask = (await host.getBoard()).tasks.find(task => task.id === longTask.id);
  assert.equal(fullTask.notes, longNotes, 'UI/storage keeps the full notes');
  const filtered = await tool.execute({ action: 'list', status: 'doing', limit: 1 });
  assert.equal(filtered.shown, 1);
  assert.equal(filtered.total, 2);
  assert.equal(filtered.truncated, true);
  assert.equal(filtered.counts.doing, 2);
  const allListed = await tool.execute({ action: 'list' });
  assert.equal(allListed.tasks.length, 5);
  assert.equal(allListed.total, 5);
  assert.equal(allListed.counts.todo, 2);
  assert.equal(allListed.tasks.find(task => task.id === longTask.id).notesTruncated, true);
  const datedToolTask = await tool.execute({ action: 'update', id: longTask.id, startDate: '2027-01-06', endDate: '2027-01-12' });
  assert.equal(datedToolTask.task.startDate, '2027-01-06');
  assert.equal(datedToolTask.task.endDate, '2027-01-12');
  const clearedToolTask = await tool.execute({ action: 'update', id: longTask.id, endDate: '' });
  assert.equal(clearedToolTask.task.startDate, '2027-01-06');
  assert.equal(clearedToolTask.task.endDate, null);
  await rejectsWith(tool.execute({ action: 'update', id: longTask.id, endDate: '2027-01-01' }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'create', tasks: [{ title: '坏日期', startDate: '2027/01/05' }] }), 'bad-request');

  // HTTP sees the tool-created cards immediately.
  response = await jsonRequest(base, '/todo-board/board');
  assert.equal(response.data.board.tasks.length, 5);
  assert.ok(response.data.board.tasks.some(task => task.title === '对话生成的高优先级任务' && task.source === 'agent'));

  // Tool update / delete / error validation.
  const movedTask = await tool.execute({ action: 'update', id: longTask.id, status: 'done', notes: '' });
  assert.equal(movedTask.task.status, 'done');
  assert.equal(movedTask.task.notes, '');
  assert.ok(movedTask.task.completedAt);
  assert.equal(movedTask.counts.done, 2);
  await rejectsWith(tool.execute({ action: 'update', id: longTask.id, title: '过期', expectedUpdatedAt: longTask.updatedAt }), 'conflict');
  await rejectsWith(tool.execute({ action: 'update', id: 'missing', title: 'x' }), 'not-found');
  await rejectsWith(tool.execute({ action: 'update', id: longTask.id }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'delete', id: 'missing' }), 'not-found');
  const removed = await tool.execute({ action: 'delete', id: longTask.id });
  assert.equal(removed.deleted, true);
  assert.equal(removed.counts.total, 4);
  await rejectsWith(tool.execute({ action: 'list', status: 'blocked' }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'list', limit: 0 }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'list', limit: MAX_LIST_LIMIT + 1 }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'create' }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'create', tasks: [] }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'create', tasks: [{ title: 'x'.repeat(201) }] }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'update' }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'delete' }), 'bad-request');
  await rejectsWith(tool.execute({ action: 'explode' }), 'bad-request');
  await rejectsWith(tool.execute(null), 'bad-request');
  assert.equal(DEFAULT_LIST_LIMIT, 100);
  assert.equal((await tool.execute({ action: 'list' })).total, 4);
  assert.equal((await jsonRequest(base, '/todo-board/board')).data.board.tasks.length, 4);

  // Plugin apply registers one HTTP route and the Agent tool.
  const routes = [];
  const tools = [];
  const effects = [];
  const fakeCtx = {
    webServer: { register(route) { routes.push(route); return () => {}; } },
    tools: { register(definition) { tools.push(definition); return () => {}; } },
    get() { return undefined; },
    effect(effect, label) { effects.push(label); return effect(); },
  };
  apply(fakeCtx);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].kind, 'prefix');
  assert.equal(routes[0].path, '/todo-board');
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, 'todo_board');
  assert.ok(effects.includes('todo-board: http routes'));
  assert.ok(effects.includes('todo-board: agent tool'));

  // Body size limit constant sanity.
  assert.equal(MAX_REQUEST_BYTES, 512 * 1024);

  console.log('PASS HTTP routes, origin fence, AI errors, persistence bridge, todo_board tool and plugin registration');
} finally {
  if (serverBundle && serverBundle.server) {
    await new Promise(resolve => serverBundle.server.close(resolve));
  }
  await rm(root, { recursive: true, force: true });
}
