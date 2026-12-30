/**
 * Behaviour tests for @local/task-progress client.js.
 *
 * Each scenario loads a fresh module copy and mounts the registered slot
 * component with controlled Session projection values. The component must
 * render only from those projections; no timer, fetch, or local cache exists.
 */
import assert from 'node:assert/strict';
import { copyFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client.js');

/* ---------- document / window stubs ---------- */
const styleTags = [];
globalThis.document = {
  head: {
    appendChild(node) {
      node.parentNode = globalThis.document.head;
      styleTags.push(node);
    },
  },
  createElement(tagName) {
    return {
      tagName,
      dataset: {},
      textContent: '',
      parentNode: null,
      remove() {
        if (this.parentNode) {
          const i = styleTags.indexOf(this);
          if (i >= 0) styleTags.splice(i, 1);
        }
      },
    };
  },
  querySelector() { return null; },
  addEventListener() {},
  removeEventListener() {},
};
globalThis.window = {
  __ModuleLoader__: {
    load(definition) { globalThis.__loadedModule = definition; },
  },
};
const storage = new Map();
globalThis.localStorage = {
  getItem(key) { return storage.has(key) ? storage.get(key) : null; },
  setItem(key, value) { storage.set(key, String(value)); },
  removeItem(key) { storage.delete(key); },
  clear() { storage.clear(); },
};

/* ---------- minimal React stub for this dependency-free display component ---------- */
function makeReact() {
  const componentStates = new Map();
  let currentComponent = null;
  let topComponent = null;
  let topProps = {};
  let rendering = false;
  let dirty = false;

  function componentState(component) {
    let state = componentStates.get(component);
    if (!state) {
      state = { values: [], cursor: 0, effectCursor: 0, effects: [] };
      componentStates.set(component, state);
    }
    return state;
  }

  function renderPass() {
    const state = componentState(topComponent);
    state.cursor = 0;
    state.effectCursor = 0;
    rendering = true;
    currentComponent = topComponent;
    try {
      const out = topComponent(topProps);
      if (out === null || out === undefined) return [];
      return Array.isArray(out) ? out : [out];
    } finally {
      rendering = false;
      currentComponent = null;
    }
  }

  function renderTop() {
    let tree = renderPass();
    let guard = 0;
    while (dirty && guard++ < 100) {
      dirty = false;
      tree = renderPass();
    }
    return tree;
  }

  const React = {
    createElement(type, props, ...children) {
      props = props || {};
      const kids = children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false);
      if (kids.length > 0) props.children = kids;
      if (typeof type === 'function') {
        const previous = currentComponent;
        currentComponent = type;
        const out = type(props);
        currentComponent = previous;
        return { node: type, props, kids: Array.isArray(out) ? out : [out] };
      }
      return { node: type, props, kids };
    },
    useState(initial) {
      const state = componentState(currentComponent);
      const index = state.cursor++;
      if (!(index in state.values)) {
        state.values[index] = typeof initial === 'function' ? initial() : initial;
      }
      const setter = (next) => {
        const value = typeof next === 'function' ? next(state.values[index]) : next;
        if (Object.is(value, state.values[index])) return;
        state.values[index] = value;
        if (rendering) dirty = true;
        else renderTop();
      };
      return [state.values[index], setter];
    },
    useEffect(fn) {
      const state = componentState(currentComponent);
      const index = state.effectCursor++;
      if (!state.effects[index]) {
        state.effects[index] = true;
        fn();
      }
    },
  };

  return {
    React,
    mount(Component, props) {
      topComponent = Component;
      topProps = props || {};
      return renderTop();
    },
    renderTop,
  };
}

/* ---------- tree helpers ---------- */
function walk(root, visit) {
  if (root === null || root === undefined || root === false) return;
  if (Array.isArray(root)) {
    for (const child of root) walk(child, visit);
    return;
  }
  if (typeof root !== 'object' || root.node === undefined) return;
  visit(root);
  walk(root.kids, visit);
}

function findBy(root, predicate) {
  const found = [];
  walk(root, (node) => { if (predicate(node)) found.push(node); });
  return found;
}

