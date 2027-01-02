import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client.js');

globalThis.window = { __ModuleLoader__: { load(definition) { globalThis.__todoBoardDef = definition; } } };
await import(pathToFileURL(CLIENT).href + '?test=' + Date.now());
const def = globalThis.__todoBoardDef;
assert.ok(def, 'client module registered through the loader');
assert.equal(def.id, '@local/todo-board', 'module id equals the installed package name');

const ReactStub = { createElement(type, props, ...children) { return { type, props, children }; } };
const api = def.factory((name) => {
  if (name === 'react') return ReactStub;
  throw new Error('unexpected module: ' + name);
});
assert.deepEqual(api.inject, ['slots', 'locale']);
const T = api.__test__;
assert.equal(T.ROW_ID, 'todo-board');
assert.equal(T.SIDEBAR_ORDER, 35);
assert.equal(T.MAX_TITLE, 200);
assert.equal(T.MAX_NOTES, 4000);
assert.equal(T.MIN_PLAN, 4);
assert.equal(T.MAX_PLAN, 20000);
assert.deepEqual(T.DRAFT_GRANULARITIES.map(item => item.id), ['brief', 'standard', 'detailed']);

// Dictionaries are complete in both supported languages.
const zhKeys = Object.keys(T.dictionaries.zh).sort();
const enKeys = Object.keys(T.dictionaries.en).sort();
assert.deepEqual(zhKeys, enKeys, 'zh and en dictionaries expose the same keys');
for (const key of zhKeys) {
  assert.equal(typeof T.dictionaries.zh[key], 'string', 'zh value for ' + key);
  assert.equal(typeof T.dictionaries.en[key], 'string', 'en value for ' + key);
  assert.ok(T.dictionaries.zh[key].trim().length > 0, 'zh value for ' + key + ' is non-empty');
  assert.ok(T.dictionaries.en[key].trim().length > 0, 'en value for ' + key + ' is non-empty');
}
const source = fs.readFileSync(CLIENT, 'utf8');
for (const match of source.matchAll(/\btr\('([^']+)'/g)) {
  const key = match[1];
  if (key.endsWith('.')) continue;
  assert.ok(Object.prototype.hasOwnProperty.call(T.dictionaries.zh, key), 'missing zh key: ' + key);
  assert.ok(Object.prototype.hasOwnProperty.call(T.dictionaries.en, key), 'missing en key: ' + key);
}
for (const status of ['todo', 'doing', 'done']) {
  assert.ok(T.dictionaries.zh['column.' + status]);
  assert.ok(T.dictionaries.en['column.' + status]);
}
for (const priority of ['high', 'medium', 'low']) {
  assert.ok(T.dictionaries.zh['card.priority.' + priority]);
  assert.ok(T.dictionaries.en['card.priority.' + priority]);
}
for (const sourceName of ['ai', 'agent']) {
  assert.ok(T.dictionaries.zh['card.source.' + sourceName]);
  assert.ok(T.dictionaries.en['card.source.' + sourceName]);
}
for (const errorCode of ['bad-request', 'too-large', 'forbidden', 'not-found', 'conflict', 'save-failed', 'load-failed', 'board-corrupt', 'ai-unavailable', 'ai-failed', 'ai-timeout', 'ai-format', 'ai-empty', 'ai-cancelled', 'internal-error', 'network']) {
  assert.ok(T.dictionaries.zh['error.' + errorCode], 'missing zh error key: ' + errorCode);
  assert.ok(T.dictionaries.en['error.' + errorCode], 'missing en error key: ' + errorCode);
}
for (const item of T.DRAFT_GRANULARITIES) {
  assert.ok(T.dictionaries.zh[item.hintKey], 'missing zh granularity hint: ' + item.hintKey);
  assert.ok(T.dictionaries.en[item.hintKey], 'missing en granularity hint: ' + item.hintKey);
}
for (const part of ['title', 'inputDesc', 'analyze', 'previewTitle', 'addAll']) {
  assert.ok(T.dictionaries.zh['split.' + part]);
  assert.ok(T.dictionaries.en['split.' + part]);
}

