/**
 * @local/pomodoro-timer — browser half.
 *
 * A Pomodoro timer card in the Session panel beside the conversation
 * (slot `conversation.session.panel.section`), featuring a numeric dial.
 * Everything lives client-side: timer state and settings persist to
 * localStorage, the ticker is timestamp-based so it stays correct across tab
 * throttling and system sleep, and a `storage` listener keeps multiple tabs
 * in sync.
 *
 * Hand-written plain-script factory source; no build step. The module id must
 * equal the installed package name verbatim.
 */
window.__ModuleLoader__.load({
  id: '@local/pomodoro-timer',
  factory: function (require) {
    'use strict';

    var React = require('react');
    var h = React.createElement;

    var PACKAGE_NAME = '@local/pomodoro-timer';
    var NS = 'pomodoro';
    var STORE_KEY = PACKAGE_NAME + ':v1';
    var CSS_ID = 'client';
    var SLOT = 'conversation.session.panel.section';
    var ROW_ID = 'pomodoro-timer';
    var COLLAPSED_KEY = PACKAGE_NAME + ':collapsed';
    var FOCUS_PRESETS = [60, 40, 30, 15];

    /* ---------------- dictionaries ---------------- */

    var zhDict = {
      'card.title': '番茄时钟',
      'preset.label': '专注时长',
      'preset.suffix': ' min',
      'phase.focus': '专注',
      'phase.short': '短休息',
      'phase.long': '长休息',
      'btn.start': '开始',
      'btn.pause': '暂停',
      'btn.skip': '跳过当前阶段',
      'btn.reset': '重置当前阶段',
      'btn.settings': '设置',
      'btn.collapse': '折叠卡片',
      'btn.expand': '展开卡片',
      'status.running': '计时中',
      'status.paused': '已暂停',
      'today': '今日',
      'settings.focus': '专注',
      'settings.short': '短休息',
      'settings.long': '长休息',
      'settings.longEvery': '长休息间隔',
      'settings.autoAdvance': '自动进入下一阶段',
      'settings.sound': '提示音',
      'settings.notify': '系统通知',
      'settings.notifyDenied': '浏览器已拒绝通知权限',
      'settings.minutes': 'min',
      'settings.everyUnit': '个专注后',
      'settings.cyclesUnit': 'focuses',
      'notify.focusDone': '专注完成',
      'notify.breakDone': '休息结束',
      'notify.body.focus': '开始 {m} 分钟专注',
      'notify.body.break': '开始 {m} 分钟休息',
      'aria.time': '番茄钟倒计时',
      'aria.cycle': '本轮循环进度'
    };

    var enDict = {
      'card.title': 'Pomodoro',
      'preset.label': 'Focus length',
      'preset.suffix': ' min',
      'phase.focus': 'Focus',
      'phase.short': 'Short break',
      'phase.long': 'Long break',
      'btn.start': 'Start',
      'btn.pause': 'Pause',
      'btn.skip': 'Skip current phase',
      'btn.reset': 'Reset current phase',
      'btn.settings': 'Settings',
      'btn.collapse': 'Collapse card',
      'btn.expand': 'Expand card',
      'status.running': 'Running',
      'status.paused': 'Paused',
      'today': 'Today',
      'settings.focus': 'Focus',
      'settings.short': 'Short break',
      'settings.long': 'Long break',
      'settings.longEvery': 'Long break every',
      'settings.autoAdvance': 'Auto-advance to next phase',
      'settings.sound': 'Chime',
      'settings.notify': 'System notifications',
      'settings.notifyDenied': 'The browser blocked notification permission',
      'settings.minutes': 'min',
      'settings.everyUnit': 'focus sessions',
      'settings.cyclesUnit': 'focuses',
      'notify.focusDone': 'Focus complete',
      'notify.breakDone': 'Break over',
      'notify.body.focus': 'Start a {m}-minute focus session',
      'notify.body.break': 'Start a {m}-minute break',
      'aria.time': 'Pomodoro countdown',
      'aria.cycle': 'Cycle progress'
    };

    /* ---------------- translation ---------------- */

    var C = null; // client context, assigned in apply

    function tr(key, params) {
      // Panel copy is fixed to Chinese; unit strings in zhDict stay in English
      // by design (min / focuses), independent of the host UI locale.
      var str = Object.prototype.hasOwnProperty.call(zhDict, key) ? zhDict[key] : (enDict[key] || key);
      if (params) {
        for (var name in params) {
          if (Object.prototype.hasOwnProperty.call(params, name)) {
            str = str.split('{' + name + '}').join(String(params[name]));
          }
        }
      }
      return str;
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

    /* ---------------- settings & state ---------------- */

    function defaultSettings() {
      return { focusMin: 30, shortMin: 5, longMin: 15, longEvery: 4, autoAdvance: true, sound: true, notify: false };
    }

    function nearestFocusPreset(minutes) {
      var best = FOCUS_PRESETS[0];
      var bestDist = Math.abs(minutes - best);
      for (var i = 1; i < FOCUS_PRESETS.length; i++) {
        var d = Math.abs(minutes - FOCUS_PRESETS[i]);
        if (d < bestDist) { best = FOCUS_PRESETS[i]; bestDist = d; }
      }
      return best;
    }

    function todayKey() {
      var d = new Date();
      var m = d.getMonth() + 1;
      var day = d.getDate();
      return d.getFullYear() + '-' + (m < 10 ? '0' + m : '' + m) + '-' + (day < 10 ? '0' + day : '' + day);
    }

    var settings = defaultSettings();
    var state = {
      phase: 'focus',
      running: false,
      endsAt: 0,
      remainingMs: settings.focusMin * 60000,
      focusInCycle: 0,
      dateKey: todayKey(),
      todayCount: 0
    };

    function clampInt(value, min, max) {
      var n = Math.round(Number(value));
      if (!isFinite(n)) n = min;
      return Math.min(max, Math.max(min, n));
    }

    function durationMs(phase) {
      var minutes = phase === 'focus' ? settings.focusMin : (phase === 'short' ? settings.shortMin : settings.longMin);
      return Math.max(1, minutes) * 60000;
    }

    function phaseColorVar(phase) {
      return phase === 'focus'
        ? 'var(--dsw-alias-state-error-primary)'
        : (phase === 'short' ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-brand-primary)');
    }

    /* ---------------- store ---------------- */

    var listeners = [];

    function subscribe(fn) {
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    }

    function emit() {
      for (var i = 0; i < listeners.length; i++) {
        try { listeners[i](); } catch (e) { /* one broken listener must not silence the rest */ }
      }
    }

    function persist() {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, settings: settings, state: state }));
      } catch (e) { /* storage unavailable or full */ }
      emit();
    }

    function loadStored() {
      try {
        var raw = localStorage.getItem(STORE_KEY);
        if (!raw) return;
        var data = JSON.parse(raw);
        if (!data || data.v !== 1) return;
        if (data.settings && typeof data.settings === 'object') {
          settings.focusMin = nearestFocusPreset(clampInt(data.settings.focusMin, 1, 1440));
          settings.shortMin = clampInt(data.settings.shortMin, 1, 1440);
          settings.longMin = clampInt(data.settings.longMin, 1, 1440);
          settings.longEvery = clampInt(data.settings.longEvery, 1, 99);
          settings.autoAdvance = data.settings.autoAdvance !== false;
          settings.sound = data.settings.sound !== false;
          settings.notify = data.settings.notify === true &&
            typeof Notification !== 'undefined' && Notification.permission === 'granted';
        }
        if (data.state && typeof data.state === 'object') {
          var s = data.state;
          if (s.phase === 'focus' || s.phase === 'short' || s.phase === 'long') state.phase = s.phase;
          state.running = s.running === true;
          state.endsAt = Number(s.endsAt) > 0 ? Number(s.endsAt) : 0;
          state.remainingMs = Number(s.remainingMs) > 0 ? Number(s.remainingMs) : 0;
          state.focusInCycle = Math.max(0, Math.round(Number(s.focusInCycle) || 0));
          state.dateKey = typeof s.dateKey === 'string' && s.dateKey ? s.dateKey : todayKey();
          state.todayCount = Math.max(0, Math.round(Number(s.todayCount) || 0));
        }
      } catch (e) { /* corrupted store: keep defaults */ }
    }

    /* ---------------- engine ---------------- */

    var tickTimer = null;
    var lastShownSec = -1;

    function rollDate() {
      var tk = todayKey();
      if (state.dateKey !== tk) {
        state.dateKey = tk;
        state.todayCount = 0;
      }
    }

    function storedEndsAtMatches(endsAt) {
      // CAS guard: only credit a phase completion when the persisted store
      // still carries the deadline this side is about to complete, so two
      // open tabs cannot double-count the same phase.
      try {
        var raw = localStorage.getItem(STORE_KEY);
        if (!raw) return true;
        var data = JSON.parse(raw);
        return !!(data && data.state && Number(data.state.endsAt) === endsAt);
      } catch (e) {
        return true;
      }
    }

    function completePhase(counted) {
      var finished = state.phase;
      var next;
      if (finished === 'focus') {
        if (counted) {
          rollDate();
          state.todayCount++;
          state.focusInCycle++;
        }
        next = state.focusInCycle >= settings.longEvery ? 'long' : 'short';
      } else {
        next = 'focus';
        if (finished === 'long') state.focusInCycle = 0;
      }
      state.phase = next;
      if (settings.autoAdvance) {
        state.running = true;
        state.endsAt = Date.now() + durationMs(next);
        state.remainingMs = durationMs(next);
      } else {
        state.running = false;
        state.endsAt = 0;
        state.remainingMs = durationMs(next);
      }
      announce(finished, next);
    }

    function settleExpired() {
      if (!state.running) return false;
      if (Date.now() < state.endsAt) return false;
      if (storedEndsAtMatches(state.endsAt)) {
        completePhase(true);
        return true;
      }
      // Another tab already completed this deadline; adopt its state.
      loadStored();
      return false;
    }

    function tick() {
      if (!state.running) { syncTicker(); return; }
      if (settleExpired()) {
        syncTicker();
        persist();
        return;
      }
      var sec = Math.ceil((state.endsAt - Date.now()) / 1000);
      if (sec !== lastShownSec) {
        lastShownSec = sec;
        emit();
      }
    }

    function syncTicker() {
      if (state.running && tickTimer === null) {
        tickTimer = window.setInterval(tick, 250);
      } else if (!state.running && tickTimer !== null) {
        window.clearInterval(tickTimer);
        tickTimer = null;
        lastShownSec = -1;
      }
    }

    function settleAndSync() {
      var settled = settleExpired();
      syncTicker();
      if (settled) persist(); else emit();
    }

    /* ---------------- controls ---------------- */

    function startTimer() {
      if (state.running) return;
      ensureAudio();
      rollDate();
      if (state.remainingMs <= 0) state.remainingMs = durationMs(state.phase);
      state.running = true;
      state.endsAt = Date.now() + state.remainingMs;
      syncTicker();
      persist();
    }

    function pauseTimer() {
      if (!state.running) return;
      state.remainingMs = Math.max(0, state.endsAt - Date.now());
      state.running = false;
      state.endsAt = 0;
      syncTicker();
      persist();
    }

    function toggleTimer() {
      if (state.running) pauseTimer(); else startTimer();
    }

    function skipPhase() {
      completePhase(false);
      syncTicker();
      persist();
    }

    function resetPhase() {
      state.running = false;
      state.endsAt = 0;
      state.remainingMs = durationMs(state.phase);
      syncTicker();
      persist();
    }

    function setDuration(key, value) {
      settings[key] = clampInt(value, 1, 1440);
      if (!state.running) state.remainingMs = durationMs(state.phase);
      persist();
    }

    function selectFocusPreset(value) {
      var m = clampInt(value, 1, 1440);
      settings.focusMin = m;
      // Preset choice applies immediately to the focus dial: a running timer
      // restarts running on the new length, a paused timer stays paused full.
      state.phase = 'focus';
      state.remainingMs = m * 60000;
      state.endsAt = state.running ? Date.now() + state.remainingMs : 0;
      syncTicker();
      persist();
    }

    function setLongEvery(value) {
      settings.longEvery = clampInt(value, 1, 99);
      persist();
    }

    function setAutoAdvance(on) {
      settings.autoAdvance = !!on;
      persist();
    }

    function setSound(on) {
      settings.sound = !!on;
      if (on) ensureAudio();
      persist();
    }

    function setNotify(on) {
      if (!on) {
        settings.notify = false;
        persist();
        return;
      }
      if (typeof Notification === 'undefined' || Notification.permission === 'denied') {
        settings.notify = false;
        persist();
        return;
      }
      if (Notification.permission === 'granted') {
        settings.notify = true;
        persist();
        return;
      }
      try {
        Notification.requestPermission().then(function (permission) {
          settings.notify = permission === 'granted';
          persist();
        }, function () {
          settings.notify = false;
          persist();
        });
      } catch (e) {
        settings.notify = false;
        persist();
      }
    }

    /* ---------------- chime ---------------- */

    var audioCtx = null;

    function ensureAudio() {
      try {
        if (!audioCtx) {
          var Ctor = window.AudioContext || window.webkitAudioContext;
          if (Ctor) audioCtx = new Ctor();
        }
        if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
          audioCtx.resume();
        }
      } catch (e) {
        audioCtx = null;
      }
    }

    function playChime(rising) {
      if (!settings.sound) return;
      try {
        if (!audioCtx) ensureAudio();
        if (!audioCtx) return;
        var t0 = audioCtx.currentTime + 0.02;
        var freqs = rising ? [659.25, 987.77] : [987.77, 659.25];
        for (var i = 0; i < freqs.length; i++) {
          var osc = audioCtx.createOscillator();
          var gain = audioCtx.createGain();
          var start = t0 + i * 0.18;
          osc.type = 'sine';
          osc.frequency.value = freqs[i];
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(start);
          osc.stop(start + 0.55);
        }
      } catch (e) { /* audio unavailable */ }
    }

    function announce(finished, next) {
      playChime(finished === 'focus');
      try {
        if (!settings.notify) return;
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
        var minutes = Math.max(1, Math.round(durationMs(next) / 60000));
        new Notification(finished === 'focus' ? tr('notify.focusDone') : tr('notify.breakDone'), {
          body: tr(next === 'focus' ? 'notify.body.focus' : 'notify.body.break', { m: minutes }),
          tag: 'pomodoro-timer'
        });
      } catch (e) { /* notifications unavailable */ }
    }

    /* ---------------- view ---------------- */

    function mmss(totalSec) {
      var sec = Math.max(0, totalSec);
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return (m < 10 ? '0' + m : '' + m) + ':' + (s < 10 ? '0' + s : '' + s);
    }

    // 60 minute/second bezel ticks precomputed once (major every 5).
    var DIAL_TICKS = [];
    for (var tickIdx = 0; tickIdx < 60; tickIdx++) {
      (function (i) {
        var major = i % 5 === 0;
        var angle = (i * 6) * Math.PI / 180;
        var rOuter = 96;
        var rInner = major ? 89 : 92;
        DIAL_TICKS.push(h('line', {
          key: 't' + i,
          x1: 100 + rInner * Math.sin(angle), y1: 100 - rInner * Math.cos(angle),
          x2: 100 + rOuter * Math.sin(angle), y2: 100 - rOuter * Math.cos(angle),
          stroke: major ? 'var(--dsw-alias-border-l2)' : 'var(--dsw-alias-border-l1)',
          strokeWidth: major ? 2 : 1.2,
          strokeLinecap: 'round'
        }));
      })(tickIdx);
    }

    function Dial(props) {
      var r = 80;
      var circ = 2 * Math.PI * r;
      var frac = props.frac;
      return h('svg', {
        className: 'pt-dial',
        viewBox: '0 0 200 200',
        role: 'timer',
        'aria-label': tr('aria.time')
      },
        h('g', { 'aria-hidden': true }, DIAL_TICKS),
        h('circle', {
          cx: 100, cy: 100, r: r, fill: 'none',
          stroke: 'var(--dsw-alias-border-l1)', strokeWidth: 7, 'aria-hidden': true
        }),
        h('circle', {
          className: 'pt-dial-arc',
          cx: 100, cy: 100, r: r, fill: 'none',
          stroke: props.color, strokeWidth: 7,
          strokeDasharray: circ, strokeDashoffset: circ * (1 - frac),
          strokeLinecap: 'round', transform: 'rotate(-90 100 100)', 'aria-hidden': true
        }),
        h('text', {
          className: 'pt-dial-phase', x: 100, y: 77, textAnchor: 'middle',
          style: { fill: props.color }
        }, props.phaseLabel),
        h('text', {
          className: 'pt-time', x: 100, y: 118, textAnchor: 'middle'
        }, props.timeText),
        h('text', {
          className: 'pt-dial-sub', x: 100, y: 142, textAnchor: 'middle',
          'aria-label': tr('aria.cycle')
        }, props.subText));
    }

    var GLYPH_PLAY = h('path', { d: 'M5.2 3.1 L12.9 8 L5.2 12.9 Z' });
    var GLYPH_PAUSE = h('g', null,
      h('rect', { x: 4.4, y: 3.4, width: 2.5, height: 9.2, rx: 0.9 }),
      h('rect', { x: 9.1, y: 3.4, width: 2.5, height: 9.2, rx: 0.9 }));
    var GLYPH_SKIP = h('g', null,
      h('path', { d: 'M4 3.4 L10.6 8 L4 12.6 Z' }),
      h('rect', { x: 11.3, y: 3.4, width: 1.9, height: 9.2, rx: 0.9 }));
    var GLYPH_RESET = h('g', null,
      h('path', { d: 'M13.1 8 A5.1 5.1 0 1 1 8 2.9', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
      h('path', { d: 'M8 0.7 L8 5.1 L11.5 2.9 Z', stroke: 'none' }));
    var GLYPH_SETTINGS = h('g', null,
      h('path', { d: 'M2.6 4.6 H13.4 M2.6 8 H13.4 M2.6 11.4 H13.4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      h('circle', { cx: 5.6, cy: 4.6, r: 1.7 }),
      h('circle', { cx: 10.4, cy: 8, r: 1.7 }),
      h('circle', { cx: 6.6, cy: 11.4, r: 1.7 }));

    function IconBtn(props) {
      var pressed = props.pressed === undefined ? undefined : !!props.pressed;
      return h('button', {
        type: 'button',
        className: 'pt-btn' + (pressed ? ' pt-btn-on' : ''),
        title: props.label,
        'aria-label': props.label,
        'aria-pressed': pressed,
        onClick: props.onClick
      }, h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'currentColor', 'aria-hidden': true }, props.glyph));
    }

    function Switch(props) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': !!props.checked,
        className: 'pt-switch',
        title: props.title || undefined,
        onClick: props.onClick
      },
        h('span', { className: 'pt-switch-track' + (props.checked ? ' pt-switch-track-on' : ''), 'aria-hidden': true },
          h('span', { className: 'pt-switch-knob' })),
        h('span', null, props.label));
    }

    function NumberField(props) {
      return h('label', { className: 'pt-field' },
        h('span', { className: 'pt-field-label' }, props.label),
        h('span', { className: 'pt-field-row' },
          h('input', {
            type: 'number',
            className: 'pt-number',
            min: props.min,
            max: props.max,
            step: 1,
            value: props.value,
            'aria-label': props.label,
            onChange: function (event) { props.onCommit(event.target.value); }
          }),
          props.unit ? h('span', { className: 'pt-field-unit' }, props.unit) : null));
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

    function PomodoroWidget(props) {
      var tickState = React.useState(0);
      var setTick = tickState[1];
      React.useEffect(function () {
        function bump() { setTick(function (n) { return n + 1; }); }
        var unsubscribe = subscribe(bump);
        bump();
        return unsubscribe;
      }, []);

      var openState = React.useState(false);
      var settingsOpen = openState[0];
      var setSettingsOpen = openState[1];

      var collapsePair = React.useState(readCollapsed);
      var collapsed = collapsePair[0];
      var setCollapsed = collapsePair[1];

      function toggleCollapsed() {
        var next = !collapsed;
        writeCollapsed(next);
        setCollapsed(next);
      }

      var total = durationMs(state.phase);
      var remaining = state.running ? Math.max(0, state.endsAt - Date.now()) : state.remainingMs;
      var shownSec = Math.ceil(remaining / 1000);
      var frac = total > 0 ? Math.min(1, Math.max(0, 1 - remaining / total)) : 0;
      var cycleDone = Math.min(state.focusInCycle, settings.longEvery);
      var showDots = settings.longEvery <= 10;
      var color = phaseColorVar(state.phase);

      var dots = [];
      if (showDots) {
        for (var i = 0; i < settings.longEvery; i++) {
          dots.push(h('span', { key: i, className: 'pt-cycledot' + (i < cycleDone ? ' pt-cycledot-on' : '') }));
        }
      }

      var notifyDenied = typeof Notification !== 'undefined' && Notification.permission === 'denied';

      if (collapsed) {
        return h('div', {
          className: 'pt-card pt-card-collapsed' + (props && props.presentation === 'overlay' ? ' pt-card-overlay' : ''),
          'data-presentation': (props && props.presentation) || undefined,
          'data-collapsed': 'true'
        },
        h('button', {
          type: 'button',
          className: 'pt-toggle',
          'aria-expanded': false,
          'aria-label': tr('btn.expand'),
          title: tr('btn.expand'),
          onClick: toggleCollapsed
        }, h(CollapseChevron, { collapsed: true })),
        h('span', { className: 'pt-collapsed-main' },
          h('span', { className: 'pt-collapsed-phase' },
            h('span', { className: 'pt-collapsed-dot', 'aria-hidden': 'true', style: { background: color } }),
            tr('phase.' + state.phase),
            h('span', { className: 'pt-collapsed-state' }, tr(state.running ? 'status.running' : 'status.paused'))),
          h('span', { className: 'pt-collapsed-time' }, mmss(shownSec))));
      }

      return h('div', {
        className: 'pt-card' + (props && props.presentation === 'overlay' ? ' pt-card-overlay' : ''),
        'data-presentation': (props && props.presentation) || undefined,
        'data-collapsed': 'false'
      },
        h('button', {
          type: 'button',
          className: 'pt-toggle',
          'aria-expanded': true,
          'aria-label': tr('btn.collapse'),
          title: tr('btn.collapse'),
          onClick: toggleCollapsed
        }, h(CollapseChevron, { collapsed: false })),
        h('div', { className: 'pt-dialwrap' },
          h(Dial, {
            frac: frac,
            color: color,
            phaseLabel: tr('phase.' + state.phase),
            timeText: mmss(shownSec),
            subText: cycleDone + ' / ' + settings.longEvery
          })),
        h('div', { className: 'pt-presets', role: 'group', 'aria-label': tr('preset.label') },
          FOCUS_PRESETS.map(function (m) {
            var active = settings.focusMin === m;
            return h('button', {
              key: m,
              type: 'button',
              className: 'pt-preset' + (active ? ' pt-preset-on' : ''),
              'aria-pressed': active,
              'aria-label': tr('preset.label') + ' ' + m + tr('preset.suffix'),
              title: tr('preset.label') + ' ' + m + tr('preset.suffix'),
              onClick: function () { selectFocusPreset(m); }
            }, m + tr('preset.suffix'));
          })),
        h('div', { className: 'pt-meta' },
          h('span', { className: 'pt-today' }, tr('today') + ' ×' + state.todayCount),
          showDots
            ? h('span', { className: 'pt-dots', title: tr('aria.cycle') }, dots)
            : null),
        h('div', { className: 'pt-controls' },
          h('button', {
            type: 'button',
            className: 'pt-primary',
            onClick: toggleTimer,
            'aria-label': state.running ? tr('btn.pause') : tr('btn.start'),
            title: state.running ? tr('btn.pause') : tr('btn.start')
          },
            h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, fill: 'currentColor', 'aria-hidden': true },
              state.running ? GLYPH_PAUSE : GLYPH_PLAY),
            h('span', null, state.running ? tr('btn.pause') : tr('btn.start'))),
          h(IconBtn, { label: tr('btn.skip'), glyph: GLYPH_SKIP, onClick: skipPhase }),
          h(IconBtn, { label: tr('btn.reset'), glyph: GLYPH_RESET, onClick: resetPhase }),
          h(IconBtn, { label: tr('btn.settings'), glyph: GLYPH_SETTINGS, pressed: settingsOpen, onClick: function () { setSettingsOpen(!settingsOpen); } })),
        settingsOpen ? h('div', { className: 'pt-settings' },
          h('div', { className: 'pt-fields' },
            h(NumberField, { label: tr('settings.short'), value: settings.shortMin, min: 1, max: 1440, unit: tr('settings.minutes'), onCommit: function (v) { setDuration('shortMin', v); } }),
            h(NumberField, { label: tr('settings.long'), value: settings.longMin, min: 1, max: 1440, unit: tr('settings.minutes'), onCommit: function (v) { setDuration('longMin', v); } }),
            h(NumberField, { label: tr('settings.longEvery'), value: settings.longEvery, min: 1, max: 99, unit: tr('settings.cyclesUnit'), onCommit: setLongEvery })),
          h('div', { className: 'pt-switches' },
            h(Switch, { label: tr('settings.autoAdvance'), checked: settings.autoAdvance, onClick: function () { setAutoAdvance(!settings.autoAdvance); } }),
            h(Switch, { label: tr('settings.sound'), checked: settings.sound, onClick: function () { setSound(!settings.sound); } }),
            h(Switch, { label: tr('settings.notify'), checked: settings.notify, title: notifyDenied ? tr('settings.notifyDenied') : undefined, onClick: function () { setNotify(!settings.notify); } }))
        ) : null);
    }

    /* ---------------- styles ---------------- */

    var CSS = [
      '.pt-card { position: relative; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; margin: 0 2px 4px; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; min-width: 0; }',
      '.pt-card-overlay { gap: 6px; padding: 8px; margin: 0 0 4px; }',
      '.pt-dialwrap { display: flex; justify-content: center; align-items: center; }',
      '.pt-dial { display: block; width: 142px; height: 142px; max-width: 100%; overflow: visible; }',
      '.pt-card-overlay .pt-dial { width: 124px; height: 124px; }',
      '.pt-dial-arc { transition: stroke-dashoffset 0.25s linear, stroke 0.2s ease; }',
      '.pt-dial-phase { font-size: 16px; font-weight: 600; }',
      '.pt-time { font-size: 42px; font-weight: 700; letter-spacing: -0.5px; font-variant-numeric: tabular-nums; fill: var(--dsw-alias-label-primary); }',
      '.pt-dial-sub { font-size: 14px; font-variant-numeric: tabular-nums; fill: var(--dsw-alias-label-secondary); }',
      '.pt-presets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }',
      '.pt-preset { box-sizing: border-box; min-width: 0; height: 23px; padding: 0 2px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; }',
      '.pt-preset:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.pt-preset:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.pt-preset-on { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); font-weight: 700; }',
      '.pt-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 1px; }',
      '.pt-dots { display: inline-flex; align-items: center; gap: 3px; }',
      '.pt-cycledot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-border-l2); }',
      '.pt-cycledot-on { background: var(--dsw-alias-brand-primary); }',
      '.pt-today { white-space: nowrap; font-variant-numeric: tabular-nums; font-weight: 600; color: var(--dsw-alias-label-primary); }',
      '.pt-controls { display: flex; align-items: center; gap: 5px; }',
      '.pt-primary { flex: 1 1 auto; min-width: 0; height: 28px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 0 10px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 7px; background: transparent; color: var(--dsw-alias-brand-primary); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }',
      '.pt-primary:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.pt-primary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.pt-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.pt-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.pt-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.pt-btn-on { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }',
      '.pt-settings { display: flex; flex-direction: column; gap: 8px; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1); }',
      '.pt-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 8px; }',
      '.pt-field { display: flex; flex-direction: column; gap: 3px; min-width: 0; }',
      '.pt-field-label { font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--dsw-alias-label-secondary); }',
      '.pt-field-row { display: flex; align-items: center; gap: 4px; }',
      '.pt-number { box-sizing: border-box; width: 100%; min-width: 0; max-width: 46px; height: 25px; padding: 1px 5px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 5px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; font-variant-numeric: tabular-nums; }',
      '.pt-number:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.pt-field-unit { color: var(--dsw-alias-label-secondary); white-space: nowrap; font-size: 10px; }',
      '.pt-switches { display: flex; flex-direction: column; gap: 2px; }',
      '.pt-switch { display: inline-flex; align-items: center; gap: 5px; padding: 1px 2px; border: none; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }',
      '.pt-switch:hover { color: var(--dsw-alias-label-primary); }',
      '.pt-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.pt-switch-track { position: relative; width: 23px; height: 13px; border-radius: 7px; background: var(--dsw-alias-border-l2); transition: background 0.15s ease; flex: none; }',
      '.pt-switch-track-on { background: var(--dsw-alias-brand-primary); }',
      '.pt-switch-knob { position: absolute; top: 2px; left: 2px; width: 9px; height: 9px; border-radius: 50%; background: #FFFFFF; transition: transform 0.15s ease; }',
      '.pt-switch-track-on .pt-switch-knob { transform: translateX(10px); }',
      '.pt-toggle { position: absolute; top: 4px; right: 4px; z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.pt-toggle:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.pt-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.pt-card-collapsed { width: calc(100% - 4px); flex-direction: row; align-items: center; gap: 8px; padding: 8px 10px; }',
      '.pt-card-overlay.pt-card-collapsed { width: 100%; margin: 0 0 4px; padding: 7px 9px; }',
      '.pt-card-collapsed .pt-toggle { position: static; order: 2; flex: none; width: 28px; height: 28px; margin-left: -4px; }',
      '.pt-collapsed-main { order: 1; display: flex; flex: 1 1 auto; align-items: center; gap: 8px; min-width: 0; }',
      '.pt-collapsed-phase { display: inline-flex; flex: none; align-items: center; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; line-height: 18px; white-space: nowrap; }',
      '.pt-collapsed-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }',
      '.pt-collapsed-state { color: var(--dsw-alias-label-secondary); font-size: 10px; font-weight: 500; opacity: 0.82; }',
      '.pt-collapsed-state::before { content: "·"; margin-right: 4px; }',
      '.pt-collapsed-time { flex: 1 1 auto; min-width: 0; color: var(--dsw-alias-label-primary); font-size: 22px; font-weight: 700; letter-spacing: -0.2px; line-height: 28px; text-align: end; font-variant-numeric: tabular-nums; }'
    ].join('\n');

    /* ---------------- activation ---------------- */

    function apply(ctx) {
      C = ctx;

      ctx.effect(function () {
        return ctx.locale && typeof ctx.locale.register === 'function'
          ? ctx.locale.register(NS, { zh: zhDict, en: enDict })
          : undefined;
      }, 'pomodoro: dictionaries');

      ctx.effect(function () {
        if (!ctx.locale || typeof ctx.locale.subscribe !== 'function') return undefined;
        return ctx.locale.subscribe(function () { emit(); });
      }, 'pomodoro: locale changes');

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
      }, 'pomodoro: styles');

      ctx.effect(function () {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
        var onStorage = function (event) {
          if (!event || event.key !== STORE_KEY) return;
          loadStored();
          settleAndSync();
        };
        window.addEventListener('storage', onStorage);
        return function () { window.removeEventListener('storage', onStorage); };
      }, 'pomodoro: storage sync');

      ctx.effect(function () {
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined;
        var onVisible = function () {
          if (document.visibilityState !== 'visible') return;
          settleAndSync();
        };
        document.addEventListener('visibilitychange', onVisible);
        return function () { document.removeEventListener('visibilitychange', onVisible); };
      }, 'pomodoro: visibility');

      ctx.effect(function () {
        return function () {
          if (tickTimer !== null) {
            window.clearInterval(tickTimer);
            tickTimer = null;
            lastShownSec = -1;
          }
        };
      }, 'pomodoro: ticker');

      // Adopt persisted state, reconcile anything that expired while away,
      // and resume the ticker when a phase was still running.
      loadStored();
      settleAndSync();
      if (!state.running && state.remainingMs <= 0) {
        state.remainingMs = durationMs(state.phase);
        syncTicker();
      }

      ctx.slots.inject(SLOT, function () {
        return ctx.slots.register({
          name: SLOT,
          id: ROW_ID,
          order: 5,
          label: function () { return tr('card.title'); }
        }, PomodoroWidget);
      });
    }

    return { inject: ['slots', 'locale'], apply: apply };
  }
});