function textOf(root) {
  if (root === null || root === undefined || root === false) return '';
  if (Array.isArray(root)) return root.map(textOf).join('');
  if (typeof root === 'string' || typeof root === 'number') return String(root);
  if (typeof root !== 'object') return '';
  return textOf(root.kids);
}

function classNameOf(node) {
  return String((node.props && node.props.className) || '');
}

function click(node) {
  assert.equal(typeof node.props.onClick, 'function', 'node has an onClick handler');
  node.props.onClick({ preventDefault() {}, stopPropagation() {} });
}

function hasClass(node, name) {
  return classNameOf(node).split(/\s+/).includes(name);
}

function localeFor(localeId) {
  const dictionaries = new Map();
  const listeners = new Set();

  function lookup(namespace, key, params) {
    const entry = dictionaries.get(namespace) || {};
    const language = localeId.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    let template = entry[language]?.[key] ?? entry.en?.[key] ?? key;
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        template = template.split(`{${name}}`).join(String(value));
      }
    }
    return template;
  }

  return {
    api: {
      register(namespace, dicts) {
        dictionaries.set(namespace, dicts);
        return () => { dictionaries.delete(namespace); };
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => { listeners.delete(fn); };
      },
      getLocale() { return { active: localeId }; },
      getSnapshot() { return { active: localeId }; },
      bind(namespace) {
        return (key, params) => lookup(namespace, key, params);
      },
    },
    dictionaries,
  };
}

/* ---------- fresh instance per scenario ---------- */
let instanceSeq = 0;
async function freshInstance(options = {}) {
  const localeId = options.locale || 'zh';
  const locale = localeFor(localeId);
  if (!options.keepStorage) storage.clear();
  instanceSeq++;
  const tmp = path.join(os.tmpdir(), `task-progress-instance-${process.pid}-${instanceSeq}.mjs`);
  copyFileSync(CLIENT, tmp);
  try {
    await import(pathToFileURL(tmp).href);
  } finally {
    unlinkSync(tmp);
  }

  const definition = globalThis.__loadedModule;
  assert.equal(definition.id, '@local/task-progress', 'module id must equal package name');
  const react = makeReact();
  const api = definition.factory((name) => {
    assert.equal(name, 'react', 'factory only requires react');
    return react.React;
  });
  assert.deepEqual(api.inject, ['slots', 'locale', 'sessions', 'remote', 'remote:session'], 'inject declares slots, locale and projection refresh services');

  const rows = [];
  const cleanups = [];
  const remoteCalls = [];
  const appliedProjections = [];
  const ctx = {
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
      return cleanup;
    },
    locale: locale.api,
    slots: {
      inject(key, callback) { return callback(); },
      register(opts, Component) {
        rows.push({ opts, Component });
        return () => {};
      },
    },
  };
  if (options.remoteArchive !== undefined) {
    ctx.remote = {
      session: {
        projections(request) {
          remoteCalls.push(request);
          return Promise.resolve({
            ok: true,
            value: {
              kind: 'sequenced',
              asOfSeq: 42,
              values: { taskProgressArchive: options.remoteArchive },
            },
          });
        },
      },
    };
    ctx.sessions = {
      binding(sessionId) {
        return {
          session: {
            projections: {
              apply(key, value, seq) {
                appliedProjections.push({ sessionId, key, value, seq });
              },
            },
          },
        };
      },
    };
  }

  api.apply(ctx);
  assert.equal(rows.length, 1, 'one plugin row registered');
  assert.equal(rows[0].opts.name, 'conversation.session.panel.section', 'registers in the Session panel section slot');
  assert.equal(rows[0].opts.id, 'task-progress', 'stable section id');
  assert.equal(rows[0].opts.order, 15, 'placed after Pomodoro and before transcript change requests');
  assert.equal(typeof rows[0].opts.label, 'function', 'label is a locale-following thunk');

  const projections = options.loading ? {} : {
    todos: options.todos === undefined ? null : options.todos,
    goal: options.goal === undefined ? null : options.goal,
  };
  if (!options.loading && options.archiveMissing !== true) {
    projections.taskProgressArchive = options.archive === undefined ? null : options.archive;
  }
  const projectionKeys = [];
  const props = {
    presentation: 'docked',
    sessionId: 'session-test',
    dismissOverlay() {},
    useProjection(key) {
      projectionKeys.push(key);
      return projections[key];
    },
  };

  let tree;
  try {
    tree = react.mount(rows[0].Component, props);
  } catch (error) {
    throw error;
  }
  return { api, react, tree, rows, locale, projectionKeys, cleanups, remoteCalls, appliedProjections };
}

