/**
 * Host half of the TODO board.
 *
 * Owns the durable board document, same-origin HTTP endpoints used by the
 * browser panel, and the `todo_board` Agent tool. The interface and the
 * conversation tool share the same board service operations.
 */

import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  PRIORITIES,
  SOURCES,
  STATUSES,
  TodoBoardError,
  computeCounts,
  createTodoBoardService,
  isRecord,
} from './lib/board.js';
import { splitPlanWithModel } from './lib/planner.js';

export const BOARD_FILE = join(homedir(), '.dsh', 'todo-board.json');
export const MAX_REQUEST_BYTES = 512 * 1024;
export const DEFAULT_LIST_LIMIT = 100;
export const MAX_LIST_LIMIT = 200;
const MAX_TOOL_NOTES_CHARS = 320;

export const inject = ['webServer', 'tools'];

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function loopbackAuthority(authority) {
  try {
    const parsed = new URL(`http://${authority}`);
    if (!LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase())) return null;
    return `loopback:${parsed.port === '' ? '80' : parsed.port}`;
  } catch {
    return null;
  }
}

/** Same-origin fence for every route, including DNS-rebinding and cross-site fetch protection. */
export function isTrustedRequest(request) {
  const headers = request?.headers || {};
  const fetchSite = headers['sec-fetch-site'];
  if (typeof fetchSite === 'string' && fetchSite.trim().toLowerCase() === 'cross-site') return false;
  const host = headers.host;
  const hostKey = host === undefined ? null : loopbackAuthority(host);
  if (hostKey === null) return false;
  const origin = headers.origin;
  if (origin === undefined || origin === '') return true;
  try {
    const url = new URL(origin);
    if (url.protocol === 'dsh-app:') return true;
    return loopbackAuthority(url.host) === hostKey;
  } catch {
    return false;
  }
}

function sendJson(response, status, value) {
  if (response.headersSent) return;
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  response.end(JSON.stringify(value));
}

function readJsonBody(request, maxBytes = MAX_REQUEST_BYTES) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let bytes = 0;
    const chunks = [];
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    request.on('data', (chunk) => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        fail(new TodoBoardError('too-large', '请求内容过大。', 413));
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (settled) return;
      settled = true;
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        const value = JSON.parse(text);
        if (!isRecord(value)) throw new Error('not an object');
        resolve(value);
      } catch {
        reject(new TodoBoardError('bad-request', '请求内容不是有效的 JSON 对象。', 400));
      }
    });
    request.on('aborted', () => fail(new TodoBoardError('bad-request', '请求已中断。', 400)));
    request.on('error', () => fail(new TodoBoardError('bad-request', '无法读取请求内容。', 400)));
  });
}

function readDefaultModel(ctx) {
  try {
    const service = typeof ctx?.get === 'function' ? ctx.get('agentDefaultModel') : undefined;
    const selection = service && typeof service.currentSelection === 'function' ? service.currentSelection() : null;
    if (isRecord(selection) && typeof selection.provider === 'string' && typeof selection.model === 'string'
      && selection.provider && selection.model) {
      return { provider: selection.provider, model: selection.model };
    }
  } catch { /* missing default model is reported by the split operation */ }
  return null;
}

