/**
 * Persistent TODO board storage and pure task rules.
 *
 * The board is one JSON document shared by the sidebar UI and Agent tools.
 * Mutations are serialized inside one Host process and committed with an
 * atomic temp-file rename, so concurrent clicks/tool calls cannot interleave
 * a read-modify-write cycle.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const BOARD_VERSION = 1;
export const STATUSES = Object.freeze(['todo', 'doing', 'done']);
export const PRIORITIES = Object.freeze(['high', 'medium', 'low']);
export const SOURCES = Object.freeze(['manual', 'ai-plan', 'agent']);
export const TASK_TITLE_MAX = 200;
export const TASK_NOTES_MAX = 4000;
export const MAX_TASKS = 500;
export const MAX_BATCH_CREATE = 30;

export class TodoBoardError extends Error {
  constructor(code, message, status = 500) {
    super(message);
    this.name = 'TodoBoardError';
    this.code = code;
    this.status = status;
  }
}

export function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function badRequest(message) {
  return new TodoBoardError('bad-request', message, 400);
}

/** Collapse user-entered whitespace and validate a task title. */
export function cleanTitle(value, field = '任务标题') {
  if (typeof value !== 'string') throw badRequest(`${field}必须是文本。`);
  const title = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) throw badRequest(`${field}不能为空。`);
  if (title.length > TASK_TITLE_MAX) throw badRequest(`${field}不能超过 ${TASK_TITLE_MAX} 个字符。`);
  return title;
}

/** Normalize optional notes while preserving intentional paragraph breaks. */
export function cleanNotes(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw badRequest('任务备注必须是文本。');
  const notes = value
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  if (notes.length > TASK_NOTES_MAX) throw badRequest(`任务备注不能超过 ${TASK_NOTES_MAX} 个字符。`);
  return notes;
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Normalize an optional date-only value ('YYYY-MM-DD'); '' / null clear it. */
export function cleanDate(value, field = '日期') {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw badRequest(`${field}格式无效。`);
  const text = value.trim();
  if (!DATE_ONLY_RE.test(text)) throw badRequest(`${field}格式无效，请使用 YYYY-MM-DD。`);
  const time = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text) {
    throw badRequest(`${field}不是有效的日历日期。`);
  }
  return text;
}

/** Validate an optional start/end pair read from any caller. */
export function validateDatePair(startDate, endDate) {
  if (endDate && !startDate) throw badRequest('设置结束日期时必须同时提供开始日期。');
  if (startDate && endDate && endDate < startDate) throw badRequest('结束日期不能早于开始日期。');
}

export function parseStatus(value, fallback = undefined) {
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    throw badRequest('缺少任务状态。');
  }
  if (typeof value !== 'string' || !STATUSES.includes(value)) {
    throw badRequest('任务状态无效，只能是 todo、doing 或 done。');
  }
  return value;
}

export function parsePriority(value, fallback = undefined) {
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    throw badRequest('缺少任务优先级。');
  }
  if (typeof value !== 'string' || !PRIORITIES.includes(value)) {
    throw badRequest('任务优先级无效，只能是 high、medium 或 low。');
  }
  return value;
}

export function parseSource(value, fallback = undefined) {
  if (value === undefined) {
    if (fallback !== undefined) return fallback;
    throw badRequest('缺少任务来源。');
  }
  if (typeof value !== 'string' || !SOURCES.includes(value)) {
    throw badRequest('任务来源无效。');
  }
  return value;
}

export function cleanId(value) {
  if (typeof value !== 'string' || !value.trim()) throw badRequest('任务标识无效。');
  return value.trim();
}

function cloneTask(task) {
  return { ...task };
}

/** Stable display order: column order first, then board order inside the column. */
export function sortTasks(tasks) {
  return tasks
    .map(cloneTask)
    .sort((left, right) => {
      const byStatus = STATUSES.indexOf(left.status) - STATUSES.indexOf(right.status);
      if (byStatus !== 0) return byStatus;
      if (left.order !== right.order) return left.order - right.order;
      const byTime = String(left.createdAt).localeCompare(String(right.createdAt));
      if (byTime !== 0) return byTime;
      return String(left.id).localeCompare(String(right.id));
    });
}

export function computeCounts(tasks) {
  const counts = { todo: 0, doing: 0, done: 0, open: 0, total: 0, percent: 0 };
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (Object.prototype.hasOwnProperty.call(counts, task?.status) && task.status !== 'total' && task.status !== 'open' && task.status !== 'percent') {
      counts[task.status] += 1;
    }
  }
  counts.total = counts.todo + counts.doing + counts.done;
  counts.open = counts.todo + counts.doing;
  counts.percent = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;
  return counts;
}

