/**
 * Engine test harness for @local/pomodoro-timer client.js.
 *
 * Each scenario loads a FRESH module instance (unique file copy), with cleared
 * storage, a fixed clock, and fresh stubs — scenarios are fully isolated.
 * The engine is driven through the widget's own button handlers; assertions
 * read the persisted store (the engine's observable output).
 */
import assert from 'node:assert/strict';
import { copyFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client.js');
const STORE_KEY = '@local/pomodoro-timer:v1';
const BASE = 1700000000000;

/* ---------- controllable clock ---------- */
let fakeNow = BASE;
Date.now = () => fakeNow;

/* ---------- fake intervals ---------- */
let intervalSeq = 1;
let intervals = new Map();
function fakeSetInterval(fn) { const id = intervalSeq++; intervals.set(id, fn); return id; }
function fakeClearInterval(id) { intervals.delete(id); }
function runIntervals(times) { for (let t = 0; t < times; t++) for (const fn of [...intervals.values()]) fn(); }
function advance(ms, step = 250) {
  const target = fakeNow + ms;
  while (fakeNow < target) { fakeNow = Math.min(target, fakeNow + step); runIntervals(1); }
}

/* ---------- localStorage stub ---------- */
const lsStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
  setItem: (k, v) => { lsStore.set(k, String(v)); },
  removeItem: (k) => { lsStore.delete(k); },
  clear: () => lsStore.clear(),
};
function readStore() { const raw = lsStore.get(STORE_KEY); return raw ? JSON.parse(raw) : null; }

/* ---------- document / window stubs ---------- */
globalThis.document = {
  visibilityState: 'visible',
  head: { appendChild() {} },
  createElement() { return { dataset: {}, textContent: '', remove() {} }; },
  querySelector() { return null; },
  addEventListener() {},
  removeEventListener() {},
};
const windowListeners = {};
globalThis.window = {
  __ModuleLoader__: { load(def) { globalThis.__loadedModule = def; } },
  setInterval: fakeSetInterval,
  clearInterval: fakeClearInterval,
  addEventListener(type, fn) { windowListeners[type] = fn; },
  removeEventListener() {},
};

/* ---------- minimal React stub with working useState/useEffect ---------- */
function makeReact() {
  const compStates = new Map();
  let currentComp = null;
  let topComponent = null;
  let rendering = false;
  let dirty = false;

  function compState(comp) {
    let st = compStates.get(comp);
    if (!st) { st = { values: [], cursor: 0, effectsDone: false }; compStates.set(comp, st); }
    return st;
  }

  function renderPass() {
    rendering = true;
    try {
      currentComp = topComponent;
      const st = compState(topComponent);
      st.cursor = 0;
      const out = topComponent({});
      currentComp = null;
      return out;
    } finally {
      rendering = false;
    }
  }

  function renderTop() {
    let tree = renderPass();
    let guard = 0;
    while (dirty && guard++ < 100) { dirty = false; tree = renderPass(); }
    return tree;
  }

  const React = {
    createElement(type, props, ...children) {
      props = props || {};
      const kids = [];
      for (const c of children.flat(Infinity)) {
        if (c === null || c === undefined || c === false) continue;
        kids.push(c);
      }
      if (kids.length > 0) props.children = kids;
      if (typeof type === 'function') {
        currentComp = type;
        const out = type(props);
        currentComp = null;
        return { node: type, props, kids: Array.isArray(out) ? out : [out] };
      }
      return { node: type, props, kids };
    },
    useState(initial) {
      const st = compState(currentComp);
      const i = st.cursor++;
      if (!(i in st.values)) st.values[i] = typeof initial === 'function' ? initial() : initial;
      const setter = (v) => {
        const next = typeof v === 'function' ? v(st.values[i]) : v;
        if (!Object.is(next, st.values[i])) {
          st.values[i] = next;
          if (rendering) dirty = true; else renderTop();
        }
      };
      return [st.values[i], setter];
    },
    useEffect(fn) {
      const st = compState(currentComp);
      if (!st.effectsDone) { st.effectsDone = true; fn(); }
    },
  };

  return { React, mount(Component) { topComponent = Component; return renderTop(); }, renderTop };
}