/* ---------- fixtures ---------- */
function todo(content, status) {
  return { content, status };
}

function goalProjection(goal, roundsStarted = 0) {
  return {
    goal: {
      id: 'goal-1',
      revision: 1,
      maxGoalRounds: 5,
      ...goal,
    },
    roundsStarted,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  };
}

/* ---------- S0: contract, dictionaries and empty state ---------- */
{
  const inst = await freshInstance();
  assert.equal(inst.rows[0].opts.label(), '任务进度', 'Chinese section label');
  assert.equal(inst.rows[0].Component.length, 1, 'one parameter list (props)');
  const zh = inst.locale.dictionaries.get('task-progress')?.zh;
  const en = inst.locale.dictionaries.get('task-progress')?.en;
  assert.ok(zh && en, 'both zh and en dictionaries registered');
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'zh and en dictionaries share the same keys');
  assert.deepEqual(inst.projectionKeys, ['goal', 'todos', 'taskProgressArchive'], 'reads goal, todos and the archive fallback');
  const emptyCard = findBy(inst.tree, (node) => node.node === 'div' && hasClass(node, 'tp-card-empty'));
  assert.equal(emptyCard.length, 1, 'renders an explicit empty card when the session has no data');
  assert.ok(textOf(emptyCard[0]).includes('此会话暂无任务目标或任务清单'), 'empty card explains the state');
  assert.equal(findBy(inst.tree, (node) => node.node === 'button' && hasClass(node, 'tp-toggle')).length, 0, 'empty card has no collapse toggle');
  assert.equal(findBy(inst.tree, (node) => node.props.role === 'progressbar').length, 0, 'empty card has no progressbar');
  assert.ok(styleTags.length > 0, 'injects the plugin stylesheet');

  const loading = await freshInstance({ loading: true });
  assert.deepEqual(loading.projectionKeys, ['goal', 'todos', 'taskProgressArchive'], 'loads all three projections before deciding');
  assert.equal(loading.tree.length, 0, 'renders nothing while every projection is still loading');
  console.log('PASS S0 contract, dictionaries and empty state');
}

