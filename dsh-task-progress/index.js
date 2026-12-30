/**
 * Host half of the Task progress bundle.
 *
 * Registers a small log-derived projection that retains the latest todo/write
 * snapshot even after the host's `todos` projection clears at the next
 * `turn/start`. Opened sessions can then fall back to their last recorded
 * checklist instead of losing it entirely.
 */

const STATUSES = new Set(['pending', 'in_progress', 'completed']);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateTodos(value) {
  if (value === null) return null;
  if (!Array.isArray(value)) {
    throw new Error('taskProgressArchive todos must be an array or null');
  }
  for (let index = 0; index < value.length; index++) {
    const item = value[index];
    if (!isRecord(item)) {
      throw new Error(`taskProgressArchive todos[${index}] must be an object`);
    }
    if (Object.keys(item).length !== 2 || !Object.prototype.hasOwnProperty.call(item, 'content')
      || !Object.prototype.hasOwnProperty.call(item, 'status')) {
      throw new Error(`taskProgressArchive todos[${index}] must have exactly content and status`);
    }
    if (typeof item.content !== 'string') {
      throw new Error(`taskProgressArchive todos[${index}].content must be a string`);
    }
    if (!STATUSES.has(item.status)) {
      throw new Error(`taskProgressArchive todos[${index}].status is invalid`);
    }
  }
  return value;
}

const listSchema = {
  parse(value) {
    return validateTodos(value);
  },
};

const stateSchema = {
  parse(value) {
    if (!isRecord(value)) {
      throw new Error('taskProgressArchive state must be an object');
    }
    if (Object.keys(value).length !== 1 || !Object.prototype.hasOwnProperty.call(value, 'todos')) {
      throw new Error('taskProgressArchive state must have exactly the todos field');
    }
    return { todos: validateTodos(value.todos) };
  },
};

export const inject = ['sessionProjections'];

export async function apply(ctx) {
  await ctx.sessionProjections.register({
    key: 'taskProgressArchive',
    stateSchema,
    stateVersion: 1,
    init: () => ({ todos: null }),
    apply: (state, event) => {
      if (event.type === 'todo/write') return { todos: event.data.todos };
      return state;
    },
    wire: {
      viewSchema: listSchema,
      view: state => state.todos,
      summary: false,
    },
  });
}