/* ---------- tree helpers ---------- */
function walk(root, visit) {
  if (root === null || root === undefined || root === false) return;
  if (Array.isArray(root)) { for (const r of root) walk(r, visit); return; }
  if (typeof root !== 'object' || root.node === undefined) return;
  visit(root);
  walk(root.kids, visit);
}
function findBy(node, pred) {
  const out = [];
  walk(node, (n) => { if (pred(n)) out.push(n); });
  return out;
}
const btnsOf = (tree) => findBy(tree, (n) => n.node === 'button');
const ctrlBtns = (tree) => {
  const rows = findBy(tree, (n) => n.props.className === 'pt-controls');
  assert.equal(rows.length, 1, 'one .pt-controls row');
  return btnsOf(rows[0]);
};
const inputsOf = (tree) => findBy(tree, (n) => n.node === 'input');
const click = (n) => { assert.equal(typeof n.props.onClick, 'function', 'node has onClick'); n.props.onClick({}); };
const change = (n, v) => n.props.onChange({ target: { value: String(v) } });
const hasClass = (n, name) => String(n.props.className || '').split(/\s+/).includes(name);
const spanText = (tree, className) => {
  const spans = findBy(tree, (n) => n.props.className === className);
  return spans.length ? spans.map((s) => (s.kids || []).join('')).join('') : null;
};
const textOf = (root) => {
  if (root === null || root === undefined || root === false) return '';
  if (Array.isArray(root)) return root.map(textOf).join('');
  if (typeof root === 'string' || typeof root === 'number') return String(root);
  if (typeof root !== 'object') return '';
  return textOf(root.kids);
};

/* ---------- fresh instance per scenario ---------- */
let instanceSeq = 0;
async function freshInstance(localeIdArg, keepStorage = false) {
  const locId = localeIdArg || 'zh-CN';
  instanceSeq++;
  fakeNow = BASE;
  intervals.clear();
  if (!keepStorage) lsStore.clear();
  const tmp = path.join(os.tmpdir(), `pomodoro-instance-${process.pid}-${instanceSeq}.mjs`);
  copyFileSync(CLIENT, tmp);
  try {
    await import(pathToFileURL(tmp).href);
  } finally {
    unlinkSync(tmp);
  }
  const def = globalThis.__loadedModule;
  assert.equal(def.id, '@local/pomodoro-timer', 'module id equals package name');
  const react = makeReact();
  const api = def.factory((name) => { assert.equal(name, 'react', 'factory only requires react'); return react.React; });
  assert.deepEqual(api.inject, ['slots', 'locale'], 'inject declares slots + locale');
  const rows = [];
  const dicts = [];
  const ctx = {
    effect(fn) { return fn(); },
    locale: {
      register(ns, d) { dicts.push({ ns, d }); return () => {}; },
      subscribe() { return () => {}; },
      getLocale() { return { id: locId }; },
    },
    slots: {
      inject(key, cb) { return cb(); },
      register(opts, Component) { rows.push({ opts, Component }); return () => {}; },
    },
  };
  api.apply(ctx);
  assert.equal(rows.length, 1, 'one plugin row registered');
  assert.equal(rows[0].opts.name, 'conversation.session.panel.section', 'registers in the Session panel section slot');
  assert.equal(rows[0].opts.id, 'pomodoro-timer');
  assert.equal(rows[0].opts.order, 5);
  assert.equal(typeof rows[0].opts.label, 'function', 'label is a locale-following thunk');
  assert.equal(rows[0].opts.label(), '番茄时钟', 'card label renders zh title');
  assert.equal(dicts.length, 1, 'dictionaries registered once');
  assert.equal(dicts[0].ns, 'pomodoro');
  assert.ok(dicts[0].d.zh['phase.focus'] && dicts[0].d.en['phase.focus']);
  const tree = react.mount(rows[0].Component);
  return { api, react, tree };
}

