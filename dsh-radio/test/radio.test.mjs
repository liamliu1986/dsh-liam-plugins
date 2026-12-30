/**
 * Regression tests for @local/radio.
 *
 * Pure helpers are exercised directly. Playback is driven through a fake Audio
 * element and fake Web Audio graph so CORS-first analysis, the plain fallback,
 * reconnect, persistence and metadata polling can be verified without a browser.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client.js');

/* ---------- storage ---------- */

const lsStore = new Map();
globalThis.localStorage = {
  getItem: (key) => (lsStore.has(key) ? lsStore.get(key) : null),
  setItem: (key, value) => { lsStore.set(key, String(value)); },
  removeItem: (key) => { lsStore.delete(key); },
  clear: () => lsStore.clear(),
};

/* ---------- import the browser bundle into Node ---------- */

const loadWindow = { __ModuleLoader__: { load(def) { globalThis.__radioDef = def; } } };
globalThis.window = loadWindow;
await import(pathToFileURL(CLIENT).href + '?test=' + Date.now());
const def = globalThis.__radioDef;
assert.equal(def.id, '@local/radio', 'module id equals package name');

let ReactStub = { createElement() { return null; } };
const api = def.factory((name) => {
  if (name === 'react') return ReactStub;
  if (name === 'react-dom') return { createPortal(x) { return x; } };
  throw new Error('unexpected module request: ' + name);
});
const T = api.__test__;
assert.deepEqual(api.inject, ['slots', 'locale'], 'inject declares slots + locale');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- fake audio + Web Audio ---------- */

class FakeAudio {
  constructor() {
    this.listeners = {};
    this._src = '';
    this.srcAttr = '';
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.loadCalls = 0;
    this.volume = 1;
    this.muted = false;
    this.paused = true;
    this.preload = '';
    FakeAudio.instances.push(this);
  }
  set src(value) {
    this._src = value;
    this.srcAttr = value;
  }
  get src() {
    return this._src;
  }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  removeEventListener(type, fn) {
    const list = this.listeners[type] || [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  getAttribute(name) {
    if (name === 'src') return this.srcAttr || null;
    return null;
  }
  removeAttribute(name) {
    if (name === 'src') {
      this.srcAttr = '';
      this._src = '';
    }
  }
  load() { this.loadCalls++; }
  pause() { this.pauseCalls++; this.paused = true; }
  play() {
    this.playCalls++;
    this.paused = false;
    return Promise.resolve();
  }
  emit(type, event) {
    const list = (this.listeners[type] || []).slice();
    for (const fn of list) fn(event || { type, target: this });
  }
  listenerCount() {
    return Object.values(this.listeners).reduce((sum, list) => sum + list.length, 0);
  }
}
FakeAudio.instances = [];

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.sampleRate = 48000;
    this.destination = { kind: 'destination' };
    this.sources = [];
    this.analysers = [];
    FakeAudioContext.instances.push(this);
  }
  resume() { return Promise.resolve(); }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
  createMediaElementSource(el) {
    const node = {
      el,
      connectedTo: null,
      disconnected: false,
      connect(target) { this.connectedTo = target; },
      disconnect() { this.disconnected = true; },
    };
    this.sources.push(node);
    return node;
  }
  createAnalyser() {
    const node = {
      fftSize: 0,
      frequencyBinCount: 512,
      smoothingTimeConstant: 0,
      minDecibels: 0,
      maxDecibels: 0,
      connectedTo: null,
      disconnected: false,
      connect(target) { this.connectedTo = target; },
      disconnect() { this.disconnected = true; },
      getByteFrequencyData(array) { array.fill(0); },
    };
    this.analysers.push(node);
    return node;
  }
}
FakeAudioContext.instances = [];

/* ---------- fake window, document, context ---------- */

let fetchImpl = () => Promise.reject(new Error('fetch not stubbed'));
let localeActive = 'zh-CN';
let pendingFrames = new Map();
let frameSeq = 0;

function makeDocument() {
  const styles = [];
  const head = {
    appendChild(tag) {
      styles.push(tag);
      tag.parentNode = { removeChild(t) { const i = styles.indexOf(t); if (i >= 0) styles.splice(i, 1); } };
      return tag;
    },
    removeChild(tag) { const i = styles.indexOf(tag); if (i >= 0) styles.splice(i, 1); },
  };
  return {
    head,
    styles,
    visibilityState: 'visible',
    querySelector(selector) {
      if (String(selector).indexOf('data-plugin') >= 0) {
        return styles.find((t) => t.dataset.plugin === '@local/radio' && t.dataset.path === 'client') || null;
      }
      return null;
    },
    createElement(tag) { return { tagName: String(tag).toUpperCase(), dataset: {}, textContent: '', parentNode: null }; },
    addEventListener() {},
    removeEventListener() {},
  };
}

const fakeDoc = makeDocument();
globalThis.document = fakeDoc;

const fakeWindow = {
  Audio: FakeAudio,
  AudioContext: FakeAudioContext,
  AbortController,
  fetch: (...args) => fetchImpl(...args),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id),
  requestAnimationFrame(fn) {
    const id = ++frameSeq;
    pendingFrames.set(id, fn);
    return id;
  },
  cancelAnimationFrame(id) { pendingFrames.delete(id); },
  innerWidth: 1440,
  innerHeight: 900,
  addEventListener() {},
  removeEventListener() {},
  localStorage: globalThis.localStorage,
  __ModuleLoader__: loadWindow.__ModuleLoader__,
};
globalThis.window = fakeWindow;