/* ---------- S1: goal and checklist together ---------- */
{
  const inst = await freshInstance({
    locale: 'zh',
    goal: goalProjection({ objective: '交付任务进度插件', phase: 'active', maxGoalRounds: 5 }, 2),
    todos: [
      todo('设计界面', 'completed'),
      todo('实现面板', 'in_progress'),
      todo('回归测试', 'pending'),
    ],
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('当前目标'), 'goal heading visible');
  assert.ok(text.includes('交付任务进度插件'), 'goal objective visible');
  assert.ok(text.includes('已执行 2 / 5 轮'), 'goal round count visible');
  assert.ok(text.includes('任务清单'), 'task heading visible');
  assert.ok(text.includes('1 / 3 已完成'), 'completed / total visible');
  assert.ok(text.includes('33%'), 'rounded completion percentage visible');

  const progress = findBy(inst.tree, (node) => node.props.role === 'progressbar');
  assert.equal(progress.length, 1, 'one completion progressbar');
  assert.equal(progress[0].props['aria-valuemin'], 0);
  assert.equal(progress[0].props['aria-valuemax'], 100);
  assert.equal(progress[0].props['aria-valuenow'], 33, 'progressbar reports completed percentage');
  assert.match(progress[0].props['aria-label'], /1 \/ 3/, 'progressbar label names completion count');

  const goal = findBy(inst.tree, (node) => node.props['data-goal'] !== undefined);
  assert.equal(goal.length, 1, 'one goal card');
  assert.equal(goal[0].props['data-phase'], 'active', 'goal phase exposed for semantic styling');
  assert.ok(classNameOf(goal[0]).includes('tp-goal'), 'goal card has plugin-prefixed class');

  const rows = findBy(inst.tree, (node) => node.node === 'li' && node.props['data-status']);
  assert.equal(rows.length, 3, 'one list row per todo');
  assert.deepEqual(rows.map((row) => row.props['data-status']), ['completed', 'in_progress', 'pending']);
  assert.ok(textOf(rows[0]).includes('设计界面') && textOf(rows[0]).includes('已完成'));
  assert.ok(textOf(rows[1]).includes('实现面板') && textOf(rows[1]).includes('进行中'));
  assert.ok(textOf(rows[2]).includes('回归测试') && textOf(rows[2]).includes('待开始'));
  console.log('PASS S1 goal + checklist render and completion math');
}

/* ---------- S2: goal only, completed goal ---------- */
{
  const inst = await freshInstance({
    goal: goalProjection({ objective: '完成发布', phase: 'complete', maxGoalRounds: 3 }, 3),
    todos: [],
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('完成发布'), 'goal objective visible');
  assert.ok(text.includes('已完成'), 'complete phase label visible');
  assert.ok(text.includes('已执行 3 / 3 轮'), 'round count visible');
  assert.ok(text.includes('暂无任务清单'), 'empty checklist hint rendered');
  assert.equal(findBy(inst.tree, (node) => node.props.role === 'progressbar').length, 0, 'no progressbar without tasks');
  console.log('PASS S2 goal-only and completed phase');
}

/* ---------- S3: checklist only ---------- */
{
  const inst = await freshInstance({
    todos: [
      todo('第一项', 'completed'),
      todo('第二项', 'completed'),
    ],
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('2 / 2 已完成'));
  assert.ok(text.includes('100%'), 'full completion shows 100%');
  assert.equal(findBy(inst.tree, (node) => node.props['data-goal'] !== undefined).length, 0, 'goal card absent');
  const progress = findBy(inst.tree, (node) => node.props.role === 'progressbar');
  assert.equal(progress[0].props['aria-valuenow'], 100);
  console.log('PASS S3 checklist-only and 100% completion');
}

/* ---------- S4: blocked goal reason ---------- */
{
  const inst = await freshInstance({
    goal: goalProjection({
      objective: '等待外部接口',
      phase: 'blocked',
      blockedReason: { code: 'external-dependency', message: '上游接口尚未就绪' },
    }),
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('已阻塞'), 'blocked phase label visible');
  assert.ok(text.includes('阻塞原因'), 'blocked reason heading visible');
  assert.ok(text.includes('上游接口尚未就绪'), 'blocked explanation visible');
  const goal = findBy(inst.tree, (node) => node.props['data-goal'] !== undefined);
  assert.equal(goal[0].props['data-phase'], 'blocked');
  console.log('PASS S4 blocked goal explanation');
}

/* ---------- S5: English locale and paused phase ---------- */
{
  const inst = await freshInstance({
    locale: 'en',
    goal: goalProjection({ objective: 'Ship the progress panel', phase: 'paused' }, 1),
    todos: [
      todo('Build the panel', 'completed'),
      todo('Run the checks', 'in_progress'),
      todo('Write the guide', 'pending'),
    ],
  });
  assert.equal(inst.rows[0].opts.label(), 'Task progress', 'English section label');
  const text = textOf(inst.tree);
  assert.ok(text.includes('Current goal'));
  assert.ok(text.includes('Ship the progress panel'));
  assert.ok(text.includes('Paused'));
  assert.ok(text.includes('1 of 5 rounds'));
  assert.ok(text.includes('Task list'));
  assert.ok(text.includes('1 of 3 done'));
  assert.ok(text.includes('Completed'));
  assert.ok(text.includes('In progress'));
  assert.ok(text.includes('Pending'));
  console.log('PASS S5 English locale and paused goal');
}

/* ---------- S6: malformed projection rows are ignored safely ---------- */
{
  const inst = await freshInstance({
    todos: [
      todo('保留这一项', 'pending'),
      { content: '未知状态', status: 'cancelled' },
      { content: '', status: 'completed' },
      null,
      { status: 'completed' },
    ],
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('保留这一项'));
  assert.ok(text.includes('0 / 1 已完成'));
  assert.ok(!text.includes('未知状态'), 'invalid status row ignored');
  const rows = findBy(inst.tree, (node) => node.node === 'li' && node.props['data-status']);
  assert.equal(rows.length, 1, 'only the valid row renders');
  console.log('PASS S6 malformed todo rows ignored');
}

/* ---------- S7: non-array todos projection falls back to the empty state ---------- */
{
  const inst = await freshInstance({ todos: { broken: true } });
  const emptyCard = findBy(inst.tree, (node) => node.node === 'div' && hasClass(node, 'tp-card-empty'));
  assert.equal(emptyCard.length, 1, 'malformed non-array projection renders the empty state');
  assert.ok(textOf(emptyCard[0]).includes('此会话暂无任务目标或任务清单'));
  console.log('PASS S7 malformed todos projection');
}

/* ---------- S8: blocked goal does not get a success-green checklist bar ---------- */
{
  const inst = await freshInstance({
    goal: goalProjection({
      objective: '等待上游确认',
      phase: 'blocked',
      blockedReason: { code: 'external-dependency', message: '需要外部确认' },
    }, 1),
    todos: [
      todo('完成准备', 'completed'),
      todo('提交材料', 'completed'),
    ],
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('2 / 2 已完成'), 'checklist still reports its own completion');
  assert.ok(text.includes('100%'), 'checklist percentage remains 100%');
  const fill = findBy(inst.tree, (node) => classNameOf(node).split(/\s+/).includes('tp-bar-fill'));
  assert.equal(fill.length, 1, 'one progress bar fill');
  assert.ok(!classNameOf(fill[0]).split(/\s+/).includes('tp-bar-fill-done'),
    'blocked goal must not turn the fully completed checklist bar success-green');
  console.log('PASS S8 blocked goal keeps checklist bar out of success styling');
}

/* ---------- S9: completed goal with a complete checklist uses success styling ---------- */
{
  const inst = await freshInstance({
    goal: goalProjection({ objective: '交付完成', phase: 'complete' }, 2),
    todos: [todo('实现', 'completed'), todo('验证', 'completed')],
  });
  const fill = findBy(inst.tree, (node) => classNameOf(node).split(/\s+/).includes('tp-bar-fill'));
  assert.equal(fill.length, 1);
  assert.ok(classNameOf(fill[0]).split(/\s+/).includes('tp-bar-fill-done'),
    'completed goal and fully completed checklist share success styling');
  console.log('PASS S9 completed goal gets success checklist bar');
}

/* ---------- S10: checklist-only full completion still uses success styling ---------- */
{
  const inst = await freshInstance({
    todos: [todo('只有任务', 'completed')],
  });
  const fill = findBy(inst.tree, (node) => classNameOf(node).split(/\s+/).includes('tp-bar-fill'));
  assert.equal(fill.length, 1);
  assert.ok(classNameOf(fill[0]).split(/\s+/).includes('tp-bar-fill-done'),
    'no goal means the completed checklist owns the success signal');
  console.log('PASS S10 checklist-only completion uses success bar');
}

/* ---------- S11: collapse keeps a compact goal and completion summary ---------- */
{
  const inst = await freshInstance({
    goal: goalProjection({ objective: '交付可折叠的任务进度卡片', phase: 'active' }, 2),
    todos: [
      todo('完成基础功能', 'completed'),
      todo('补充折叠交互', 'in_progress'),
      todo('验证实时更新', 'pending'),
    ],
  });
  const toggle = findBy(inst.tree, (node) => node.node === 'button' && hasClass(node, 'tp-toggle'));
  assert.equal(toggle.length, 1, 'expanded card exposes one collapse toggle');
  assert.equal(toggle[0].props['aria-expanded'], true);
  assert.equal(toggle[0].props['aria-label'], '折叠任务进度卡片');
  const expandedRoot = findBy(inst.tree, (node) => node.node === 'div' && hasClass(node, 'tp-card'))[0];
  assert.equal(expandedRoot.kids[0], toggle[0], 'expanded toggle is the first child of the stable card root');
  click(toggle[0]);

  const collapsedTree = inst.react.renderTop();
  const collapsedRoots = findBy(collapsedTree, (node) => node.node === 'div' && hasClass(node, 'tp-card') && hasClass(node, 'tp-card-collapsed'));
  assert.equal(collapsedRoots.length, 1, 'collapsed state keeps the stable card root');
  const collapsedRoot = collapsedRoots[0];
  const collapsedToggle = findBy(collapsedRoot, (node) => node.node === 'button' && hasClass(node, 'tp-toggle'));
  assert.equal(collapsedToggle.length, 1, 'collapsed card keeps one toggle button');
  assert.equal(collapsedToggle[0].props['aria-expanded'], false);
  assert.equal(collapsedToggle[0].props['aria-label'], '展开任务进度卡片', 'expand action is announced');
  assert.equal(collapsedRoot.kids[0], collapsedToggle[0], 'toggle keeps the first-child position so keyboard focus stays on it');
  assert.ok(textOf(collapsedRoot).includes('目标'), 'collapsed summary labels the phase as the goal state');
  assert.ok(textOf(collapsedRoot).includes('进行中'), 'collapsed summary keeps the goal phase');
  assert.ok(textOf(collapsedRoot).includes('交付可折叠的任务进度卡片'), 'collapsed summary keeps the goal objective');
  assert.ok(textOf(collapsedRoot).includes('1/3 · 33%'), 'collapsed summary shows compact completion count and percent');
  assert.equal(findBy(collapsedTree, (node) => node.node === 'li' && node.props['data-status']).length, 0, 'task rows are hidden while collapsed');
  assert.equal(findBy(collapsedTree, (node) => node.props.role === 'progressbar').length, 0, 'full progressbar is hidden while collapsed');
  const mini = findBy(collapsedTree, (node) => hasClass(node, 'tp-mini-bar-fill'));
  assert.equal(mini.length, 1, 'collapsed summary keeps a mini progress bar');
  assert.equal(mini[0].props.style.width, '33%');
  assert.ok(!hasClass(mini[0], 'tp-bar-fill-done'), 'active goal keeps the mini bar out of success color');
  assert.equal(storage.get('@local/task-progress:collapsed'), '1', 'collapsed preference is persisted');

  click(collapsedToggle[0]);
  const expandedTree = inst.react.renderTop();
  const restoredRoot = findBy(expandedTree, (node) => node.node === 'div' && hasClass(node, 'tp-card'))[0];
  const restoredToggle = findBy(restoredRoot, (node) => node.node === 'button' && hasClass(node, 'tp-toggle'))[0];
  assert.equal(restoredRoot.kids[0], restoredToggle, 'expanded toggle returns to the same first-child position');
  assert.equal(findBy(expandedTree, (node) => node.node === 'li' && node.props['data-status']).length, 3, 'expanding restores all task rows');
  assert.equal(findBy(expandedTree, (node) => node.props.role === 'progressbar').length, 1, 'expanding restores the full progressbar');
  assert.equal(storage.get('@local/task-progress:collapsed'), '0', 'expanded preference is persisted');
  console.log('PASS S11 collapse keeps compact goal and completion summary');
}

/* ---------- S12: saved collapsed preference survives a remount ---------- */
{
  const first = await freshInstance({
    todos: [todo('持久化折叠状态', 'pending')],
  });
  click(findBy(first.tree, (node) => node.node === 'button' && hasClass(node, 'tp-toggle'))[0]);
  assert.equal(storage.get('@local/task-progress:collapsed'), '1');

  const reopened = await freshInstance({
    todos: [todo('持久化折叠状态', 'pending')],
    keepStorage: true,
  });
  const collapsedRoot = findBy(reopened.tree, (node) => node.node === 'div' && hasClass(node, 'tp-card') && hasClass(node, 'tp-card-collapsed'));
  assert.equal(collapsedRoot.length, 1, 'remount starts collapsed from the saved preference');
  assert.ok(textOf(collapsedRoot[0]).includes('任务清单'), 'task-only collapsed summary keeps its label');
  assert.ok(textOf(collapsedRoot[0]).includes('0/1 · 0%'), 'task-only collapsed summary shows count and percent');
  const savedToggle = findBy(collapsedRoot[0], (node) => node.node === 'button' && hasClass(node, 'tp-toggle'));
  assert.equal(savedToggle[0].props['aria-expanded'], false);
  assert.equal(findBy(reopened.tree, (node) => node.node === 'li' && node.props['data-status']).length, 0, 'saved collapsed state hides the rows');
  console.log('PASS S12 saved collapsed preference survives remount');
}

/* ---------- S13: cleared current list falls back to the last recorded list ---------- */
{
  const inst = await freshInstance({
    todos: null,
    archive: [
      todo('完成实现', 'completed'),
      todo('补充测试', 'in_progress'),
      todo('验证界面', 'pending'),
    ],
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('上次任务清单'), 'archived fallback is labelled as the last list');
  assert.ok(text.includes('1 / 3 已完成'), 'archived list keeps the completion count');
  assert.ok(text.includes('33%'), 'archived list keeps the completion percentage');
  assert.ok(text.includes('当前轮次暂无任务清单，显示本会话最近一次记录'), 'archive explains why the last list is shown');
  const rows = findBy(inst.tree, (node) => node.node === 'li' && node.props['data-status']);
  assert.equal(rows.length, 3, 'archived list renders every recorded task');
  assert.deepEqual(rows.map((row) => row.props['data-status']), ['completed', 'in_progress', 'pending']);
  console.log('PASS S13 archived task list fallback');
}

/* ---------- S14: current todo list wins over the archive ---------- */
{
  const inst = await freshInstance({
    todos: [todo('当前任务', 'in_progress')],
    archive: [todo('旧任务', 'completed')],
  });
  const text = textOf(inst.tree);
  assert.ok(text.includes('当前任务'), 'current list is displayed');
  assert.ok(!text.includes('旧任务'), 'archive is ignored while current data exists');
  assert.ok(!text.includes('上次任务清单'), 'normal current list keeps its normal title');
  assert.ok(!text.includes('当前轮次暂无任务清单'), 'normal current list does not show the archive hint');
  console.log('PASS S14 current list takes precedence over archive');
}

/* ---------- S15: an explicitly cleared current list does not revive the archive ---------- */
{
  const inst = await freshInstance({
    todos: [],
    archive: [todo('旧任务', 'completed')],
  });
  const text = textOf(inst.tree);
  assert.ok(!text.includes('旧任务'), 'empty current list does not fall back to archive');
  const emptyCard = findBy(inst.tree, (node) => node.node === 'div' && hasClass(node, 'tp-card-empty'));
  assert.equal(emptyCard.length, 1, 'explicitly cleared list shows the empty state');
  console.log('PASS S15 cleared current list stays empty');
}

/* ---------- S16: collapsed goal summary marks an archived fallback list ---------- */
{
  const inst = await freshInstance({
    goal: goalProjection({ objective: '交付历史任务摘要', phase: 'complete' }, 2),
    todos: null,
    archive: [todo('历史任务', 'completed')],
  });
  const toggle = findBy(inst.tree, (node) => node.node === 'button' && hasClass(node, 'tp-toggle'))[0];
  click(toggle);
  const collapsedTree = inst.react.renderTop();
  const collapsedRoot = findBy(collapsedTree, (node) => node.node === 'div' && hasClass(node, 'tp-card') && hasClass(node, 'tp-card-collapsed'))[0];
  const collapsedText = textOf(collapsedRoot);
  assert.ok(collapsedText.includes('上次 · 1/1 · 100%'), 'collapsed archived summary marks the list as historical');
  assert.ok(collapsedText.includes('交付历史任务摘要'), 'goal objective stays visible in the collapsed summary');
  console.log('PASS S16 collapsed archived summary marker');
}

/* ---------- S17: a history baseline missing the archive key triggers a one-shot projection refresh ---------- */
{
  const inst = await freshInstance({
    todos: null,
    archiveMissing: true,
    remoteArchive: [todo('远端归档任务', 'in_progress')],
  });
  assert.equal(inst.remoteCalls.length, 1, 'one projection request is sent for the missing archive key');
  assert.equal(inst.remoteCalls[0].sessionId, 'session-test');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(inst.appliedProjections.length, 1, 'the returned archive is seeded into the client projection store');
  assert.equal(inst.appliedProjections[0].sessionId, 'session-test');
  assert.equal(inst.appliedProjections[0].key, 'taskProgressArchive');
  assert.equal(inst.appliedProjections[0].seq, 42);
  assert.deepEqual(inst.appliedProjections[0].value, [todo('远端归档任务', 'in_progress')]);
  console.log('PASS S17 missing archive key projection refresh');
}

console.log('\nAll task-progress tests passed.');