/** Create the Host-side board facade around one service and its dependencies. */
export function createTodoBoardHost(deps = {}) {
  const filePath = deps.filePath || BOARD_FILE;
  const ctx = deps.ctx;
  const service = createTodoBoardService({
    filePath,
    ...(deps.now === undefined ? {} : { now: deps.now }),
    ...(deps.generateId === undefined ? {} : { generateId: deps.generateId }),
  });

  function currentLlm() {
    if (deps.llm !== undefined) return deps.llm;
    return typeof ctx?.get === 'function' ? ctx.get('llm') : undefined;
  }

  function currentSelection() {
    if (typeof deps.getSelection === 'function') return deps.getSelection();
    return readDefaultModel(ctx);
  }

  async function splitPlan(body, options = {}) {
    if (!isRecord(body)) throw new TodoBoardError('bad-request', '请求内容格式无效。', 400);
    return splitPlanWithModel({
      llm: currentLlm(),
      selection: currentSelection(),
      plan: body.plan,
      granularity: body.granularity,
      signal: options.signal,
      ...(deps.splitTimeoutMs === undefined ? {} : { timeoutMs: deps.splitTimeoutMs }),
    });
  }

  async function handleRequest(request, response) {
    const requestUrl = new URL(request?.url || '/', 'http://dsh.internal');
    const path = requestUrl.pathname;
    const method = String(request?.method || 'GET').toUpperCase();
    try {
      if (!isTrustedRequest(request)) {
        sendJson(response, 403, { ok: false, error: { code: 'forbidden', message: '仅允许来自本机 DSH 页面的请求。' } });
        return;
      }
      if (path === '/todo-board/board' && method === 'GET') {
        const board = await service.getBoard();
        sendJson(response, 200, { ok: true, board });
        return;
      }
      if (path === '/todo-board/tasks' && method === 'POST') {
        const body = await readJsonBody(request);
        const result = await service.createTask(body, 'manual');
        sendJson(response, 200, { ok: true, task: result.task, board: result.board });
        return;
      }
      if (path === '/todo-board/tasks/batch' && method === 'POST') {
        const body = await readJsonBody(request);
        if (!Array.isArray(body.tasks)) {
          throw new TodoBoardError('bad-request', '请提供要加入看板的任务列表。', 400);
        }
        const result = await service.createTasks(body.tasks, 'ai-plan');
        sendJson(response, 200, { ok: true, tasks: result.tasks, board: result.board });
        return;
      }
      if (path === '/todo-board/tasks/update' && method === 'POST') {
        const body = await readJsonBody(request);
        const patch = {};
        for (const key of ['title', 'notes', 'priority', 'status', 'startDate', 'endDate', 'expectedUpdatedAt']) {
          if (Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined) patch[key] = body[key];
        }
        const result = await service.updateTask(body.id, patch);
        sendJson(response, 200, { ok: true, task: result.task, board: result.board });
        return;
      }
      if (path === '/todo-board/tasks/delete' && method === 'POST') {
        const body = await readJsonBody(request);
        const result = await service.deleteTask(body.id);
        sendJson(response, 200, { ok: true, id: result.id, deleted: true, board: result.board });
        return;
      }
      if (path === '/todo-board/plan/split' && method === 'POST') {
        const body = await readJsonBody(request);
        const controller = new AbortController();
        const abortOnDisconnect = () => {
          if (!response.writableEnded) controller.abort();
        };
        response.on('close', abortOnDisconnect);
        let draft;
        try {
          draft = await splitPlan(body, { signal: controller.signal });
        } finally {
          response.off('close', abortOnDisconnect);
        }
        sendJson(response, 200, {
          ok: true,
          draft: { tasks: draft.tasks },
          model: draft.model,
          granularity: draft.granularity,
        });
        return;
      }
      const postPaths = new Set([
        '/todo-board/tasks',
        '/todo-board/tasks/batch',
        '/todo-board/tasks/update',
        '/todo-board/tasks/delete',
        '/todo-board/plan/split',
      ]);
      if (path === '/todo-board/board' || postPaths.has(path)) {
        sendJson(response, 405, { ok: false, error: { code: 'method-not-allowed', message: '不支持的请求方法。' } });
        return;
      }
      sendJson(response, 404, { ok: false, error: { code: 'not-found', message: '未找到该接口。' } });
    } catch (error) {
      if (response.destroyed) return;
      if (error instanceof TodoBoardError) {
        sendJson(response, error.status || 500, {
          ok: false,
          error: { code: error.code, message: error.message },
        });
        return;
      }
      sendJson(response, 500, {
        ok: false,
        error: { code: 'internal-error', message: '操作失败，请稍后重试。' },
      });
    }
  }

  return {
    filePath,
    getBoard: service.getBoard,
    getCounts: async () => computeCounts((await service.getBoard()).tasks),
    createTasks: service.createTasks,
    createTask: service.createTask,
    updateTask: service.updateTask,
    deleteTask: service.deleteTask,
    splitPlan,
    handleRequest,
    __test__: { service },
  };
}

/** A concise model-facing task projection; long notes are abbreviated with an explicit flag. */
function modelTask(task, clipNotes = true) {
  const copy = {
    id: task.id,
    title: task.title,
    notes: task.notes,
    status: task.status,
    priority: task.priority,
    order: task.order,
    source: task.source,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    completedAt: task.completedAt,
    startDate: task.startDate === undefined ? null : task.startDate,
    endDate: task.endDate === undefined ? null : task.endDate,
  };
  if (clipNotes && copy.notes.length > MAX_TOOL_NOTES_CHARS) {
    copy.notes = `${copy.notes.slice(0, MAX_TOOL_NOTES_CHARS - 1).trimEnd()}…`;
    copy.notesTruncated = true;
  }
  return copy;
}

const TASK_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    notes: { type: 'string' },
    status: { type: 'string', enum: STATUSES },
    priority: { type: 'string', enum: PRIORITIES },
    order: { type: 'integer' },
    source: { type: 'string', enum: SOURCES },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    completedAt: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    startDate: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    endDate: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    notesTruncated: { type: 'boolean' },
  },
  required: ['id', 'title', 'notes', 'status', 'priority', 'createdAt', 'updatedAt'],
};