function nextOrder(tasks, status, excludeId = null) {
  let highest = -1;
  for (const task of tasks) {
    if (task.status !== status || task.id === excludeId) continue;
    if (Number.isInteger(task.order) && task.order > highest) highest = task.order;
  }
  return highest + 1;
}

function corrupt(message) {
  return new TodoBoardError('board-corrupt', message, 500);
}

function validateStoredBoard(raw, fallbackUpdatedAt) {
  if (!isRecord(raw)) throw corrupt('TODO 看板数据文件格式无效，未做任何修改。');
  if (raw.version !== BOARD_VERSION) throw corrupt('TODO 看板数据文件版本不受支持，未做任何修改。');
  if (!Array.isArray(raw.tasks)) throw corrupt('TODO 看板数据文件缺少任务列表，未做任何修改。');
  const seen = new Set();
  const tasks = raw.tasks.map((item) => {
    if (!isRecord(item)) throw corrupt('TODO 看板数据文件中的任务格式无效，未做任何修改。');
    if (typeof item.id !== 'string' || !item.id || seen.has(item.id)) {
      throw corrupt('TODO 看板数据文件中的任务标识无效或重复，未做任何修改。');
    }
    seen.add(item.id);
    if (typeof item.title !== 'string' || !item.title.trim() || item.title.length > TASK_TITLE_MAX) {
      throw corrupt('TODO 看板数据文件中的任务标题无效，未做任何修改。');
    }
    if (!STATUSES.includes(item.status) || !PRIORITIES.includes(item.priority)) {
      throw corrupt('TODO 看板数据文件中的任务状态或优先级无效，未做任何修改。');
    }
    const source = item.source === undefined ? 'manual' : item.source;
    if (!SOURCES.includes(source)) throw corrupt('TODO 看板数据文件中的任务来源无效，未做任何修改。');
    if (!Number.isInteger(item.order) || item.order < 0) throw corrupt('TODO 看板数据文件中的任务顺序无效，未做任何修改。');
    for (const field of ['createdAt', 'updatedAt']) {
      if (typeof item[field] !== 'string' || Number.isNaN(Date.parse(item[field]))) {
        throw corrupt('TODO 看板数据文件中的任务时间无效，未做任何修改。');
      }
    }
    const completedAt = item.completedAt === undefined ? null : item.completedAt;
    if (completedAt !== null && (typeof completedAt !== 'string' || Number.isNaN(Date.parse(completedAt)))) {
      throw corrupt('TODO 看板数据文件中的任务完成时间无效，未做任何修改。');
    }
    const startDate = item.startDate === undefined || item.startDate === null || item.startDate === '' ? null : item.startDate;
    const endDate = item.endDate === undefined || item.endDate === null || item.endDate === '' ? null : item.endDate;
    for (const [name, value] of [['开始日期', startDate], ['结束日期', endDate]]) {
      if (value === null) continue;
      if (typeof value !== 'string' || !DATE_ONLY_RE.test(value)
        || Number.isNaN(Date.parse(`${value}T00:00:00Z`))
        || new Date(Date.parse(`${value}T00:00:00Z`)).toISOString().slice(0, 10) !== value) {
        throw corrupt(`TODO 看板数据文件中的任务${name}无效，未做任何修改。`);
      }
    }
    if (endDate && !startDate) throw corrupt('TODO 看板数据文件中的任务结束日期缺少开始日期，未做任何修改。');
    if (startDate && endDate && endDate < startDate) {
      throw corrupt('TODO 看板数据文件中的任务结束日期早于开始日期，未做任何修改。');
    }
    return {
      id: item.id,
      title: item.title.trim(),
      notes: typeof item.notes === 'string' ? item.notes : '',
      status: item.status,
      priority: item.priority,
      order: item.order,
      source,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      completedAt,
      startDate,
      endDate,
    };
  });
  const updatedAt = typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
    ? raw.updatedAt
    : fallbackUpdatedAt;
  return { version: BOARD_VERSION, updatedAt, tasks };
}

const UPDATE_FIELDS = new Set(['title', 'notes', 'priority', 'status', 'startDate', 'endDate', 'expectedUpdatedAt']);

/**
 * Create one board service bound to a JSON file.
 *
 * @param {{filePath: string, now?: () => number | Date, generateId?: () => string}} options
 */