/* ---------- S0: structure & initial render ---------- */
{
  const inst = await freshInstance();
  const b = ctrlBtns(inst.tree);
  assert.equal(b.length, 4, 'four control buttons');
  assert.equal(b[0].props['aria-label'], '开始', 'zh labels via locale');
  assert.ok(spanText(inst.tree, 'pt-dial-phase') === '专注', 'phase label inside dial');
  assert.equal(spanText(inst.tree, 'pt-time'), '30:00', 'big numeric countdown inside dial (default preset 30)');
  assert.equal(spanText(inst.tree, 'pt-dial-sub'), '0 / 4', 'cycle count inside dial');
  assert.equal(spanText(inst.tree, 'pt-today'), '今日 ×0');
  const dial = findBy(inst.tree, (n) => n.props.className === 'pt-dial');
  assert.equal(dial.length, 1, 'one numeric dial svg');
  assert.equal(dial[0].props.role, 'timer');
  assert.equal(findBy(dial[0], (n) => n.node === 'line').length, 60, '60 bezel ticks');
  assert.equal(findBy(dial[0], (n) => n.node === 'circle').length, 2, 'track + progress ring circles');
  const dots = findBy(inst.tree, (n) => n.props.className === 'pt-dots');
  assert.equal(dots.length, 1);
  assert.equal(dots[0].kids.length, 4, 'four cycle dots');
  const presets = findBy(inst.tree, (n) => n.props.className && String(n.props.className).indexOf('pt-preset') === 0 && n.node === 'button');
  assert.equal(presets.length, 4, 'four preset buttons');
  assert.deepEqual(presets.map((p) => p.kids.join('')), ['60 min', '40 min', '30 min', '15 min'], 'preset labels in 60/40/30/15 order with English min unit');
  assert.deepEqual(presets.map((p) => p.props['aria-pressed']), [false, false, true, false], 'default 30 min highlights the 30 preset');
  console.log('PASS S0 card structure, dial & initial render');
}

/* ---------- S1: start / pause / resume ---------- */
{
  const inst = await freshInstance();
  const T0 = fakeNow;
  click(ctrlBtns(inst.tree)[0]);
  assert.equal(intervals.size, 1, 'ticker started');
  let st = readStore();
  assert.equal(st.state.running, true);
  assert.equal(st.state.endsAt, T0 + 30 * 60000, 'endsAt = now + focusMin');
  advance(10 * 60000);
  assert.equal(readStore().state.running, true);
  click(ctrlBtns(inst.react.renderTop())[0]); // pause
  assert.equal(intervals.size, 0, 'ticker stopped while paused');
  st = readStore();
  assert.equal(st.state.running, false);
  assert.ok(Math.abs(st.state.remainingMs - 20 * 60000) <= 250, 'remaining ~20min after 10min of 30min elapsed');
  fakeNow += 60000; // a minute passes while paused; must not consume the phase
  click(ctrlBtns(inst.react.renderTop())[0]); // resume
  assert.equal(intervals.size, 1, 'ticker restarted');
  st = readStore();
  assert.equal(st.state.endsAt, fakeNow + st.state.remainingMs, 'resume re-anchors endsAt');
  console.log('PASS S1 start/pause/resume');
}

/* ---------- S2: natural completion counts and auto-advances ---------- */
{
  const inst = await freshInstance();
  const T0 = fakeNow;
  click(ctrlBtns(inst.tree)[0]);
  advance(30 * 60000 + 500);
  const st = readStore();
  assert.equal(st.state.phase, 'short', 'focus completion advances to short break');
  assert.equal(st.state.todayCount, 1, 'completed focus counted');
  assert.equal(st.state.focusInCycle, 1);
  assert.equal(st.state.running, true, 'autoAdvance starts next phase');
  assert.equal(st.state.endsAt, T0 + 35 * 60000, 'break endsAt anchored at completion time');
  assert.equal(ctrlBtns(inst.react.renderTop())[0].props['aria-label'], '暂停', 'button flips to pause');
  console.log('PASS S2 completion counts');
}

/* ---------- S3: skip does not count ---------- */
{
  const inst = await freshInstance();
  const b = ctrlBtns(inst.tree);
  click(b[1]); // skip focus
  let st = readStore();
  assert.equal(st.state.phase, 'short');
  assert.equal(st.state.todayCount, 0, 'skipped focus not counted');
  assert.equal(st.state.focusInCycle, 0, 'skipped focus does not advance cycle');
  click(b[1]); // skip break
  st = readStore();
  assert.equal(st.state.phase, 'focus');
  assert.equal(st.state.todayCount, 0);
  console.log('PASS S3 skip semantics');
}