const COUNTS_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    todo: { type: 'integer' },
    doing: { type: 'integer' },
    done: { type: 'integer' },
    open: { type: 'integer' },
    total: { type: 'integer' },
    percent: { type: 'integer' },
  },
  required: ['todo', 'doing', 'done', 'open', 'total', 'percent'],
};

const TOOL_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    ok: { type: 'boolean', const: true },
    action: { type: 'string', enum: ['list', 'create', 'update', 'delete'] },
    tasks: { type: 'array', items: TASK_OUTPUT_SCHEMA },
    task: TASK_OUTPUT_SCHEMA,
    counts: COUNTS_OUTPUT_SCHEMA,
    total: { type: 'integer' },
    shown: { type: 'integer' },
    truncated: { type: 'boolean' },
    id: { type: 'string' },
    deleted: { type: 'boolean' },
  },
  required: ['ok', 'action', 'counts'],
};

const TASK_INPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', description: '任务标题，必填；用动词开头的简洁行动，最多 200 字符。' },
    notes: { type: 'string', description: '可选备注，例如完成标准或关键步骤，最多 4000 字符。' },
    priority: { type: 'string', enum: PRIORITIES, description: '优先级，默认 medium。' },
    status: { type: 'string', enum: STATUSES, description: '初始状态，默认 todo。' },
    startDate: { type: 'string', description: '可选开始日期，YYYY-MM-DD；用于甘特图排期。' },
    endDate: { type: 'string', description: '可选结束日期，YYYY-MM-DD；需同时提供开始日期，且不能早于开始日期。' },
  },
  required: ['title'],
};

export const TODO_BOARD_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    action: { type: 'string', enum: ['list', 'create', 'update', 'delete'], description: '要执行的操作。' },
    status: {
      type: 'string',
      enum: STATUSES,
      description: 'list：只返回该状态的任务；update：把任务移动到该状态。create 请在 tasks 中逐项指定。',
    },
    limit: { type: 'integer', description: `list 可选：最多返回多少张卡片，1–${MAX_LIST_LIMIT}，默认 ${DEFAULT_LIST_LIMIT}。` },
    tasks: {
      type: 'array',
      items: TASK_INPUT_SCHEMA,
      description: 'create 必填：一次创建 1–30 张新卡片。每项 title 必填，priority 默认 medium，status 默认 todo，notes 默认空。',
    },
    id: { type: 'string', description: 'update / delete 必填：任务卡片 id，可先用 list 获取。' },
    title: { type: 'string', description: 'update：新标题，1–200 字符。' },
    notes: { type: 'string', description: 'update：新备注，可传空字符串清空，最多 4000 字符。' },
    priority: { type: 'string', enum: PRIORITIES, description: 'update：新优先级。' },
    startDate: { type: 'string', description: 'update：新开始日期，YYYY-MM-DD；传空字符串清除。设置结束日期必须同时提供开始日期。' },
    endDate: { type: 'string', description: 'update：新结束日期，YYYY-MM-DD；传空字符串清除，不能早于开始日期。' },
    expectedUpdatedAt: {
      type: 'string',
      description: 'update 可选：读取时的 updatedAt；若卡片之后已被修改则返回冲突错误而不覆盖。',
    },
  },
  required: ['action'],
};

const TOOL_DESCRIPTION = [
  '管理 DSH 左侧栏里面向用户的持久化「TODO 看板」（不是 Agent 自己的 todo_write 清单）。看板由用户所有，界面与对话共享同一份数据。',
  'action="list"：读取任务卡片，可按 status 过滤，最多返回 200 张；结果包含 counts 和各列数量。',
  'action="create"：创建一张或多张任务卡片。用户在对话中要求根据计划生成任务卡片时，请先自行分析计划，把它拆成具体、可执行、相互独立的 TODO（标题用动词开头；标准粒度通常 5–10 项，除非用户指定其他粒度；notes 写清完成标准或关键步骤），然后用一次 create 批量写入并简要汇报结果。不要只在回复里列清单而不创建卡片。',
  'action="update"：修改指定 id 的卡片；状态变化时卡片会移到对应列并自动记录或清除完成时间。',
  'action="delete"：永久删除指定卡片，仅在用户明确要求删除时使用。',
  '任务可携带开始/结束日期（YYYY-MM-DD）：设置了开始日期的任务会出现在看板的甘特图视图时间线上；update 可设置日期或传空字符串清除。用户提到截止时间、排期或甘特图时，请为创建的卡片填写合适的 startDate/endDate。',
  '任务只保存在本机 ~/.dsh/todo-board.json，适合用户自己的待办事项。',
].join('\n');