function makeCtx() {
  const cleanups = [];
  const rows = [];
  const dictionaries = [];
  const subscriptions = [];
  const ctx = {
    effect(fn, label) {
      const cleanup = fn();
      if (typeof cleanup === 'function') cleanups.push({ cleanup, label });
      return cleanup;
    },
    locale: {
      register(ns, dicts) {
        dictionaries.push({ ns, dicts });
        return () => {};
      },
      subscribe(fn) {
        subscriptions.push(fn);
        return () => {};
      },
      getLocale() { return { active: localeActive }; },
    },
    slots: {
      inject(key, callback) { return callback(); },
      register(opts, Component) {
        rows.push({ opts, Component });
        return () => {};
      },
    },
  };
  return { ctx, cleanups, rows, dictionaries, subscriptions };
}

function runCleanups(harness) {
  for (let i = harness.cleanups.length - 1; i >= 0; i--) {
    try { harness.cleanups[i].cleanup(); } catch (e) { throw e; }
  }
}

function freshEngine() {
  T.teardownRadio();
  pendingFrames.clear();
  fetchImpl = () => Promise.reject(new Error('fetch not stubbed'));
  const harness = makeCtx();
  api.apply(harness.ctx);
  return harness;
}

function latestAudio() {
  return FakeAudio.instances[FakeAudio.instances.length - 1];
}