export function createTodoBoardService(options = {}) {
  const { filePath } = options;
  if (typeof filePath !== 'string' || !filePath) throw new TypeError('createTodoBoardService requires filePath');
  const clock = typeof options.now === 'function' ? options.now : () => Date.now();
  const generateId = typeof options.generateId === 'function'
    ? options.generateId
    : () => `task_${randomUUID().replace(/-/g, '').slice(0, 12)}`;

  let board = null;
  let loading = null;
  let writeChain = Promise.resolve();
  let writeSequence = 0;
  let lastStamp = 0;

  function stamp() {
    const source = clock();
    let milliseconds = source instanceof Date ? source.getTime() : Number(source);
    if (!Number.isFinite(milliseconds)) throw new Error('TODO board clock returned an invalid time');
    if (milliseconds <= lastStamp) milliseconds = lastStamp + 1;
    lastStamp = milliseconds;
    return new Date(milliseconds).toISOString();
  }

  function snapshot(source) {
    return {
      version: BOARD_VERSION,
      updatedAt: source.updatedAt,
      tasks: sortTasks(source.tasks),
    };
  }

  function emptyBoard() {
    return { version: BOARD_VERSION, updatedAt: stamp(), tasks: [] };
  }

  async function readFromDisk() {
    let text;
    try {
      text = await readFile(filePath, 'utf8');
    } catch (error) {
      if (error && error.code === 'ENOENT') return emptyBoard();
      throw new TodoBoardError('load-failed', '无法读取 TODO 看板数据文件，请检查本机磁盘权限。', 500);
    }
    if (!text.trim()) return emptyBoard();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw corrupt('TODO 看板数据文件不是有效的 JSON，未做任何修改。');
    }
    const loaded = validateStoredBoard(parsed, new Date().toISOString());
    const parsedTime = Date.parse(loaded.updatedAt);
    if (Number.isFinite(parsedTime) && parsedTime > lastStamp) lastStamp = parsedTime;
    return loaded;
  }

  async function ensureLoaded() {
    if (board) return board;
    if (!loading) {
      loading = readFromDisk()
        .then((loaded) => {
          if (!board) board = loaded;
          return board;
        })
        .finally(() => { loading = null; });
    }
    return loading;
  }

  async function persist(nextBoard) {
    await mkdir(dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${++writeSequence}.tmp`;
    try {
      await writeFile(tempPath, `${JSON.stringify(nextBoard, null, 2)}\n`, 'utf8');
      await rename(tempPath, filePath);
    } catch {
      try { await rm(tempPath, { force: true }); } catch { /* best-effort temp cleanup */ }
      throw new TodoBoardError('save-failed', '无法保存 TODO 看板，请检查本机磁盘权限。', 500);
    }
  }

  /** Serialize one mutation and publish it only after the file commit succeeds. */
  function enqueue(operation) {
    const result = writeChain.then(operation, operation);
    writeChain = result.then(() => undefined, () => undefined);
    return result;
  }

  async function getBoard() {
    return snapshot(await ensureLoaded());
  }

  async function createTasks(inputs, source = 'manual') {
    if (!Array.isArray(inputs) || inputs.length === 0) throw badRequest('请至少提供一张任务卡片。');
    if (inputs.length > MAX_BATCH_CREATE) throw badRequest(`一次最多创建 ${MAX_BATCH_CREATE} 张任务卡片。`);
    const normalizedSource = parseSource(source);
    const prepared = inputs.map((input, index) => {
      if (!isRecord(input)) throw badRequest(`第 ${index + 1} 张任务卡片格式无效。`);
      return {
        title: cleanTitle(input.title, `第 ${index + 1} 张任务卡片的标题`),
        notes: cleanNotes(input.notes),
        status: parseStatus(input.status, 'todo'),
        priority: parsePriority(input.priority, 'medium'),
        startDate: cleanDate(input.startDate, `第 ${index + 1} 张任务卡片的开始日期`),
        endDate: cleanDate(input.endDate, `第 ${index + 1} 张任务卡片的结束日期`),
      };
    });
    for (const item of prepared) {
      validateDatePair(item.startDate, item.endDate);
    }

    return enqueue(async () => {
      const draft = {
        version: BOARD_VERSION,
        updatedAt: (await ensureLoaded()).updatedAt,
        tasks: board.tasks.map(cloneTask),
      };
      if (draft.tasks.length + prepared.length > MAX_TASKS) {
        throw badRequest(`看板最多容纳 ${MAX_TASKS} 张任务卡片，请先完成或删除部分任务。`);
      }
      const timestamp = stamp();
      const createdIds = [];
      for (const item of prepared) {
        const task = {
          id: generateId(),
          title: item.title,
          notes: item.notes,
          status: item.status,
          priority: item.priority,
          order: nextOrder(draft.tasks, item.status),
          source: normalizedSource,
          createdAt: timestamp,
          updatedAt: timestamp,
          completedAt: item.status === 'done' ? timestamp : null,
          startDate: item.startDate,
          endDate: item.endDate,
        };
        if (draft.tasks.some(existing => existing.id === task.id)) throw new Error('TODO board generated a duplicate task id');
        draft.tasks.push(task);
        createdIds.push(task.id);
      }
      draft.updatedAt = timestamp;
      await persist(draft);
      board = draft;
      const committed = snapshot(draft);
      const created = committed.tasks.filter(task => createdIds.includes(task.id));
      return { tasks: created, board: committed };
    });
  }

  async function createTask(input, source = 'manual') {
    const result = await createTasks([input], source);
    return { task: result.tasks[0], board: result.board };
  }

  async function updateTask(id, patch) {
    const taskId = cleanId(id);
    if (!isRecord(patch)) throw badRequest('任务更新内容格式无效。');
    for (const key of Object.keys(patch)) {
      if (!UPDATE_FIELDS.has(key)) throw badRequest(`不支持更新字段：${key}。`);
    }
    const hasField = ['title', 'notes', 'priority', 'status', 'startDate', 'endDate'].some(key => patch[key] !== undefined);
    if (!hasField) throw badRequest('请至少修改一个任务字段。');
    const nextTitle = patch.title === undefined ? undefined : cleanTitle(patch.title);
    const nextNotes = patch.notes === undefined ? undefined : cleanNotes(patch.notes);
    const nextPriority = patch.priority === undefined ? undefined : parsePriority(patch.priority);
    const nextStatus = patch.status === undefined ? undefined : parseStatus(patch.status);
    const nextStartDate = patch.startDate === undefined ? undefined : cleanDate(patch.startDate);
    const nextEndDate = patch.endDate === undefined ? undefined : cleanDate(patch.endDate);
    if (patch.expectedUpdatedAt !== undefined && typeof patch.expectedUpdatedAt !== 'string') {
      throw badRequest('任务版本标识无效。');
    }
    const expectedUpdatedAt = patch.expectedUpdatedAt;

    return enqueue(async () => {
      const draft = {
        version: BOARD_VERSION,
        updatedAt: (await ensureLoaded()).updatedAt,
        tasks: board.tasks.map(cloneTask),
      };
      const index = draft.tasks.findIndex(task => task.id === taskId);
      if (index < 0) throw new TodoBoardError('not-found', '未找到该任务卡片，可能已被删除。', 404);
      const current = draft.tasks[index];
      if (expectedUpdatedAt !== undefined && current.updatedAt !== expectedUpdatedAt) {
        throw new TodoBoardError('conflict', '这张任务卡片已被更新，请刷新看板后再试。', 409);
      }
      const timestamp = stamp();
      const statusChanged = nextStatus !== undefined && nextStatus !== current.status;
      const effectiveStatus = nextStatus === undefined ? current.status : nextStatus;
      const effectiveStartDate = nextStartDate !== undefined ? nextStartDate : (current.startDate || null);
      const effectiveEndDate = nextEndDate !== undefined ? nextEndDate : (current.endDate || null);
      validateDatePair(effectiveStartDate, effectiveEndDate);
      const completedAt = effectiveStatus === 'done'
        ? (current.status === 'done' ? (current.completedAt || timestamp) : timestamp)
        : null;
      const updated = {
        ...current,
        title: nextTitle === undefined ? current.title : nextTitle,
        notes: nextNotes === undefined ? current.notes : nextNotes,
        priority: nextPriority === undefined ? current.priority : nextPriority,
        status: effectiveStatus,
        order: statusChanged ? nextOrder(draft.tasks, effectiveStatus, taskId) : current.order,
        updatedAt: timestamp,
        completedAt,
        startDate: effectiveStartDate,
        endDate: effectiveEndDate,
      };
      draft.tasks[index] = updated;
      draft.updatedAt = timestamp;
      await persist(draft);
      board = draft;
      return { task: cloneTask(updated), board: snapshot(draft) };
    });
  }

  async function deleteTask(id) {
    const taskId = cleanId(id);
    return enqueue(async () => {
      const draft = {
        version: BOARD_VERSION,
        updatedAt: (await ensureLoaded()).updatedAt,
        tasks: board.tasks.map(cloneTask),
      };
      const index = draft.tasks.findIndex(task => task.id === taskId);
      if (index < 0) throw new TodoBoardError('not-found', '未找到该任务卡片，可能已被删除。', 404);
      draft.tasks.splice(index, 1);
      draft.updatedAt = stamp();
      await persist(draft);
      board = draft;
      return { id: taskId, deleted: true, board: snapshot(draft) };
    });
  }

  return {
    filePath,
    getBoard,
    createTask,
    createTasks,
    updateTask,
    deleteTask,
    __test__: { snapshot },
  };
}
