/**
 * Contract tests for the style-only @local/session-panel-align bundle.
 *
 * The bundle has no slots or commands: it injects one scoped rule and removes
 * it on dispose. The live geometry is verified in the running DSH window.
 */
import assert from 'node:assert/strict';
import { copyFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client.js');

const styleTags = [];
globalThis.document = {
  head: {
    appendChild(node) {
      node.parentNode = globalThis.document.head;
      styleTags.push(node);
    },
    removeChild(node) {
      const index = styleTags.indexOf(node);
      if (index >= 0) styleTags.splice(index, 1);
    },
  },
  createElement(tagName) {
    return {
      tagName,
      dataset: {},
      textContent: '',
      parentNode: null,
      remove() {
        if (!this.parentNode) return;
        const index = styleTags.indexOf(this);
        if (index >= 0) styleTags.splice(index, 1);
      },
    };
  },
  querySelector() { return null; },
};
globalThis.window = {
  __ModuleLoader__: {
    load(definition) { globalThis.__loadedModule = definition; },
  },
};

const tmp = path.join(os.tmpdir(), `session-panel-align-${process.pid}.mjs`);
copyFileSync(CLIENT, tmp);
try {
  await import(pathToFileURL(tmp).href);
} finally {
  unlinkSync(tmp);
}

const definition = globalThis.__loadedModule;
assert.equal(definition.id, '@local/session-panel-align', 'module id must equal the package name');
const required = [];
const api = definition.factory((name) => { required.push(name); return {}; });
assert.deepEqual(required, [], 'style-only factory requires no browser modules');
assert.equal(typeof api.apply, 'function', 'factory exposes apply');

const cleanups = [];
api.apply({
  effect(fn) {
    const cleanup = fn();
    if (typeof cleanup === 'function') cleanups.push(cleanup);
    return cleanup;
  },
});

assert.equal(styleTags.length, 1, 'injects exactly one stylesheet');
const tag = styleTags[0];
assert.equal(tag.tagName, 'style');
assert.equal(tag.dataset.plugin, '@local/session-panel-align');
assert.equal(tag.dataset.path, 'client');
const css = tag.textContent;
assert.ok(css.includes('[data-conversation-content][data-content-phase="active"]'), 'only active conversations are targeted');
assert.ok(css.includes(':not([data-conversation-variant="embedded"])'), 'embedded conversations are excluded');
assert.ok(css.includes('aside[data-session-panel="docked"]'), 'only the docked Session panel is targeted');
assert.ok(css.includes('--dsh-conversation-viewport-height'), 'uses the host-published viewport height');
assert.ok(css.includes('--dsh-content-font-delta-secondary'), 'accounts for the host secondary-font delta');
assert.ok(css.includes('max-height: none'), 'lifts the content-height cap for the docked panel');
assert.ok(css.includes('height:'), 'sets an explicit panel height');
assert.ok(!css.includes('[data-session-panel="overlay"]'), 'overlay mode is left untouched');
assert.ok(tag.textContent.includes('max(160px'), 'height keeps a safe minimum on short windows');
assert.ok(css.includes('[data-chat-aside]:has([data-session-panel="docked"])'), 'raises the aside layer only for a docked Session panel');
assert.ok(css.includes('z-index: 10'), 'keeps the panel above the composer footer gradient');
console.log('PASS stylesheet contract');

assert.equal(cleanups.length, 1, 'one disposable effect registered');
cleanups[0]();
assert.equal(styleTags.length, 0, 'dispose removes the injected stylesheet');
console.log('PASS dispose removes stylesheet');

console.log('\nAll session-panel-align tests passed.');