function presentToolCall(args) {
  if (!isRecord(args)) return undefined;
  if (args.action === 'list') return { card: 'generic', title: '读取 TODO 看板', kind: 'read' };
  if (args.action === 'create') {
    const count = Array.isArray(args.tasks) ? args.tasks.length : 0;
    return { card: 'generic', title: count > 0 ? `创建 ${count} 张任务卡片` : '创建任务卡片', kind: 'other' };
  }
  if (args.action === 'update') return { card: 'generic', title: '更新任务卡片', kind: 'edit' };
  if (args.action === 'delete') return { card: 'generic', title: '删除任务卡片', kind: 'delete' };
  return undefined;
}

function validateLimit(value) {
  if (value === undefined) return DEFAULT_LIST_LIMIT;
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIST_LIMIT) {
    throw new TodoBoardError('bad-request', `limit 必须是 1–${MAX_LIST_LIMIT} 之间的整数。`, 400);
  }
  return value;
}

/** Build the single model-facing tool definition over the board host. */
export function createTodoBoardTool(host) {
  return {
    name: 'todo_board',
    description: TOOL_DESCRIPTION,
    parameters: TODO_BOARD_PARAMETERS,
    host: 'independent',
    output: {
      schema: TOOL_OUTPUT_SCHEMA,
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value) }];
      },
    },
    isConcurrencySafe(args) {
      return isRecord(args) && args.action === 'list';
    },
    presentCall: presentToolCall,
    async execute(args) {
      if (!isRecord(args)) throw new TodoBoardError('bad-request', 'todo_board 的参数必须是对象。', 400);
      const action = args.action;
      if (!['list', 'create', 'update', 'delete'].includes(action)) {
        throw new TodoBoardError('bad-request', 'action 只能是 list、create、update 或 delete。', 400);
      }
      if (action === 'list') {
        if (args.status !== undefined && (typeof args.status !== 'string' || !STATUSES.includes(args.status))) {
          throw new TodoBoardError('bad-request', 'status 只能是 todo、doing 或 done。', 400);
        }
        const limit = validateLimit(args.limit);
        const board = await host.getBoard();
        const all = board.tasks;
        const counts = computeCounts(all);
        const filtered = args.status === undefined ? all : all.filter(task => task.status === args.status);
        const shown = filtered.slice(0, limit).map(task => modelTask(task, true));
        return {
          ok: true,
          action: 'list',
          tasks: shown,
          total: filtered.length,
          shown: shown.length,
          truncated: filtered.length > shown.length,
          counts,
        };
      }
      if (action === 'create') {
        if (!Array.isArray(args.tasks)) throw new TodoBoardError('bad-request', 'create 需要 tasks 数组。', 400);
        const result = await host.createTasks(args.tasks, 'agent');
        return {
          ok: true,
          action: 'create',
          tasks: result.tasks.map(task => modelTask(task, true)),
          counts: computeCounts(result.board.tasks),
          total: computeCounts(result.board.tasks).total,
        };
      }
      if (action === 'update') {
        if (typeof args.id !== 'string' || !args.id.trim()) {
          throw new TodoBoardError('bad-request', 'update 需要任务卡片 id，可先用 list 获取。', 400);
        }
        const patch = {};
        for (const key of ['title', 'notes', 'priority', 'status', 'startDate', 'endDate', 'expectedUpdatedAt']) {
          if (args[key] !== undefined) patch[key] = args[key];
        }
        const result = await host.updateTask(args.id, patch);
        return {
          ok: true,
          action: 'update',
          task: modelTask(result.task, true),
          counts: computeCounts(result.board.tasks),
        };
      }
      if (typeof args.id !== 'string' || !args.id.trim()) {
        throw new TodoBoardError('bad-request', 'delete 需要任务卡片 id，可先用 list 获取。', 400);
      }
      const result = await host.deleteTask(args.id);
      return {
        ok: true,
        action: 'delete',
        id: result.id,
        deleted: true,
        counts: computeCounts(result.board.tasks),
      };
    },
  };
}

export function apply(ctx) {
  if (!ctx.webServer || typeof ctx.webServer.register !== 'function') {
    throw new Error('todo-board requires the webServer service');
  }
  if (!ctx.tools || typeof ctx.tools.register !== 'function') {
    throw new Error('todo-board requires the tools service');
  }
  const host = createTodoBoardHost({ ctx });
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/todo-board',
    handler: (request, response) => host.handleRequest(request, response),
  }), 'todo-board: http routes');
  ctx.effect(() => ctx.tools.register(createTodoBoardTool(host)), 'todo-board: agent tool');
}