/* ---------- S4: settings clamping & toggles ---------- */
{
  const inst = await freshInstance();
  click(ctrlBtns(inst.tree)[3]); // open settings
  let tree = inst.react.renderTop();
  const fields = inputsOf(tree);
  assert.equal(fields.length, 3, 'three numeric fields (short, long, longEvery) — no focus field in settings');
  assert.ok(!fields.some((f) => f.props['aria-label'] === '专注'), 'focus duration input removed from settings');
  change(fields[0], '0');
  assert.equal(readStore().settings.shortMin, 1, 'shortMin clamps to >= 1');
  change(fields[1], '10');
  assert.equal(readStore().settings.longMin, 10);
  assert.equal(readStore().settings.focusMin, 30, 'focusMin untouched by settings fields');
  change(fields[2], '999');
  assert.equal(readStore().settings.longEvery, 99, 'longEvery clamps to 99');
  change(fields[2], '2');
  assert.equal(readStore().settings.longEvery, 2);
  const switches = findBy(tree, (n) => n.node === 'button' && n.props.role === 'switch');
  assert.equal(switches.length, 3, 'three switches');
  assert.equal(switches[0].props['aria-checked'], true);
  click(switches[0]);
  assert.equal(readStore().settings.autoAdvance, false);
  click(switches[0]);
  assert.equal(readStore().settings.autoAdvance, true);
  click(switches[2]); // notify toggle without Notification support
  assert.equal(readStore().settings.notify, false, 'notify stays off without Notification');
  console.log('PASS S4 settings');
}

/* ---------- S5: cycle produces a long break after longEvery focuses ---------- */
{
  const inst = await freshInstance();
  click(ctrlBtns(inst.tree)[3]); // open settings
  let fields = inputsOf(inst.react.renderTop());
  const preset15 = findBy(inst.react.renderTop(), (n) => n.node === 'button' && String(n.props.className).indexOf('pt-preset') === 0)[3]; // 4th preset = 15 min
  click(preset15);
  fields = inputsOf(inst.react.renderTop());
  change(fields[0], '1'); // short 1 min
  change(fields[1], '1'); // long 1 min
  change(fields[2], '2'); // long break every 2
  click(ctrlBtns(inst.react.renderTop())[0]); // start focus #1 (15min)
  let st = readStore();
  assert.equal(st.state.running, true);
  assert.equal(st.state.endsAt, fakeNow + 15 * 60000);
  advance(15 * 60000 + 300); // finish focus #1
  st = readStore();
  assert.equal(st.state.phase, 'short');
  assert.equal(st.state.todayCount, 1);
  assert.equal(st.state.focusInCycle, 1);
  advance(st.state.endsAt - fakeNow + 300); // finish short break
  st = readStore();
  assert.equal(st.state.phase, 'focus');
  assert.equal(st.state.todayCount, 1, 'breaks do not count');
  advance(st.state.endsAt - fakeNow + 300); // finish focus #2 -> long break
  st = readStore();
  assert.equal(st.state.phase, 'long', 'longEvery completed focuses produce a long break');
  assert.equal(st.state.todayCount, 2);
  assert.equal(st.state.focusInCycle, 2);
  advance(st.state.endsAt - fakeNow + 300); // finish long break -> focus, cycle resets
  st = readStore();
  assert.equal(st.state.phase, 'focus');
  assert.equal(st.state.focusInCycle, 0, 'long break completion resets the cycle');
  assert.equal(st.state.todayCount, 2);
  console.log('PASS S5 cycle');
}

/* ---------- S6: cross-tab CAS prevents double counting ---------- */
{
  const inst = await freshInstance();
  click(ctrlBtns(inst.tree)[0]); // start focus
  const st0 = readStore();
  const myEndsAt = st0.state.endsAt;
  // Another tab already completed this deadline and wrote its post-completion state.
  const tampered = JSON.parse(JSON.stringify(st0));
  tampered.state.todayCount = 1;
  tampered.state.focusInCycle = 1;
  tampered.state.phase = 'short';
  tampered.state.endsAt = myEndsAt + 5 * 60000;
  tampered.state.running = true;
  lsStore.set(STORE_KEY, JSON.stringify(tampered));
  fakeNow = myEndsAt; // our deadline arrives
  runIntervals(2);
  const st = readStore();
  assert.equal(st.state.todayCount, 1, 'CAS adopts the other tab, no double count');
  assert.equal(st.state.phase, 'short');
  console.log('PASS S6 CAS');
}

