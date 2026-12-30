/**
 * @local/task-progress — browser half.
 *
 * A task-progress card in the Session panel beside the conversation. It reads
 * the host-maintained `goal` and `todos` Session projections through the slot's
 * `useProjection` hook; it keeps no local copy, timer, or fetch state.
 *
 * Hand-written plain-script factory source; no build step. The module id must
 * equal the installed package name verbatim.
 */
window.__ModuleLoader__.load({
  id: '@local/task-progress',
  factory: function (require) {
    'use strict';

    var React = require('react');
    var h = React.createElement;

    var PACKAGE_NAME = '@local/task-progress';
    var NS = 'task-progress';
    var CSS_ID = 'client';
    var SLOT = 'conversation.session.panel.section';
    var ROW_ID = 'task-progress';
    var COLLAPSED_KEY = PACKAGE_NAME + ':collapsed';
    var PHASES = ['active', 'paused', 'blocked', 'complete'];
    var STATUSES = ['pending', 'in_progress', 'completed'];

    /* ---------------- dictionaries ---------------- */

    var zhDict = {
      'section.title': '任务进度',
      'goal.title': '当前目标',
      'goal.short': '目标',
      'phase.active': '进行中',
      'phase.paused': '已暂停',
      'phase.blocked': '已阻塞',
      'phase.complete': '已完成',
      'goal.rounds': '已执行 {started} / {max} 轮',
      'goal.blocked': '阻塞原因',
      'tasks.title': '任务清单',
      'tasks.archivedTitle': '上次任务清单',
      'tasks.archivedTag': '上次',
      'tasks.archiveHint': '当前轮次暂无任务清单，显示本会话最近一次记录',
      'tasks.empty': '暂无任务清单',
      'tasks.progress': '{completed} / {total} 已完成',
      'tasks.progressShort': '{completed}/{total} · {percent}%',
      'tasks.percent': '{percent}%',
      'tasks.aria': '任务完成进度：{completed} / {total}',
      'todo.pending': '待开始',
      'todo.in_progress': '进行中',
      'todo.completed': '已完成',
      'item.aria': '{status}：{content}',
      'card.collapse.aria': '折叠任务进度卡片',
      'card.expand.aria': '展开任务进度卡片',
      'empty.hint': '此会话暂无任务目标或任务清单'
    };

    var enDict = {
      'section.title': 'Task progress',
      'goal.title': 'Current goal',
      'goal.short': 'Goal',
      'phase.active': 'In progress',
      'phase.paused': 'Paused',
      'phase.blocked': 'Blocked',
      'phase.complete': 'Completed',
      'goal.rounds': '{started} of {max} rounds',
      'goal.blocked': 'Blocked because',
      'tasks.title': 'Task list',
      'tasks.archivedTitle': 'Last task list',
      'tasks.archivedTag': 'Last',
      'tasks.archiveHint': "No current task list; showing this session's most recent record",
      'tasks.empty': 'No task list yet',
      'tasks.progress': '{completed} of {total} done',
      'tasks.progressShort': '{completed}/{total} · {percent}%',
      'tasks.percent': '{percent}%',
      'tasks.aria': 'Task completion: {completed} of {total}',
      'todo.pending': 'Pending',
      'todo.in_progress': 'In progress',
      'todo.completed': 'Completed',
      'item.aria': '{status}: {content}',
      'card.collapse.aria': 'Collapse task progress card',
      'card.expand.aria': 'Expand task progress card',
      'empty.hint': 'No goal or task list in this session'
    };

    /* ---------------- translation ---------------- */

    var C = null; // client context, assigned in apply
    var T = null; // bound locale translate function, reads the active locale at call time

    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key);
    }

    function fillParams(template, params) {
      if (!params) return template;
      var out = template;
      for (var name in params) {
        if (hasOwn(params, name)) {
          out = out.split('{' + name + '}').join(String(params[name]));
        }
      }
      return out;
    }

    function fallbackTranslate(key, params) {
      var active = 'en';
      try {
        if (C && C.locale) {
          var snapshot = typeof C.locale.getSnapshot === 'function'
            ? C.locale.getSnapshot()
            : (typeof C.locale.getLocale === 'function' ? C.locale.getLocale() : null);
          if (snapshot && typeof snapshot.active === 'string') active = snapshot.active;
        }
      } catch (e) { /* fall back to English */ }
      var language = String(active).toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
      var dict = language === 'zh' ? zhDict : enDict;
      var template = hasOwn(dict, key) ? dict[key] : (hasOwn(enDict, key) ? enDict[key] : key);
      return fillParams(template, params);
    }

    function tr(key, params) {
      if (typeof T === 'function') return T(key, params);
      return fallbackTranslate(key, params);
    }

    /* ---------------- collapsed preference ---------------- */

    function readCollapsed() {
      try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(COLLAPSED_KEY) === '1';
      } catch (e) {
        return false;
      }
    }

    function writeCollapsed(collapsed) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
        }
      } catch (e) { /* storage unavailable */ }
    }

    /* ---------------- archive fallback fetch ---------------- */

    // A projection key added while DSH is already running may be absent from
    // the cached history baseline of an old Session. Fetch it once from the
    // Host and seed the Session's projection store so the client can show the
    // archived list without restarting the app.
    var archiveRequestState = {};

    function requestArchive(sessionId) {
      if (!sessionId || archiveRequestState[sessionId]) return;
      if (!C || !C.remote || !C.remote.session || typeof C.remote.session.projections !== 'function') return;
      if (!C.sessions || typeof C.sessions.binding !== 'function') return;
      archiveRequestState[sessionId] = 1;
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      C.remote.session.projections(
        { sessionId: sessionId },
        controller ? controller.signal : undefined
      ).then(function (result) {
        if (!result || result.ok !== true || !result.value) {
          delete archiveRequestState[sessionId];
          return;
        }
        var value = result.value;
        if (value.kind !== 'sequenced') {
          if (value.kind === 'migration-required') archiveRequestState[sessionId] = 2;
          else delete archiveRequestState[sessionId];
          return;
        }
        var values = value.values || {};
        if (!hasOwn(values, 'taskProgressArchive')) {
          archiveRequestState[sessionId] = 2;
          return;
        }
        var binding = C.sessions.binding(sessionId);
        var store = binding && binding.session && binding.session.projections;
        if (!store || typeof store.apply !== 'function') {
          delete archiveRequestState[sessionId];
          return;
        }
        store.apply('taskProgressArchive', values.taskProgressArchive, value.asOfSeq);
        archiveRequestState[sessionId] = 2;
      }).catch(function () {
        delete archiveRequestState[sessionId];
      });
    }

    /* ---------------- locale subscription ---------------- */

    function useLocaleRevision() {
      var pair = React.useState(0);
      var setValue = pair[1];
      React.useEffect(function () {
        if (!C || !C.locale || typeof C.locale.subscribe !== 'function') return undefined;
        return C.locale.subscribe(function () {
          setValue(function (n) { return n + 1; });
        });
      }, []);
    }

    /* ---------------- projection normalization ---------------- */

    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    function normalizeTodos(raw) {
      if (!Array.isArray(raw)) return [];
      var out = [];
      for (var i = 0; i < raw.length; i++) {
        var item = raw[i];
        if (!isRecord(item)) continue;
        if (typeof item.content !== 'string' || item.content.trim() === '') continue;
        if (STATUSES.indexOf(item.status) < 0) continue;
        out.push({ content: item.content, status: item.status });
      }
      return out;
    }

    function normalizeGoal(raw) {
      if (!isRecord(raw) || !isRecord(raw.goal)) return null;
      var goal = raw.goal;
      if (typeof goal.objective !== 'string' || goal.objective.trim() === '') return null;
      if (PHASES.indexOf(goal.phase) < 0) return null;
      var roundsStarted = typeof raw.roundsStarted === 'number' && isFinite(raw.roundsStarted) && raw.roundsStarted >= 0
        ? Math.floor(raw.roundsStarted)
        : 0;
      var maxGoalRounds = typeof goal.maxGoalRounds === 'number' && isFinite(goal.maxGoalRounds) && goal.maxGoalRounds > 0
        ? Math.floor(goal.maxGoalRounds)
        : 0;
      var blockedReason = '';
      if (isRecord(goal.blockedReason) && typeof goal.blockedReason.message === 'string') {
        blockedReason = goal.blockedReason.message.trim();
      }
      return {
        objective: goal.objective,
        phase: goal.phase,
        roundsStarted: roundsStarted,
        maxGoalRounds: maxGoalRounds,
        blockedReason: blockedReason
      };
    }

    function countStatuses(todos) {
      var counts = { pending: 0, in_progress: 0, completed: 0, total: todos.length };
      for (var i = 0; i < todos.length; i++) {
        var status = todos[i].status;
        if (hasOwn(counts, status)) counts[status]++;
      }
      return counts;
    }

    function completionPercent(counts) {
      if (counts.total <= 0) return 0;
      return Math.round((counts.completed / counts.total) * 100);
    }

    /* ---------------- view ---------------- */

    function StatusIcon(props) {
      var status = props.status;
      if (status === 'completed') {
        return h('svg', {
          viewBox: '0 0 16 16',
          width: 14,
          height: 14,
          'aria-hidden': 'true',
          focusable: 'false'
        },
        h('circle', { cx: 8, cy: 8, r: 7, fill: 'currentColor' }),
        h('path', {
          d: 'M4.7 8.2 L7 10.5 L11.4 5.8',
          fill: 'none',
          stroke: 'var(--dsw-alias-bg-layer-1)',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round'
        }));
      }
      if (status === 'in_progress') {
        return h('svg', {
          viewBox: '0 0 16 16',
          width: 14,
          height: 14,
          'aria-hidden': 'true',
          focusable: 'false'
        },
        h('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7 }),
        h('circle', { cx: 8, cy: 8, r: 2.3, fill: 'currentColor' }));
      }
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        'aria-hidden': 'true',
        focusable: 'false'
      },
      h('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }));
    }

    function CollapseChevron(props) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        'aria-hidden': 'true',
        focusable: 'false'
      },
      h('path', {
        d: props.collapsed ? 'M4.2 6.2 L8 10 L11.8 6.2' : 'M4.2 9.8 L8 6 L11.8 9.8',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round'
      }));
    }

    function TaskProgressCard(props) {
      useLocaleRevision();
      var collapsePair = React.useState(readCollapsed);
      var collapsed = collapsePair[0];
      var setCollapsed = collapsePair[1];

      var rawGoal = props.useProjection('goal');
      var rawTodos = props.useProjection('todos');
      var rawArchive = props.useProjection('taskProgressArchive');

      React.useEffect(function () {
        if (rawArchive === undefined) requestArchive(props.sessionId);
      }, [rawArchive, props.sessionId]);

      // Wait for at least one projection value so switching sessions does not
      // flash an empty card before history arrives.
      if (rawGoal === undefined && rawTodos === undefined && rawArchive === undefined) return null;

      var goal = normalizeGoal(rawGoal);
      var currentTodos = normalizeTodos(rawTodos);
      var archiveTodos = normalizeTodos(rawArchive);
      var archived = (rawTodos === null || rawTodos === undefined) && archiveTodos.length > 0;
      var todos = archived ? archiveTodos : currentTodos;
      var presentation = props.presentation === 'overlay' ? 'overlay' : 'docked';

      // Keep the section present in every session, including sessions that
      // never created a goal or a task list.
      if (!goal && todos.length === 0) {
        return h('div', {
          className: 'tp-card tp-card-empty' + (presentation === 'overlay' ? ' tp-card-overlay' : ''),
          'data-plugin': 'task-progress',
          'data-presentation': presentation,
          'data-empty': 'true'
        },
        h('span', { className: 'tp-empty-icon', 'aria-hidden': 'true' }),
        h('span', { className: 'tp-empty-copy' }, tr('empty.hint')));
      }

      var counts = countStatuses(todos);
      var percent = completionPercent(counts);
      var tasksTitleKey = archived ? 'tasks.archivedTitle' : 'tasks.title';
      // A full checklist is success-green only when no unfinished goal says
      // otherwise; a blocked or paused goal keeps the bar in brand color.
      var checklistComplete = counts.total > 0 && counts.completed === counts.total;
      var success = checklistComplete && (!goal || goal.phase === 'complete');

      function toggleCollapsed() {
        var next = !collapsed;
        writeCollapsed(next);
        setCollapsed(next);
      }

      if (collapsed) {
        var summary = [];
        if (goal) {
          summary.push(
            h('span', { className: 'tp-collapsed-head' },
              h('span', { className: 'tp-collapsed-goal' },
                h('span', { className: 'tp-kicker' }, tr('goal.short')),
              h('span', { className: 'tp-phase tp-phase-' + goal.phase }, tr('phase.' + goal.phase))),
              todos.length > 0
                ? h('span', { className: 'tp-collapsed-count' },
                  (archived ? tr('tasks.archivedTag') + ' · ' : '')
                  + tr('tasks.progressShort', { completed: counts.completed, total: counts.total, percent: percent }))
                : h('span', { className: 'tp-collapsed-count' }, tr('tasks.empty'))),
            h('span', { className: 'tp-collapsed-objective', title: goal.objective }, goal.objective));
        } else {
          summary.push(
            h('span', { className: 'tp-collapsed-head' },
              h('span', { className: 'tp-kicker' }, tr(tasksTitleKey)),
              h('span', { className: 'tp-collapsed-count' },
                tr('tasks.progressShort', { completed: counts.completed, total: counts.total, percent: percent }))));
        }
        if (todos.length > 0) {
          summary.push(h('span', { className: 'tp-mini-bar', 'aria-hidden': 'true' },
            h('span', {
              className: 'tp-mini-bar-fill' + (success ? ' tp-bar-fill-done' : ''),
              style: { width: percent + '%' }
            })));
        }
        return h('div', {
          className: 'tp-card tp-card-collapsed' + (presentation === 'overlay' ? ' tp-card-overlay' : ''),
          'data-plugin': 'task-progress',
          'data-presentation': presentation,
          'data-collapsed': 'true'
        },
        h('button', {
          type: 'button',
          className: 'tp-toggle',
          'aria-expanded': false,
          'aria-label': tr('card.expand.aria'),
          title: tr('card.expand.aria'),
          onClick: toggleCollapsed
        }, h(CollapseChevron, { collapsed: true })),
        h('span', { className: 'tp-collapsed-main' }, summary));
      }

      var goalNode = goal ? h('div', {
        className: 'tp-goal',
        'data-goal': '',
        'data-phase': goal.phase
      },
      h('div', { className: 'tp-goal-head' },
        h('span', { className: 'tp-kicker' }, tr('goal.title')),
        h('span', { className: 'tp-phase tp-phase-' + goal.phase }, tr('phase.' + goal.phase))),
      h('p', { className: 'tp-goal-text' }, goal.objective),
      goal.phase === 'blocked' && goal.blockedReason
        ? h('div', { className: 'tp-blocked' },
          h('span', { className: 'tp-blocked-label' }, tr('goal.blocked')),
          h('p', { className: 'tp-blocked-text' }, goal.blockedReason))
        : null,
      goal.maxGoalRounds > 0
        ? h('div', { className: 'tp-goal-meta' },
          tr('goal.rounds', { started: goal.roundsStarted, max: goal.maxGoalRounds }))
        : null) : null;

      var progressNode = todos.length > 0 ? h('div', { className: 'tp-progress-row' },
        h('div', {
          className: 'tp-bar',
          role: 'progressbar',
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': percent,
          'aria-valuetext': tr('tasks.progress', { completed: counts.completed, total: counts.total }),
          'aria-label': tr('tasks.aria', { completed: counts.completed, total: counts.total })
        },
        h('span', {
          className: 'tp-bar-fill' + (success ? ' tp-bar-fill-done' : ''),
          style: { width: percent + '%' }
        })),
        h('span', { className: 'tp-percent' }, tr('tasks.percent', { percent: percent }))) : null;

      var listNode = todos.length > 0 ? h('ul', {
        className: 'tp-list',
        'aria-label': tr(tasksTitleKey)
      }, todos.map(function (todo, index) {
        var statusLabel = tr('todo.' + todo.status);
        return h('li', {
          key: index + ':' + todo.content,
          className: 'tp-item',
          'data-status': todo.status,
          'aria-label': tr('item.aria', { status: statusLabel, content: todo.content })
        },
        h('span', { className: 'tp-item-icon', 'aria-hidden': 'true' }, h(StatusIcon, { status: todo.status })),
        h('span', { className: 'tp-item-text' }, todo.content),
        h('span', { className: 'tp-item-status' }, statusLabel));
      })) : null;

      var emptyNode = todos.length === 0
        ? h('p', { className: 'tp-empty' }, tr('tasks.empty'))
        : null;

      return h('div', {
        className: 'tp-card' + (presentation === 'overlay' ? ' tp-card-overlay' : ''),
        'data-plugin': 'task-progress',
        'data-presentation': presentation,
        'data-collapsed': 'false'
      },
      h('button', {
        type: 'button',
        className: 'tp-toggle',
        'aria-expanded': true,
        'aria-label': tr('card.collapse.aria'),
        title: tr('card.collapse.aria'),
        onClick: toggleCollapsed
      }, h(CollapseChevron, { collapsed: false })),
      goalNode,
      goal && todos.length > 0 ? h('div', { className: 'tp-divider', 'aria-hidden': 'true' }) : null,
      h('div', { className: 'tp-tasks' },
        h('div', { className: 'tp-task-head' + (goal ? '' : ' tp-first-head') },
          h('span', { className: 'tp-kicker' }, tr(tasksTitleKey)),
          todos.length > 0
            ? h('span', { className: 'tp-count' },
              tr('tasks.progress', { completed: counts.completed, total: counts.total }))
            : null),
        progressNode,
        archived ? h('p', { className: 'tp-archive-hint' }, tr('tasks.archiveHint')) : null,
        listNode,
        emptyNode));
    }

    /* ---------------- styles ---------------- */

    var CSS = [
      '.tp-card { position: relative; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; margin: 0 2px 4px; padding: 10px 10px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.45; min-width: 0; }',
      '.tp-card-overlay { gap: 8px; padding: 8px 9px 7px; }',
      '.tp-card-empty { flex-direction: row; align-items: center; gap: 8px; padding: 9px 10px; }',
      '.tp-card-empty.tp-card-overlay { padding: 8px 9px; }',
      '.tp-empty-icon { flex: none; width: 12px; height: 12px; border: 1.5px dashed var(--dsw-alias-border-l2); border-radius: 50%; }',
      '.tp-empty-copy { min-width: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }',
      '.tp-goal { display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
      '.tp-goal-head, .tp-task-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }',
      '.tp-goal-head, .tp-first-head { padding-right: 30px; }',
      '.tp-kicker { color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; letter-spacing: 0.02em; line-height: 16px; }',
      '.tp-phase { display: inline-flex; align-items: center; gap: 4px; flex: none; height: 18px; padding: 0 7px; border-radius: 999px; font-size: 10px; font-weight: 600; line-height: 18px; white-space: nowrap; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); }',
      '.tp-phase::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex: none; }',
      '.tp-phase-active { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }',
      '.tp-phase-paused { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }',
      '.tp-phase-blocked { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }',
      '.tp-phase-complete { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }',
      '.tp-goal-text { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 500; line-height: 1.45; overflow-wrap: anywhere; white-space: pre-wrap; }',
      '.tp-goal[data-phase="complete"] .tp-goal-text { color: var(--dsw-alias-label-secondary); }',
      '.tp-goal-meta { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; }',
      '.tp-blocked { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border-radius: 7px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); }',
      '.tp-blocked-label { color: var(--dsw-alias-state-error-primary); font-size: 10px; font-weight: 600; }',
      '.tp-blocked-text { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; }',
      '.tp-divider { height: 1px; background: var(--dsw-alias-border-l1); }',
      '.tp-tasks { display: flex; flex-direction: column; gap: 7px; min-width: 0; }',
      '.tp-count { flex: none; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }',
      '.tp-archive-hint { margin: 0; padding: 0 2px; color: var(--dsw-alias-label-secondary); opacity: 0.78; font-size: 11px; line-height: 16px; }',
      '.tp-progress-row { display: flex; align-items: center; gap: 8px; min-width: 0; }',
      '.tp-bar { position: relative; flex: 1 1 auto; height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }',
      '.tp-bar-fill { display: block; height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); transition: width 0.2s ease; }',
      '.tp-bar-fill-done { background: var(--dsw-alias-state-success-primary); }',
      '.tp-percent { flex: none; min-width: 32px; color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; line-height: 16px; text-align: end; font-variant-numeric: tabular-nums; }',
      '.tp-list { display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 0; list-style: none; }',
      '.tp-item { display: flex; align-items: flex-start; gap: 7px; min-width: 0; padding: 4px 6px; border-radius: 7px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }',
      '.tp-item[data-status="in_progress"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); color: var(--dsw-alias-label-primary); }',
      '.tp-item-icon { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 18px; }',
      '.tp-item-icon svg { display: block; width: 14px; height: 14px; }',
      '.tp-item[data-status="pending"] .tp-item-icon { color: var(--dsw-alias-border-l2); }',
      '.tp-item[data-status="in_progress"] .tp-item-icon { color: var(--dsw-alias-brand-primary); }',
      '.tp-item[data-status="completed"] .tp-item-icon { color: var(--dsw-alias-state-success-primary); }',
      '.tp-item-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }',
      '.tp-item[data-status="completed"] .tp-item-text { color: var(--dsw-alias-label-secondary); opacity: 0.72; text-decoration: line-through; text-decoration-color: var(--dsw-alias-border-l2); }',
      '.tp-item-status { flex: none; color: var(--dsw-alias-label-secondary); opacity: 0.78; font-size: 11px; font-weight: 600; line-height: 18px; white-space: nowrap; }',
      '.tp-item[data-status="in_progress"] .tp-item-status { color: var(--dsw-alias-brand-primary); opacity: 1; }',
      '.tp-item[data-status="completed"] .tp-item-status { color: var(--dsw-alias-state-success-primary); opacity: 1; }',
      '.tp-empty { margin: 0; padding: 4px 2px 2px; color: var(--dsw-alias-label-secondary); opacity: 0.8; font-size: 12px; line-height: 18px; }',
      '.tp-toggle { position: absolute; top: 4px; right: 4px; z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.tp-toggle:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.tp-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.tp-card-collapsed { width: calc(100% - 4px); flex-direction: row; align-items: center; gap: 8px; padding: 8px 10px; }',
      '.tp-card-collapsed.tp-card-overlay { padding: 7px 9px; }',
      '.tp-card-collapsed .tp-toggle { position: static; order: 2; flex: none; width: 28px; height: 28px; margin-left: -4px; }',
      '.tp-collapsed-main { order: 1; display: flex; flex: 1 1 auto; flex-direction: column; gap: 4px; min-width: 0; }',
      '.tp-collapsed-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }',
      '.tp-collapsed-goal { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }',
      '.tp-collapsed-count { flex: none; color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }',
      '.tp-collapsed-objective { display: block; color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 500; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.tp-mini-bar { display: block; width: 100%; height: 4px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }',
      '.tp-mini-bar-fill { display: block; height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); transition: width 0.2s ease; }',
      '@media (prefers-reduced-motion: reduce) { .tp-bar-fill, .tp-mini-bar-fill { transition: none; } }'
    ].join('\n');

    /* ---------------- activation ---------------- */

    function apply(ctx) {
      C = ctx;
      T = ctx.locale && typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null;

      ctx.effect(function () {
        return ctx.locale && typeof ctx.locale.register === 'function'
          ? ctx.locale.register(NS, { zh: zhDict, en: enDict })
          : undefined;
      }, 'task-progress: dictionaries');

      ctx.effect(function () {
        if (typeof document === 'undefined' || !document.head) return undefined;
        var selector = 'style[data-plugin=' + JSON.stringify(PACKAGE_NAME) + '][data-path=' + JSON.stringify(CSS_ID) + ']';
        var tag = document.querySelector(selector);
        if (!tag) {
          tag = document.createElement('style');
          tag.dataset.plugin = PACKAGE_NAME;
          tag.dataset.path = CSS_ID;
          document.head.appendChild(tag);
        }
        tag.textContent = CSS;
        return function () {
          if (tag && tag.parentNode) tag.parentNode.removeChild(tag);
        };
      }, 'task-progress: styles');

      ctx.slots.inject(SLOT, function () {
        return ctx.slots.register({
          name: SLOT,
          id: ROW_ID,
          order: 15,
          label: function () { return tr('section.title'); }
        }, TaskProgressCard);
      });
    }

    return { inject: ['slots', 'locale', 'sessions', 'remote', 'remote:session'], apply: apply };
  }
});
