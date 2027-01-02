import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_BATCH_CREATE,
  MAX_TASKS,
  TodoBoardError,
  cleanDate,
  cleanNotes,
  cleanTitle,
  computeCounts,
  createTodoBoardService,
  sortTasks,
  validateDatePair,
} from '../lib/board.js';

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof TodoBoardError, `expected TodoBoardError, got ${error}`);
    assert.equal(error.code, code);
    return true;
  });
}

const root = await mkdtemp(join(tmpdir(), 'todo-board-test-'));
try {
  let tick = Date.parse('2027-01-02T00:00:00.000Z');
  let sequence = 0;
  const options = {
    filePath: join(root, 'board.json'),
    now: () => tick,
    generateId: () => `task_${String(++sequence).padStart(3, '0')}`,
  };
  const service = createTodoBoardService(options);

  // Empty board and persistence-free read.
  const empty = await service.getBoard();
  assert.deepEqual(empty.tasks, []);
  assert.equal(empty.version, 1);
  assert.deepEqual(computeCounts(empty.tasks), { todo: 0, doing: 0, done: 0, open: 0, total: 0, percent: 0 });

  // Input cleaning.
  assert.equal(cleanTitle('  整理\n  发布说明  '), '整理 发布说明');
  assert.equal(cleanNotes('第一行\r\n\r\n\r\n\r\n第二行  \n  '), '第一行\n\n\n第二行');
  assert.throws(() => cleanTitle('   '), (error) => error.code === 'bad-request');
  assert.throws(() => cleanTitle('x'.repeat(201)), (error) => error.code === 'bad-request');
  assert.throws(() => cleanNotes('x'.repeat(4001)), (error) => error.code === 'bad-request');

  // Single create with defaults.
  tick += 1000;
  const first = await service.createTask({ title: '  梳理   需求  ', notes: '确认范围', priority: 'low' }, 'manual');
  assert.equal(first.task.title, '梳理 需求');
  assert.equal(first.task.notes, '确认范围');
  assert.equal(first.task.status, 'todo');
  assert.equal(first.task.priority, 'low');
  assert.equal(first.task.source, 'manual');
  assert.equal(first.task.order, 0);
  assert.equal(first.task.completedAt, null);
  assert.equal(first.board.tasks.length, 1);

  // Batch create across columns and providers.
  tick += 1000;
  const batch = await service.createTasks([
    { title: '实现接口', notes: '补全错误码', priority: 'high', status: 'doing' },
    { title: '编写测试', status: 'done', priority: 'medium' },
    { title: '准备发布', priority: 'medium' },
    { title: 'AX 特殊标题', status: 'todo', priority: 'high' },
  ], 'ai-plan');
  assert.equal(batch.tasks.length, 4);
  const byTitle = Object.fromEntries(batch.tasks.map(task => [task.title, task]));
  assert.equal(byTitle['实现接口'].status, 'doing');
  assert.equal(byTitle['实现接口'].order, 0);
  assert.equal(byTitle['实现接口'].source, 'ai-plan');
  assert.equal(byTitle['编写测试'].status, 'done');
  assert.ok(byTitle['编写测试'].completedAt);
  assert.equal(byTitle['编写测试'].completedAt, byTitle['编写测试'].updatedAt);
  assert.equal(byTitle['准备发布'].order, 1);
  assert.equal(byTitle['AX 特殊标题'].order, 2);

  // Board ordering groups columns todo -> doing -> done, then order.
  const sorted = await service.getBoard();
  assert.deepEqual(sorted.tasks.map(task => task.status), ['todo', 'todo', 'todo', 'doing', 'done']);
  assert.deepEqual(sorted.tasks.filter(task => task.status === 'todo').map(task => task.order), [0, 1, 2]);
  assert.equal(computeCounts(sorted.tasks).total, 5);
  assert.equal(computeCounts(sorted.tasks).open, 4);
  assert.equal(computeCounts(sorted.tasks).percent, 20);

  // Returned snapshots are isolated from service state.
  sorted.tasks[0].title = '恶意修改';
  sorted.tasks.push({ id: 'fake' });
  const stillClean = await service.getBoard();
  assert.equal(stillClean.tasks[0].title, '梳理 需求');
  assert.equal(stillClean.tasks.length, 5);

  // Invalid writes are rejected without changing state.
  await rejectsWith(service.createTask({ title: '   ' }), 'bad-request');
  await rejectsWith(service.createTasks([], 'manual'), 'bad-request');
  await rejectsWith(service.createTasks(Array.from({ length: MAX_BATCH_CREATE + 1 }, (_, index) => ({ title: `任务 ${index}` })), 'manual'), 'bad-request');
  await rejectsWith(service.createTask({ title: 'x', status: 'blocked' }), 'bad-request');
  await rejectsWith(service.createTask({ title: 'x', priority: 'urgent' }), 'bad-request');
  await rejectsWith(service.createTask({ title: 'x' }, 'unknown'), 'bad-request');
  await rejectsWith(service.createTasks([{ title: 'valid' }, { title: '' }], 'manual'), 'bad-request');
  assert.equal((await service.getBoard()).tasks.length, 5, 'failed batch must not partially create');

  // Update text fields with optimistic concurrency.
  const target = byTitle['准备发布'];
  const previousStamp = target.updatedAt;
  tick += 1000;
  const renamed = await service.updateTask(target.id, {
    title: '发布说明',
    notes: '发给团队',
    priority: 'high',
    expectedUpdatedAt: target.updatedAt,
  });
  assert.equal(renamed.task.title, '发布说明');
  assert.equal(renamed.task.notes, '发给团队');
  assert.equal(renamed.task.priority, 'high');
  assert.equal(renamed.task.status, 'todo');
  assert.equal(renamed.task.order, 1, 'text update keeps order');
  assert.ok(renamed.task.updatedAt > previousStamp, 'timestamp is monotonic');
  await rejectsWith(service.updateTask(target.id, { title: '过期写入', expectedUpdatedAt: previousStamp }), 'conflict');
  assert.equal((await service.getBoard()).tasks.find(task => task.id === target.id).title, '发布说明');

  // Status moves append to the end of the target column and maintain completedAt.
  tick += 1000;
  const moved = await service.updateTask(target.id, { status: 'doing', expectedUpdatedAt: renamed.task.updatedAt });
  assert.equal(moved.task.status, 'doing');
  assert.equal(moved.task.order, 1, 'after the existing doing card');
  assert.equal(moved.task.completedAt, null);

  tick += 1000;
  const finished = await service.updateTask(target.id, { status: 'done' });
  assert.equal(finished.task.status, 'done');
  assert.equal(finished.task.order, 1, 'after the existing done card');
  assert.equal(finished.task.completedAt, finished.task.updatedAt);

  tick += 1000;
  const reopened = await service.updateTask(target.id, { status: 'todo' });
  assert.equal(reopened.task.completedAt, null);
  assert.equal(reopened.task.order, 3, 'appended after the existing todo cards');

  // Keep completedAt stable when editing an already done card.
  const doneTask = byTitle['编写测试'];
  const completedAt = doneTask.completedAt;
  const doneEdit = await service.updateTask(doneTask.id, { notes: '已通过' });
  assert.equal(doneEdit.task.completedAt, completedAt);
  assert.equal(doneEdit.task.notes, '已通过');

  // Invalid updates.
  await rejectsWith(service.updateTask('missing-id', { title: 'x' }), 'not-found');
  await rejectsWith(service.updateTask(target.id, {}), 'bad-request');
  await rejectsWith(service.updateTask(target.id, { expectedUpdatedAt: target.updatedAt }), 'bad-request');
  await rejectsWith(service.updateTask(target.id, { unknown: true }), 'bad-request');
  await rejectsWith(service.updateTask(target.id, { status: 'nope' }), 'bad-request');
  await rejectsWith(service.updateTask('', { title: 'x' }), 'bad-request');

  // Delete and persistence across service instances.
  tick += 1000;
  const deleted = await service.deleteTask(byTitle['AX 特殊标题'].id);
  assert.equal(deleted.deleted, true);
  assert.equal(deleted.board.tasks.some(task => task.id === byTitle['AX 特殊标题'].id), false);
  await rejectsWith(service.deleteTask(byTitle['AX 特殊标题'].id), 'not-found');
  await rejectsWith(service.deleteTask(''), 'bad-request');

  const raw = JSON.parse(await readFile(options.filePath, 'utf8'));
  assert.equal(raw.version, 1);
  assert.equal(raw.tasks.length, 4);
  const leftovers = (await readdir(root)).filter(name => name.includes('.tmp'));
  assert.deepEqual(leftovers, [], 'no temp file remains after atomic commits');

  const reloaded = createTodoBoardService({ filePath: options.filePath });
  const reloadedBoard = await reloaded.getBoard();
  assert.deepEqual(reloadedBoard.tasks.map(task => task.id), (await service.getBoard()).tasks.map(task => task.id));
  assert.deepEqual(reloadedBoard.tasks.map(task => task.title), (await service.getBoard()).tasks.map(task => task.title));
  assert.equal(reloadedBoard.updatedAt, raw.updatedAt);

  // Concurrent writes are serialized, with unique ids and appended orders.
  const concurrentFile = join(root, 'concurrent.json');
  let concurrentSequence = 0;
  let concurrentTick = Date.parse('2027-01-03T00:00:00.000Z');
  const concurrent = createTodoBoardService({
    filePath: concurrentFile,
    now: () => (concurrentTick += 10),
    generateId: () => `concurrent_${++concurrentSequence}`,
  });
  const created = await Promise.all(Array.from({ length: 8 }, (_, index) => concurrent.createTask({ title: `并发任务 ${index}` })));
  assert.equal(created.length, 8);
  const concurrentBoard = await concurrent.getBoard();
  assert.equal(concurrentBoard.tasks.length, 8);
  assert.equal(new Set(concurrentBoard.tasks.map(task => task.id)).size, 8);
  assert.deepEqual(concurrentBoard.tasks.map(task => task.order), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(new Set(concurrentBoard.tasks.map(task => task.createdAt)).size, 8, 'every write receives a unique timestamp');

  // Constant clock still produces strictly increasing revision stamps.
  const fixedFile = join(root, 'fixed.json');
  let fixedSequence = 0;
  const fixed = createTodoBoardService({
    filePath: fixedFile,
    now: () => Date.parse('2027-01-04T12:00:00.000Z'),
    generateId: () => `fixed_${++fixedSequence}`,
  });
  const fixedCreated = await fixed.createTask({ title: '初始任务' });
  const fixedUpdated = await fixed.updateTask(fixedCreated.task.id, { title: '修订任务' });
  assert.ok(fixedUpdated.task.updatedAt > fixedCreated.task.updatedAt);

  // Board capacity.
  const fullFile = join(root, 'full.json');
  let fullSequence = 0;
  const full = createTodoBoardService({
    filePath: fullFile,
    now: () => Date.parse('2027-01-05T00:00:00.000Z'),
    generateId: () => `full_${++fullSequence}`,
  });
  let fullCount = 0;
  while (fullCount < MAX_TASKS) {
    const take = Math.min(MAX_BATCH_CREATE, MAX_TASKS - fullCount);
    await full.createTasks(Array.from({ length: take }, (_, index) => ({ title: `容量任务 ${fullCount + index}` })));
    fullCount += take;
  }
  assert.equal((await full.getBoard()).tasks.length, MAX_TASKS);
  await rejectsWith(full.createTask({ title: '超出容量' }), 'bad-request');
  assert.equal((await full.getBoard()).tasks.length, MAX_TASKS);

  // Corrupt or unsupported files are rejected without modification.
  const corruptFile = join(root, 'corrupt.json');
  await writeFile(corruptFile, '{"version":1,"tasks":[', 'utf8');
  const corrupt = createTodoBoardService({ filePath: corruptFile, now: () => tick });
  await rejectsWith(corrupt.getBoard(), 'board-corrupt');
  assert.equal(await readFile(corruptFile, 'utf8'), '{"version":1,"tasks":[');

  const wrongVersionFile = join(root, 'version.json');
  await writeFile(wrongVersionFile, JSON.stringify({ version: 99, tasks: [] }), 'utf8');
  const wrongVersion = createTodoBoardService({ filePath: wrongVersionFile, now: () => tick });
  await rejectsWith(wrongVersion.getBoard(), 'board-corrupt');

  const invalidTaskFile = join(root, 'invalid-task.json');
  await writeFile(invalidTaskFile, JSON.stringify({
    version: 1,
    updatedAt: new Date(tick).toISOString(),
    tasks: [{ id: 'a', title: 'x', status: 'blocked', priority: 'medium', order: 0, createdAt: new Date(tick).toISOString(), updatedAt: new Date(tick).toISOString() }],
  }), 'utf8');
  const invalidTask = createTodoBoardService({ filePath: invalidTaskFile, now: () => tick });
  await rejectsWith(invalidTask.getBoard(), 'board-corrupt');

  // An empty file is treated as a fresh board.
  const blankFile = join(root, 'blank.json');
  await writeFile(blankFile, '  \n', 'utf8');
  const blank = createTodoBoardService({ filePath: blankFile, now: () => tick });
  assert.deepEqual((await blank.getBoard()).tasks, []);

  // Pure sort helper accepts unsorted input.
  assert.deepEqual(sortTasks([
    { id: 'b', status: 'done', order: 0, createdAt: '2027-01-01', priority: 'low', title: 'b', notes: '' },
    { id: 'a', status: 'todo', order: 2, createdAt: '2027-01-01', priority: 'low', title: 'a', notes: '' },
  ]).map(task => task.id), ['a', 'b']);

  // Optional start/end dates: pure helpers.
  assert.equal(cleanDate('2027-01-02'), '2027-01-02');
  assert.equal(cleanDate('  2027-12-31  '), '2027-12-31');
  assert.equal(cleanDate(''), null);
  assert.equal(cleanDate(null), null);
  assert.equal(cleanDate(undefined), null);
  for (const bad of ['2027-02-30', '2027-1-2', '2027-13-01', '2027/01/02', '2027-01-02T00:00:00Z', 12345678, {}]) {
    assert.throws(() => cleanDate(bad), (error) => error.code === 'bad-request', `rejects ${JSON.stringify(bad)}`);
  }
  assert.doesNotThrow(() => validateDatePair('2027-01-02', '2027-01-02'));
  assert.doesNotThrow(() => validateDatePair('2027-01-02', null));
  assert.throws(() => validateDatePair(null, '2027-01-05'), (error) => error.code === 'bad-request');
  assert.throws(() => validateDatePair('2027-01-05', '2027-01-02'), (error) => error.code === 'bad-request');

  // Optional dates round-trip and default to null for older tasks.
  const datedFile = join(root, 'dated.json');
  let datedSeq = 0;
  let datedTick = Date.parse('2027-02-01T00:00:00.000Z');
  const dated = createTodoBoardService({
    filePath: datedFile,
    now: () => (datedTick += 1000),
    generateId: () => `dated_${++datedSeq}`,
  });
  const plain = await dated.createTask({ title: '无日期任务' });
  assert.equal(plain.task.startDate, null);
  assert.equal(plain.task.endDate, null);
  const single = await dated.createTask({ title: '单日开始', startDate: '2027-02-03' });
  assert.equal(single.task.startDate, '2027-02-03');
  assert.equal(single.task.endDate, null);
  const range = await dated.createTask({ title: '跨日任务', startDate: '2027-02-01', endDate: '2027-02-05', status: 'doing' });
  assert.equal(range.task.startDate, '2027-02-01');
  assert.equal(range.task.endDate, '2027-02-05');
  assert.equal(range.task.status, 'doing');

  // Invalid date input on create is rejected without partial writes.
  await rejectsWith(dated.createTask({ title: '结束无开始', endDate: '2027-02-10' }), 'bad-request');
  await rejectsWith(dated.createTask({ title: '结束早于开始', startDate: '2027-02-10', endDate: '2027-02-09' }), 'bad-request');
  await rejectsWith(dated.createTask({ title: '非法日期', startDate: '2027-02-30' }), 'bad-request');
  await rejectsWith(dated.createTasks([
    { title: '合法', startDate: '2027-02-01', endDate: '2027-02-02' },
    { title: '不合法', startDate: '2027-02-09', endDate: '2027-02-01' },
  ]), 'bad-request');
  assert.equal((await dated.getBoard()).tasks.length, 3, 'failed batch must not partially create');

  // Date updates: clear, extend, shrink, and preserve on unrelated edits.
  const extended = await dated.updateTask(single.task.id, { endDate: '2027-02-06' });
  assert.equal(extended.task.startDate, '2027-02-03');
  assert.equal(extended.task.endDate, '2027-02-06');
  const renamedDate = await dated.updateTask(single.task.id, { title: '单日开始（改名）' });
  assert.equal(renamedDate.task.startDate, '2027-02-03');
  assert.equal(renamedDate.task.endDate, '2027-02-06');
  const clearedEnd = await dated.updateTask(single.task.id, { endDate: '' });
  assert.equal(clearedEnd.task.endDate, null);
  assert.equal(clearedEnd.task.startDate, '2027-02-03');
  const clearedStart = await dated.updateTask(single.task.id, { startDate: '' });
  assert.equal(clearedStart.task.startDate, null);
  assert.equal(clearedStart.task.endDate, null);
  await rejectsWith(dated.updateTask(plain.task.id, { endDate: '2027-02-10' }), 'bad-request');
  await rejectsWith(dated.updateTask(range.task.id, { endDate: '2027-01-31' }), 'bad-request');
  await rejectsWith(dated.updateTask(range.task.id, { startDate: '2027-02-10' }), 'bad-request');
  await rejectsWith(dated.updateTask(range.task.id, { startDate: '2027-02-30' }), 'bad-request');
  const movedStart = await dated.updateTask(range.task.id, { startDate: '2027-02-02', endDate: '2027-02-08' });
  assert.equal(movedStart.task.startDate, '2027-02-02');
  assert.equal(movedStart.task.endDate, '2027-02-08');
  assert.equal(movedStart.task.status, 'doing', 'date edits preserve status');
  const movedStatus = await dated.updateTask(range.task.id, { status: 'done' });
  assert.equal(movedStatus.task.startDate, '2027-02-02');
  assert.equal(movedStatus.task.endDate, '2027-02-08');

  // Dates persist to disk and reload.
  const storedDated = JSON.parse(await readFile(datedFile, 'utf8'));
  assert.equal(storedDated.tasks.find(task => task.id === range.task.id).startDate, '2027-02-02');
  assert.equal(storedDated.tasks.find(task => task.id === range.task.id).endDate, '2027-02-08');
  assert.equal(storedDated.tasks.find(task => task.id === plain.task.id).startDate, null);
  const reloadedDated = await createTodoBoardService({ filePath: datedFile }).getBoard();
  assert.equal(reloadedDated.tasks.find(task => task.id === range.task.id).startDate, '2027-02-02');
  assert.equal(reloadedDated.tasks.find(task => task.id === range.task.id).endDate, '2027-02-08');

  // Old board files without date fields remain readable.
  const legacyFile = join(root, 'legacy-dates.json');
  await writeFile(legacyFile, JSON.stringify({
    version: 1,
    updatedAt: '2027-01-01T00:00:00.000Z',
    tasks: [{
      id: 'legacy-1', title: '旧任务', notes: '', status: 'todo', priority: 'medium', order: 0,
      source: 'manual', createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z', completedAt: null,
    }],
  }), 'utf8');
  const legacy = await createTodoBoardService({ filePath: legacyFile }).getBoard();
  assert.equal(legacy.tasks[0].startDate, null);
  assert.equal(legacy.tasks[0].endDate, null);

  // Stored invalid dates are reported as corrupt without overwriting.
  for (const [name, dates] of [
    ['bad-format', { startDate: '2027/02/01', endDate: null }],
    ['bad-calendar', { startDate: '2027-02-30', endDate: null }],
    ['end-without-start', { startDate: null, endDate: '2027-02-05' }],
    ['end-before-start', { startDate: '2027-02-05', endDate: '2027-02-01' }],
  ]) {
    const badFile = join(root, `bad-dates-${name}.json`);
    const content = JSON.stringify({
      version: 1,
      updatedAt: '2027-01-01T00:00:00.000Z',
      tasks: [{
        id: 'bad-1', title: '异常日期', notes: '', status: 'todo', priority: 'medium', order: 0,
        source: 'manual', createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z', completedAt: null,
        ...dates,
      }],
    });
    await writeFile(badFile, content, 'utf8');
    const badService = createTodoBoardService({ filePath: badFile });
    await rejectsWith(badService.getBoard(), 'board-corrupt');
    assert.equal(await readFile(badFile, 'utf8'), content, `${name}: corrupt file is not overwritten`);
  }

  console.log('PASS TODO board storage, validation, ordering, concurrency, persistence and corrupt-file guards');
} finally {
  await rm(root, { recursive: true, force: true });
}