/* ---------- S7: storage event adopts another tab's settings ---------- */
{
  const inst = await freshInstance();
  click(ctrlBtns(inst.tree)[0]); // start -> persist
  assert.equal(typeof windowListeners.storage, 'function', 'storage listener registered');
  const st0 = readStore();
  st0.settings.focusMin = 42;
  lsStore.set(STORE_KEY, JSON.stringify(st0));
  windowListeners.storage({ key: STORE_KEY });
  click(ctrlBtns(inst.react.renderTop())[0]); // pause -> persist adopted settings
  assert.equal(readStore().settings.focusMin, 40, 'non-preset focusMin from storage snaps to nearest preset (42 -> 40)');
  windowListeners.storage({ key: 'other-key' }); // ignored without throwing
  console.log('PASS S7 storage adoption');
}

/* ---------- S8: reset parks the current phase ---------- */
{
  const inst = await freshInstance();
  click(ctrlBtns(inst.tree)[0]); // start 30min focus
  advance(5 * 60000);
  click(ctrlBtns(inst.react.renderTop())[2]); // reset
  const st = readStore();
  assert.equal(st.state.running, false);
  assert.equal(st.state.phase, 'focus');
  assert.equal(st.state.remainingMs, 30 * 60000);
  console.log('PASS S8 reset');
}

/* ---------- S9: expired-while-away completion via storage adoption ---------- */
{
  const inst = await freshInstance();
  // A store written by "another tab": focus deadline already passed.
  const seeded = {
    v: 1,
    settings: { focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4, autoAdvance: true, sound: true, notify: false },
    state: { phase: 'focus', running: true, endsAt: BASE - 1000, remainingMs: 0, focusInCycle: 0, dateKey: '2023-11-15', todayCount: 0 },
  };
  lsStore.set(STORE_KEY, JSON.stringify(seeded));
  windowListeners.storage({ key: STORE_KEY });
  const st = readStore();
  assert.equal(st.state.todayCount, 1, 'expired focus counted once on adoption');
  assert.equal(st.state.phase, 'short', 'advanced to break');
  // todayKey() uses the real Date constructor (only Date.now is faked), so the
  // stale seeded dateKey must roll over to the real local today.
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const realToday = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  assert.equal(st.state.dateKey, realToday, 'stale dateKey rolled over to today');
  console.log('PASS S9 expired-while-away');
}