// Pure counting helpers mirror the Host.
assert.deepEqual(T.countTasks([]), { todo: 0, doing: 0, done: 0, open: 0, total: 0, percent: 0 });
const sampleTasks = [
  { id: '1', status: 'todo', order: 2, createdAt: '2027-01-02T00:00:02Z', title: 'C' },
  { id: '2', status: 'doing', order: 0, createdAt: '2027-01-02T00:00:01Z', title: 'B' },
  { id: '3', status: 'todo', order: 1, createdAt: '2027-01-02T00:00:01Z', title: 'A' },
  { id: '4', status: 'done', order: 0, createdAt: '2027-01-02T00:00:03Z', title: 'D' },
  { id: '5', status: 'unknown', order: 0, createdAt: '2027-01-02T00:00:04Z', title: '?' },
];
assert.deepEqual(T.countTasks(sampleTasks), { todo: 2, doing: 1, done: 1, open: 3, total: 4, percent: 25 });
const grouped = T.groupTasks(sampleTasks);
assert.deepEqual(grouped.todo.map(task => task.id), ['3', '1'], 'group sorted by order');
assert.deepEqual(grouped.doing.map(task => task.id), ['2']);
assert.deepEqual(grouped.done.map(task => task.id), ['4']);
assert.equal(Object.prototype.hasOwnProperty.call(grouped, 'unknown'), false);

// Draft normalization used by the AI preview.
const drafts = T.cloneDrafts([
  { title: ' 第一项 ', notes: '说明', priority: 'high' },
  { title: '第二项', notes: 42, priority: 'weird' },
]);
assert.equal(drafts.length, 2);
assert.equal(drafts[0].title, ' 第一项 ');
assert.equal(drafts[0].priority, 'high');
assert.equal(drafts[1].notes, '');
assert.equal(drafts[1].priority, 'medium');
assert.notEqual(drafts[0].key, drafts[1].key);
assert.equal(T.cloneDrafts([{ title: '另一个' }])[0].key === drafts[0].key, false, 'keys stay unique across lists');
const cleaned = T.cleanDraftInput([
  { title: '  第一\n  项  ', notes: '  第一行\r\n第二行  ', priority: 'high' },
  { title: '第二项', notes: '', priority: 'low' },
]);
assert.deepEqual(cleaned, [
  { title: '第一 项', notes: '第一行\n第二行', priority: 'high', status: 'todo' },
  { title: '第二项', notes: '', priority: 'low', status: 'todo' },
]);
for (const [items, expectedCode, expectedIndex] of [
  [[{ title: '   ' }], 'draft-title-empty', 1],
  [[{ title: 'ok' }, { title: 'x'.repeat(201) }], 'draft-title-long', 2],
  [[{ title: 'ok', notes: 'x'.repeat(4001) }], 'draft-notes-long', 1],
]) {
  assert.throws(() => T.cleanDraftInput(items), (error) => {
    assert.equal(error.code, expectedCode);
    assert.equal(error.index, expectedIndex);
    assert.ok(String(error.message).length > 0);
    return true;
  });
}