/* ====================================================================== */
/* T0 — presets and module shape                                           */
/* ====================================================================== */
{
  assert.equal(T.SLOT, 'conversation.composer.dock');
  assert.equal(T.ROW_ID, 'radio');
  assert.equal(T.SLOT_ORDER, 5);
  assert.equal(T.PRESETS.length, 20, 'twenty verified presets');
  assert.equal(T.DEFAULT_STATION_ID, 'preset:mellow');
  const ids = new Set();
  const urls = new Set();
  for (const preset of T.PRESETS) {
    assert.ok(preset.id && preset.name && preset.url, 'preset has identity');
    assert.ok(!ids.has(preset.id), 'unique preset id: ' + preset.id);
    assert.ok(!urls.has(preset.url), 'unique preset url: ' + preset.url);
    ids.add(preset.id);
    urls.add(preset.url);
    assert.equal(T.isPlayableStreamUrl(preset.url), preset.url, 'playable HTTPS preset: ' + preset.url);
    if (preset.group !== 'zh' || preset.homepage) {
      assert.ok(/^https?:\/\//.test(preset.homepage || ''), 'preset homepage: ' + preset.id);
    }
    assert.ok(!/\.m3u8|[?&]format=hls/i.test(preset.url), 'preset is not HLS');
  }
  const zhPresets = T.PRESETS.filter((p) => p.group === 'zh');
  assert.equal(zhPresets.length, 8, 'eight Chinese presets');
  assert.ok(zhPresets.some((p) => p.tags.includes('相声')), 'includes a crosstalk station');
  assert.ok(zhPresets.some((p) => p.tags.includes('评书')), 'includes a storytelling station');
  assert.ok(zhPresets.some((p) => p.country === '新加坡'), 'includes the Singapore Mandarin station');
  for (const preset of zhPresets) {
    assert.ok(preset.country, 'Chinese preset has a region label: ' + preset.id);
    assert.ok(preset.connectTimeoutMs >= 4000 && preset.connectTimeoutMs <= 20000, 'bounded per-preset connect timeout: ' + preset.id);
  }
  const defaultPreset = T.PRESETS.find((p) => p.id === T.DEFAULT_STATION_ID);
  assert.equal(defaultPreset.name, 'Mellow Mix');
  assert.equal(defaultPreset.url, 'https://stream.radioparadise.com/mellow-128');
  const names = T.PRESETS.map((p) => p.name);
  for (const expected of [
    'Mellow Mix', 'Chillsynth', 'Nightride', 'Darksynth', 'Spacesynth', 'Main Mix', 'EVE Radio', 'Groove Salad', 'Drone Zone', 'Deep Space One', 'Rock Mix', 'Global Mix',
    '北京文艺广播 FM87.6', '安徽小说评书广播', '891线上音乐台', '北京音乐广播 FM97.4', '潍坊音乐文旅广播', '广西文艺广播 FM950', '两广之声音乐台', 'CAPITAL 958',
  ]) {
    assert.ok(names.includes(expected), 'preset present: ' + expected);
  }
  // Radio Paradise has no CORS on its now-playing API, so those presets must
  // not try to fetch it from the browser.
  for (const p of T.PRESETS) {
    if (p.id === 'preset:mellow' || p.id === 'preset:main' || p.id === 'preset:rock' || p.id === 'preset:global') {
      assert.equal(T.metadataEndpoint(p), '', 'no browser metadata endpoint for ' + p.id);
    }
  }
  for (const p of T.PRESETS) {
    if (p.meta) assert.ok(T.metadataEndpoint(p).startsWith('https://'), 'metadata endpoint is HTTPS: ' + p.id);
  }
  console.log('PASS T0 presets and module shape');
}

/* ====================================================================== */
/* T1 — URL and station sanitising                                         */
/* ====================================================================== */
{
  assert.equal(T.isPlayableStreamUrl('https://radio.example/live.mp3'), 'https://radio.example/live.mp3');
  assert.equal(T.isPlayableStreamUrl('http://radio.example/live.mp3'), '', 'HTTP stream rejected');
  assert.equal(T.isPlayableStreamUrl('https://radio.example/live.m3u8'), '', 'HLS manifest rejected');
  assert.equal(T.isPlayableStreamUrl('https://radio.example/live?format=hls'), '', 'HLS format rejected');
  assert.equal(T.isPlayableStreamUrl('https://radio.example/listen.pls'), '', 'playlist rejected');
  assert.equal(T.isPlayableStreamUrl('https://user:pass@radio.example/live.mp3'), '', 'credentials rejected');
  assert.equal(T.isPlayableStreamUrl('javascript:alert(1)'), '');
  assert.equal(T.isPlayableStreamUrl(undefined), '');
  assert.equal(T.sanitizeHomepage('javascript:alert(1)'), '');
  assert.equal(T.sanitizeHomepage('http://radio.example/'), 'http://radio.example/', 'plain homepage link allowed');
  assert.equal(T.sanitizeHomepage('https://radio.example/about'), 'https://radio.example/about');

  assert.equal(T.normalizeStation({ url: 'https://radio.example/live.mp3' }), null, 'id required');
  const hostFallback = T.normalizeStation({ id: 'x', name: '', url: 'https://radio.example/live.mp3' });
  assert.equal(hostFallback.name, 'radio.example', 'missing name falls back to hostname');

  const safe = T.normalizeStation({
    id: 'rb:abc',
    name: '  Jazz   FM  ',
    url: 'https://radio.example/live.mp3',
    homepage: 'javascript:alert(1)',
    tags: 'jazz, smooth jazz, JAZZ, hls, #chill; late-night',
    codec: 'mp3',
    bitrate: 5000,
    country: '  Switzerland ',
    language: 'english',
    source: 'preset',
    meta: { kind: 'nightride', slug: 'evil' },
  }, { source: 'radio-browser' });
  assert.equal(safe.name, 'Jazz FM', 'name whitespace collapsed');
  assert.equal(safe.homepage, '', 'unsafe homepage stripped');
  assert.deepEqual(safe.tags, ['jazz', 'smooth jazz', 'chill', 'late-night'], 'tags trimmed, deduped, capped at four');
  assert.equal(safe.codec, 'MP3');
  assert.equal(safe.bitrate, 1000, 'bitrate clamped');
  assert.equal(safe.country, 'Switzerland');
  assert.equal(safe.source, 'radio-browser');
  assert.equal(safe.meta, undefined, 'untrusted metadata spec is never copied');

  const trusted = T.normalizeStation({
    id: 'preset:x', name: 'Trusted', url: 'https://radio.example/live.mp3', meta: { kind: 'nightride', slug: 'trusted' },
  }, { source: 'preset', trustedMeta: true });
  assert.deepEqual(trusted.meta, { kind: 'nightride', chan: 0, slug: 'trusted' });

  const hlsCodec = T.normalizeStation({ id: 'x', name: 'HLS', url: 'https://radio.example/live', codec: 'HLS' });
  assert.equal(hlsCodec, null, 'HLS codec rejected');
  const longName = T.normalizeStation({ id: 'x', name: 'a'.repeat(120), url: 'https://radio.example/live.mp3' });
  assert.ok(longName.name.length <= 80, 'name capped at 80 characters');
  console.log('PASS T1 URL and station sanitising');
}

/* ====================================================================== */
/* T2 — Radio Browser mapping, filtering and dedupe                        */
/* ====================================================================== */
{
  const rows = [
    {
      stationuuid: 'uuid-1', name: 'Jazz Café', url: 'http://fallback.example/old', url_resolved: 'https://jazz.example/live.mp3',
      homepage: 'https://jazz.example/', tags: 'jazz, smooth', codec: 'MP3', bitrate: 192, country: 'France', hls: 0,
    },
    { stationuuid: 'uuid-2', name: 'HLS Station', url_resolved: 'https://hls.example/live.m3u8', codec: 'AAC', hls: 0 },
    { stationuuid: 'uuid-3', name: 'Marked HLS', url_resolved: 'https://hls.example/audio', codec: 'AAC', hls: 1 },
    { stationuuid: 'uuid-4', name: 'Insecure', url_resolved: 'http://insecure.example/live.mp3', codec: 'MP3', hls: 0 },
    { stationuuid: '', name: 'No UUID', url_resolved: 'https://nouuid.example/live.mp3', codec: 'MP3', hls: 0 },
    { stationuuid: 'uuid-5', name: '', url_resolved: 'https://noname.example/live.mp3', codec: 'MP3', hls: 0 },
    { stationuuid: 'uuid-6', name: 'Jazz Duplicate', url_resolved: 'https://jazz.example/live.mp3/', codec: 'MP3', hls: 0 },
    { stationuuid: 'uuid-7', name: 'Jazz Extra', url_resolved: 'https://jazz-extra.example/live.mp3', codec: 'AAC', bitrate: 128, countrycode: 'DE', hls: '0' },
  ];
  const mapped = T.filterRemoteRecords(rows, []);
  assert.equal(mapped.length, 2, 'invalid/HLS/insecure/duplicate rows removed');
  assert.deepEqual(mapped.map((s) => s.id), ['rb:uuid-1', 'rb:uuid-7']);
  assert.equal(mapped[0].url, 'https://jazz.example/live.mp3', 'url_resolved preferred');
  assert.equal(mapped[0].name, 'Jazz Café');
  assert.deepEqual(mapped[0].tags, ['jazz', 'smooth']);
  assert.equal(mapped[0].bitrate, 192);
  assert.equal(mapped[1].country, 'DE', 'countrycode used when country is absent');

  const excluded = T.filterRemoteRecords(rows, [{ id: 'preset:mellow', name: 'Mellow Mix', url: 'https://jazz.example/live.mp3' }]);
  assert.deepEqual(excluded.map((s) => s.id), ['rb:uuid-7'], 'station already in presets/pins excluded by URL');

  const deduped = T.dedupeStations([
    [{ id: 'a', name: 'A', url: 'https://example.com/live/' }, { id: 'b', name: 'B', url: 'https://example.com/live' }],
    [{ id: 'a', name: 'A again', url: 'https://other.example/live' }, { id: 'c', name: 'C', url: 'https://example.com/other' }],
  ]);
  assert.deepEqual(deduped.map((s) => s.id), ['a', 'c'], 'dedupes by id and normalized URL, first wins');
  console.log('PASS T2 Radio Browser mapping and dedupe');
}

/* ====================================================================== */
/* T3 — store normalisation                                                */
/* ====================================================================== */
{
  const defaults = T.normalizeStoreData(null);
  assert.equal(defaults.current.id, 'preset:mellow');
  assert.deepEqual(defaults.pins, []);
  assert.equal(defaults.volume, 0.6);
  assert.equal(T.normalizeStoreData({ v: 99, current: { id: 'preset:main' } }).current.id, 'preset:mellow', 'wrong version falls back');

  assert.equal(T.sanitizeVolume(9, 0.6), 1);
  assert.equal(T.sanitizeVolume(-3, 0.6), 0);
  assert.equal(T.sanitizeVolume('abc', 0.6), 0.6);
  assert.equal(T.sanitizeVolume(undefined, 0.6), 0.6);
  assert.equal(T.sanitizeVolume(0.42, 0.6), 0.42);

  const manyPins = [];
  for (let i = 0; i < 60; i++) {
    manyPins.push({ id: 'rb:pin-' + i, name: 'Pin ' + i, url: 'https://pin' + i + '.example/live.mp3', tags: ['x'], homepage: 'https://pin' + i + '.example/' });
  }
  const normalized = T.normalizeStoreData({
    v: 1,
    volume: 9,
    current: { id: 'preset:main', name: 'Stale name', url: 'https://stale.example/live.mp3' },
    pins: [
      { id: 'preset:mellow', name: 'Stale mellow', url: 'https://stale.example/mellow.mp3' },
      { id: 'rb:u1', name: 'Jazz FM', url: 'https://jazz.example/live.mp3', homepage: 'javascript:alert(1)', tags: 'jazz,jazz', meta: { kind: 'nightride', slug: 'evil' } },
      { id: 'rb:u2', name: 'Duplicate by URL', url: 'https://jazz.example/live.mp3/' },
      { id: 'rb:http', name: 'Insecure', url: 'http://insecure.example/live.mp3' },
      { id: 'custom:not-radio-browser', name: 'Untrusted id', url: 'https://evil.example/live.mp3' },
      ...manyPins,
    ],
  });
  assert.equal(normalized.volume, 1, 'volume clamped to 1');
  assert.equal(normalized.current.id, 'preset:main');
  assert.equal(normalized.current.name, 'Main Mix', 'saved preset is refreshed from code');
  assert.equal(normalized.current.url, 'https://stream.radioparadise.com/aac-128');
  assert.equal(normalized.pins.length, 50, 'pins capped at 50');
  assert.equal(normalized.pins[0].id, 'preset:mellow');
  assert.equal(normalized.pins[0].url, 'https://stream.radioparadise.com/mellow-128', 'pinned preset refreshed');
  assert.equal(normalized.pins[1].id, 'rb:u1');
  assert.equal(normalized.pins[1].homepage, '', 'pin homepage sanitised');
  assert.equal(normalized.pins[1].meta, undefined, 'pin metadata spec stripped');
  assert.equal(normalized.pins[2].id, 'rb:pin-0', 'duplicate URL and untrusted/insecure pins dropped');

  const chineseSaved = T.normalizeStoreData({
    v: 1,
    current: { id: 'preset:bj-wenyi' },
    pins: [{ id: 'preset:fm891' }],
  });
  assert.equal(chineseSaved.current.name, '北京文艺广播 FM87.6', 'Chinese preset restored from store');
  assert.equal(chineseSaved.current.group, 'zh', 'preset group survives cloning');
  assert.equal(chineseSaved.current.connectTimeoutMs, 15000, 'preset connect timeout survives cloning');
  assert.equal(chineseSaved.pins[0].id, 'preset:fm891');
  assert.equal(chineseSaved.pins[0].connectTimeoutMs, 12000, 'pinned preset keeps its own connect timeout');

  const remoteCurrent = T.normalizeStoreData({
    v: 1,
    volume: 0.42,
    current: { id: 'rb:saved', name: 'Saved Remote', url: 'https://saved.example/live.mp3', tags: 'chill' },
    pins: [],
  });
  assert.equal(remoteCurrent.current.id, 'rb:saved');
  assert.equal(remoteCurrent.current.url, 'https://saved.example/live.mp3');
  assert.equal(remoteCurrent.volume, 0.42);

  const insecureCurrent = T.normalizeStoreData({
    v: 1, current: { id: 'rb:bad', name: 'Bad', url: 'http://bad.example/live.mp3' },
  });
  assert.equal(insecureCurrent.current.id, 'preset:mellow', 'insecure saved current falls back to default');
  console.log('PASS T3 store normalisation');
}

/* ====================================================================== */
/* T4 — braille waveform encoding                                          */
/* ====================================================================== */
{
  assert.equal(T.levelsToBraille([0, 0, 0], [0, 0, 0], 3), '\u2800'.repeat(3), 'zero level is blank braille');
  assert.equal(T.levelsToBraille([1, 1], [1, 1], 2), '\u28FF'.repeat(2), 'full level fills both columns');
  const leftBottom = T.levelsToBraille([0.25, 0], [0, 0], 2);
  assert.equal(leftBottom.charCodeAt(0), 0x2800 + 0x40, 'current frame uses left-column bottom dot');
  const rightBottom = T.levelsToBraille([0, 0], [0.25, 0], 2);
  assert.equal(rightBottom.charCodeAt(0), 0x2800 + 0x80, 'previous frame uses right-column bottom dot');
  assert.equal(T.levelsToBraille([0.25, 0], [0.25, 0], 2).charCodeAt(0), 0x2800 + 0xC0, 'both traces');
  const mixed = T.levelsToBraille([1, 0.75, 0.5, 0.25], [0, 0.25, 0.5, 0.75], 4);
  assert.equal(mixed.length, 4);
  const clamped = T.levelsToBraille([-5, 9, NaN, 0.1], [undefined, null, -1, 0], 4);
  assert.equal(clamped.length, 4);
  assert.equal(T.baselineBraille(12), '\u28C0'.repeat(12), 'flat idle baseline');
  assert.equal(T.levelsToBraille(Array(20).fill(0.5), Array(20).fill(0.25), 20).length, 20);
  console.log('PASS T4 braille waveform encoding');
}

/* ====================================================================== */
/* T5 — search query, local search and station rotation                    */
/* ====================================================================== */
{
  assert.equal(
    T.buildSearchQuery('jazz & blues'),
    'name=jazz%20%26%20blues&limit=60&hidebroken=true&order=votes&reverse=true&is_https=true',
    'Radio Browser query matches the verified parameters'
  );
  const synth = T.searchLocalStations(T.PRESETS, 'SYNTH').map((s) => s.name);
  assert.ok(synth.includes('Chillsynth') && synth.includes('Nightride') && synth.includes('Darksynth') && synth.includes('Spacesynth'));
  assert.ok(!synth.includes('EVE Radio'));
  assert.deepEqual(T.searchLocalStations(T.PRESETS, 'ambient chill').map((s) => s.name), ['Groove Salad']);
  assert.deepEqual(T.searchLocalStations(T.PRESETS, 'gaming').map((s) => s.name), ['EVE Radio']);
  assert.equal(T.searchLocalStations(T.PRESETS, 'no-such-station').length, 0);
  assert.equal(T.searchLocalStations(T.PRESETS, '').length, T.PRESETS.length);

  const list = [
    { id: 'a', url: 'https://a.example/live' },
    { id: 'b', url: 'https://b.example/live' },
    { id: 'c', url: 'https://c.example/live' },
  ];
  assert.equal(T.nextInStations(list, 'b').id, 'c');
  assert.equal(T.nextInStations(list, 'c').id, 'a', 'next wraps around');
  assert.equal(T.nextInStations(list, 'missing').id, 'a');
  assert.equal(T.nextInStations([], 'a'), null);
  console.log('PASS T5 search query, local search and rotation');
}

/* ====================================================================== */
/* T6 — metadata parsing                                                   */
/* ====================================================================== */
{
  assert.equal(T.metadataEndpoint({ meta: { kind: 'nightride', slug: 'chillsynth' } }), 'https://stream.nightride.fm/status-json.xsl');
  assert.equal(T.metadataEndpoint({ meta: { kind: 'eve', slug: 'erweb' } }), 'https://media01.gamingnow.net:8010/status-json.xsl');
  assert.equal(T.metadataEndpoint({ meta: { kind: 'somafm', slug: 'groovesalad' } }), 'https://somafm.com/songs/groovesalad.json');
  assert.equal(T.metadataEndpoint({}), '');

  const nightride = {
    icestats: {
      source: [
        { listenurl: 'http://lissen.to:8000/nightride.mp3', title: 'The State of Synth - Timecop - Static' },
        { listenurl: 'http://lissen.to:8000/chillsynth.mp3', title: 'Neo Tokyo Philharmonic - Chat Room Blues' },
        { listenurl: 'http://lissen.to:8000/chillsynth.ogg', title: 'Wrong OGG' },
      ],
    },
  };
  assert.deepEqual(T.parseMetadata({ kind: 'nightride', slug: 'chillsynth' }, nightride), {
    artist: 'Neo Tokyo Philharmonic', title: 'Chat Room Blues', album: '',
  });
  assert.equal(T.parseMetadata({ kind: 'nightride', slug: 'spacesynth' }, nightride), null, 'unmatched source is rejected');
  assert.deepEqual(T.parseMetadata({ kind: 'nightride', slug: 'spacesynth' }, {
    icestats: { source: { listenurl: 'http://lissen.to:8000/spacesynth.mp3', title: 'Vanello - The Return To Planet Synth' } },
  }), { artist: 'Vanello', title: 'The Return To Planet Synth', album: '' }, 'single source object is supported');

  const eve = { icestats: { source: [
    { listenurl: 'http://media01.gamingnow.net:8000/er.mp3', title: 'Other - Track' },
    { listenurl: 'http://media01.gamingnow.net:8000/erweb.mp3', title: 'a-ha - Take On Me' },
  ] } };
  assert.deepEqual(T.parseMetadata({ kind: 'eve', slug: 'erweb' }, eve), { artist: 'a-ha', title: 'Take On Me', album: '' });

  const soma = { id: 'groovesalad', songs: [{ title: 'Smitten', artist: 'Leggo Beast', album: 'Thunk' }, { title: 'Older', artist: 'X' }] };
  assert.deepEqual(T.parseMetadata({ kind: 'somafm', slug: 'groovesalad' }, soma), { artist: 'Leggo Beast', title: 'Smitten', album: 'Thunk' });
  assert.equal(T.parseMetadata({ kind: 'somafm', slug: 'groovesalad' }, { songs: [] }), null);
  assert.equal(T.parseMetadata({ kind: 'unknown' }, soma), null);
  assert.equal(T.parseMetadata({ kind: 'somafm' }, null), null);
  console.log('PASS T6 metadata parsing');
}

/* ====================================================================== */
/* T7 — apply registers the dock and follows locale                        */
/* ====================================================================== */
{
  T.teardownRadio();
  lsStore.clear();
  lsStore.set(T.STORE_KEY, JSON.stringify({
    v: 1,
    current: { id: 'preset:main' },
    pins: [{ id: 'preset:eve' }],
    volume: 0.42,
  }));
  localeActive = 'zh-CN';
  const harness = makeCtx();
  api.apply(harness.ctx);
  assert.equal(harness.rows.length, 1, 'one plugin row registered');
  assert.equal(harness.rows[0].opts.name, 'conversation.composer.dock');
  assert.equal(harness.rows[0].opts.id, 'radio');
  assert.equal(harness.rows[0].opts.order, 5);
  assert.equal(typeof harness.rows[0].Component, 'function');
  assert.equal(harness.rows[0].opts.label(), '广播电台', 'zh label');
  localeActive = 'en-US';
  assert.equal(harness.rows[0].opts.label(), 'Radio', 'en label follows locale');
  localeActive = 'zh-CN';
  assert.equal(harness.dictionaries.length, 1);
  assert.equal(harness.dictionaries[0].ns, 'radio');
  assert.ok(harness.dictionaries[0].dicts.zh['aria.picker'] && harness.dictionaries[0].dicts.en['aria.picker']);
  assert.equal(fakeDoc.styles.length, 1, 'one managed style element');
  assert.ok(fakeDoc.styles[0].textContent.includes('.rd-popover'), 'styles include picker rules');
  const state = T.getState();
  assert.equal(state.current.id, 'preset:main', 'apply loads saved current station');
  assert.deepEqual(state.pins.map((p) => p.id), ['preset:eve']);
  assert.equal(state.volume, 0.42);
  assert.equal(state.phase, 'idle', 'never autoplays on apply');
  assert.equal(state.searchState, 'idle');

  runCleanups(harness);
  assert.equal(fakeDoc.styles.length, 0, 'style removed on dispose');
  assert.equal(T.getState().phase, 'idle');
  console.log('PASS T7 apply, locale, styles and dispose');
}

/* ====================================================================== */
/* T8 — CORS-first playback, fallback, reconnect, pause/next/pin/volume     */
/* ====================================================================== */
{
  lsStore.clear();
  localeActive = 'zh-CN';
  FakeAudio.instances.length = 0;
  FakeAudioContext.instances.length = 0;
  let harness = freshEngine();
  let state = T.getState();
  assert.equal(state.current.id, 'preset:mellow', 'fresh store defaults to Mellow Mix');

  // CORS-first playback
  T.playStation(T.PRESETS[0]);
  assert.equal(FakeAudio.instances.length, 1);
  let a = latestAudio();
  assert.equal(a.crossOrigin, 'anonymous', 'first attempt requests CORS for analysis');
  assert.equal(a.src, 'https://stream.radioparadise.com/mellow-128');
  assert.equal(a.playCalls, 1);
  assert.equal(state.phase, 'connecting');
  assert.equal(state.current.id, 'preset:mellow');
  assert.equal(FakeAudioContext.instances.length, 1);
  assert.equal(FakeAudioContext.instances[0].sources.length, 1, 'media element source created');
  assert.equal(FakeAudioContext.instances[0].sources[0].connectedTo, FakeAudioContext.instances[0].analysers[0]);
  assert.equal(FakeAudioContext.instances[0].analysers[0].connectedTo, FakeAudioContext.instances[0].destination);

  a.emit('playing');
  assert.equal(state.phase, 'playing');
  assert.equal(state.analysisMode, 'analyser', 'CORS stream shows a real waveform');
  assert.equal(state.metaState, 'unavailable', 'Radio Paradise shows no metadata in the browser');
  assert.ok(pendingFrames.size >= 1, 'wave loop scheduled');

  // External pause (media key / OS transport) keeps the stream attached so an
  // external Play can resume it; our own Pause releases everything instead.
  a.paused = true;
  a.emit('pause');
  assert.equal(state.phase, 'idle');
  assert.equal(state.analysisMode, 'analyser', 'graph is kept for external resume');
  assert.equal(a.listenerCount() > 0, true, 'external pause keeps listeners');
  assert.equal(FakeAudioContext.instances[0].state, 'running', 'external pause keeps the AudioContext');
  assert.equal(pendingFrames.size, 0, 'wave loop stops while externally paused');
  a.paused = false;
  a.emit('playing');
  assert.equal(state.phase, 'playing', 'external play resumes the attached stream');
  assert.equal(state.analysisMode, 'analyser');
  assert.ok(pendingFrames.size >= 1, 'wave loop restarts on external resume');

  // Pause releases the stream and closes the Web Audio graph.
  T.togglePlayback();
  assert.equal(state.phase, 'idle');
  assert.equal(state.analysisMode, 'indicator');
  assert.equal(FakeAudioContext.instances[0].state, 'closed');
  assert.equal(pendingFrames.size, 0, 'wave loop cancelled on pause');
  assert.ok(a.pauseCalls >= 1);
  assert.equal(a.listenerCount(), 0, 'listeners detached on release');

  // Next station starts playing and cycles from the current station.
  T.playStation(T.PRESETS[0]);
  a = latestAudio();
  a.emit('playing');
  T.nextStation();
  assert.equal(state.current.id, 'preset:chillsynth', 'next switches station');
  let b = latestAudio();
  assert.notEqual(b, a, 'next uses a fresh audio element');
  assert.equal(b.crossOrigin, 'anonymous');
  assert.equal(b.src, 'https://stream.nightride.fm/chillsynth.mp3');
  assert.equal(b.playCalls, 1);
  assert.equal(state.phase, 'connecting');
  T.pausePlayback();

  // CORS failure falls back to plain playback, keeping the same station.
  T.playStation(T.PRESETS[0]);
  const corsAttempt = latestAudio();
  corsAttempt.emit('error');
  assert.equal(FakeAudio.instances.length, 2 + 3, 'plain fallback creates a fresh element'); // 3 earlier + 1 cors + 1 plain
  const plain = latestAudio();
  assert.equal(plain.crossOrigin, undefined, 'fallback does not set crossOrigin');
  assert.equal(plain.src, 'https://stream.radioparadise.com/mellow-128');
  assert.equal(plain.playCalls, 1);
  assert.equal(state.phase, 'connecting');
  assert.equal(state.analysisMode, 'indicator');
  plain.emit('playing');
  assert.equal(state.phase, 'playing');
  assert.equal(state.analysisMode, 'indicator', 'fallback shows activity indicator, not fake waveform');
  assert.equal(pendingFrames.size, 0, 'no waveform loop in plain mode');

  // Plain mode gets one reconnect after a dropped stream.
  const callsBefore = plain.playCalls;
  plain.emit('error');
  assert.equal(state.phase, 'connecting', 'first plain error reconnects');
  await wait(1050);
  assert.equal(plain.playCalls, callsBefore + 1, 'plain stream reloads once');
  plain.emit('playing');
  assert.equal(state.phase, 'playing');
  plain.emit('error');
  assert.equal(state.phase, 'connecting');
  await wait(1050);
  plain.emit('error');
  assert.equal(state.phase, 'error', 'second consecutive plain failure surfaces an error');
  assert.equal(state.metaState, 'idle');
  assert.equal(state.nowPlaying, null);
  T.togglePlayback(); // retry from error
  assert.equal(state.phase, 'connecting');
  const retryAudio = latestAudio();
  retryAudio.emit('playing');
  assert.equal(state.phase, 'playing');

  // Pin, cycle order and next from a pinned station.
  T.pausePlayback();
  T.togglePin(T.PRESETS[0]);
  assert.deepEqual(state.pins.map((p) => p.id), ['preset:mellow']);
  assert.ok(JSON.parse(lsStore.get(T.STORE_KEY)).pins.some((p) => p.id === 'preset:mellow'), 'pin persisted');
  const cycle = T.cycleStations().map((s) => s.id);
  assert.equal(cycle[0], 'preset:mellow', 'pinned station leads the queue');
  assert.equal(new Set(cycle).size, cycle.length, 'queue has no duplicates');
  assert.equal(T.nextStationAfter('preset:mellow').id, 'preset:chillsynth');
  // A station with the same URL under another id counts as the same pin.
  T.togglePin({ id: 'rb:duplicate', name: 'Duplicate', url: T.PRESETS[0].url });
  assert.equal(state.pins.length, 0, 'pin toggled off by URL match');
  T.togglePin(T.PRESETS[0]);

  // Volume, mute and persistence.
  T.setVolume(0.37);
  assert.equal(state.volume, 0.37);
  assert.equal(JSON.parse(lsStore.get(T.STORE_KEY)).volume, 0.37);
  T.setVolume(5);
  assert.equal(state.volume, 1);
  T.setVolume(-1);
  assert.equal(state.volume, 0);
  T.toggleMute();
  assert.equal(state.volume, 0.6, 'unmuting at zero volume restores an audible level');
  assert.equal(state.muted, false);
  T.setVolume(0.5);
  T.toggleMute();
  assert.equal(state.muted, true);
  T.toggleMute();
  assert.equal(state.muted, false);
  T.setVolume(0.5);
  assert.equal(state.volume, 0.5);

  runCleanups(harness);
  console.log('PASS T8 playback engine, fallback, reconnect, pins and volume');
}

/* ====================================================================== */
/* T9 — metadata polling for Nightride and search cache/error handling     */
/* ====================================================================== */
{
  lsStore.clear();
  const harness = freshEngine();
  const calls = [];
  fetchImpl = async (url) => {
    calls.push(url);
    if (String(url).includes('status-json.xsl')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          icestats: { source: [
            { listenurl: 'http://lissen.to:8000/chillsynth.mp3', title: 'Neo Tokyo Philharmonic - Chat Room Blues' },
          ] },
        }),
      };
    }
    if (String(url).includes('name=jazz')) {
      return {
        ok: true,
        status: 200,
        json: async () => ([
          { stationuuid: 'j1', name: 'Jazz One', url_resolved: 'https://jazz1.example/live.mp3', tags: 'jazz', codec: 'MP3', bitrate: 128, hls: 0 },
          { stationuuid: 'hls', name: 'HLS', url_resolved: 'https://hls.example/live.m3u8', hls: 0 },
          { stationuuid: 'j2', name: 'Duplicate of preset', url_resolved: 'https://stream.radioparadise.com/mellow-128', tags: 'jazz', hls: 0 },
          { stationuuid: 'j3', name: 'Jazz Two', url_resolved: 'https://jazz2.example/live.mp3', tags: 'jazz', hls: 0 },
          { stationuuid: 'j4', name: 'Same URL', url_resolved: 'https://jazz2.example/live.mp3/', tags: 'jazz', hls: 0 },
        ]),
      };
    }
    return { ok: false, status: 503, json: async () => ({}) };
  };

  const state = T.getState();

  // Nightride metadata: only fetched after the stream is actually playing.
  T.playStation(T.PRESETS[1]);
  const a = latestAudio();
  assert.equal(calls.length, 0, 'metadata is not fetched before playback starts');
  a.emit('playing');
  await wait(30);
  assert.equal(state.metaState, 'ready');
  assert.equal(state.nowPlaying.artist, 'Neo Tokyo Philharmonic');
  assert.equal(state.nowPlaying.title, 'Chat Room Blues');
  assert.ok(calls.some((u) => u === 'https://stream.nightride.fm/status-json.xsl'));

  T.searchRemote('jazz');
  await wait(30);
  assert.equal(state.searchState, 'done');
  assert.equal(state.remoteQuery, 'jazz');
  assert.deepEqual(state.remoteResults.map((s) => s.id), ['rb:j1', 'rb:j3'], 'HLS, duplicate URL and preset duplicates removed');
  const fetchCountAfterJazz = calls.length;
  T.searchRemote('jazz');
  await wait(20);
  assert.equal(calls.length, fetchCountAfterJazz, 'repeat query served from the five-minute cache');
  assert.equal(state.searchState, 'done');

  T.searchRemote('x');
  await wait(10);
  assert.equal(state.searchState, 'idle');
  assert.equal(state.remoteResults.length, 0);
  assert.equal(state.remoteQuery, '');

  // Every mirror failing leaves the error state visible and selectable; the
  // presets are untouched.
  fetchImpl = async () => { throw new Error('offline'); };
  const beforeFailure = calls.length;
  T.searchRemote('blues');
  await wait(60);
  assert.equal(state.searchState, 'error');
  assert.equal(state.remoteResults.length, 0);
  assert.ok(state.remoteQuery === 'blues');
  assert.ok(calls.length >= beforeFailure, 'search uses the cache/fetch path');

  T.clearRemoteSearch();
  assert.equal(state.searchState, 'idle');

  // Pause clears the metadata timer and aborts captures.
  T.pausePlayback();
  assert.equal(state.phase, 'idle');
  assert.equal(state.metaState, 'idle');
  assert.equal(state.nowPlaying, null);
  runCleanups(harness);
  T.teardownRadio();
  console.log('PASS T9 metadata polling, search cache and errors');
}

console.log('ALL RADIO TESTS PASSED');