/* ---------- S10: focus duration presets (60 / 40 / 30 / 15) ---------- */
{
  const inst = await freshInstance();
  const presetBtns = () => findBy(inst.react.renderTop(), (n) => n.node === 'button' && String(n.props.className).indexOf('pt-preset') === 0);
  let pb = presetBtns();
  assert.deepEqual(pb.map((p) => p.props['aria-pressed']), [false, false, true, false], 'default 30 preset active initially');

  // 1. Click preset while paused -> full focus duration parked, ready to start.
  click(pb[0]); // 60 min
  let st = readStore();
  assert.equal(st.settings.focusMin, 60, 'focusMin set to 60');
  assert.equal(st.state.phase, 'focus');
  assert.equal(st.state.running, false, 'stays paused when not running');
  assert.equal(st.state.remainingMs, 60 * 60000, 'full 60min remaining');
  assert.equal(spanText(inst.react.renderTop(), 'pt-time'), '60:00');
  assert.deepEqual(presetBtns().map((p) => p.props['aria-pressed']), [true, false, false, false], '60 highlighted');

  // 2. Start, then switch preset while running -> timer restarts at new length and keeps running.
  click(ctrlBtns(inst.react.renderTop())[0]); // start
  advance(2 * 60000); // 2 minutes into the 60min focus
  pb = presetBtns();
  click(pb[3]); // 15 min
  st = readStore();
  assert.equal(st.settings.focusMin, 15, 'focusMin updated to 15');
  assert.equal(st.state.running, true, 'still running');
  assert.equal(st.state.endsAt, fakeNow + 15 * 60000, 'deadline reset to now + 15min');
  assert.equal(intervals.size, 1, 'ticker continues');
  assert.equal(spanText(inst.react.renderTop(), 'pt-time'), '15:00');
  assert.deepEqual(presetBtns().map((p) => p.props['aria-pressed']), [false, false, false, true], '15 highlighted');

  // 3. Clicking a preset during a break switches back to a fresh focus of that length.
  click(ctrlBtns(inst.react.renderTop())[1]); // skip current focus -> short break
  assert.equal(readStore().state.phase, 'short');
  click(presetBtns()[1]); // 40 min
  st = readStore();
  assert.equal(st.state.phase, 'focus', 'preset click returns to focus phase');
  assert.equal(st.settings.focusMin, 40);
  assert.equal(st.state.remainingMs, 40 * 60000);

  // 4. Settings panel has no focus duration input; legacy non-preset values normalize to a preset.
  click(ctrlBtns(inst.react.renderTop())[3]); // open settings
  const fields = inputsOf(inst.react.renderTop());
  assert.equal(fields.length, 3, 'only short/long/longEvery fields in settings');
  change(fields[0], '5');
  assert.equal(readStore().settings.focusMin, 40, 'focusMin unchanged by settings fields');
  const seeded = readStore();
  seeded.settings.focusMin = 25; // legacy value not in presets
  lsStore.set(STORE_KEY, JSON.stringify(seeded));
  windowListeners.storage({ key: STORE_KEY });
  assert.deepEqual(presetBtns().map((p) => p.props['aria-pressed']), [false, false, true, false], 'in-memory normalized 30 highlights its preset immediately');
  click(presetBtns()[2]); // re-apply preset -> persists normalized value
  assert.equal(readStore().settings.focusMin, 30, 'normalized 30 persists to localStorage');
  console.log('PASS S10 focus presets');
}

/* ---------- S11: fixed Chinese panel copy + English units under en-US host ---------- */
{
  const inst = await freshInstance('en-US');
  assert.equal(spanText(inst.tree, 'pt-dial-phase'), '专注', 'phase label Chinese under en-US');
  assert.equal(spanText(inst.tree, 'pt-today'), '今日 ×0', 'today label Chinese under en-US');
  assert.equal(ctrlBtns(inst.tree)[0].props['aria-label'], '开始', 'start button Chinese under en-US');
  assert.equal(ctrlBtns(inst.tree)[1].props['aria-label'], '跳过当前阶段', 'skip tooltip Chinese under en-US');
  const presets = findBy(inst.tree, (n) => n.node === 'button' && String(n.props.className).indexOf('pt-preset') === 0);
  assert.deepEqual(presets.map((p) => p.kids.join('')), ['60 min', '40 min', '30 min', '15 min'], 'preset units stay English min');
  click(ctrlBtns(inst.tree)[3]); // open settings
  const tree2 = inst.react.renderTop();
  const labels = findBy(tree2, (n) => n.props.className === 'pt-field-label').map((n) => (n.kids || []).join(''));
  assert.deepEqual(labels, ['短休息', '长休息', '长休息间隔'], 'settings labels Chinese');
  const units = findBy(tree2, (n) => n.props.className === 'pt-field-unit').map((n) => (n.kids || []).join(''));
  assert.deepEqual(units, ['min', 'min', 'focuses'], 'settings units English (min / focuses)');
  console.log('PASS S11 fixed Chinese + English units');
}