// Apply registers the sidebar entry, badge, main page, and disposes resources.
let localeId = 'zh';
const registeredLocales = [];
const registrations = [];
const cleanups = [];
const fetched = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async function fakeFetch(url, init) {
  fetched.push({ url: String(url), init });
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify({
      ok: true,
      board: { version: 1, updatedAt: '2027-01-02T03:00:00.000Z', tasks: [] },
    }),
  };
};
const fakeCtx = {
  locale: {
    register(ns, dicts) {
      registeredLocales.push({ ns, dicts });
      return () => {};
    },
    bind(ns) {
      return function (key, params) {
        const record = registeredLocales[registeredLocales.length - 1];
        const template = record.dicts[localeId] && record.dicts[localeId][key];
        if (typeof template !== 'string') return key;
        let out = template;
        if (params) for (const name of Object.keys(params)) out = out.split('{' + name + '}').join(String(params[name]));
        return out;
      };
    },
    getSnapshot() { return { active: localeId }; },
    subscribe() { return () => {}; },
  },
  slots: {
    inject(slot, callback) { return callback(); },
    register(registration, component) {
      registrations.push({ registration, component });
      return () => {};
    },
  },
  effect(fn, label) {
    const result = fn();
    cleanups.push({ label, result });
    return typeof result === 'function' ? result : () => {};
  },
};
try {
  api.apply(fakeCtx);
  assert.equal(registeredLocales.length, 1);
  assert.equal(registeredLocales[0].ns, 'todo-board');
  assert.equal(registeredLocales[0].dicts.zh, T.dictionaries.zh);
  assert.equal(registeredLocales[0].dicts.en, T.dictionaries.en);
  assert.equal(registrations.length, 3, 'three slot registrations');
  assert.deepEqual(registrations.map(item => item.registration.name), ['sidebar.panellist', 'sidebar.panellist.trailing', 'main']);
  const panel = registrations[0].registration;
  assert.equal(panel.id, 'todo-board');
  assert.equal(panel.order, 35);
  assert.equal(panel.label(), 'TODO 看板');
  assert.equal(registrations[1].registration.id, 'todo-board');
  assert.equal(registrations[2].registration.key, 'todo-board');
  assert.equal(typeof registrations[0].component, 'function');
  assert.equal(typeof registrations[1].component, 'function');
  assert.equal(typeof registrations[2].component, 'function');
  assert.ok(cleanups.some(item => item.label === 'todo-board: dictionaries'));
  assert.ok(cleanups.some(item => item.label === 'todo-board: styles'));
  assert.ok(cleanups.some(item => item.label === 'todo-board: store'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(fetched.length, 1, 'initial board load runs once');
  assert.equal(fetched[0].url, '/todo-board/board');
  assert.equal(fetched[0].init.method, 'GET');
  assert.equal(fetched[0].init.cache, 'no-store');
  localeId = 'en';
  assert.equal(panel.label(), 'TODO board');
  localeId = 'zh';
  assert.equal(T.tr('page.subtitle', { todo: 1, doing: 2, done: 3 }), '待办 1 · 进行中 2 · 已完成 3');
  assert.equal(T.localizedError({ code: 'network' }), '无法连接 DSH 服务，请稍后重试。');
  assert.equal(T.localizedError({ code: 'conflict', message: '服务端冲突详情' }), '服务端冲突详情');
  assert.equal(T.localizedError({ code: 'ai-timeout' }), 'AI 分析超时，请缩短计划内容或稍后重试。');
  assert.equal(T.localizedError({ code: 'weird', message: 'custom detail' }), 'custom detail');
  assert.equal(T.localizedError(null), '操作失败，请稍后重试。');
  localeId = 'en';
  assert.equal(T.localizedError({ code: 'conflict', message: '服务端冲突详情' }), 'That task changed elsewhere. Refresh and try again.');
  assert.equal(T.localizedError({ code: 'ai-timeout' }), 'AI analysis timed out. Shorten the plan or try again.');
  localeId = 'zh';
  for (const item of cleanups) {
    if (typeof item.result === 'function') item.result();
  }
} finally {
  globalThis.fetch = originalFetch;
}

// Date helpers and Gantt layout computations.
assert.equal(T.parseDateKey('2027-01-05'), '2027-01-05');
assert.equal(T.parseDateKey('2027-02-30'), null);
assert.equal(T.parseDateKey('2027-1-5'), null);
assert.equal(T.parseDateKey('2027-01-05T00:00:00Z'), null);
assert.equal(T.parseDateKey(null), null);
assert.equal(T.addDays('2026-12-31', 1), '2027-01-01');
assert.equal(T.addDays('2027-01-01', -1), '2026-12-31');
assert.equal(T.addDays('2028-02-28', 1), '2028-02-29');
assert.equal(T.addDays('2027-02-28', 1), '2027-03-01');
assert.equal(T.diffDays('2027-01-10', '2027-01-01'), 9);
assert.equal(T.diffDays('2027-01-01', '2027-01-10'), -9);
assert.match(T.todayKey(), /^\d{4}-\d{2}-\d{2}$/);
assert.equal(T.isOverdue({ endDate: '2027-01-01', status: 'todo' }, '2027-01-02'), true);
assert.equal(T.isOverdue({ endDate: '2027-01-01', status: 'doing' }, '2027-01-02'), true);
assert.equal(T.isOverdue({ endDate: '2027-01-01', status: 'done' }, '2027-01-02'), false);
assert.equal(T.isOverdue({ endDate: '2027-01-02', status: 'todo' }, '2027-01-02'), false);
assert.equal(T.isOverdue({ startDate: '2027-01-01', endDate: null, status: 'todo' }, '2027-01-02'), false);

const ganttTasks = [
  { id: 'c', title: 'C 无日期', status: 'todo', startDate: null, endDate: null },
  { id: 'b', title: 'B 区间', status: 'doing', startDate: '2027-01-05', endDate: '2027-01-08' },
  { id: 'a', title: 'A 单日', status: 'done', startDate: '2027-01-05', endDate: null },
  { id: 'd', title: 'D 稍晚', status: 'todo', startDate: '2027-01-09', endDate: '2027-01-10' },
  { id: 'e', title: 'E 区间短', status: 'todo', startDate: '2027-01-05', endDate: '2027-01-06' },
];
const scheduled = T.scheduleTasks(ganttTasks);
assert.deepEqual(scheduled.scheduled.map(task => task.id), ['a', 'e', 'b', 'd'], 'sorted by start, then end');
assert.deepEqual(scheduled.unscheduled.map(task => task.id), ['c']);
const range = T.computeGanttRange(scheduled.scheduled);
assert.deepEqual(range, { start: '2027-01-05', end: '2027-01-10', clamped: false });
assert.equal(T.diffDays(range.end, range.start) + 1, 6);
assert.equal(T.computeGanttRange(ganttTasks.filter(task => !task.startDate)), null);

const longRange = T.computeGanttRange([
  { startDate: '2027-01-01', endDate: '2028-06-01' },
]);
assert.equal(longRange.clamped, true);
assert.equal(longRange.start, '2027-01-01');
assert.equal(T.diffDays(longRange.end, longRange.start) + 1, 365);
assert.equal(T.addDays(longRange.start, 364), longRange.end);

const spans = T.monthSpans('2027-01-25', '2027-03-02', true);
assert.deepEqual(spans.map(item => [item.label, item.days]), [['2027年1月', 7], ['2027年2月', 28], ['2027年3月', 2]]);
assert.equal(spans.reduce((sum, item) => sum + item.days, 0), T.diffDays('2027-03-02', '2027-01-25') + 1);
const enSpans = T.monthSpans('2026-12-30', '2027-01-02', false);
assert.deepEqual(enSpans.map(item => [item.label, item.days]), [['Dec 2026', 2], ['Jan 2027', 2]]);
const singleDay = T.monthSpans('2027-02-14', '2027-02-14', true);
assert.deepEqual(singleDay.map(item => item.days), [1]);

// Source-level UI contract checks.
assert.match(source, /ctx\.slots\.inject\('sidebar\.panellist'/);
assert.match(source, /ctx\.slots\.inject\('sidebar\.panellist\.trailing'/);
assert.match(source, /ctx\.slots\.inject\('main'/);
assert.equal(source.includes('conversation.composer.dock'), false);
assert.equal(source.includes("require('@deepseek-ai/"), false);
assert.deepEqual([...source.matchAll(/require\('([^']+)'\)/g)].map(match => match[1]), ['react']);
assert.match(source, /showModal\(/, 'task and plan editors use a modal dialog');
assert.match(source, /role: 'progressbar'/, 'board progress is exposed to assistive technology');
assert.match(source, /draggable:/, 'task cards support drag and drop');
assert.match(source, /onDrop:/, 'columns accept dropped cards');
assert.match(source, /aria-live/, 'notices are announced');
assert.match(source, /type: 'radio'/, 'AI granularity uses a radio group');
assert.match(source, /prefers-reduced-motion/);
assert.match(source, /data-todo-board-count/);
assert.equal(source.includes('event.target === ref.current'), false, 'clicking the backdrop no longer discards dialog content');
assert.match(source, /function requestClose\(\)/, 'dialogs confirm before discarding unsaved changes');
assert.match(source, /confirmDiscard/, 'discard confirmation state exists in both dialogs');
assert.match(source, /autoFocus: index === 0/, 'AI preview focuses the first draft title');
assert.match(source, /toneValue === 'error' \? 6500 : NOTICE_MS/, 'error notices stay visible longer than success notices');
assert.match(source, /title: task\.notes/, 'truncated card notes expose the full text via tooltip');
assert.match(source, /inputRef\.current\.focus\(\)/, 'quick add keeps the input focused for consecutive entry');
assert.match(source, /reloadLatest/, 'edit dialog can reload the latest version after a conflict');
assert.match(source, /onRequestClose: requestClose/, 'native Esc cancel routes through the discard guard');
assert.match(source, /id: 'tb-task-start'/, 'task dialog exposes a start date picker');
assert.match(source, /id: 'tb-task-end'/, 'task dialog exposes an end date picker');
assert.match(source, /type: 'date'/, 'date pickers use the native date input');
assert.match(source, /min: startRaw \|\| undefined/, 'end picker is bounded by the start date');
assert.match(source, /max: endRaw \|\| undefined/, 'start picker is bounded by the end date');
assert.match(source, /function GanttView\(/, 'Gantt view component exists');
assert.equal(source.includes('tb-view-board'), false, 'board view toggle is removed');
assert.equal(source.includes('tb-view-gantt'), false, 'Gantt view toggle is removed');
assert.equal(source.includes('tb-viewseg'), false, 'view toggle styles are removed');
assert.match(source, /tb-section tb-section-board/, 'board is rendered as its own section on the page');
assert.match(source, /tb-section tb-section-gantt/, 'Gantt is rendered as a second section on the same page');
assert.match(source, /h\(Board, \{[\s\S]*?\}\)\)\,\s*h\('section', \{ className: 'tb-section tb-section-gantt'/, 'board and Gantt sections render together');
assert.match(source, /var bodyClass = 'tb-body' \+ \(state\.status === 'ready' && state\.tasks\.length > 0 \? ' tb-stack' : ''\)/, 'both sections share the single page scroll container');
assert.match(source, /renderUnscheduledList/, 'unscheduled tasks remain listed under the Gantt section');
assert.match(source, /tb-gantt-todayline/, 'Gantt renders a today line');
assert.match(source, /tb-gantt-bar tb-gantt-/, 'Gantt bars reflect task status');
assert.match(source, /role: 'button'/, 'Gantt bars are keyboard accessible');
assert.match(source, /gantt\.unscheduled/, 'unscheduled tasks are listed separately');

// The stylesheet uses only theme tokens for color and includes reduced-motion handling.
const cssMatch = /var CSS = \[([\s\S]*?)\]\.join\('\\n'\);/.exec(source);
assert.ok(cssMatch, 'stylesheet found');
const css = cssMatch[1];
assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, 'no literal hex colours in CSS');
assert.equal(/\brgba?\(/.test(css), false, 'no literal rgb colours in CSS');
for (const token of ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-overlay', '--dsw-alias-border-l1', '--dsw-alias-border-l2', '--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-brand-primary', '--dsw-alias-state-error-primary', '--dsw-alias-state-warn-primary', '--dsw-alias-state-success-primary', '--dsw-alias-state-idle-primary']) {
  assert.ok(css.includes('var(' + token + ')'), 'stylesheet uses ' + token);
}
assert.match(css, /\.tb-page/);
assert.match(css, /\.tb-side-count/);
assert.match(css, /\.tb-col-drop/);
assert.match(css, /\.tb-dialog/);
assert.match(css, /\.tb-body\.tb-stack \{ overflow-y: auto;/, 'stacked sections share one vertical scroll');
assert.match(css, /\.tb-stack \.tb-board \{ flex: none; overflow: visible;/, 'board flows naturally inside the page scroll');
assert.match(css, /\.tb-stack \.tb-gantt \{ flex: none; overflow: visible;/, 'Gantt flows below the board');
assert.match(css, /\.tb-stack \.tb-gantt-scroll \{ flex: none; max-height: min\(56vh, 480px\); \}/, 'Gantt timeline stays bounded in height');
assert.equal(css.includes('tb-viewseg'), false, 'no leftover view toggle CSS');
assert.match(css, /\.tb-gantt\b/);
assert.match(css, /\.tb-gantt-todayline/);
assert.match(css, /\.tb-dates/);
assert.match(css, /\.tb-board \{ flex: 1 1 auto; display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); gap: 10px;/, 'swimlanes are narrowed');
assert.match(css, /@container tbpage/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
assert.equal(/box-shadow:\s*[^;]*var\(--dsw-alias-label/.test(css), false, 'no shadow hack for focus states');

console.log('PASS client module, dictionaries, board helpers, AI preview normalization, slot registration, theme CSS and accessibility contracts');
