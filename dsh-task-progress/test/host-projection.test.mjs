/**
 * Host projection tests for the last-recorded todo archive.
 *
 * The archive is a pure fold over committed Session events; no external
 * dependency is needed for the minimal schema validators it exposes.
 */
import assert from 'node:assert/strict';
import { inject, apply } from '../index.js';

assert.deepEqual(inject, ['sessionProjections'], 'host half requires the projection registry');

let definition;
const disposer = { dispose: async () => {} };
await apply({
  sessionProjections: {
    async register(registered) {
      definition = registered;
      return disposer;
    },
  },
});
assert.ok(definition, 'apply registers exactly one unit');
assert.equal(definition.key, 'taskProgressArchive');
assert.equal(definition.stateVersion, 1);
assert.equal(definition.wire.summary, false, 'archive is not part of Session list summaries');

const todos = [
  { content: '完成实现', status: 'completed' },
  { content: '补充测试', status: 'in_progress' },
];
const initial = definition.init();
assert.deepEqual(initial, { todos: null });

const written = definition.apply(initial, { type: 'todo/write', data: { todos } });
assert.notEqual(written, initial, 'todo/write advances the state');
assert.deepEqual(written.todos, todos);

const afterTurn = definition.apply(written, { type: 'turn/start', data: { turn: 2 } });
assert.equal(afterTurn, written, 'turn/start does not clear the archived list');
assert.equal(definition.apply(written, { type: 'assistant/message' }), written, 'unrelated events preserve state reference');

const replaced = definition.apply(afterTurn, {
  type: 'todo/write',
  data: { todos: [{ content: '新清单', status: 'pending' }] },
});
assert.deepEqual(replaced.todos, [{ content: '新清单', status: 'pending' }], 'later todo/write replaces the archive');
const cleared = definition.apply(replaced, { type: 'todo/write', data: { todos: [] } });
assert.deepEqual(cleared.todos, [], 'an explicit empty todo write is preserved');

assert.equal(definition.wire.view(written), written.todos, 'wire view exposes the archived list');
assert.equal(definition.wire.view(cleared), cleared.todos, 'wire view preserves the explicit empty list');

assert.deepEqual(definition.wire.viewSchema.parse(todos), todos);
assert.equal(definition.wire.viewSchema.parse(null), null);
assert.throws(() => definition.wire.viewSchema.parse([{ content: '坏状态', status: 'cancelled' }]));
assert.throws(() => definition.wire.viewSchema.parse('bad'));

assert.deepEqual(definition.stateSchema.parse({ todos }), { todos });
assert.deepEqual(definition.stateSchema.parse({ todos: null }), { todos: null });
assert.throws(() => definition.stateSchema.parse(null), 'state schema rejects non-object state');
assert.throws(() => definition.stateSchema.parse({}), 'state schema requires todos');
assert.throws(() => definition.stateSchema.parse({ todos: 'bad' }), 'state schema validates todos');
assert.throws(() => definition.stateSchema.parse({ todos, extra: true }), 'state schema rejects unknown state fields');

console.log('PASS host archive projection fold and schemas');