/* ---------- S12: card collapse keeps compact running summary and persists ---------- */
{
  const inst = await freshInstance();
  const expandedToggle = () => findBy(inst.react.renderTop(), (n) => n.node === 'button' && n.props.className === 'pt-toggle');
  let toggle = expandedToggle();
  assert.equal(toggle.length, 1, 'expanded card exposes one collapse toggle');
  assert.equal(toggle[0].props['aria-label'], '折叠卡片');
  const expandedRoot = findBy(inst.tree, (n) => n.node === 'div' && hasClass(n, 'pt-card'));
  assert.equal(expandedRoot.length, 1, 'expanded card uses the stable card root');
  const rootToggle = findBy(expandedRoot[0], (n) => n.node === 'button' && hasClass(n, 'pt-toggle'));
  assert.equal(expandedRoot[0].kids[0], rootToggle[0], 'expanded toggle is the first child of the card root');
  click(toggle[0]);

  let tree = inst.react.renderTop();
  let collapsedRoots = findBy(tree, (n) => n.node === 'div' && hasClass(n, 'pt-card') && hasClass(n, 'pt-card-collapsed'));
  assert.equal(collapsedRoots.length, 1, 'collapsed state keeps the stable card root');
  let collapsedToggle = findBy(collapsedRoots[0], (n) => n.node === 'button' && hasClass(n, 'pt-toggle'));
  assert.equal(collapsedToggle.length, 1, 'collapsed card keeps one toggle button');
  assert.equal(collapsedToggle[0].props['aria-expanded'], false);
  assert.equal(collapsedToggle[0].props['aria-label'], '展开卡片', 'expand action is announced');
  assert.equal(collapsedRoots[0].kids[0], collapsedToggle[0], 'toggle keeps the first-child position so keyboard focus stays on it');
  assert.ok(textOf(collapsedRoots[0]).includes('专注'), 'collapsed summary keeps the phase');
  assert.ok(textOf(collapsedRoots[0]).includes('已暂停'), 'collapsed summary distinguishes the paused state');
  assert.ok(textOf(collapsedRoots[0]).includes('30:00'), 'collapsed summary keeps the remaining time');
  assert.equal(findBy(tree, (n) => n.props.className === 'pt-dial').length, 0, 'collapsed state hides the dial');
  assert.equal(findBy(tree, (n) => n.props.className === 'pt-controls').length, 0, 'collapsed state hides the controls');
  assert.equal(lsStore.get('@local/pomodoro-timer:collapsed'), '1', 'collapsed preference is persisted');

  const reopened = await freshInstance('zh-CN', true);
  let reopenedTree = reopened.react.renderTop();
  let reopenedCollapsedRoot = findBy(reopenedTree, (n) => n.node === 'div' && hasClass(n, 'pt-card') && hasClass(n, 'pt-card-collapsed'));
  assert.equal(reopenedCollapsedRoot.length, 1, 'remount starts collapsed from the saved preference');
  let reopenedToggle = findBy(reopenedCollapsedRoot[0], (n) => n.node === 'button' && hasClass(n, 'pt-toggle'));
  click(reopenedToggle[0]);
  reopenedTree = reopened.react.renderTop();
  assert.equal(findBy(reopenedTree, (n) => n.props.className === 'pt-dial').length, 1, 'expanding restores the dial');
  assert.equal(lsStore.get('@local/pomodoro-timer:collapsed'), '0', 'expanded preference is persisted');

  // The timer keeps running while collapsed and the compact summary keeps updating.
  click(ctrlBtns(reopenedTree)[0]);
  advance(60000);
  reopenedTree = reopened.react.renderTop();
  click(findBy(reopenedTree, (n) => n.node === 'button' && n.props.className === 'pt-toggle')[0]);
  reopenedTree = reopened.react.renderTop();
  reopenedCollapsedRoot = findBy(reopenedTree, (n) => n.node === 'div' && hasClass(n, 'pt-card') && hasClass(n, 'pt-card-collapsed'));
  assert.ok(textOf(reopenedCollapsedRoot[0]).includes('计时中'), 'collapsed summary distinguishes the running state');
  assert.ok(textOf(reopenedCollapsedRoot[0]).includes('29:00'), 'collapsed summary shows the remaining time');
  advance(60000);
  reopenedTree = reopened.react.renderTop();
  reopenedCollapsedRoot = findBy(reopenedTree, (n) => n.node === 'div' && hasClass(n, 'pt-card') && hasClass(n, 'pt-card-collapsed'));
  assert.ok(textOf(reopenedCollapsedRoot[0]).includes('计时中'), 'collapsed summary keeps the running state');
  assert.ok(textOf(reopenedCollapsedRoot[0]).includes('28:00'), 'collapsed summary keeps ticking while running');
  assert.equal(intervals.size, 1, 'timer keeps running while collapsed');
  console.log('PASS S12 collapse compact running summary and persistence');
}

console.log('ALL ENGINE TESTS PASSED');
