window.__ModuleLoader__.load({
  id: '@local/todo-board',
  factory: function (require) {
    'use strict';

    var React = require('react');
    var h = React.createElement;

    var PACKAGE_NAME = '@local/todo-board';
    var NS = 'todo-board';
    var CSS_ID = 'client';
    var ROW_ID = 'todo-board';
    var API_BASE = '/todo-board';
    var POLL_MS = 6000;
    var NOTICE_MS = 2800;
    var SIDEBAR_ORDER = 35;
    var STATUS_ORDER = ['todo', 'doing', 'done'];
    var PRIORITY_ORDER = ['high', 'medium', 'low'];
    var MAX_TITLE = 200;
    var MAX_NOTES = 4000;
    var MIN_PLAN = 4;
    var MAX_PLAN = 20000;
    var DRAFT_GRANULARITIES = [
      { id: 'brief', hintKey: 'split.granularity.briefHint' },
      { id: 'standard', hintKey: 'split.granularity.standardHint' },
      { id: 'detailed', hintKey: 'split.granularity.detailedHint' }
    ];

    /* ---------------- dictionaries ---------------- */

    var zhDict = {
      'title': 'TODO 看板',
      'sidebar.label': 'TODO 看板',
      'sidebar.openAria': '还有 {count} 项未完成任务',
      'sidebar.loading': '正在读取任务',
      'sidebar.error': '无法读取任务',
      'page.title': 'TODO 看板',
      'section.board': '看板',
      'section.boardHint': '拖拽卡片或使用状态菜单切换列',
      'section.gantt': '甘特图',
      'section.ganttHint': '按开始日期排布的时间线',
      'page.subtitleEmpty': '把计划变成清晰、可执行的下一步',
      'page.subtitle': '待办 {todo} · 进行中 {doing} · 已完成 {done}',
      'page.newTask': '新建任务',
      'page.aiSplit': 'AI 拆解计划',
      'page.loading': '正在读取看板…',
      'page.loadErrorTitle': '无法读取看板',
      'page.retry': '重试',
      'empty.title': '开始规划你的工作',
      'empty.desc': '直接新建一张任务卡片，或把工作计划交给 AI，拆成清晰、可执行的待办清单。',
      'board.ariaLabel': 'TODO 看板，三列：待办、进行中、已完成',
      'column.todo': '待办',
      'column.doing': '进行中',
      'column.done': '已完成',
      'column.add': '在「{status}」中添加任务',
      'column.empty': '暂无任务',
      'column.emptyHint': '把卡片拖到这里，或点击 + 添加',
      'card.priority.high': '高优先级',
      'card.priority.medium': '中优先级',
      'card.priority.low': '低优先级',
      'card.source.ai': 'AI 拆解',
      'card.source.agent': '对话生成',
      'card.statusAria': '“{title}”的状态',
      'card.edit': '编辑任务：{title}',
      'card.delete': '删除任务：{title}',
      'card.dragTitle': '拖动卡片到其他列可更改状态',
      'card.dateAria': '{start} 至 {end}',
      'card.dateSingleAria': '开始于 {start}',
      'card.overdue': '已逾期',
      'taskDialog.createTitle': '新建任务',
      'taskDialog.editTitle': '编辑任务',
      'taskDialog.createDesc': '填写任务信息，立即加入看板。',
      'taskDialog.editDesc': '修改内容、优先级或当前状态。',
      'taskDialog.close': '关闭',
      'taskDialog.title': '任务标题',
      'taskDialog.titlePlaceholder': '例如：整理发布说明并发送给团队',
      'taskDialog.notes': '备注（可选）',
      'taskDialog.notesPlaceholder': '补充完成标准、关键步骤或相关链接…',
      'taskDialog.status': '状态',
      'taskDialog.priority': '优先级',
      'taskDialog.sourceNote': '来源：{source}',
      'taskDialog.cancel': '取消',
      'taskDialog.save': '保存修改',
      'taskDialog.create': '创建任务',
      'taskDialog.saving': '正在保存…',
      'taskDialog.creating': '正在创建…',
      'taskDialog.delete': '删除任务',
      'taskDialog.confirmDelete': '确认删除',
      'taskDialog.deleteHint': '再次点击“确认删除”将永久移除这张卡片，删除后无法恢复。',
      'taskDialog.deleting': '正在删除…',
      'taskDialog.startDate': '开始日期（可选）',
      'taskDialog.endDate': '结束日期（可选）',
      'taskDialog.errDateInvalid': '日期无效，请使用日期选择器或 YYYY-MM-DD 格式。',
      'taskDialog.errEndNeedsStart': '设置结束日期时必须同时提供开始日期。',
      'taskDialog.errEndBeforeStart': '结束日期不能早于开始日期。',
      'taskDialog.discardHint': '有未保存的修改，关闭将丢失这些内容。',
      'taskDialog.discard': '放弃修改',
      'taskDialog.keepEditing': '继续编辑',
      'taskDialog.reloadLatest': '加载最新内容',
      'taskDialog.errTitleEmpty': '请填写任务标题。',
      'taskDialog.errTitleLong': '任务标题不能超过 200 个字符。',
      'taskDialog.errNotesLong': '任务备注不能超过 4000 个字符。',
      'taskDialog.created': '已创建任务「{title}」',
      'taskDialog.updated': '已更新任务「{title}」',
      'taskDialog.deleted': '已删除任务「{title}」',
      'taskDialog.moved': '已将「{title}」移到{status}',
      'quick.inputAria': '在「{status}」中新建任务的标题',
      'quick.placeholder': '输入任务标题，按 Enter 创建',
      'quick.add': '添加',
      'quick.cancel': '取消',
      'quick.errorEmpty': '请先输入任务标题。',
      'quick.errorLong': '任务标题不能超过 200 个字符。',
      'quick.created': '已在「{status}」中添加任务',
      'split.title': 'AI 拆解计划',
      'split.inputDesc': '粘贴工作计划、会议纪要或需求说明，AI 会拆成可执行的 TODO 任务卡片。先在预览里检查和修改，确认后才会加入看板。',
      'split.planLabel': '计划或工作内容',
      'split.planPlaceholder': '例如：下周五前上线团队知识库 v1。需要完成需求梳理、页面设计、搜索功能开发、权限校验、内部试用和上线发布…',
      'split.granularity': '拆解粒度',
      'split.granularity.brief': '精简',
      'split.granularity.standard': '标准',
      'split.granularity.detailed': '细致',
      'split.granularity.briefHint': '3–5 张，抓关键阶段',
      'split.granularity.standardHint': '5–10 张，可独立推进',
      'split.granularity.detailedHint': '8–20 张，覆盖步骤与验证',
      'split.counter': '{count} / {max} 字符',
      'split.modelHint': '使用当前 DSH 默认模型',
      'split.analyze': '开始分析',
      'split.analyzing': 'AI 正在分析计划…',
      'split.waitHint': '分析期间请保持窗口打开，通常需要几秒钟。',
      'split.previewTitle': '确认任务清单',
      'split.previewDesc': 'AI 已生成 {count} 张任务卡片，你可以修改标题、备注和优先级，或移除不需要的项。',
      'split.previewMeta': '建议清单 · 由 {model} 生成',
      'split.draftTitle': '任务标题',
      'split.draftNotes': '备注（可选）',
      'split.draftPriorityAria': '第 {index} 项任务的优先级',
      'split.remove': '移除第 {index} 项任务',
      'split.draftEmpty': '清单里没有任务了。可以返回修改计划后重新分析。',
      'split.back': '返回修改计划',
      'split.addAll': '加入看板（{count}）',
      'split.adding': '正在加入看板…',
      'split.added': '已添加 {count} 张任务卡片',
      'split.errTitleEmpty': '第 {index} 项任务的标题不能为空。',
      'split.errTitleLong': '第 {index} 项任务的标题不能超过 200 个字符。',
      'split.errNotesLong': '第 {index} 项任务的备注不能超过 4000 个字符。',
      'split.errNeedDraft': '清单里至少需要保留一项任务。',
      'split.errPlanShort': '请至少输入 4 个字符的计划内容。',
      'split.errPlanLong': '计划内容不能超过 20,000 个字符。',
      'split.cancel': '取消',
      'split.discardHint': '关闭将丢失当前计划或尚未加入看板的任务清单。',
      'split.discard': '放弃修改',
      'split.keepEditing': '继续编辑',
      'gantt.todayAria': '今天',
      'gantt.barAria': '{title}：{start} 至 {end}',
      'gantt.barSingleAria': '{title}：{start} 当天',
      'gantt.empty': '还没有设置开始日期的任务。编辑任务卡片并填写开始日期后，甘特图会按时间线展示它们。',
      'gantt.unscheduled': '未排期（{count}）',
      'gantt.unscheduledHint': '这些任务还没有开始日期，不会出现在时间线上；点击任意一项即可设置日期。',
      'gantt.rangeTooLong': '时间跨度超过 365 天，甘特图只显示前 365 天。',
      'error.generic': '操作失败，请稍后重试。',
      'error.network': '无法连接 DSH 服务，请稍后重试。',
      'error.bad-request': '请检查填写内容。',
      'error.too-large': '请求内容过大。',
      'error.method-not-allowed': '不支持的请求方法。',
      'error.forbidden': '仅允许来自本机 DSH 页面的请求。',
      'error.not-found': '未找到该任务，可能已被删除。',
      'error.conflict': '这张任务卡片已被更新，请刷新后再试。',
      'error.save-failed': '无法保存看板，请检查本机磁盘权限。',
      'error.load-failed': '无法读取看板，请检查本机磁盘权限。',
      'error.board-corrupt': '看板数据文件格式无效，未做任何修改。',
      'error.ai-unavailable': '无法使用 AI 拆解。请确认已在 DSH 中配置默认模型后重试。',
      'error.ai-failed': 'AI 拆解失败，请稍后重试。',
      'error.ai-timeout': 'AI 分析超时，请缩短计划内容或稍后重试。',
      'error.ai-format': 'AI 返回的内容无法解析为任务清单，请重试。',
      'error.ai-empty': 'AI 没有生成可用的任务，请补充计划内容后重试。',
      'error.ai-cancelled': 'AI 分析已取消。',
      'error.internal-error': '操作失败，请稍后重试。'
    };

    var enDict = {
      'title': 'TODO board',
      'sidebar.label': 'TODO board',
      'sidebar.openAria': '{count} open tasks',
      'sidebar.loading': 'Loading tasks',
      'sidebar.error': 'Could not load tasks',
      'page.title': 'TODO board',
      'section.board': 'Board',
      'section.boardHint': 'Drag cards or use the status menu to change columns',
      'section.gantt': 'Gantt',
      'section.ganttHint': 'Timeline by start date',
      'page.subtitleEmpty': 'Turn plans into clear, actionable next steps',
      'page.subtitle': 'To do {todo} · In progress {doing} · Done {done}',
      'page.newTask': 'New task',
      'page.aiSplit': 'AI plan split',
      'page.loading': 'Loading board…',
      'page.loadErrorTitle': 'Could not load the board',
      'page.retry': 'Retry',
      'empty.title': 'Start planning your work',
      'empty.desc': 'Create a task card directly, or let AI break a work plan into a clear, actionable checklist.',
      'board.ariaLabel': 'TODO board with To do, In progress, and Done columns',
      'column.todo': 'To do',
      'column.doing': 'In progress',
      'column.done': 'Done',
      'column.add': 'Add a task to {status}',
      'column.empty': 'No tasks yet',
      'column.emptyHint': 'Drop a card here, or click + to add one',
      'card.priority.high': 'High priority',
      'card.priority.medium': 'Medium priority',
      'card.priority.low': 'Low priority',
      'card.source.ai': 'AI plan',
      'card.source.agent': 'From chat',
      'card.statusAria': 'Status for “{title}”',
      'card.edit': 'Edit task: {title}',
      'card.delete': 'Delete task: {title}',
      'card.dragTitle': 'Drag the card to another column to change its status',
      'card.dateAria': '{start} to {end}',
      'card.dateSingleAria': 'Starts {start}',
      'card.overdue': 'Overdue',
      'taskDialog.createTitle': 'New task',
      'taskDialog.editTitle': 'Edit task',
      'taskDialog.createDesc': 'Fill in the task details to add it to the board.',
      'taskDialog.editDesc': 'Update the details, priority, or current status.',
      'taskDialog.close': 'Close',
      'taskDialog.title': 'Title',
      'taskDialog.titlePlaceholder': 'e.g. Draft release notes and share them with the team',
      'taskDialog.notes': 'Notes (optional)',
      'taskDialog.notesPlaceholder': 'Add acceptance criteria, key steps, or relevant links…',
      'taskDialog.status': 'Status',
      'taskDialog.priority': 'Priority',
      'taskDialog.sourceNote': 'Source: {source}',
      'taskDialog.cancel': 'Cancel',
      'taskDialog.save': 'Save changes',
      'taskDialog.create': 'Create task',
      'taskDialog.saving': 'Saving…',
      'taskDialog.creating': 'Creating…',
      'taskDialog.delete': 'Delete task',
      'taskDialog.confirmDelete': 'Confirm delete',
      'taskDialog.deleteHint': 'Click “Confirm delete” again to permanently remove this card. This cannot be undone.',
      'taskDialog.deleting': 'Deleting…',
      'taskDialog.startDate': 'Start date (optional)',
      'taskDialog.endDate': 'End date (optional)',
      'taskDialog.errDateInvalid': 'Invalid date. Use the date picker or YYYY-MM-DD.',
      'taskDialog.errEndNeedsStart': 'An end date also requires a start date.',
      'taskDialog.errEndBeforeStart': 'The end date cannot be earlier than the start date.',
      'taskDialog.discardHint': 'You have unsaved changes. Closing will discard them.',
      'taskDialog.discard': 'Discard changes',
      'taskDialog.keepEditing': 'Keep editing',
      'taskDialog.reloadLatest': 'Load latest version',
      'taskDialog.errTitleEmpty': 'Enter a task title.',
      'taskDialog.errTitleLong': 'Task title must be 200 characters or fewer.',
      'taskDialog.errNotesLong': 'Notes must be 4000 characters or fewer.',
      'taskDialog.created': 'Created “{title}”',
      'taskDialog.updated': 'Updated “{title}”',
      'taskDialog.deleted': 'Deleted “{title}”',
      'taskDialog.moved': 'Moved “{title}” to {status}',
      'quick.inputAria': 'New task title in {status}',
      'quick.placeholder': 'Task title, then press Enter',
      'quick.add': 'Add',
      'quick.cancel': 'Cancel',
      'quick.errorEmpty': 'Enter a task title first.',
      'quick.errorLong': 'Task title must be 200 characters or fewer.',
      'quick.created': 'Added a task to {status}',
      'split.title': 'AI plan split',
      'split.inputDesc': 'Paste a work plan, meeting notes, or requirements. AI will break it into actionable TODO cards. Review and edit the preview before anything is added to the board.',
      'split.planLabel': 'Plan or work content',
      'split.planPlaceholder': 'e.g. Launch team knowledge base v1 by next Friday: scope requirements, design pages, build search, add permissions, run an internal pilot, and release…',
      'split.granularity': 'Detail level',
      'split.granularity.brief': 'Brief',
      'split.granularity.standard': 'Standard',
      'split.granularity.detailed': 'Detailed',
      'split.granularity.briefHint': '3–5 cards, key stages',
      'split.granularity.standardHint': '5–10 cards, independently actionable',
      'split.granularity.detailedHint': '8–20 cards, steps and checks',
      'split.counter': '{count} / {max} characters',
      'split.modelHint': 'Uses the current DSH default model',
      'split.analyze': 'Analyze plan',
      'split.analyzing': 'AI is analyzing the plan…',
      'split.waitHint': 'Keep this window open while analysis runs. It usually takes a few seconds.',
      'split.previewTitle': 'Review task list',
      'split.previewDesc': 'AI created {count} task cards. Edit titles, notes, or priorities, or remove anything you do not need.',
      'split.previewMeta': 'Suggested list · generated by {model}',
      'split.draftTitle': 'Task title',
      'split.draftNotes': 'Notes (optional)',
      'split.draftPriorityAria': 'Priority for task {index}',
      'split.remove': 'Remove task {index}',
      'split.draftEmpty': 'No tasks remain in the list. Go back, adjust the plan, and analyze again.',
      'split.back': 'Back to plan',
      'split.addAll': 'Add to board ({count})',
      'split.adding': 'Adding to board…',
      'split.added': 'Added {count} task cards',
      'split.errTitleEmpty': 'Task {index} needs a title.',
      'split.errTitleLong': 'Task {index} title must be 200 characters or fewer.',
      'split.errNotesLong': 'Task {index} notes must be 4000 characters or fewer.',
      'split.errNeedDraft': 'Keep at least one task in the list.',
      'split.errPlanShort': 'Enter at least 4 characters of plan content.',
      'split.errPlanLong': 'Plan content must be 20,000 characters or fewer.',
      'split.cancel': 'Cancel',
      'split.discardHint': 'Closing will discard the plan text and any tasks not yet added to the board.',
      'split.discard': 'Discard changes',
      'split.keepEditing': 'Keep editing',
      'gantt.todayAria': 'Today',
      'gantt.barAria': '{title}: {start} to {end}',
      'gantt.barSingleAria': '{title}: {start}',
      'gantt.empty': 'No scheduled tasks yet. Edit a card and set a start date to see it on the Gantt timeline.',
      'gantt.unscheduled': 'Unscheduled ({count})',
      'gantt.unscheduledHint': 'These tasks have no start date and are not on the timeline. Click any of them to set dates.',
      'gantt.rangeTooLong': 'The range exceeds 365 days; only the first 365 days are shown.',
      'error.generic': 'Something went wrong. Try again.',
      'error.network': 'Could not reach the DSH service. Try again.',
      'error.bad-request': 'Check the form and try again.',
      'error.too-large': 'The request is too large.',
      'error.method-not-allowed': 'Unsupported request method.',
      'error.forbidden': 'Only requests from the local DSH page are allowed.',
      'error.not-found': 'That task was not found. It may have been deleted.',
      'error.conflict': 'That task changed elsewhere. Refresh and try again.',
      'error.save-failed': 'Could not save the board. Check local disk permissions.',
      'error.load-failed': 'Could not read the board. Check local disk permissions.',
      'error.board-corrupt': 'The board data file is invalid; nothing was changed.',
      'error.ai-unavailable': 'AI plan split is unavailable. Make sure a DSH default model is configured, then try again.',
      'error.ai-failed': 'AI decomposition failed. Try again.',
      'error.ai-timeout': 'AI analysis timed out. Shorten the plan or try again.',
      'error.ai-format': 'AI returned an unreadable task list. Try again.',
      'error.ai-empty': 'AI did not produce any usable tasks. Add more detail and try again.',
      'error.ai-cancelled': 'AI analysis was cancelled.',
      'error.internal-error': 'Something went wrong. Try again.'
    };

    /* ---------------- helpers ---------------- */

    var C = null;
    var T = null;
    var draftKeySequence = 0;

    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key);
    }

    function fillParams(template, params) {
      if (!params) return template;
      var out = template;
      for (var name in params) {
        if (hasOwn(params, name)) out = out.split('{' + name + '}').join(String(params[name]));
      }
      return out;
    }

    function activeLocale() {
      try {
        if (C && C.locale) {
          var snap = typeof C.locale.getSnapshot === 'function'
            ? C.locale.getSnapshot()
            : (typeof C.locale.getLocale === 'function' ? C.locale.getLocale() : null);
          if (snap && typeof snap.active === 'string') return snap.active;
        }
      } catch (e) { /* fall through */ }
      try {
        if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
      } catch (e2) { /* fall through */ }
      return 'zh';
    }

    function isZh() {
      return /^zh(?:-|$)/i.test(String(activeLocale() || ''));
    }

    function fallbackTranslate(key, params) {
      var dict = isZh() ? zhDict : enDict;
      var template = hasOwn(dict, key) ? dict[key] : (hasOwn(enDict, key) ? enDict[key] : key);
      return fillParams(template, params);
    }

    function tr(key, params) {
      if (typeof T === 'function') {
        try { return T(key, params); } catch (e) { /* fall through */ }
      }
      return fallbackTranslate(key, params);
    }

    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    function cloneTask(task) {
      return {
        id: task.id,
        title: task.title,
        notes: typeof task.notes === 'string' ? task.notes : '',
        status: task.status,
        priority: task.priority,
        order: typeof task.order === 'number' ? task.order : 0,
        source: task.source || 'manual',
        createdAt: task.createdAt || '',
        updatedAt: task.updatedAt || '',
        completedAt: task.completedAt === undefined ? null : task.completedAt,
        startDate: typeof task.startDate === 'string' && task.startDate ? task.startDate : null,
        endDate: typeof task.endDate === 'string' && task.endDate ? task.endDate : null
      };
    }

    /* ---------------- date helpers ---------------- */

    var GANTT_DAY_WIDTH = 26;
    var GANTT_LABEL_WIDTH = 180;
    var GANTT_MAX_DAYS = 365;
    var EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function pad2(n) {
      return (n < 10 ? '0' : '') + n;
    }

    function parseDateKey(value) {
      if (typeof value !== 'string') return null;
      var text = value.trim();
      var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
      if (!match) return null;
      var time = Date.parse(text + 'T00:00:00');
      if (Number.isNaN(time)) return null;
      var date = new Date(time);
      if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return null;
      return text;
    }

    function todayKey() {
      var date = new Date();
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
    }

    function addDays(key, days) {
      var date = new Date(key + 'T00:00:00');
      date.setDate(date.getDate() + days);
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
    }

    function diffDays(a, b) {
      return Math.round((Date.parse(a + 'T00:00:00') - Date.parse(b + 'T00:00:00')) / 86400000);
    }

    function formatDateShort(key) {
      return key.slice(5);
    }

    function isOverdue(task, today) {
      return !!(task.endDate && task.endDate < today && task.status !== 'done');
    }

    /** Split tasks into date-scheduled rows (sorted by start) and unscheduled ones. */
    function scheduleTasks(tasks) {
      var scheduled = [];
      var unscheduled = [];
      for (var i = 0; i < tasks.length; i++) {
        var task = tasks[i];
        if (task.startDate) scheduled.push(task);
        else unscheduled.push(task);
      }
      scheduled.sort(function (left, right) {
        if (left.startDate !== right.startDate) return left.startDate < right.startDate ? -1 : 1;
        var leftEnd = left.endDate || left.startDate;
        var rightEnd = right.endDate || right.startDate;
        if (leftEnd !== rightEnd) return leftEnd < rightEnd ? -1 : 1;
        return String(left.title).localeCompare(String(right.title));
      });
      return { scheduled: scheduled, unscheduled: unscheduled };
    }

    /** Timeline window covering every scheduled task, capped at one year. */
    function computeGanttRange(tasks) {
      var start = null;
      var end = null;
      for (var i = 0; i < tasks.length; i++) {
        var task = tasks[i];
        if (task.startDate && (start === null || task.startDate < start)) start = task.startDate;
        var taskEnd = task.endDate || task.startDate;
        if (taskEnd && (end === null || taskEnd > end)) end = taskEnd;
      }
      if (start === null) return null;
      var clamped = false;
      if (diffDays(end, start) > GANTT_MAX_DAYS - 1) {
        end = addDays(start, GANTT_MAX_DAYS - 1);
        clamped = true;
      }
      return { start: start, end: end, clamped: clamped };
    }

    /** Month header spans between two date keys; sum of days equals the inclusive range length. */
    function monthSpans(startKey, endKey, useZh) {
      var spans = [];
      var cursor = startKey.slice(0, 7);
      var guard = 0;
      while (cursor <= endKey.slice(0, 7) && guard < 40) {
        guard += 1;
        var year = Number(cursor.slice(0, 4));
        var month = Number(cursor.slice(5, 7));
        var lastDay = new Date(year, month, 0).getDate();
        var first = cursor + '-01';
        var last = cursor + '-' + pad2(lastDay);
        var spanStart = first < startKey ? startKey : first;
        var spanEnd = last > endKey ? endKey : last;
        spans.push({
          key: cursor,
          label: useZh ? year + '年' + month + '月' : EN_MONTHS[month - 1] + ' ' + year,
          days: diffDays(spanEnd, spanStart) + 1
        });
        var nextMonth = month === 12 ? 1 : month + 1;
        var nextYear = month === 12 ? year + 1 : year;
        cursor = nextYear + '-' + pad2(nextMonth);
      }
      return spans;
    }

    function countTasks(tasks) {
      var counts = { todo: 0, doing: 0, done: 0, open: 0, total: 0, percent: 0 };
      for (var i = 0; i < tasks.length; i++) {
        var status = tasks[i] && tasks[i].status;
        if (hasOwn(counts, status) && status !== 'open' && status !== 'total' && status !== 'percent') counts[status] += 1;
      }
      counts.total = counts.todo + counts.doing + counts.done;
      counts.open = counts.todo + counts.doing;
      counts.percent = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;
      return counts;
    }

    function groupTasks(tasks) {
      var groups = { todo: [], doing: [], done: [] };
      for (var i = 0; i < tasks.length; i++) {
        var task = tasks[i];
        if (task && hasOwn(groups, task.status)) groups[task.status].push(task);
      }
      for (var key in groups) {
        if (!hasOwn(groups, key)) continue;
        groups[key].sort(function (left, right) {
          if (left.order !== right.order) return left.order - right.order;
          var byTime = String(left.createdAt).localeCompare(String(right.createdAt));
          if (byTime !== 0) return byTime;
          return String(left.id).localeCompare(String(right.id));
        });
      }
      return groups;
    }

    function statusLabel(status) {
      return tr('column.' + status);
    }

    function priorityLabel(priority) {
      return tr('card.priority.' + priority);
    }

    function sourceLabel(source) {
      if (source === 'ai-plan') return tr('card.source.ai');
      if (source === 'agent') return tr('card.source.agent');
      return '';
    }

    function nextDraftKey() {
      draftKeySequence += 1;
      return 'draft-' + draftKeySequence;
    }

    function cloneDrafts(tasks) {
      var result = [];
      for (var i = 0; i < tasks.length; i++) {
        var task = tasks[i] || {};
        result.push({
          key: nextDraftKey(),
          title: typeof task.title === 'string' ? task.title : '',
          notes: typeof task.notes === 'string' ? task.notes : '',
          priority: PRIORITY_ORDER.indexOf(task.priority) >= 0 ? task.priority : 'medium'
        });
      }
      return result;
    }

    function cleanDraftInput(drafts) {
      var cleaned = [];
      for (var i = 0; i < drafts.length; i++) {
        var item = drafts[i];
        var title = String(item.title || '').replace(/\s+/g, ' ').trim();
        var notes = String(item.notes || '').replace(/\r\n?/g, '\n').trim();
        if (!title) throw { code: 'draft-title-empty', index: i + 1, message: tr('split.errTitleEmpty', { index: i + 1 }) };
        if (title.length > MAX_TITLE) throw { code: 'draft-title-long', index: i + 1, message: tr('split.errTitleLong', { index: i + 1 }) };
        if (notes.length > MAX_NOTES) throw { code: 'draft-notes-long', index: i + 1, message: tr('split.errNotesLong', { index: i + 1 }) };
        cleaned.push({ title: title, notes: notes, priority: item.priority, status: 'todo' });
      }
      return cleaned;
    }

    var LOCALIZED_ERROR_CODES = {
      'bad-request': 1, 'too-large': 1, 'method-not-allowed': 1, forbidden: 1, 'not-found': 1, conflict: 1,
      'save-failed': 1, 'load-failed': 1, 'board-corrupt': 1,
      'ai-unavailable': 1, 'ai-failed': 1, 'ai-timeout': 1, 'ai-format': 1, 'ai-empty': 1, 'ai-cancelled': 1,
      'internal-error': 1, network: 1
    };
    // These carry more specific server diagnostics that are preserved in Chinese.
    var SERVER_DETAIL_CODES = {
      'bad-request': 1, 'too-large': 1, 'not-found': 1, conflict: 1, 'save-failed': 1,
      'load-failed': 1, 'board-corrupt': 1, 'ai-unavailable': 1, 'ai-timeout': 1
    };

    function localizedError(error) {
      var code = error && error.code ? String(error.code) : '';
      if (code && hasOwn(LOCALIZED_ERROR_CODES, code)) {
        if (isZh() && hasOwn(SERVER_DETAIL_CODES, code) && error && typeof error.message === 'string' && error.message.trim() !== '') {
          return error.message;
        }
        return tr('error.' + code);
      }
      if (error && typeof error.message === 'string' && error.message.trim() !== '') return error.message;
      return tr('error.generic');
    }

    function apiFetch(path, options) {
      var opts = options || {};
      var init = { method: opts.method || 'GET', headers: { Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' };
      if (opts.body !== undefined) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(opts.body);
      }
      if (opts.signal) init.signal = opts.signal;
      return fetch(API_BASE + path, init).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
          if (!res.ok || !data || data.ok === false) {
            var fallback = isZh() ? '请求失败（HTTP ' + res.status + '）' : 'Request failed (HTTP ' + res.status + ')';
            var message = data && data.error && data.error.message ? data.error.message : fallback;
            var error = new Error(message);
            error.code = data && data.error && data.error.code ? data.error.code : '';
            error.status = res.status;
            throw error;
          }
          return data;
        });
      }).catch(function (error) {
        if (error && error.name === 'AbortError') {
          var aborted = new Error('aborted');
          aborted.code = 'aborted';
          throw aborted;
        }
        if (error && error.code) throw error;
        var networkError = new Error(error && error.message ? error.message : '');
        networkError.code = 'network';
        throw networkError;
      });
    }

    /* ---------------- store ---------------- */

    function createTodoStore() {
      var state = {
        status: 'loading',
        tasks: [],
        updatedAt: '',
        counts: countTasks([]),
        pending: 0,
        saving: false,
        error: null,
        notice: '',
        noticeTone: 'info'
      };
      var listeners = new Set();
      var disposed = false;
      var serial = 0;
      var queue = Promise.resolve();
      var refreshPromise = null;
      var pollTimer = null;
      var noticeTimer = null;

      function get() { return state; }

      function emit() {
        listeners.forEach(function (listener) {
          try { listener(); } catch (e) { /* one listener must not block others */ }
        });
      }

      function set(patch) {
        state = Object.assign({}, state, patch);
        emit();
      }

      function subscribe(listener) {
        listeners.add(listener);
        return function () { listeners.delete(listener); };
      }

      function applyBoard(board) {
        var raw = board && Array.isArray(board.tasks) ? board.tasks : [];
        var tasks = raw.map(cloneTask);
        set({
          status: 'ready',
          tasks: tasks,
          counts: countTasks(tasks),
          updatedAt: board && typeof board.updatedAt === 'string' ? board.updatedAt : '',
          error: null
        });
      }

      function showNotice(text, tone) {
        if (disposed || !text) return;
        if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
        var toneValue = tone === 'error' ? 'error' : 'info';
        set({ notice: String(text), noticeTone: toneValue });
        noticeTimer = setTimeout(function () {
          noticeTimer = null;
          if (!disposed) set({ notice: '' });
        }, toneValue === 'error' ? 6500 : NOTICE_MS);
      }

      function refresh(options) {
        var silent = !!(options && options.silent);
        if (disposed) return Promise.resolve();
        if (silent && typeof document !== 'undefined' && document.hidden) return Promise.resolve();
        if (state.pending > 0) return Promise.resolve();
        if (refreshPromise) return refreshPromise;
        if (silent && state.status === 'error') return Promise.resolve();
        var opSerial = ++serial;
        if (!silent && state.status !== 'ready') set({ status: 'loading', error: null });
        var current = apiFetch('/board').then(function (res) {
          if (disposed || opSerial !== serial) return;
          applyBoard(res.board);
        }).catch(function (error) {
          if (disposed || opSerial !== serial) return;
          if (silent && state.status === 'ready') return;
          set({ status: 'error', error: { code: error && error.code ? error.code : 'network', message: error && error.message ? error.message : '' } });
        });
        refreshPromise = current;
        current.then(function () {
          if (refreshPromise === current) refreshPromise = null;
        });
        return current;
      }

      function mutate(path, body) {
        if (disposed) return Promise.reject(Object.assign(new Error(tr('error.generic')), { code: 'disposed' }));
        set({ pending: state.pending + 1, saving: true });
        var run = function () {
          var opSerial = ++serial;
          return apiFetch(path, { method: 'POST', body: body }).then(function (res) {
            if (!disposed && opSerial === serial) applyBoard(res.board);
            return res;
          }).finally(function () {
            if (!disposed) {
              var pending = Math.max(0, state.pending - 1);
              set({ pending: pending, saving: pending > 0 });
            }
          });
        };
        var result = queue.then(run, run);
        queue = result.then(function () { return undefined; }, function () { return undefined; });
        return result;
      }

      function createTask(input) {
        return mutate('/tasks', input).then(function (res) { return res.task; });
      }

      function createTasks(tasks) {
        return mutate('/tasks/batch', { tasks: tasks }).then(function (res) { return res.tasks || []; });
      }

      function updateTask(id, patch) {
        var body = Object.assign({ id: id }, patch || {});
        return mutate('/tasks/update', body).then(function (res) { return res.task; }, function (error) {
          if (error && error.code === 'conflict') refresh();
          throw error;
        });
      }

      function deleteTask(id) {
        return mutate('/tasks/delete', { id: id }).then(function (res) { return res.id; }, function (error) {
          if (error && error.code === 'not-found') refresh();
          throw error;
        });
      }

      function splitPlan(plan, granularity, signal) {
        return apiFetch('/plan/split', { method: 'POST', body: { plan: plan, granularity: granularity }, signal: signal });
      }

      function onFocus() {
        if (!disposed) refresh({ silent: true });
      }

      function onVisibilityChange() {
        if (!disposed && typeof document !== 'undefined' && !document.hidden) refresh({ silent: true });
      }

      if (typeof window !== 'undefined' && typeof window.setInterval === 'function') {
        pollTimer = window.setInterval(function () {
          if (!disposed) refresh({ silent: true });
        }, POLL_MS);
      }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('focus', onFocus);
      }
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', onVisibilityChange);
      }

      refresh();

      function dispose() {
        if (disposed) return;
        disposed = true;
        serial += 1;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('focus', onFocus);
        }
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', onVisibilityChange);
        }
        listeners.clear();
      }

      return {
        get: get,
        subscribe: subscribe,
        refresh: refresh,
        createTask: createTask,
        createTasks: createTasks,
        updateTask: updateTask,
        deleteTask: deleteTask,
        splitPlan: splitPlan,
        showNotice: showNotice,
        dispose: dispose
      };
    }

    function useTodoStore(store) {
      var pair = React.useState(function () { return store.get(); });
      var setState = pair[1];
      React.useEffect(function () {
        var alive = true;
        function sync() { if (alive) setState(store.get()); }
        sync();
        var unsubscribe = store.subscribe(sync);
        return function () { alive = false; unsubscribe(); };
      }, [store]);
      return pair[0];
    }

    function useLocaleRevision() {
      var pair = React.useState(0);
      var bump = pair[1];
      React.useEffect(function () {
        if (!C || !C.locale || typeof C.locale.subscribe !== 'function') return undefined;
        return C.locale.subscribe(function () { bump(function (n) { return n + 1; }); });
      }, []);
    }

    /* ---------------- icons ---------------- */

    function svgIcon(size, className, children) {
      return h('svg', {
        width: size || 14,
        height: size || 14,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        className: className || 'tb-svg'
      }, children);
    }

    function IconBoard(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('rect', { key: 'a', x: 3.3, y: 4.5, width: 17.4, height: 15, rx: 3 }),
        h('path', { key: 'b', d: 'M9 4.5v15M15 4.5v15' }),
        h('path', { key: 'c', d: 'M5.8 8.3h.6M11.8 8.3h.6M17.8 8.3h.6' })
      ]);
    }

    function IconPlus(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('path', { key: 'a', d: 'M12 5v14M5 12h14' })
      ]);
    }

    function IconSparkles(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('path', { key: 'a', d: 'M10.5 3.5l1.7 4.8 4.8 1.7-4.8 1.7-1.7 4.8-1.7-4.8L3.9 10l4.9-1.7z' }),
        h('path', { key: 'b', d: 'M17.8 14.2l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z' })
      ]);
    }

    function IconPencil(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('path', { key: 'a', d: 'M4 20h4.2L19 9.2a2.1 2.1 0 0 0-3-3L5.2 17z' }),
        h('path', { key: 'b', d: 'M13.4 6.8l3 3' })
      ]);
    }

    function IconTrash(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('path', { key: 'a', d: 'M4 7h16' }),
        h('path', { key: 'b', d: 'M9 7V4.8h6V7' }),
        h('path', { key: 'c', d: 'M6.5 7l.9 12.1a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5L17.5 7' }),
        h('path', { key: 'd', d: 'M10 11v6M14 11v6' })
      ]);
    }

    function IconX(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('path', { key: 'a', d: 'M6 6l12 12M18 6L6 18' })
      ]);
    }

    function IconRefresh(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('path', { key: 'a', d: 'M20 11a8 8 0 0 0-14.3-4.9L4 8' }),
        h('path', { key: 'b', d: 'M4 4v4h4' }),
        h('path', { key: 'c', d: 'M4 13a8 8 0 0 0 14.3 4.9L20 16' }),
        h('path', { key: 'd', d: 'M20 20v-4h-4' })
      ]);
    }

    function IconAlert(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('circle', { key: 'a', cx: 12, cy: 12, r: 9 }),
        h('path', { key: 'b', d: 'M12 7.5v5.5' }),
        h('circle', { key: 'c', cx: 12, cy: 16.5, r: 0.8, fill: 'currentColor', stroke: 'none' })
      ]);
    }

    function IconGrip(props) {
      return svgIcon(props && props.size, 'tb-svg', [
        h('circle', { key: 'a', cx: 9, cy: 6, r: 1.2, fill: 'currentColor', stroke: 'none' }),
        h('circle', { key: 'b', cx: 15, cy: 6, r: 1.2, fill: 'currentColor', stroke: 'none' }),
        h('circle', { key: 'c', cx: 9, cy: 12, r: 1.2, fill: 'currentColor', stroke: 'none' }),
        h('circle', { key: 'd', cx: 15, cy: 12, r: 1.2, fill: 'currentColor', stroke: 'none' }),
        h('circle', { key: 'e', cx: 9, cy: 18, r: 1.2, fill: 'currentColor', stroke: 'none' }),
        h('circle', { key: 'f', cx: 15, cy: 18, r: 1.2, fill: 'currentColor', stroke: 'none' })
      ]);
    }

    function Spinner(props) {
      var size = props && props.size ? props.size : 13;
      return h('span', { className: 'tb-spinner', style: { width: size + 'px', height: size + 'px' }, 'aria-hidden': 'true' });
    }

    function statusOptions() {
      return STATUS_ORDER.map(function (status) {
        return h('option', { key: status, value: status }, statusLabel(status));
      });
    }

    function priorityOptions() {
      return PRIORITY_ORDER.map(function (priority) {
        return h('option', { key: priority, value: priority }, priorityLabel(priority));
      });
    }

    /* ---------------- sidebar integration ---------------- */

    function SidebarIcon(props) {
      return h('span', { className: 'tb-side-icon', 'aria-hidden': 'true' },
        h(IconBoard, { size: props && typeof props.size === 'number' && props.size > 0 ? props.size : 18 }));
    }

    function SidebarBadge(props) {
      useLocaleRevision();
      var state = useTodoStore(props.store);
      var rail = props.wide === false;
      var railClass = rail ? ' tb-side-count-rail' : '';
      if (state.status === 'loading') {
        return h('span', {
          className: 'tb-side-count tb-side-count-loading' + railClass,
          title: tr('sidebar.loading'),
          'data-todo-board-count': 'loading'
        }, '…', h('span', { className: 'tb-sr' }, ' ' + tr('sidebar.loading')));
      }
      if (state.status === 'error') {
        return h('span', {
          className: 'tb-side-count tb-side-count-error' + railClass,
          title: tr('sidebar.error'),
          'data-todo-board-count': 'error'
        }, '!', h('span', { className: 'tb-sr' }, ' ' + tr('sidebar.error')));
      }
      var count = state.counts ? state.counts.open : 0;
      var text = rail ? (count > 99 ? '99+' : String(count)) : (count > 999 ? '999+' : String(count));
      var label = tr('sidebar.openAria', { count: count });
      return h('span', {
        className: 'tb-side-count' + (count === 0 ? ' tb-side-count-zero' : '') + railClass,
        title: label,
        'data-todo-board-count': String(count)
      }, text, h('span', { className: 'tb-sr' }, ' ' + label));
    }

    /* ---------------- board components ---------------- */

    function ProgressBar(props) {
      var counts = props.counts;
      if (!counts || counts.total <= 0) return null;
      var label = tr('page.subtitle', { todo: counts.todo, doing: counts.doing, done: counts.done });
      return h('div', {
        className: 'tb-progress',
        role: 'progressbar',
        'aria-label': label,
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': counts.percent
      }, h('div', { className: 'tb-progress-fill', style: { width: counts.percent + '%' } }));
    }

    function EmptyBlock(props) {
      return h('div', { className: 'tb-empty' },
        h('div', { className: 'tb-empty-icon' + (props.error ? ' tb-empty-icon-error' : '') },
          props.error ? h(IconAlert, { size: 24 }) : h(IconBoard, { size: 24 })),
        h('h2', { className: 'tb-empty-title' }, props.title),
        h('p', { className: 'tb-empty-desc', role: props.error ? 'alert' : undefined }, props.desc),
        h('div', { className: 'tb-empty-actions' },
          props.primaryLabel ? h('button', {
            type: 'button',
            className: 'tb-btn tb-btn-primary',
            onClick: props.onPrimary,
            disabled: props.busy
          }, props.error ? h(IconRefresh, { size: 14 }) : h(IconPlus, { size: 14 }), props.primaryLabel) : null,
          props.secondaryLabel ? h('button', {
            type: 'button',
            className: 'tb-btn',
            onClick: props.onSecondary,
            disabled: props.busy
          }, h(IconSparkles, { size: 14 }), props.secondaryLabel) : null));
    }

    function QuickAdd(props) {
      useLocaleRevision();
      var state = useTodoStore(props.store);
      var busy = state.pending > 0;
      var titleState = React.useState('');
      var title = titleState[0], setTitle = titleState[1];
      var errorState = React.useState('');
      var error = errorState[0], setError = errorState[1];
      var inputRef = React.useRef(null);

      function submit(event) {
        event.preventDefault();
        if (busy) return;
        var clean = title.replace(/\s+/g, ' ').trim();
        if (!clean) { setError(tr('quick.errorEmpty')); return; }
        if (clean.length > MAX_TITLE) { setError(tr('quick.errorLong')); return; }
        setError('');
        props.store.createTask({ title: clean, notes: '', status: props.status, priority: 'medium' }).then(function () {
          setTitle('');
          if (inputRef.current && typeof inputRef.current.focus === 'function') inputRef.current.focus();
          props.store.showNotice(tr('quick.created', { status: statusLabel(props.status) }));
        }).catch(function (err) {
          setError(localizedError(err));
        });
      }

      return h('form', { className: 'tb-quick-form', onSubmit: submit, 'aria-busy': busy ? 'true' : 'false' },
        h('input', {
          className: 'tb-input tb-quick-input',
          type: 'text',
          value: title,
          maxLength: MAX_TITLE,
          placeholder: tr('quick.placeholder'),
          'aria-label': tr('quick.inputAria', { status: statusLabel(props.status) }),
          autoFocus: true,
          ref: inputRef,
          disabled: busy,
          onChange: function (event) { setTitle(event.target.value); if (error) setError(''); },
          onKeyDown: function (event) { if (event.key === 'Escape' && !busy) { event.preventDefault(); props.onDone(); } }
        }),
        error ? h('p', { className: 'tb-field-error', role: 'alert' }, error) : null,
        h('div', { className: 'tb-quick-actions' },
          h('button', { type: 'button', className: 'tb-btn tb-btn-ghost tb-btn-sm', onClick: props.onDone, disabled: busy }, tr('quick.cancel')),
          h('button', { type: 'submit', className: 'tb-btn tb-btn-primary tb-btn-sm', disabled: busy }, busy ? h(Spinner, { size: 12 }) : h(IconPlus, { size: 12 }), tr('quick.add'))));
    }

    function TaskCard(props) {
      useLocaleRevision();
      var task = props.task;
      var done = task.status === 'done';
      var source = sourceLabel(task.source);
      var overdue = isOverdue(task, todayKey());
      var datesText = task.startDate
        ? (task.endDate && task.endDate !== task.startDate
          ? formatDateShort(task.startDate) + ' → ' + formatDateShort(task.endDate)
          : formatDateShort(task.startDate))
        : '';
      var datesTitle = task.startDate
        ? (task.endDate && task.endDate !== task.startDate
          ? tr('card.dateAria', { start: task.startDate, end: task.endDate })
          : tr('card.dateSingleAria', { start: task.startDate }))
        : '';
      if (overdue) datesTitle += ' · ' + tr('card.overdue');
      var cardClass = 'tb-card' + (done ? ' tb-card-done' : '') + (props.dragging ? ' tb-card-dragging' : '');
      return h('article', {
        className: cardClass,
        draggable: props.busy ? false : true,
        'data-task-id': task.id,
        'data-task-status': task.status,
        onDragStart: function (event) { props.onDragStart(event, task); },
        onDragEnd: props.onDragEnd,
        onDoubleClick: function () { if (!props.busy) props.onEdit(task); }
      },
        h('div', { className: 'tb-card-head' },
          h('span', { className: 'tb-priority tb-priority-' + task.priority }, priorityLabel(task.priority)),
          source ? h('span', { className: 'tb-source' }, source) : null,
          datesText ? h('span', {
            className: 'tb-dates' + (overdue ? ' tb-dates-overdue' : ''),
            title: datesTitle,
            'aria-label': datesTitle
          }, overdue ? tr('card.overdue') + ' ' : '', datesText) : null,
          h('span', { className: 'tb-grip', title: tr('card.dragTitle'), 'aria-hidden': 'true' }, h(IconGrip, { size: 12 }))),
        h('h4', { className: 'tb-card-title' }, task.title),
        task.notes ? h('p', { className: 'tb-card-notes', title: task.notes }, task.notes) : null,
        h('div', { className: 'tb-card-foot' },
          h('select', {
            className: 'tb-status-select',
            value: task.status,
            'aria-label': tr('card.statusAria', { title: task.title }),
            disabled: props.busy,
            onChange: function (event) { props.onMove(task, event.target.value); }
          }, statusOptions()),
          h('div', { className: 'tb-card-tools' },
            h('button', {
              type: 'button',
              className: 'tb-icon-btn',
              title: tr('taskDialog.editTitle'),
              'aria-label': tr('card.edit', { title: task.title }),
              disabled: props.busy,
              onClick: function () { props.onEdit(task); }
            }, h(IconPencil, { size: 14 })),
            h('button', {
              type: 'button',
              className: 'tb-icon-btn tb-icon-danger',
              title: tr('taskDialog.delete'),
              'aria-label': tr('card.delete', { title: task.title }),
              disabled: props.busy,
              onClick: function () { props.onDeleteRequest(task); }
            }, h(IconTrash, { size: 14 })))));
    }

    function BoardColumn(props) {
      var status = props.status;
      var label = statusLabel(status);
      var tasks = props.tasks;
      var quickOpen = props.quickStatus === status;
      var dropTarget = props.dragOverStatus === status && props.draggingTask && props.draggingTask.status !== status;
      var addBtnRef = React.useRef(null);
      var prevQuickRef = React.useRef(quickOpen);
      React.useEffect(function () {
        if (prevQuickRef.current && !quickOpen && addBtnRef.current && typeof addBtnRef.current.focus === 'function') {
          addBtnRef.current.focus();
        }
        prevQuickRef.current = quickOpen;
      }, [quickOpen]);
      return h('section', {
        className: 'tb-col tb-col-' + status + (dropTarget ? ' tb-col-drop' : ''),
        'aria-label': label,
        'data-column-status': status,
        onDragOver: function (event) {
          if (!props.draggingTask) return;
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
          if (props.dragOverStatus !== status) props.onDragOver(status);
        },
        onDrop: function (event) {
          event.preventDefault();
          props.onDrop(status, event);
        }
      },
        h('div', { className: 'tb-col-head' },
          h('span', { className: 'tb-dot tb-dot-' + status, 'aria-hidden': 'true' }),
          h('h3', { className: 'tb-col-name' }, label),
          h('span', { className: 'tb-col-count', 'aria-label': label + ': ' + tasks.length }, tasks.length),
          h('button', {
            type: 'button',
            className: 'tb-col-add',
            ref: addBtnRef,
            'aria-label': tr('column.add', { status: label }),
            'aria-expanded': quickOpen ? 'true' : 'false',
            title: tr('column.add', { status: label }),
            disabled: props.busy,
            onClick: function () { props.onToggleQuick(status); }
          }, quickOpen ? h(IconX, { size: 14 }) : h(IconPlus, { size: 15 }))),
        quickOpen ? h(QuickAdd, { store: props.store, status: status, onDone: function () { props.onToggleQuick(status, true); } }) : null,
        h('div', { className: 'tb-col-cards' },
          tasks.length === 0
            ? h('div', { className: 'tb-col-empty' }, h('span', null, tr('column.empty')), h('span', null, tr('column.emptyHint')))
            : tasks.map(function (task) {
              return h(TaskCard, {
                key: task.id,
                task: task,
                busy: props.busy,
                dragging: props.draggingTask && props.draggingTask.id === task.id,
                onDragStart: props.onDragStart,
                onDragEnd: props.onDragEnd,
                onMove: props.onMove,
                onEdit: props.onEdit,
                onDeleteRequest: props.onDeleteRequest
              });
            })));
    }

    function Board(props) {
      useLocaleRevision();
      var groups = groupTasks(props.state.tasks);
      var dragState = React.useState(null);
      var draggingTask = dragState[0], setDraggingTask = dragState[1];
      var overState = React.useState(null);
      var dragOverStatus = overState[0], setDragOverStatus = overState[1];
      var quickState = React.useState(null);
      var quickStatus = quickState[0], setQuickStatus = quickState[1];

      function resetDrag() {
        setDraggingTask(null);
        setDragOverStatus(null);
      }

      function onDragStart(event, task) {
        if (props.state.pending > 0) { event.preventDefault(); return; }
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
          try { event.dataTransfer.setData('text/plain', task.id); } catch (e) { /* some browsers restrict data here */ }
        }
        setDraggingTask(task);
      }

      function onDrop(status, event) {
        var task = draggingTask;
        if (!task && event.dataTransfer) {
          try {
            var id = event.dataTransfer.getData('text/plain');
            for (var i = 0; i < props.state.tasks.length; i++) {
              if (props.state.tasks[i].id === id) { task = props.state.tasks[i]; break; }
            }
          } catch (e) { task = null; }
        }
        resetDrag();
        if (task && task.status !== status && props.state.pending === 0) props.onMove(task, status);
      }

      function toggleQuick(status, forceClose) {
        if (forceClose) setQuickStatus(null);
        else setQuickStatus(function (current) { return current === status ? null : status; });
      }

      return h('div', { className: 'tb-board', role: 'region', 'aria-label': tr('board.ariaLabel') },
        STATUS_ORDER.map(function (status) {
          return h(BoardColumn, {
            key: status,
            status: status,
            label: statusLabel(status),
            tasks: groups[status],
            store: props.store,
            busy: props.state.pending > 0,
            quickStatus: quickStatus,
            onToggleQuick: toggleQuick,
            draggingTask: draggingTask,
            dragOverStatus: dragOverStatus,
            onDragStart: onDragStart,
            onDragEnd: resetDrag,
            onDragOver: setDragOverStatus,
            onDrop: onDrop,
            onMove: props.onMove,
            onEdit: props.onEdit,
            onDeleteRequest: props.onDeleteRequest
          });
        }));
    }

    /* ---------------- dialogs ---------------- */

    function DialogShell(props) {
      var ref = React.useRef(null);
      React.useEffect(function () {
        var node = ref.current;
        if (node && typeof node.showModal === 'function' && !node.open) {
          try { node.showModal(); } catch (e) { /* non-modal fallback keeps the dialog visible */ }
        }
        return function () {
          if (node && node.open) {
            try { node.close(); } catch (e) { /* already closed */ }
          }
        };
      }, []);
      return h('dialog', {
        ref: ref,
        className: 'tb-dialog' + (props.wide ? ' tb-dialog-wide' : ''),
        'aria-labelledby': props.labelledBy,
        onCancel: function (event) {
          event.preventDefault();
          var handler = props.onRequestClose || props.onClose;
          if (handler) handler();
        },
      }, h('div', { className: 'tb-dialog-panel' }, props.children));
    }

    function DialogHeader(props) {
      return h('div', { className: 'tb-dialog-head' },
        h('div', { className: 'tb-dialog-head-text' },
          h('h2', { id: props.id, className: 'tb-dialog-title' }, props.title),
          props.desc ? h('p', { className: 'tb-dialog-desc' }, props.desc) : null,
          props.note ? h('p', { className: 'tb-dialog-note' }, props.note) : null),
        h('button', {
          type: 'button',
          className: 'tb-icon-btn',
          'aria-label': props.closeLabel,
          title: props.closeLabel,
          disabled: props.blocked,
          onClick: props.onClose
        }, h(IconX, { size: 16 })));
    }

    function TaskDialog(props) {
      useLocaleRevision();
      var state = useTodoStore(props.store);
      var dialog = props.dialog;
      var editing = dialog.mode === 'edit';
      var task = dialog.task || null;
      var initialTitle = task ? task.title : '';
      var initialNotes = task ? task.notes : '';
      var initialStatus = task ? task.status : (dialog.defaultStatus || 'todo');
      var initialPriority = task ? task.priority : 'medium';
      var initialStart = task && task.startDate ? task.startDate : '';
      var initialEnd = task && task.endDate ? task.endDate : '';
      var titleState = React.useState(initialTitle);
      var title = titleState[0], setTitle = titleState[1];
      var notesState = React.useState(initialNotes);
      var notes = notesState[0], setNotes = notesState[1];
      var statusState = React.useState(initialStatus);
      var status = statusState[0], setStatus = statusState[1];
      var priorityState = React.useState(initialPriority);
      var priority = priorityState[0], setPriority = priorityState[1];
      var startState = React.useState(initialStart);
      var startRaw = startState[0], setStartRaw = startState[1];
      var endState = React.useState(initialEnd);
      var endRaw = endState[0], setEndRaw = endState[1];
      var errorState = React.useState('');
      var error = errorState[0], setError = errorState[1];
      var armedState = React.useState(dialog.deleteArmed === true);
      var deleteArmed = armedState[0], setDeleteArmed = armedState[1];
      var busyState = React.useState('');
      var busyKind = busyState[0], setBusyKind = busyState[1];
      var busy = busyKind !== '' || state.pending > 0;
      var taskState = React.useState(task);
      var currentTask = taskState[0], setCurrentTask = taskState[1];
      var confirmState = React.useState(false);
      var confirmDiscard = confirmState[0], setConfirmDiscard = confirmState[1];
      var errorCodeState = React.useState('');
      var errorCode = errorCodeState[0], setErrorCode = errorCodeState[1];
      var dirty = editing
        ? (title !== initialTitle || notes !== initialNotes || status !== initialStatus || priority !== initialPriority
          || startRaw !== initialStart || endRaw !== initialEnd)
        : (title.replace(/\s+/g, ' ').trim() !== '' || notes.trim() !== '' || startRaw !== '' || endRaw !== '');

      function requestClose() {
        if (busy) return;
        if (!dirty || confirmDiscard) props.onClose();
        else setConfirmDiscard(true);
      }

      function reloadLatest() {
        var latest = null;
        for (var i = 0; i < state.tasks.length; i++) {
          if (state.tasks[i].id === currentTask.id) { latest = state.tasks[i]; break; }
        }
        if (!latest) { setError(localizedError({ code: 'not-found' })); setErrorCode('not-found'); return; }
        setCurrentTask(latest);
        setTitle(latest.title);
        setNotes(latest.notes);
        setStatus(latest.status);
        setPriority(latest.priority);
        setStartRaw(latest.startDate || '');
        setEndRaw(latest.endDate || '');
        setError('');
        setErrorCode('');
      }

      function submit(event) {
        event.preventDefault();
        if (busy) return;
        var cleanTitle = title.replace(/\s+/g, ' ').trim();
        if (!cleanTitle) { setError(tr('taskDialog.errTitleEmpty')); return; }
        if (cleanTitle.length > MAX_TITLE) { setError(tr('taskDialog.errTitleLong')); return; }
        var cleanNotes = notes.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
        if (cleanNotes.length > MAX_NOTES) { setError(tr('taskDialog.errNotesLong')); return; }
        var startKey = startRaw ? parseDateKey(startRaw) : '';
        var endKey = endRaw ? parseDateKey(endRaw) : '';
        if (startRaw && !startKey) { setError(tr('taskDialog.errDateInvalid')); return; }
        if (endRaw && !endKey) { setError(tr('taskDialog.errDateInvalid')); return; }
        if (endKey && !startKey) { setError(tr('taskDialog.errEndNeedsStart')); return; }
        if (startKey && endKey && endKey < startKey) { setError(tr('taskDialog.errEndBeforeStart')); return; }
        setError('');
        setBusyKind('save');
        var request;
        if (editing) {
          request = props.store.updateTask(currentTask.id, {
            title: cleanTitle,
            notes: cleanNotes,
            status: status,
            priority: priority,
            startDate: startKey || '',
            endDate: endKey || '',
            expectedUpdatedAt: currentTask.updatedAt
          });
        } else {
          request = props.store.createTask({
            title: cleanTitle,
            notes: cleanNotes,
            status: status,
            priority: priority,
            startDate: startKey || '',
            endDate: endKey || ''
          });
        }
        request.then(function () {
          setBusyKind('');
          props.store.showNotice(tr(editing ? 'taskDialog.updated' : 'taskDialog.created', { title: cleanTitle }));
          props.onClose();
        }).catch(function (err) {
          setBusyKind('');
          setError(localizedError(err));
          setErrorCode(err && err.code ? String(err.code) : '');
        });
      }

      function deleteTask() {
        if (busy || !editing) return;
        if (!deleteArmed) { setDeleteArmed(true); return; }
        setError('');
        setErrorCode('');
        setBusyKind('delete');
        props.store.deleteTask(currentTask.id).then(function () {
          setBusyKind('');
          props.store.showNotice(tr('taskDialog.deleted', { title: currentTask.title }));
          props.onClose();
        }).catch(function (err) {
          setBusyKind('');
          setError(localizedError(err));
          setErrorCode(err && err.code ? String(err.code) : '');
        });
      }

      var source = currentTask ? sourceLabel(currentTask.source) : '';
      return h(DialogShell, { labelledBy: 'tb-task-dialog-title', blocked: busy, onClose: props.onClose, onRequestClose: requestClose },
        h('form', { className: 'tb-dialog-form', onSubmit: submit, noValidate: true, 'aria-busy': busy ? 'true' : 'false' },
          h(DialogHeader, {
            id: 'tb-task-dialog-title',
            title: tr(editing ? 'taskDialog.editTitle' : 'taskDialog.createTitle'),
            desc: tr(editing ? 'taskDialog.editDesc' : 'taskDialog.createDesc'),
            note: source ? tr('taskDialog.sourceNote', { source: source }) : '',
            closeLabel: tr('taskDialog.close'),
            blocked: busy,
            onClose: requestClose
          }),
          h('div', { className: 'tb-dialog-body' },
            confirmDiscard ? h('div', { className: 'tb-discard-hint', role: 'alert' },
              h('span', { className: 'tb-hint-text' }, tr('taskDialog.discardHint')),
              h('button', { type: 'button', className: 'tb-btn tb-btn-sm tb-btn-danger', onClick: props.onClose }, tr('taskDialog.discard')),
              h('button', { type: 'button', className: 'tb-btn tb-btn-sm tb-btn-ghost', onClick: function () { setConfirmDiscard(false); } }, tr('taskDialog.keepEditing'))) : null,
            error ? h('div', { className: 'tb-alert' + (errorCode === 'conflict' ? ' tb-alert-with-action' : ''), role: 'alert' },
              h('span', { className: 'tb-alert-text' }, error),
              errorCode === 'conflict' ? h('button', {
                type: 'button',
                className: 'tb-btn tb-btn-sm tb-alert-action',
                onClick: reloadLatest
              }, tr('taskDialog.reloadLatest')) : null) : null,
            h('label', { className: 'tb-field' },
              h('span', { className: 'tb-label' }, tr('taskDialog.title')),
              h('input', {
                id: 'tb-task-title',
                className: 'tb-input tb-title-input',
                type: 'text',
                value: title,
                maxLength: MAX_TITLE,
                placeholder: tr('taskDialog.titlePlaceholder'),
                autoFocus: true,
                disabled: busy,
                onChange: function (event) {
                  setTitle(event.target.value);
                  if (error) setError('');
                  if (errorCode) setErrorCode('');
                  if (confirmDiscard) setConfirmDiscard(false);
                }
              })),
            h('label', { className: 'tb-field' },
              h('span', { className: 'tb-label' }, tr('taskDialog.notes')),
              h('textarea', {
                id: 'tb-task-notes',
                className: 'tb-textarea',
                rows: 4,
                value: notes,
                maxLength: MAX_NOTES,
                placeholder: tr('taskDialog.notesPlaceholder'),
                disabled: busy,
                onChange: function (event) {
                  setNotes(event.target.value);
                  if (error) setError('');
                  if (errorCode) setErrorCode('');
                  if (confirmDiscard) setConfirmDiscard(false);
                }
              })),
            h('div', { className: 'tb-form-row' },
              h('label', { className: 'tb-field' },
                h('span', { className: 'tb-label' }, tr('taskDialog.startDate')),
                h('input', {
                  id: 'tb-task-start',
                  className: 'tb-input tb-date-input',
                  type: 'date',
                  value: startRaw,
                  max: endRaw || undefined,
                  disabled: busy,
                  onChange: function (event) {
                    setStartRaw(event.target.value);
                    if (error) setError('');
                    if (errorCode) setErrorCode('');
                    if (confirmDiscard) setConfirmDiscard(false);
                  }
                })),
              h('label', { className: 'tb-field' },
                h('span', { className: 'tb-label' }, tr('taskDialog.endDate')),
                h('input', {
                  id: 'tb-task-end',
                  className: 'tb-input tb-date-input',
                  type: 'date',
                  value: endRaw,
                  min: startRaw || undefined,
                  disabled: busy,
                  onChange: function (event) {
                    setEndRaw(event.target.value);
                    if (error) setError('');
                    if (errorCode) setErrorCode('');
                    if (confirmDiscard) setConfirmDiscard(false);
                  }
                }))),
            h('div', { className: 'tb-form-row' },
              h('label', { className: 'tb-field' },
                h('span', { className: 'tb-label' }, tr('taskDialog.status')),
                h('select', {
                  id: 'tb-task-status',
                  className: 'tb-select',
                  value: status,
                  disabled: busy,
                  onChange: function (event) {
                    setStatus(event.target.value);
                    if (confirmDiscard) setConfirmDiscard(false);
                  }
                }, statusOptions())),
              h('label', { className: 'tb-field' },
                h('span', { className: 'tb-label' }, tr('taskDialog.priority')),
                h('select', {
                  id: 'tb-task-priority',
                  className: 'tb-select',
                  value: priority,
                  disabled: busy,
                  onChange: function (event) {
                    setPriority(event.target.value);
                    if (confirmDiscard) setConfirmDiscard(false);
                  }
                }, priorityOptions()))),
            editing && deleteArmed ? h('div', { className: 'tb-delete-hint', role: 'status' }, tr('taskDialog.deleteHint')) : null),
          h('div', { className: 'tb-dialog-foot' },
            editing ? h('button', {
              type: 'button',
              className: 'tb-btn tb-btn-danger',
              disabled: busy,
              onClick: deleteTask
            }, busyKind === 'delete' ? h(Spinner, { size: 12 }) : h(IconTrash, { size: 13 }),
            busyKind === 'delete' ? tr('taskDialog.deleting') : tr(deleteArmed ? 'taskDialog.confirmDelete' : 'taskDialog.delete')) : null,
            h('span', { className: 'tb-foot-spacer' }),
            h('button', {
              type: 'button',
              className: 'tb-btn tb-btn-ghost',
              disabled: busy,
              onClick: requestClose
            }, tr('taskDialog.cancel')),
            h('button', {
              type: 'submit',
              className: 'tb-btn tb-btn-primary',
              disabled: busy
            }, busyKind === 'save' ? h(Spinner, { size: 12 }) : null,
            busyKind === 'save'
              ? tr(editing ? 'taskDialog.saving' : 'taskDialog.creating')
              : tr(editing ? 'taskDialog.save' : 'taskDialog.create')))));
    }

    function SplitDialog(props) {
      useLocaleRevision();
      var store = props.store;
      var state = useTodoStore(store);
      var stepState = React.useState('input');
      var step = stepState[0], setStep = stepState[1];
      var planState = React.useState('');
      var plan = planState[0], setPlan = planState[1];
      var granState = React.useState('standard');
      var granularity = granState[0], setGranularity = granState[1];
      var draftsState = React.useState([]);
      var drafts = draftsState[0], setDrafts = draftsState[1];
      var modelState = React.useState('');
      var modelName = modelState[0], setModelName = modelState[1];
      var errorState = React.useState('');
      var error = errorState[0], setError = errorState[1];
      var busyState = React.useState(false);
      var analyzing = busyState[0], setAnalyzing = busyState[1];
      var commitState = React.useState(false);
      var committing = commitState[0], setCommitting = commitState[1];
      var busy = analyzing || committing || state.pending > 0;
      var blocking = committing || state.pending > 0;
      var aliveRef = React.useRef(true);
      var abortRef = React.useRef(null);
      var confirmState = React.useState(false);
      var confirmDiscard = confirmState[0], setConfirmDiscard = confirmState[1];
      var dirty = step === 'input' ? plan.trim() !== '' : drafts.length > 0;

      React.useEffect(function () {
        aliveRef.current = true;
        return function () {
          aliveRef.current = false;
          if (abortRef.current) {
            abortRef.current.abort();
            abortRef.current = null;
          }
        };
      }, []);

      function analyze(event) {
        if (event) event.preventDefault();
        if (busy) return;
        var cleanPlan = plan.replace(/\r\n?/g, '\n').trim();
        if (cleanPlan.length < MIN_PLAN) { setError(tr('split.errPlanShort')); return; }
        if (cleanPlan.length > MAX_PLAN) { setError(tr('split.errPlanLong')); return; }
        setError('');
        setAnalyzing(true);
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        abortRef.current = controller;
        store.splitPlan(cleanPlan, granularity, controller ? controller.signal : undefined).then(function (res) {
          if (!aliveRef.current) return;
          abortRef.current = null;
          var tasks = res && res.draft && Array.isArray(res.draft.tasks) ? res.draft.tasks : [];
          if (tasks.length === 0) {
            setAnalyzing(false);
            setError(tr('error.ai-empty'));
            return;
          }
          setDrafts(cloneDrafts(tasks));
          setModelName(res && res.model && typeof res.model.model === 'string' ? res.model.model : '');
          setAnalyzing(false);
          setStep('preview');
        }).catch(function (err) {
          if (!aliveRef.current) return;
          abortRef.current = null;
          setAnalyzing(false);
          if (err && err.code === 'aborted') return;
          setError(localizedError(err));
        });
      }

      function updateDraft(key, patch) {
        setDrafts(function (current) {
          return current.map(function (item) { return item.key === key ? Object.assign({}, item, patch) : item; });
        });
        if (error) setError('');
      }

      function removeDraft(key) {
        setDrafts(function (current) { return current.filter(function (item) { return item.key !== key; }); });
        if (error) setError('');
      }

      function backToPlan() {
        if (busy) return;
        setError('');
        setStep('input');
      }

      function addAll() {
        if (busy) return;
        if (drafts.length === 0) { setError(tr('split.errNeedDraft')); return; }
        var clean;
        try {
          clean = cleanDraftInput(drafts);
        } catch (err) {
          setError(err && err.message ? err.message : tr('split.errNeedDraft'));
          return;
        }
        setError('');
        setCommitting(true);
        store.createTasks(clean).then(function (tasks) {
          setCommitting(false);
          store.showNotice(tr('split.added', { count: tasks.length }));
          props.onClose();
        }).catch(function (err) {
          setCommitting(false);
          setError(localizedError(err));
        });
      }

      function forceClose() {
        if (blocking) return;
        if (analyzing) {
          if (abortRef.current) abortRef.current.abort();
          abortRef.current = null;
          setAnalyzing(false);
        }
        props.onClose();
      }

      function requestClose() {
        if (blocking) return;
        if (!dirty || confirmDiscard) forceClose();
        else setConfirmDiscard(true);
      }

      var title = tr('split.title');
      var body;
      if (step === 'input') {
        body = h(React.Fragment, null,
          h('p', { className: 'tb-dialog-note tb-dialog-intro' }, tr('split.inputDesc')),
          h('label', { className: 'tb-field' },
            h('span', { className: 'tb-label' }, tr('split.planLabel')),
            h('textarea', {
              id: 'tb-split-plan',
              className: 'tb-textarea tb-split-textarea',
              rows: 8,
              value: plan,
              maxLength: MAX_PLAN,
              placeholder: tr('split.planPlaceholder'),
              disabled: busy,
              autoFocus: true,
              onChange: function (event) {
                setPlan(event.target.value);
                if (error) setError('');
                if (confirmDiscard) setConfirmDiscard(false);
              }
            }),
            h('div', { className: 'tb-plan-meta' },
              h('span', { className: 'tb-hint' }, tr('split.modelHint')),
              h('span', { className: 'tb-counter' }, tr('split.counter', { count: plan.length, max: MAX_PLAN })))),
          h('fieldset', { className: 'tb-fieldset', disabled: busy },
            h('legend', { className: 'tb-legend' }, tr('split.granularity')),
            h('div', { className: 'tb-seg' }, DRAFT_GRANULARITIES.map(function (option) {
              return h('label', { key: option.id, className: 'tb-seg-option' },
                h('input', {
                  type: 'radio',
                  className: 'tb-seg-input',
                  name: 'tb-split-granularity',
                  value: option.id,
                  checked: granularity === option.id,
                  onChange: function () { setGranularity(option.id); }
                }),
                h('span', { className: 'tb-seg-card' },
                  h('span', { className: 'tb-seg-title' }, tr('split.granularity.' + option.id)),
                  h('span', { className: 'tb-seg-hint' }, tr(option.hintKey))));
            }))),
          analyzing ? h('div', { className: 'tb-analyzing', role: 'status' },
            h(Spinner, { size: 14 }),
            h('span', null, tr('split.analyzing') + ' ' + tr('split.waitHint'))) : null);
      } else {
        body = h(React.Fragment, null,
          h('div', { className: 'tb-preview-note' },
            h(IconSparkles, { size: 15 }),
            h('span', null, tr('split.previewDesc', { count: drafts.length }))),
          h('p', { className: 'tb-model-meta' }, modelName ? tr('split.previewMeta', { model: modelName }) : tr('split.modelHint')),
          drafts.length === 0
            ? h('div', { className: 'tb-draft-empty' }, tr('split.draftEmpty'))
            : h('div', { className: 'tb-draft-list' }, drafts.map(function (item, index) {
              var number = index + 1;
              var titleId = 'tb-draft-title-' + item.key;
              var notesId = 'tb-draft-notes-' + item.key;
              return h('div', { className: 'tb-draft', key: item.key },
                h('div', { className: 'tb-draft-head' },
                  h('span', { className: 'tb-draft-num', 'aria-hidden': 'true' }, String(number)),
                  h('label', { className: 'tb-sr', htmlFor: titleId }, tr('split.draftTitle') + ' ' + number),
                  h('input', {
                    id: titleId,
                    className: 'tb-input tb-draft-title',
                    type: 'text',
                  value: item.title,
                  maxLength: MAX_TITLE,
                  placeholder: tr('split.draftTitle'),
                  autoFocus: index === 0,
                  disabled: busy,
                    onChange: function (event) { updateDraft(item.key, { title: event.target.value }); }
                  }),
                  h('select', {
                    className: 'tb-select tb-draft-priority',
                    value: item.priority,
                    'aria-label': tr('split.draftPriorityAria', { index: number }),
                    disabled: busy,
                    onChange: function (event) { updateDraft(item.key, { priority: event.target.value }); }
                  }, priorityOptions()),
                  h('button', {
                    type: 'button',
                    className: 'tb-icon-btn tb-icon-danger',
                    'aria-label': tr('split.remove', { index: number }),
                    title: tr('split.remove', { index: number }),
                    disabled: busy,
                    onClick: function () { removeDraft(item.key); }
                  }, h(IconX, { size: 14 }))),
                h('label', { className: 'tb-sr', htmlFor: notesId }, tr('split.draftNotes') + ' ' + number),
                h('textarea', {
                  id: notesId,
                  className: 'tb-textarea tb-draft-notes',
                  rows: 2,
                  value: item.notes,
                  maxLength: MAX_NOTES,
                  placeholder: tr('split.draftNotes'),
                  disabled: busy,
                  onChange: function (event) { updateDraft(item.key, { notes: event.target.value }); }
                }));
            })));
      }

      var footer = step === 'input'
        ? h(React.Fragment, null,
          h('span', { className: 'tb-foot-spacer' }),
          h('button', { type: 'button', className: 'tb-btn tb-btn-ghost', onClick: requestClose, disabled: blocking }, tr('split.cancel')),
          h('button', { type: 'submit', className: 'tb-btn tb-btn-primary', disabled: busy },
            analyzing ? h(Spinner, { size: 12 }) : h(IconSparkles, { size: 14 }),
            analyzing ? tr('split.analyzing') : tr('split.analyze')))
        : h(React.Fragment, null,
          h('button', { type: 'button', className: 'tb-btn tb-btn-ghost', onClick: backToPlan, disabled: busy }, tr('split.back')),
          h('span', { className: 'tb-foot-spacer' }),
          h('button', {
            type: 'button',
            className: 'tb-btn tb-btn-primary',
            onClick: addAll,
            disabled: busy || drafts.length === 0
          }, committing ? h(Spinner, { size: 12 }) : h(IconPlus, { size: 14 }),
          committing ? tr('split.adding') : tr('split.addAll', { count: drafts.length })));

      return h(DialogShell, { labelledBy: 'tb-split-dialog-title', blocked: blocking, wide: true, onClose: forceClose, onRequestClose: requestClose },
        h('form', {
          className: 'tb-dialog-form',
          onSubmit: step === 'input' ? analyze : function (event) { event.preventDefault(); addAll(); },
          noValidate: true,
          'aria-busy': busy ? 'true' : 'false'
        },
          h(DialogHeader, {
            id: 'tb-split-dialog-title',
            title: title,
            desc: step === 'input' ? '' : tr('split.previewTitle'),
            closeLabel: tr('taskDialog.close'),
            blocked: blocking,
            onClose: requestClose
          }),
          h('div', { className: 'tb-dialog-body' },
            confirmDiscard ? h('div', { className: 'tb-discard-hint', role: 'alert' },
              h('span', { className: 'tb-hint-text' }, tr('split.discardHint')),
              h('button', { type: 'button', className: 'tb-btn tb-btn-sm tb-btn-danger', onClick: forceClose }, tr('split.discard')),
              h('button', { type: 'button', className: 'tb-btn tb-btn-sm tb-btn-ghost', onClick: function () { setConfirmDiscard(false); } }, tr('split.keepEditing'))) : null,
            error ? h('div', { className: 'tb-alert', role: 'alert' }, error) : null,
            body),
          h('div', { className: 'tb-dialog-foot' }, footer)));
    }

    /* ---------------- gantt view ---------------- */

    function renderUnscheduledList(tasks, onEdit) {
      return h('div', { className: 'tb-gantt-unsched' },
        h('div', { className: 'tb-gantt-unsched-title' }, tr('gantt.unscheduled', { count: tasks.length })),
        h('p', { className: 'tb-gantt-unsched-hint' }, tr('gantt.unscheduledHint')),
        h('div', { className: 'tb-gantt-unsched-list' }, tasks.map(function (task) {
          return h('button', {
            key: task.id,
            type: 'button',
            className: 'tb-gantt-unsched-row',
            onClick: function () { onEdit(task); }
          },
            h('span', { className: 'tb-dot tb-dot-' + task.status, 'aria-hidden': 'true' }),
            h('span', { className: 'tb-gantt-unsched-name' }, task.title),
            h('span', { className: 'tb-gantt-unsched-status' }, statusLabel(task.status)));
        })));
    }

    function GanttView(props) {
      useLocaleRevision();
      var state = useTodoStore(props.store);
      var today = todayKey();
      var schedule = scheduleTasks(state.tasks);
      if (schedule.scheduled.length === 0) {
        return h('div', { className: 'tb-gantt' },
          h('div', { className: 'tb-gantt-empty', role: 'status' }, tr('gantt.empty')),
          schedule.unscheduled.length > 0 ? renderUnscheduledList(schedule.unscheduled, props.onEdit) : null);
      }
      var range = computeGanttRange(schedule.scheduled);
      var days = diffDays(range.end, range.start) + 1;
      var months = monthSpans(range.start, range.end, isZh());
      var todayOffset = diffDays(today, range.start);
      var showToday = todayOffset >= 0 && todayOffset < days;
      var innerWidth = GANTT_LABEL_WIDTH + days * GANTT_DAY_WIDTH;
      var dayCells = [];
      for (var i = 0; i < days; i++) {
        var key = addDays(range.start, i);
        var dow = new Date(key + 'T00:00:00').getDay();
        dayCells.push(h('span', {
          key: key,
          className: 'tb-gantt-day'
            + (dow === 0 || dow === 6 ? ' tb-gantt-day-weekend' : '')
            + (key === today ? ' tb-gantt-day-today' : '')
        }, String(Number(key.slice(8)))));
      }
      var rows = schedule.scheduled.map(function (task) {
        var barStart = task.startDate < range.start ? range.start : task.startDate;
        var barEnd = task.endDate || task.startDate;
        if (barEnd > range.end) barEnd = range.end;
        if (barEnd < barStart) barEnd = barStart;
        var offset = diffDays(barStart, range.start);
        var span = diffDays(barEnd, barStart) + 1;
        var overdue = isOverdue(task, today);
        var barTitle = task.startDate
          + (task.endDate && task.endDate !== task.startDate ? ' ~ ' + task.endDate : '')
          + ' · ' + task.title
          + (overdue ? ' · ' + tr('card.overdue') : '');
        return h('div', { className: 'tb-gantt-row', key: task.id },
          h('div', {
            className: 'tb-gantt-label',
            title: task.title,
            onClick: function () { props.onEdit(task); }
          },
            h('span', { className: 'tb-dot tb-dot-' + task.status, 'aria-hidden': 'true' }),
            h('span', { className: 'tb-gantt-label-text' }, task.title)),
          h('div', { className: 'tb-gantt-track' },
            h('div', {
              className: 'tb-gantt-bar tb-gantt-' + task.status + (overdue ? ' tb-gantt-overdue' : ''),
              style: {
                left: (offset * GANTT_DAY_WIDTH) + 'px',
                width: Math.max(span * GANTT_DAY_WIDTH, GANTT_DAY_WIDTH) + 'px'
              },
              title: barTitle,
              role: 'button',
              tabIndex: 0,
              'aria-label': task.endDate && task.endDate !== task.startDate
                ? tr('gantt.barAria', { title: task.title, start: task.startDate, end: task.endDate })
                : tr('gantt.barSingleAria', { title: task.title, start: task.startDate }),
              onClick: function () { props.onEdit(task); },
              onKeyDown: function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  props.onEdit(task);
                }
              }
            }, task.title)));
      });
      return h('div', { className: 'tb-gantt' },
        range.clamped ? h('div', { className: 'tb-gantt-note', role: 'status' }, tr('gantt.rangeTooLong')) : null,
        h('div', { className: 'tb-gantt-scroll' },
          h('div', { className: 'tb-gantt-inner', style: { width: innerWidth + 'px' } },
            h('div', { className: 'tb-gantt-head' },
              h('div', { className: 'tb-gantt-months' },
                h('div', { className: 'tb-gantt-corner' }, '\u00a0'),
                months.map(function (span) {
                  return h('div', {
                    key: span.key,
                    className: 'tb-gantt-month',
                    style: { width: (span.days * GANTT_DAY_WIDTH) + 'px' }
                  }, span.label);
                })),
              h('div', { className: 'tb-gantt-days' },
                h('div', { className: 'tb-gantt-corner' }, '\u00a0'),
                dayCells)),
            h('div', { className: 'tb-gantt-body' },
              showToday ? h('div', {
                className: 'tb-gantt-todayline',
                style: { left: (GANTT_LABEL_WIDTH + todayOffset * GANTT_DAY_WIDTH + GANTT_DAY_WIDTH / 2 - 1) + 'px' },
                title: tr('gantt.todayAria'),
                'aria-hidden': 'true'
              }) : null,
              rows))),
        schedule.unscheduled.length > 0 ? renderUnscheduledList(schedule.unscheduled, props.onEdit) : null);
    }

    /* ---------------- main page ---------------- */

    function TodoPage(props) {
      useLocaleRevision();
      var store = props.store;
      var state = useTodoStore(store);
      var modalState = React.useState(null);
      var taskDialog = modalState[0], setTaskDialog = modalState[1];
      var splitState = React.useState(false);
      var splitOpen = splitState[0], setSplitOpen = splitState[1];
      var dialogKeyRef = React.useRef(0);
      var newTaskBtnRef = React.useRef(null);

      function openCreate(defaultStatus) {
        if (state.status !== 'ready' || state.pending > 0) return;
        dialogKeyRef.current += 1;
        setTaskDialog({ key: 'task-' + dialogKeyRef.current, mode: 'create', defaultStatus: defaultStatus || 'todo', deleteArmed: false });
      }

      function openEdit(task) {
        if (state.pending > 0) return;
        dialogKeyRef.current += 1;
        setTaskDialog({ key: 'task-' + dialogKeyRef.current, mode: 'edit', task: task, deleteArmed: false });
      }

      function requestDelete(task) {
        if (state.pending > 0) return;
        dialogKeyRef.current += 1;
        setTaskDialog({ key: 'task-' + dialogKeyRef.current, mode: 'edit', task: task, deleteArmed: true });
      }

      function closeTaskDialog() {
        setTaskDialog(null);
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(function () {
            if (newTaskBtnRef.current && typeof newTaskBtnRef.current.focus === 'function') {
              newTaskBtnRef.current.focus();
            }
          });
        }
      }

      function openSplit() {
        if (state.status !== 'ready' || state.pending > 0) return;
        setSplitOpen(true);
      }

      function moveTask(task, status) {
        if (!task || task.status === status || state.pending > 0) return;
        store.updateTask(task.id, { status: status, expectedUpdatedAt: task.updatedAt }).then(function () {
          store.showNotice(tr('taskDialog.moved', { title: task.title, status: statusLabel(status) }));
        }).catch(function (err) {
          store.showNotice(localizedError(err), 'error');
        });
      }

      var counts = state.counts;
      var subtitle = state.status === 'ready' && counts.total > 0
        ? tr('page.subtitle', { todo: counts.todo, doing: counts.doing, done: counts.done })
        : tr('page.subtitleEmpty');
      var actionsDisabled = state.status !== 'ready' || state.pending > 0;

      var header = h('header', { className: 'tb-head' },
        h('div', { className: 'tb-mark', 'aria-hidden': 'true' }, h(IconBoard, { size: 18 })),
        h('div', { className: 'tb-head-text' },
          h('h1', { className: 'tb-page-title' }, tr('page.title')),
          h('div', { className: 'tb-page-sub' }, subtitle)),
        h('div', { className: 'tb-head-actions' },
          h('button', {
            type: 'button',
            id: 'tb-ai-split',
            className: 'tb-btn tb-btn-ai',
            onClick: openSplit,
            disabled: actionsDisabled
          }, h(IconSparkles, { size: 14 }), tr('page.aiSplit')),
          h('button', {
            type: 'button',
            id: 'tb-new-task',
            className: 'tb-btn tb-btn-primary',
            ref: newTaskBtnRef,
            onClick: function () { openCreate('todo'); },
            disabled: actionsDisabled
          }, h(IconPlus, { size: 14 }), tr('page.newTask'))));

      var body;
      if (state.status === 'loading') {
        body = h('div', { className: 'tb-page-empty', role: 'status' },
          h(Spinner, { size: 18 }),
          h('p', { className: 'tb-empty-desc' }, tr('page.loading')));
      } else if (state.status === 'error') {
        body = h(EmptyBlock, {
          error: true,
          title: tr('page.loadErrorTitle'),
          desc: localizedError(state.error),
          primaryLabel: tr('page.retry'),
          onPrimary: function () { store.refresh(); },
          busy: false
        });
      } else if (state.tasks.length === 0) {
        body = h(EmptyBlock, {
          title: tr('empty.title'),
          desc: tr('empty.desc'),
          primaryLabel: tr('page.newTask'),
          onPrimary: function () { openCreate('todo'); },
          secondaryLabel: tr('page.aiSplit'),
          onSecondary: openSplit,
          busy: actionsDisabled
        });
      } else {
        body = h(React.Fragment, null,
          h('section', { className: 'tb-section tb-section-board', 'aria-label': tr('section.board') },
            h('div', { className: 'tb-section-head' },
              h('h2', { className: 'tb-section-title' }, tr('section.board')),
              h('span', { className: 'tb-section-hint' }, tr('section.boardHint'))),
            h(Board, {
              store: store,
              state: state,
              onMove: moveTask,
              onEdit: openEdit,
              onDeleteRequest: requestDelete
            })),
          h('section', { className: 'tb-section tb-section-gantt', 'aria-label': tr('section.gantt') },
            h('div', { className: 'tb-section-head' },
              h('h2', { className: 'tb-section-title' }, tr('section.gantt')),
              h('span', { className: 'tb-section-hint' }, tr('section.ganttHint'))),
            h(GanttView, { store: store, state: state, onEdit: openEdit })));
      }

      var bodyClass = 'tb-body' + (state.status === 'ready' && state.tasks.length > 0 ? ' tb-stack' : '');
      return h('div', { className: 'tb-page' },
        h('div', { className: 'tb-page-card' },
          header,
          h(ProgressBar, { counts: counts }),
          h('div', { className: bodyClass }, body),
          state.notice ? h('div', {
            className: 'tb-toast' + (state.noticeTone === 'error' ? ' tb-toast-error' : ''),
            role: state.noticeTone === 'error' ? 'alert' : 'status',
            'aria-live': 'polite'
          }, state.notice) : null,
          taskDialog ? h(TaskDialog, {
            key: taskDialog.key,
            store: store,
            dialog: taskDialog,
            onClose: closeTaskDialog
          }) : null,
          splitOpen ? h(SplitDialog, { store: store, onClose: function () { setSplitOpen(false); } }) : null));
    }

    /* ---------------- styles ---------------- */

    var CSS = [
      '.tb-sr { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }',
      '.tb-svg { display: block; flex: none; }',
      '.tb-spinner { display: inline-block; flex: none; border: 1.6px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: tb-spin 0.8s linear infinite; }',
      '.tb-side-icon { display: inline-flex; align-items: center; justify-content: center; width: 100%; height: 100%; color: inherit; }',
      '.tb-side-count, .tb-side-count * { box-sizing: border-box; }',
      '.tb-side-count { display: inline-flex; align-items: center; justify-content: center; min-width: 19px; height: 19px; padding: 0 6px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 11px; font-weight: 650; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }',
      '.tb-side-count-zero { border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); font-weight: 550; }',
      '.tb-side-count-error { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.tb-side-count-loading { border-style: dashed; border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); font-weight: 550; }',
      '.tb-side-count-rail { min-width: 15px; height: 15px; padding: 0 3px; font-size: 9px; }',
      '.tb-page, .tb-page * { box-sizing: border-box; }',
      '.tb-page { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; padding: 18px 22px; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; line-height: 1.5; }',
      '.tb-page-card { position: relative; flex: 1 1 auto; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-overlay); container-type: inline-size; container-name: tbpage; }',
      '.tb-head { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 10px; min-height: 61px; padding: 12px 14px 12px 18px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }',
      '.tb-mark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }',
      '.tb-head-text { flex: 1 1 200px; min-width: 0; }',
      '.tb-page-title { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.25; color: var(--dsw-alias-label-primary); }',
      '.tb-page-sub { margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }',
      '.tb-head-actions { flex: none; display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-left: auto; }',
      '.tb-progress { flex: none; height: 3px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }',
      '.tb-progress-fill { height: 100%; background: var(--dsw-alias-state-success-primary); transition: width 0.25s ease; }',
      '.tb-body { flex: 1 1 auto; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }',
      '.tb-body.tb-stack { overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; }',
      '.tb-section { flex: none; min-width: 0; }',
      '.tb-section-head { display: flex; align-items: baseline; gap: 8px; padding: 10px 16px 0; }',
      '.tb-section-title { margin: 0; font-size: 12px; font-weight: 650; line-height: 1.4; letter-spacing: 0.02em; color: var(--dsw-alias-label-primary); }',
      '.tb-section-hint { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }',
      '.tb-section-gantt { margin-top: 4px; border-top: 1px solid var(--dsw-alias-border-l1); }',
      '.tb-page-empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 44px 24px; text-align: center; }',
      '.tb-empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; padding: 42px 24px; text-align: center; }',
      '.tb-empty-icon { display: inline-flex; align-items: center; justify-content: center; width: 52px; height: 52px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary); }',
      '.tb-empty-icon-error { color: var(--dsw-alias-state-error-primary); }',
      '.tb-empty-title { margin: 2px 0 0; font-size: 16px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.tb-empty-desc { margin: 0; max-width: 460px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 1.65; overflow-wrap: anywhere; }',
      '.tb-empty-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; padding-top: 8px; }',
      '.tb-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; font-weight: 500; line-height: 1.2; white-space: nowrap; cursor: pointer; transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease; }',
      '.tb-btn:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.tb-btn:focus-visible, .tb-icon-btn:focus-visible, .tb-col-add:focus-visible, .tb-status-select:focus-visible, .tb-input:focus-visible, .tb-select:focus-visible, .tb-textarea:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.tb-btn:disabled { opacity: 0.55; cursor: default; }',
      '.tb-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-1); }',
      '.tb-btn-primary:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.tb-btn-ai { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1)); }',
      '.tb-btn-ai:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-1)); }',
      '.tb-btn-ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }',
      '.tb-btn-ghost:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }',
      '.tb-btn-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: transparent; }',
      '.tb-btn-danger:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); }',
      '.tb-btn-sm { min-height: 28px; padding: 0 9px; font-size: 11.5px; }',
      '.tb-icon-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; transition: background-color 0.15s ease, color 0.15s ease; }',
      '.tb-icon-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.tb-icon-btn:disabled { opacity: 0.45; cursor: default; }',
      '.tb-icon-danger:hover { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); }',
      '.tb-board { flex: 1 1 auto; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: start; min-width: 0; min-height: 0; padding: 10px 12px 14px; overflow: auto; }',
      '.tb-stack .tb-board { flex: none; overflow: visible; padding: 6px 12px 12px; }',
      '.tb-col { display: flex; flex-direction: column; gap: 7px; min-width: 0; min-height: 0; padding: 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); transition: border-color 0.15s ease, background-color 0.15s ease; }',
      '.tb-col-drop { border-color: var(--dsw-alias-brand-primary); border-style: dashed; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1)); }',
      '.tb-col-head { display: flex; align-items: center; gap: 6px; min-height: 26px; padding: 1px 2px 0 3px; }',
      '.tb-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; }',
      '.tb-dot-todo { background: var(--dsw-alias-state-idle-primary); }',
      '.tb-dot-doing { background: var(--dsw-alias-brand-primary); }',
      '.tb-dot-done { background: var(--dsw-alias-state-success-primary); }',
      '.tb-col-name { margin: 0; font-size: 12.5px; font-weight: 650; line-height: 1.3; color: var(--dsw-alias-label-primary); }',
      '.tb-col-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 10.5px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums; }',
      '.tb-col-add { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 25px; height: 25px; margin-left: auto; padding: 0; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.tb-col-add:hover { border-color: var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.tb-col-add[aria-expanded="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.tb-col-add:disabled { opacity: 0.45; cursor: default; }',
      '.tb-col-cards { display: flex; flex-direction: column; gap: 7px; flex: 1 1 auto; min-height: 70px; border-radius: 9px; }',
      '.tb-col-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 70px; padding: 14px 10px; border: 1px dashed var(--dsw-alias-border-l1); border-radius: 9px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.5; text-align: center; }',
      '.tb-col-empty span:first-child { font-weight: 550; }',
      '.tb-card { display: flex; flex-direction: column; gap: 6px; padding: 7px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-overlay); cursor: grab; transition: border-color 0.15s ease, opacity 0.15s ease, background-color 0.15s ease; }',
      '.tb-card:hover { border-color: var(--dsw-alias-border-l2); }',
      '.tb-card:active { cursor: grabbing; }',
      '.tb-card-dragging { opacity: 0.42; }',
      '.tb-card-head { display: flex; align-items: center; gap: 6px; min-height: 19px; min-width: 0; }',
      '.tb-priority { flex: none; display: inline-flex; align-items: center; padding: 2px 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 10.5px; font-weight: 600; line-height: 1.3; white-space: nowrap; }',
      '.tb-priority-high { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); color: var(--dsw-alias-state-error-primary); }',
      '.tb-priority-medium { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent); color: var(--dsw-alias-state-warn-primary); }',
      '.tb-priority-low { color: var(--dsw-alias-label-secondary); }',
      '.tb-source { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10.5px; line-height: 1.3; color: var(--dsw-alias-label-secondary); }',
      '.tb-grip { flex: none; display: inline-flex; align-items: center; justify-content: center; margin-left: auto; color: var(--dsw-alias-label-secondary); opacity: 0.52; }',
      '.tb-card-title { margin: 0; font-size: 12.5px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }',
      '.tb-card-notes { margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.tb-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-top: 6px; border-top: 1px solid var(--dsw-alias-border-l1); }',
      '.tb-status-select { min-width: 0; max-width: 104px; height: 24px; padding: 0 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 1.2; cursor: pointer; }',
      '.tb-status-select:hover { border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); }',
      '.tb-status-select:disabled { opacity: 0.55; cursor: default; }',
      '.tb-card-tools { display: inline-flex; align-items: center; gap: 1px; flex: none; }',
      '.tb-card-tools .tb-icon-btn { width: 24px; height: 24px; }',
      '.tb-card-done .tb-card-title { color: var(--dsw-alias-label-secondary); text-decoration: line-through; text-decoration-thickness: 1px; }',
      '.tb-card-done .tb-card-notes { opacity: 0.7; }',
      '.tb-quick-form { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 10px; background: var(--dsw-alias-bg-overlay); }',
      '.tb-quick-input { height: 32px; font-size: 12.5px; }',
      '.tb-quick-actions { display: flex; justify-content: flex-end; gap: 4px; }',
      '.tb-field-error { margin: 0; color: var(--dsw-alias-state-error-primary); font-size: 11.5px; line-height: 1.45; overflow-wrap: anywhere; }',
      '.tb-dialog { width: min(560px, calc(100vw - 32px)); max-width: none; max-height: min(88vh, 860px); margin: auto; padding: 0; overflow: hidden; border: 1px solid var(--dsw-alias-border-l2); border-radius: 16px; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); font-family: inherit; }',
      '.tb-dialog-wide { width: min(780px, calc(100vw - 32px)); }',
      '.tb-dialog::backdrop { background: var(--dsw-alias-label-primary); opacity: 0.28; }',
      '.tb-dialog-panel { display: flex; flex-direction: column; width: 100%; max-height: min(88vh, 860px); min-height: 0; margin: 0; }',
      '.tb-dialog-form { flex: 1 1 auto; display: flex; flex-direction: column; width: 100%; min-height: 0; margin: 0; overflow: hidden; }',
      '.tb-dialog-head { flex: none; display: flex; align-items: flex-start; gap: 10px; padding: 15px 18px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.tb-dialog-head-text { flex: 1 1 auto; min-width: 0; }',
      '.tb-dialog-title { margin: 0; font-size: 15px; font-weight: 650; line-height: 1.35; color: var(--dsw-alias-label-primary); }',
      '.tb-dialog-desc { margin: 4px 0 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }',
      '.tb-dialog-note { margin: 3px 0 0; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }',
      '.tb-dialog-intro { margin: 0; font-size: 12.5px; line-height: 1.65; }',
      '.tb-dialog-body { flex: 1 1 auto; display: flex; flex-direction: column; gap: 13px; min-height: 0; padding: 14px 18px 16px; overflow-y: auto; }',
      '.tb-dialog-foot { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 11px 18px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }',
      '.tb-foot-spacer { flex: 1 1 auto; }',
      '.tb-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
      '.tb-label, .tb-legend { margin: 0; padding: 0; font-size: 12px; font-weight: 550; color: var(--dsw-alias-label-primary); }',
      '.tb-input, .tb-select, .tb-textarea { width: 100%; min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; line-height: 1.5; outline: none; }',
      '.tb-input, .tb-select { height: 36px; padding: 0 10px; }',
      '.tb-textarea { padding: 8px 10px; line-height: 1.6; resize: vertical; }',
      '.tb-input::placeholder, .tb-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.72; }',
      '.tb-input:focus, .tb-select:focus, .tb-textarea:focus { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary); }',
      '.tb-input:disabled, .tb-select:disabled, .tb-textarea:disabled { opacity: 0.62; cursor: default; }',
      '.tb-title-input { font-size: 13.5px; font-weight: 550; }',
      '.tb-form-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }',
      '.tb-alert { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }',
      '.tb-alert-text { flex: 1 1 auto; min-width: 0; }',
      '.tb-alert-action { flex: none; min-height: 27px; padding: 0 9px; font-size: 11.5px; }',
      '.tb-discard-hint { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; padding: 8px 10px; border: 1px dashed color-mix(in srgb, var(--dsw-alias-state-warn-primary) 55%, transparent); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, transparent); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.5; }',
      '.tb-hint-text { flex: 1 1 auto; min-width: 0; }',
      '.tb-discard-hint .tb-btn { min-height: 27px; padding: 0 9px; font-size: 11.5px; }',
      '.tb-delete-hint { padding: 7px 9px; border: 1px dashed color-mix(in srgb, var(--dsw-alias-state-error-primary) 55%, transparent); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, transparent); color: var(--dsw-alias-state-error-primary); font-size: 11.5px; line-height: 1.5; }',
      '.tb-split-textarea { min-height: 170px; }',
      '.tb-plan-meta { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 10px; }',
      '.tb-hint { font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }',
      '.tb-counter { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }',
      '.tb-fieldset { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin: 0; padding: 0; border: 0; }',
      '.tb-seg { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }',
      '.tb-seg-option { position: relative; display: block; min-width: 0; cursor: pointer; }',
      '.tb-seg-input { position: absolute; width: 1px; height: 1px; margin: 0; opacity: 0; pointer-events: none; }',
      '.tb-seg-card { display: flex; flex-direction: column; gap: 2px; height: 100%; padding: 8px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); }',
      '.tb-seg-title { font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }',
      '.tb-seg-hint { font-size: 10.5px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }',
      '.tb-seg-input:checked + .tb-seg-card { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-base)); }',
      '.tb-seg-input:focus-visible + .tb-seg-card { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.tb-seg-input:disabled + .tb-seg-card { opacity: 0.6; cursor: default; }',
      '.tb-analyzing { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; }',
      '.tb-analyzing .tb-spinner { margin-top: 2px; }',
      '.tb-preview-note { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; }',
      '.tb-preview-note .tb-svg { margin-top: 2px; color: var(--dsw-alias-brand-primary); }',
      '.tb-model-meta { margin: -4px 0 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.tb-draft-list { display: flex; flex-direction: column; gap: 9px; }',
      '.tb-draft { display: flex; flex-direction: column; gap: 7px; padding: 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }',
      '.tb-draft-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }',
      '.tb-draft-num { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 10.5px; font-weight: 650; line-height: 1; font-variant-numeric: tabular-nums; }',
      '.tb-draft-title { flex: 1 1 180px; height: 32px; font-weight: 550; }',
      '.tb-draft-priority { flex: none; width: 100px; height: 32px; padding: 0 5px; }',
      '.tb-draft-notes { min-height: 52px; font-size: 12px; }',
      '.tb-draft-empty { padding: 20px 12px; border: 1px dashed var(--dsw-alias-border-l1); border-radius: 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; text-align: center; }',
      '.tb-toast { position: absolute; left: 50%; bottom: 16px; z-index: 10; max-width: min(86%, 520px); padding: 7px 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.45; text-align: center; pointer-events: none; overflow-wrap: anywhere; transform: translateX(-50%); }',
      '.tb-toast-error { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.tb-dates { flex: none; display: inline-flex; align-items: center; padding: 2px 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 10px; font-weight: 550; line-height: 1.3; white-space: nowrap; font-variant-numeric: tabular-nums; }',
      '.tb-dates-overdue { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); color: var(--dsw-alias-state-error-primary); }',
      '.tb-date-input { font-variant-numeric: tabular-nums; }',
      '.tb-gantt { flex: 1 1 auto; display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; padding: 12px 14px 16px; overflow: hidden; }',
      '.tb-stack .tb-gantt { flex: none; overflow: visible; padding: 6px 14px 14px; }',
      '.tb-gantt-note { flex: none; padding: 7px 10px; border: 1px dashed color-mix(in srgb, var(--dsw-alias-state-warn-primary) 55%, transparent); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, transparent); color: var(--dsw-alias-label-primary); font-size: 11.5px; line-height: 1.5; }',
      '.tb-gantt-scroll { flex: 1 1 auto; min-width: 0; min-height: 0; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }',
      '.tb-stack .tb-gantt-scroll { flex: none; max-height: min(56vh, 480px); }',
      '.tb-gantt-inner { position: relative; min-width: 100%; }',
      '.tb-gantt-head { position: sticky; top: 0; z-index: 4; background: var(--dsw-alias-bg-layer-1); }',
      '.tb-gantt-months { display: flex; align-items: stretch; height: 26px; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.tb-gantt-corner { flex: none; width: 180px; height: 100%; position: sticky; left: 0; z-index: 5; background: var(--dsw-alias-bg-layer-1); border-right: 1px solid var(--dsw-alias-border-l1); }',
      '.tb-gantt-month { flex: none; display: flex; align-items: center; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding: 0 6px; border-left: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); font-size: 11.5px; font-weight: 600; line-height: 26px; }',
      '.tb-gantt-days { display: flex; align-items: stretch; height: 24px; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.tb-gantt-day { flex: none; width: 26px; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 24px; font-variant-numeric: tabular-nums; }',
      '.tb-gantt-day-weekend { background: color-mix(in srgb, var(--dsw-alias-label-secondary) 8%, transparent); }',
      '.tb-gantt-day-today { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent); color: var(--dsw-alias-brand-primary); font-weight: 700; }',
      '.tb-gantt-body { position: relative; }',
      '.tb-gantt-row { display: flex; align-items: stretch; height: 36px; border-top: 1px solid var(--dsw-alias-border-l1); }',
      '.tb-gantt-row:first-child { border-top: none; }',
      '.tb-gantt-label { flex: none; position: sticky; left: 0; z-index: 2; width: 180px; display: flex; align-items: center; gap: 6px; padding: 0 8px 0 10px; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); cursor: pointer; overflow: hidden; }',
      '.tb-gantt-label:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.tb-gantt-label-text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 550; line-height: 1.35; }',
      '.tb-gantt-track { position: relative; flex: 1 1 auto; min-width: 0; height: 100%; background-image: repeating-linear-gradient(90deg, transparent 0, transparent 25px, var(--dsw-alias-border-l1) 25px, var(--dsw-alias-border-l1) 26px); }',
      '.tb-gantt-bar { position: absolute; top: 7px; height: 22px; display: flex; align-items: center; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 11px; font-weight: 550; line-height: 22px; cursor: pointer; transition: filter 0.15s ease; }',
      '.tb-gantt-bar:hover { filter: brightness(0.97); }',
      '.tb-gantt-bar:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.tb-gantt-todo { border-color: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 14%, var(--dsw-alias-bg-layer-1)); }',
      '.tb-gantt-doing { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, var(--dsw-alias-bg-layer-1)); }',
      '.tb-gantt-done { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 22%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-secondary); text-decoration: line-through; }',
      '.tb-gantt-overdue { border-color: var(--dsw-alias-state-error-primary); }',
      '.tb-gantt-todayline { position: absolute; top: 0; bottom: 0; z-index: 3; width: 2px; background: var(--dsw-alias-brand-primary); opacity: 0.85; pointer-events: none; }',
      '.tb-gantt-empty { flex: none; padding: 26px 18px; border: 1px dashed var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 1.65; text-align: center; }',
      '.tb-gantt-unsched { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }',
      '.tb-gantt-unsched-title { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.tb-gantt-unsched-hint { margin: 0; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }',
      '.tb-gantt-unsched-list { display: flex; flex-direction: column; gap: 4px; max-height: 180px; overflow-y: auto; }',
      '.tb-gantt-unsched-row { display: flex; align-items: center; gap: 7px; width: 100%; padding: 5px 7px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 1.4; text-align: left; cursor: pointer; }',
      '.tb-gantt-unsched-row:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.tb-gantt-unsched-row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.tb-gantt-unsched-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.tb-gantt-unsched-status { flex: none; color: var(--dsw-alias-label-secondary); font-size: 11px; }',
      '@keyframes tb-spin { to { transform: rotate(360deg); } }',
      '@media (max-width: 820px) { .tb-page { padding: 12px 14px; } }',
      '@media (max-width: 640px) { .tb-page { padding: 8px; } .tb-page-card { border-radius: 14px; } .tb-head { padding: 10px 10px 10px 13px; } }',
      '@media (max-width: 560px) { .tb-dialog, .tb-dialog-wide { width: calc(100vw - 16px); } .tb-form-row { grid-template-columns: 1fr; } .tb-seg { grid-template-columns: 1fr; } .tb-seg-card { flex-direction: row; align-items: baseline; gap: 6px; } .tb-dialog-head { padding: 12px 13px 10px; } .tb-dialog-body { padding: 12px 13px 14px; } .tb-dialog-foot { padding: 10px 13px; } }',
      '@container tbpage (max-width: 820px) { .tb-head-actions { flex-wrap: nowrap; } }',
      '@container tbpage (max-width: 700px) { .tb-board { grid-template-columns: 1fr; gap: 10px; padding: 12px 12px 18px; } .tb-col-cards { min-height: 58px; } .tb-col-empty { min-height: 62px; } }',
      '@container tbpage (max-width: 520px) { .tb-head { padding: 10px 10px 10px 12px; } .tb-head-actions { width: 100%; flex-wrap: wrap; } .tb-head-actions .tb-btn { flex: 1 1 auto; } .tb-board { padding: 10px 9px 16px; } .tb-gantt { padding: 10px 10px 14px; } .tb-section-head { padding: 9px 12px 0; } }',
      '@media (prefers-reduced-motion: reduce) { .tb-spinner { animation: none !important; } .tb-btn, .tb-icon-btn, .tb-card, .tb-col, .tb-progress-fill { transition: none !important; } }'
    ].join('\n');

    /* ---------------- activation ---------------- */

    function apply(ctx) {
      C = ctx;
      T = ctx.locale && typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null;

      ctx.effect(function () {
        return ctx.locale && typeof ctx.locale.register === 'function'
          ? ctx.locale.register(NS, { zh: zhDict, en: enDict })
          : undefined;
      }, 'todo-board: dictionaries');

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
      }, 'todo-board: styles');

      var store = createTodoStore();
      ctx.effect(function () {
        return function () { store.dispose(); };
      }, 'todo-board: store');

      ctx.slots.inject('sidebar.panellist', function () {
        return ctx.slots.register({
          name: 'sidebar.panellist',
          id: ROW_ID,
          order: SIDEBAR_ORDER,
          label: function () { return tr('sidebar.label'); }
        }, SidebarIcon);
      });

      ctx.slots.inject('sidebar.panellist.trailing', function () {
        return ctx.slots.register({
          name: 'sidebar.panellist.trailing',
          id: ROW_ID,
          order: 0
        }, function TodoSidebarBadge(props) {
          return h(SidebarBadge, { store: store, wide: props.wide, active: props.active });
        });
      });

      ctx.slots.inject('main', function () {
        return ctx.slots.register({
          name: 'main',
          key: ROW_ID
        }, function TodoMain() {
          return h(TodoPage, { store: store });
        });
      });
    }

    return {
      inject: ['slots', 'locale'],
      apply: apply,
      __test__: {
        ROW_ID: ROW_ID,
        SIDEBAR_ORDER: SIDEBAR_ORDER,
        POLL_MS: POLL_MS,
        MAX_TITLE: MAX_TITLE,
        MAX_NOTES: MAX_NOTES,
        MIN_PLAN: MIN_PLAN,
        MAX_PLAN: MAX_PLAN,
        DRAFT_GRANULARITIES: DRAFT_GRANULARITIES,
        GANTT_DAY_WIDTH: GANTT_DAY_WIDTH,
        GANTT_LABEL_WIDTH: GANTT_LABEL_WIDTH,
        GANTT_MAX_DAYS: GANTT_MAX_DAYS,
        countTasks: countTasks,
        groupTasks: groupTasks,
        cloneDrafts: cloneDrafts,
        cleanDraftInput: cleanDraftInput,
        parseDateKey: parseDateKey,
        addDays: addDays,
        diffDays: diffDays,
        todayKey: todayKey,
        isOverdue: isOverdue,
        scheduleTasks: scheduleTasks,
        computeGanttRange: computeGanttRange,
        monthSpans: monthSpans,
        localizedError: localizedError,
        tr: tr,
        dictionaries: { zh: zhDict, en: enDict }
      }
    };
  }
});
