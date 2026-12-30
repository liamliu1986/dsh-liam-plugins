/**
 * @local/radio — browser half.
 *
 * A Hermes-style internet radio bar in the composer dock
 * (`conversation.composer.dock`). The bar keeps the compact braille-waveform
 * player; clicking the station name opens a portaled picker with pins,
 * Radio Browser search, a larger waveform, track metadata and volume.
 *
 * Everything is client-side and dependency-free. One module-level audio
 * element owns playback so navigating between Sessions never interrupts the
 * broadcast. The persisted store keeps only the selected station, pinned
 * stations and volume — never an autoplay flag or a play state.
 *
 * Hand-written plain-script factory source; no build step. The module id must
 * equal the installed package name verbatim.
 */
window.__ModuleLoader__.load({
  id: '@local/radio',
  factory: function (require) {
    'use strict';

    var React = require('react');
    var ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (e) { ReactDOM = null; }
    var h = React.createElement;

    var PACKAGE_NAME = '@local/radio';
    var NS = 'radio';
    var STORE_KEY = PACKAGE_NAME + ':v1';
    var CSS_ID = 'client';
    var SLOT = 'conversation.composer.dock';
    var ROW_ID = 'radio';
    var SLOT_ORDER = 5;

    var WAVE_BANDS = 20;
    var SMALL_BANDS = 12;
    var SEARCH_LIMIT = 60;
    var SEARCH_MIN_CHARS = 2;
    var SEARCH_DEBOUNCE_MS = 350;
    var SEARCH_TIMEOUT_MS = 6000;
    var SEARCH_TOTAL_TIMEOUT_MS = 10000;
    var META_TIMEOUT_MS = 6000;
    var META_POLL_MS = 25000;
    var SEARCH_CACHE_TTL = 300000;
    var CONNECT_TIMEOUT_MS = 8000;
    var MAX_RECONNECTS = 1;
    var MAX_PINS = 50;
    var STORE_VERSION = 1;

    // Radio Browser recommends using one of its round-robin hostnames. The
    // list is tried in order because individual mirrors occasionally time out.
    var RB_BASES = [
      'https://de1.api.radio-browser.info',
      'https://fi1.api.radio-browser.info',
      'https://all.api.radio-browser.info'
    ];

    var DEFAULT_STATION_ID = 'preset:mellow';

    /* ---------------- dictionaries ---------------- */

    var zhDict = {
      'title': '广播电台',
      'aria.bar': '广播播放条',
      'aria.wave': '音频波形',
      'aria.picker': '选择广播电台',
      'aria.search': '搜索广播电台',
      'aria.volume': '音量',
      'aria.station': '选择广播电台，当前为 {name}',
      'aria.current': '当前电台：{name}',
      'btn.play': '播放',
      'btn.pause': '暂停',
      'btn.retry': '重试',
      'btn.next': '下一电台',
      'btn.nextHint': '下一电台会切换电台；直播节目无法跳过歌曲',
      'btn.close': '关闭电台选择器',
      'btn.clear': '清空搜索',
      'btn.pin': '固定 {name}',
      'btn.unpin': '取消固定 {name}',
      'btn.mute': '静音',
      'btn.unmute': '取消静音',
      'btn.website': '访问电台网站',
      'btn.searchRetry': '重试搜索',
      'status.idle': '已暂停',
      'status.connecting': '正在连接…',
      'status.playing': '正在播放',
      'status.error': '连接失败',
      'hero.paused': '点击播放，回到直播',
      'hero.connecting': '正在建立直播连接…',
      'hero.error': '无法连接这个电台，请检查网络或换一个电台。',
      'hero.live': '直播中',
      'meta.loading': '正在获取歌曲信息…',
      'section.current': '当前电台',
      'section.zh': '中文电台',
      'section.pinned': '已固定',
      'section.presets': '精选电台',
      'section.results': '搜索结果',
      'search.placeholder': '搜索电台名称',
      'search.hint': '输入至少 2 个字符，按名称搜索 Radio Browser 上的在线电台。',
      'search.loading': '正在搜索 Radio Browser…',
      'search.empty': '没有找到匹配的电台，换个关键词试试。',
      'search.error': '无法连接 Radio Browser。预置电台仍可使用，稍后再试。',
      'search.count': 'Radio Browser · {n} 个在线结果',
      'search.announce.results': '找到 {n} 个电台',
      'search.announce.error': '电台搜索失败',
      'search.announce.empty': '没有找到匹配的电台',
      'footer.catalog': '搜索由 Radio Browser 提供',
      'wave.connecting': '正在接收电台信号',
      'noMeta.live': '直播中 · 无法获取该电台的歌曲信息',
      'noMeta.paused': '直播电台',
      'region.unknown': '在线电台',
      'track.by': '{artist} — {title}'
    };

    var enDict = {
      'title': 'Radio',
      'aria.bar': 'Radio player',
      'aria.wave': 'Audio waveform',
      'aria.picker': 'Choose a radio station',
      'aria.search': 'Search radio stations',
      'aria.volume': 'Volume',
      'aria.station': 'Choose a radio station. Current: {name}',
      'aria.current': 'Current station: {name}',
      'btn.play': 'Play',
      'btn.pause': 'Pause',
      'btn.retry': 'Retry',
      'btn.next': 'Next station',
      'btn.nextHint': 'Next switches to the next station; live radio cannot skip songs',
      'btn.close': 'Close station picker',
      'btn.clear': 'Clear search',
      'btn.pin': 'Pin {name}',
      'btn.unpin': 'Unpin {name}',
      'btn.mute': 'Mute',
      'btn.unmute': 'Unmute',
      'btn.website': 'Station website',
      'btn.searchRetry': 'Try search again',
      'status.idle': 'Paused',
      'status.connecting': 'Connecting…',
      'status.playing': 'Playing live',
      'status.error': 'Connection failed',
      'hero.paused': 'Press play to join the live broadcast',
      'hero.connecting': 'Opening the live stream…',
      'hero.error': 'Could not connect to this station. Check your connection or try another station.',
      'hero.live': 'Live now',
      'meta.loading': 'Fetching track information…',
      'section.current': 'Current station',
      'section.zh': 'Chinese stations',
      'section.pinned': 'Pinned',
      'section.presets': 'Featured stations',
      'section.results': 'Search results',
      'search.placeholder': 'Search station names',
      'search.hint': 'Type at least 2 characters to search online stations by name on Radio Browser.',
      'search.loading': 'Searching Radio Browser…',
      'search.empty': 'No matching stations. Try another search.',
      'search.error': 'Could not reach Radio Browser. Featured stations still work; try again shortly.',
      'search.count': 'Radio Browser · {n} online results',
      'search.announce.results': '{n} stations found',
      'search.announce.error': 'Station search failed',
      'search.announce.empty': 'No matching stations',
      'footer.catalog': 'Search powered by Radio Browser',
      'wave.connecting': 'Receiving the station signal',
      'noMeta.live': 'Live · Track information is unavailable for this station',
      'noMeta.paused': 'Live radio',
      'region.unknown': 'Online radio',
      'track.by': '{artist} — {title}'
    };

    /* ---------------- locale ---------------- */

    var C = null; // client context, assigned in apply

    function activeLocale() {
      try {
        if (C && C.locale && typeof C.locale.getLocale === 'function') {
          var snap = C.locale.getLocale();
          if (snap && typeof snap.active === 'string') return snap.active;
        }
      } catch (e) { /* fall through */ }
      try {
        if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
      } catch (e2) { /* fall through */ }
      return 'zh';
    }

    function tr(key, params) {
      var lang = activeLocale();
      var dict = /^zh(?:-|$)/i.test(lang) ? zhDict : enDict;
      var str = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : (zhDict[key] || key);
      if (params) {
        for (var name in params) {
          if (Object.prototype.hasOwnProperty.call(params, name)) {
            str = str.split('{' + name + '}').join(String(params[name]));
          }
        }
      }
      return str;
    }

    /* ---------------- presets ---------------- */

    // Every stream is HTTPS and directly playable by the browser (no HLS or
    // playlist wrapper). All twelve entries were probed on 2026-12-30; the
    // first seven follow Hermes Radio's roster, and the rest are verified
    // favourites from the same broadcasters.
    var PRESETS = [
      {
        id: 'preset:mellow',
        name: 'Mellow Mix',
        url: 'https://stream.radioparadise.com/mellow-128',
        homepage: 'https://radioparadise.com/',
        tags: ['mellow', 'downtempo', 'ambient'],
        codec: 'AAC',
        bitrate: 128,
        source: 'preset'
      },
      {
        id: 'preset:chillsynth',
        name: 'Chillsynth',
        url: 'https://stream.nightride.fm/chillsynth.mp3',
        homepage: 'https://nightride.fm/?station=chillsynth',
        tags: ['synthwave', 'chill', 'warm synths'],
        codec: 'MP3',
        bitrate: 320,
        source: 'preset',
        meta: { kind: 'nightride', slug: 'chillsynth' }
      },
      {
        id: 'preset:nightride',
        name: 'Nightride',
        url: 'https://stream.nightride.fm/nightride.mp3',
        homepage: 'https://nightride.fm/',
        tags: ['synthwave', 'retrowave'],
        codec: 'MP3',
        bitrate: 320,
        source: 'preset',
        meta: { kind: 'nightride', slug: 'nightride' }
      },
      {
        id: 'preset:darksynth',
        name: 'Darksynth',
        url: 'https://stream.nightride.fm/darksynth.mp3',
        homepage: 'https://nightride.fm/?station=darksynth',
        tags: ['darksynth', 'synthwave'],
        codec: 'MP3',
        bitrate: 320,
        source: 'preset',
        meta: { kind: 'nightride', slug: 'darksynth' }
      },
      {
        id: 'preset:spacesynth',
        name: 'Spacesynth',
        url: 'https://stream.nightride.fm/spacesynth.mp3',
        homepage: 'https://nightride.fm/?station=spacesynth',
        tags: ['spacesynth', 'synthwave'],
        codec: 'MP3',
        bitrate: 320,
        source: 'preset',
        meta: { kind: 'nightride', slug: 'spacesynth' }
      },
      {
        id: 'preset:main',
        name: 'Main Mix',
        url: 'https://stream.radioparadise.com/aac-128',
        homepage: 'https://radioparadise.com/',
        tags: ['eclectic', 'rock', 'world'],
        codec: 'AAC',
        bitrate: 128,
        source: 'preset'
      },
      {
        id: 'preset:eve',
        name: 'EVE Radio',
        url: 'https://media01.gamingnow.net:8010/erweb.mp3',
        homepage: 'https://gamingnow.net/eve-radio/',
        tags: ['gaming', 'electronic'],
        codec: 'MP3',
        bitrate: 256,
        source: 'preset',
        meta: { kind: 'eve', slug: 'erweb' }
      },
      {
        id: 'preset:groovesalad',
        name: 'Groove Salad',
        url: 'https://ice1.somafm.com/groovesalad-128-mp3',
        homepage: 'https://somafm.com/groovesalad/',
        tags: ['ambient', 'downtempo', 'chill'],
        codec: 'MP3',
        bitrate: 128,
        source: 'preset',
        meta: { kind: 'somafm', slug: 'groovesalad' }
      },
      {
        id: 'preset:dronezone',
        name: 'Drone Zone',
        url: 'https://ice1.somafm.com/dronezone-128-mp3',
        homepage: 'https://somafm.com/dronezone/',
        tags: ['ambient', 'atmospheric'],
        codec: 'MP3',
        bitrate: 128,
        source: 'preset',
        meta: { kind: 'somafm', slug: 'dronezone' }
      },
      {
        id: 'preset:deepspaceone',
        name: 'Deep Space One',
        url: 'https://ice1.somafm.com/deepspaceone-128-mp3',
        homepage: 'https://somafm.com/deepspaceone/',
        tags: ['ambient', 'space', 'electronic'],
        codec: 'MP3',
        bitrate: 128,
        source: 'preset',
        meta: { kind: 'somafm', slug: 'deepspaceone' }
      },
      {
        id: 'preset:rock',
        name: 'Rock Mix',
        url: 'https://stream.radioparadise.com/rock-128',
        homepage: 'https://radioparadise.com/',
        tags: ['rock', 'classic rock'],
        codec: 'AAC',
        bitrate: 128,
        source: 'preset'
      },
      {
        id: 'preset:global',
        name: 'Global Mix',
        url: 'https://stream.radioparadise.com/global-128',
        homepage: 'https://radioparadise.com/',
        tags: ['world', 'global'],
        codec: 'AAC',
        bitrate: 128,
        source: 'preset'
      },
      {
        id: 'preset:bj-wenyi',
        name: '北京文艺广播 FM87.6',
        url: 'https://lhttp.qtfm.cn/live/333/64k.mp3',
        homepage: 'https://www.brtv.org.cn/',
        tags: ['相声', '评书', '曲艺'],
        codec: 'MP3',
        bitrate: 64,
        country: '中国',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 15000
      },
      {
        id: 'preset:ah-story',
        name: '安徽小说评书广播',
        url: 'https://lhttp.qtfm.cn/live/1951/64k.mp3',
        homepage: 'http://www.ahrtv.cn/',
        tags: ['评书', '小说', '故事'],
        codec: 'MP3',
        bitrate: 64,
        country: '中国',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 15000
      },
      {
        id: 'preset:fm891',
        name: '891线上音乐台',
        url: 'https://live.fm891.net/192k.aac',
        homepage: 'https://www.fm891.net/',
        tags: ['华语流行', '经典金曲', '网络热歌'],
        codec: 'AAC+',
        bitrate: 192,
        country: '中国',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 12000
      },
      {
        id: 'preset:bj-music',
        name: '北京音乐广播 FM97.4',
        url: 'https://lhttp.qtfm.cn/live/332/64k.mp3',
        homepage: 'https://www.brtv.org.cn/',
        tags: ['流行音乐', '华语', '欧美'],
        codec: 'MP3',
        bitrate: 64,
        country: '中国',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 15000
      },
      {
        id: 'preset:weifang-music',
        name: '潍坊音乐文旅广播',
        url: 'https://lhttp.qtfm.cn/live/15318631/64k.mp3',
        tags: ['音乐', '文旅', '流行'],
        codec: 'MP3',
        bitrate: 64,
        country: '中国',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 15000
      },
      {
        id: 'preset:fm950',
        name: '广西文艺广播 FM950',
        url: 'https://lhttp.qtfm.cn/live/4875/64k.mp3',
        tags: ['文艺', '音乐', '华语'],
        codec: 'MP3',
        bitrate: 64,
        country: '中国',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 15000
      },
      {
        id: 'preset:liangguang',
        name: '两广之声音乐台',
        url: 'https://lhttp-hw.qtfm.cn/live/20500149/64k.mp3',
        tags: ['粤语', '怀旧', '金曲'],
        codec: 'MP3',
        bitrate: 64,
        country: '中国',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 15000
      },
      {
        id: 'preset:capital958',
        name: 'CAPITAL 958',
        url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/CAPITAL958FM_PREM.aac',
        homepage: 'https://www.melisten.sg/radio/capital-958',
        tags: ['音乐', '华语', '流行'],
        codec: 'AAC+',
        bitrate: 0,
        country: '新加坡',
        source: 'preset',
        group: 'zh',
        connectTimeoutMs: 15000
      }
    ];

    function findPreset(id) {
      for (var i = 0; i < PRESETS.length; i++) {
        if (PRESETS[i].id === id) return PRESETS[i];
      }
      return null;
    }

    function cloneStation(station) {
      if (!station) return null;
      var out = {
        id: station.id,
        name: station.name,
        url: station.url,
        homepage: station.homepage || '',
        tags: station.tags ? station.tags.slice() : [],
        codec: station.codec || '',
        bitrate: station.bitrate || 0,
        country: station.country || '',
        language: station.language || '',
        source: station.source || ''
      };
      if (station.meta && typeof station.meta === 'object') {
        out.meta = { kind: station.meta.kind, chan: station.meta.chan, slug: station.meta.slug };
      }
      if (station.group) out.group = station.group;
      if (typeof station.connectTimeoutMs === 'number' && isFinite(station.connectTimeoutMs)) {
        out.connectTimeoutMs = station.connectTimeoutMs;
      }
      return out;
    }

    var DEFAULT_PRESET = findPreset(DEFAULT_STATION_ID) || PRESETS[0];

    /* ---------------- sanitising & station helpers ---------------- */

    function cleanText(value, maxLength) {
      if (value === null || value === undefined) return '';
      var s = String(value)
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (maxLength && s.length > maxLength) {
        s = s.slice(0, maxLength - 1).trim() + '…';
      }
      return s;
    }

    function parseHttpUrl(value, allowHttp) {
      if (typeof value !== 'string') return '';
      var raw = value.trim();
      if (!raw) return '';
      try {
        var u = new URL(raw);
        if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) return '';
        if (u.username || u.password) return '';
        return u.href;
      } catch (e) {
        return '';
      }
    }

    function isHlsUrl(url) {
      var s = String(url || '').toLowerCase();
      if (/\.m3u8(?:$|[?#])/.test(s)) return true;
      if (/[?&](?:format|type|output)=hls(?:&|$)/.test(s)) return true;
      return false;
    }

    function isPlayableStreamUrl(value) {
      var u = parseHttpUrl(value, false);
      if (!u) return '';
      if (isHlsUrl(u)) return '';
      var lower = u.toLowerCase();
      // .m3u/.pls are playlist documents, not a browser-playable stream.
      if (/\.(?:m3u|pls)(?:$|[?#])/.test(lower)) return '';
      return u;
    }

    function sanitizeHomepage(value) {
      return parseHttpUrl(value, true);
    }

    function normalizeTags(value) {
      var raw = Array.isArray(value) ? value.join(',') : (value === null || value === undefined ? '' : String(value));
      var parts = raw.split(/[,;|]/);
      var out = [];
      var seen = {};
      for (var i = 0; i < parts.length; i++) {
        var tag = cleanText(parts[i], 24).replace(/^#+/, '');
        if (!tag) continue;
        var key = tag.toLowerCase();
        if (key === 'hls' || seen[key]) continue;
        seen[key] = true;
        out.push(tag);
        if (out.length >= 4) break;
      }
      return out;
    }

    function normalizeStation(raw, options) {
      if (!raw || typeof raw !== 'object') return null;
      var url = isPlayableStreamUrl(raw.url);
      if (!url) return null;
      var id = cleanText(raw.id, 160);
      if (!id) return null;
      var name = cleanText(raw.name, 80);
      if (!name) {
        try { name = new URL(url).hostname; } catch (e) { return null; }
      }
      var codec = cleanText(raw.codec, 12).toUpperCase();
      if (codec.indexOf('HLS') >= 0) return null;
      var bitrateNum = Number(raw.bitrate);
      var bitrate = isFinite(bitrateNum) && bitrateNum > 0 ? Math.min(1000, Math.round(bitrateNum)) : 0;
      var station = {
        id: id,
        name: name,
        url: url,
        homepage: sanitizeHomepage(raw.homepage),
        tags: normalizeTags(raw.tags),
        codec: codec,
        bitrate: bitrate,
        country: cleanText(raw.country, 40),
        language: cleanText(raw.language, 30),
        source: (options && options.source) || (raw.source === 'preset' ? 'preset' : 'radio-browser')
      };
      // Metadata specs are trusted preset configuration only. A station from
      // localStorage or Radio Browser can never point the metadata fetcher at
      // an arbitrary URL.
      if (options && options.trustedMeta && raw.meta && typeof raw.meta === 'object') {
        station.meta = {
          kind: cleanText(raw.meta.kind, 20),
          chan: Number(raw.meta.chan) || 0,
          slug: cleanText(raw.meta.slug, 40)
        };
      }
      return station;
    }

    function normalizeUrlKey(value) {
      var u = parseHttpUrl(value, true);
      if (!u) return cleanText(value, 400).toLowerCase();
      try {
        var parsed = new URL(u);
        parsed.hash = '';
        return parsed.href.replace(/\/+$/, '').toLowerCase();
      } catch (e) {
        return u.replace(/\/+$/, '').toLowerCase();
      }
    }

    function dedupeStations(lists) {
      var out = [];
      var ids = {};
      var urls = {};
      for (var a = 0; a < lists.length; a++) {
        var list = lists[a] || [];
        for (var i = 0; i < list.length; i++) {
          var s = list[i];
          if (!s || !s.id || !s.url) continue;
          var key = normalizeUrlKey(s.url);
          if (ids[s.id] || urls[key]) continue;
          ids[s.id] = true;
          urls[key] = true;
          out.push(s);
        }
      }
      return out;
    }

    function isSameStation(a, b) {
      if (!a || !b) return false;
      return a.id === b.id || normalizeUrlKey(a.url) === normalizeUrlKey(b.url);
    }

    function isPinned(station) {
      for (var i = 0; i < state.pins.length; i++) {
        if (isSameStation(state.pins[i], station)) return true;
      }
      return false;
    }

    function hashString(input) {
      var s = String(input || '');
      var hash = 0;
      for (var i = 0; i < s.length; i++) {
        hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
      }
      return (hash >>> 0).toString(36);
    }

    function mapRadioBrowserStation(record) {
      if (!record || typeof record !== 'object') return null;
      if (record.hls === 1 || record.hls === true || record.hls === '1') return null;
      var rawUrl = record.url_resolved || record.url || '';
      var uuid = cleanText(record.stationuuid, 80);
      var name = cleanText(record.name, 80);
      if (!uuid || !name) return null;
      var id = 'rb:' + uuid;
      return normalizeStation({
        id: id,
        name: name,
        url: rawUrl,
        homepage: record.homepage,
        tags: record.tags,
        codec: record.codec,
        bitrate: record.bitrate,
        country: record.country || record.countrycode,
        language: record.language
      }, { source: 'radio-browser' });
    }

    function filterRemoteRecords(records, excludeStations) {
      var out = [];
      if (!Array.isArray(records)) return out;
      var excluded = excludeStations || [];
      for (var i = 0; i < records.length; i++) {
        var station = mapRadioBrowserStation(records[i]);
        if (!station) continue;
        var blocked = false;
        for (var j = 0; j < excluded.length; j++) {
          if (isSameStation(excluded[j], station)) { blocked = true; break; }
        }
        if (blocked) continue;
        out.push(station);
        if (out.length >= SEARCH_LIMIT) break;
      }
      return dedupeStations([out]);
    }

    function matchesQuery(station, query) {
      var tokens = cleanText(query, 80).toLowerCase().split(/\s+/).filter(Boolean);
      if (!tokens.length) return true;
      var haystack = [
        station.name || '',
        station.country || '',
        station.language || '',
        (station.tags || []).join(' '),
        station.codec || ''
      ].join(' ').toLowerCase();
      for (var i = 0; i < tokens.length; i++) {
        if (haystack.indexOf(tokens[i]) < 0) return false;
      }
      return true;
    }

    function searchLocalStations(stations, query) {
      var out = [];
      for (var i = 0; i < stations.length; i++) {
        if (matchesQuery(stations[i], query)) out.push(stations[i]);
      }
      return dedupeStations([out]);
    }

    function formatStationLine(station) {
      if (!station) return '';
      var parts = [];
      if (station.country) parts.push(station.country);
      if (station.tags && station.tags.length) parts.push(station.tags.slice(0, 2).join(' / '));
      var tech = [];
      if (station.codec) tech.push(station.codec);
      if (station.bitrate) tech.push(station.bitrate + ' kbps');
      if (tech.length) parts.push(tech.join(' '));
      if (!parts.length) parts.push(tr('region.unknown'));
      return parts.join(' · ');
    }

    /* ---------------- braille waveform ---------------- */

    // A braille cell has two columns of four dots. The left column carries the
    // current frame's bar height for one frequency band and the right column
    // the previous frame, giving the two trailing traces used by Hermes Radio.
    var BRAILLE_LEFT = [0x40, 0x04, 0x02, 0x01];
    var BRAILLE_RIGHT = [0x80, 0x20, 0x10, 0x08];

    function quantizeLevel(value) {
      var n = Number(value);
      if (!isFinite(n) || n <= 0) return 0;
      if (n >= 1) return 4;
      return Math.max(0, Math.min(4, Math.round(n * 4)));
    }

    function levelBits(level, bits) {
      var out = 0;
      for (var i = 0; i < level; i++) out |= bits[i];
      return out;
    }

    function levelsToBraille(current, previous, count) {
      var out = '';
      for (var i = 0; i < count; i++) {
        var l = quantizeLevel(current && current[i]);
        var p = quantizeLevel(previous && previous[i]);
        out += String.fromCharCode(0x2800 + levelBits(l, BRAILLE_LEFT) + levelBits(p, BRAILLE_RIGHT));
      }
      return out;
    }

    function baselineBraille(count) {
      var out = '';
      for (var i = 0; i < count; i++) out += '\u28C0';
      return out;
    }

    /* ---------------- persisted store ---------------- */

    var state = {
      current: cloneStation(DEFAULT_PRESET),
      pins: [],
      volume: 0.6,
      muted: false,
      phase: 'idle',
      analysisMode: 'indicator',
      waveSmall: baselineBraille(SMALL_BANDS),
      waveLarge: baselineBraille(WAVE_BANDS),
      nowPlaying: null,
      metaState: 'idle',
      remoteResults: [],
      remoteQuery: '',
      searchState: 'idle'
    };

    function sanitizeVolume(value, fallback) {
      var n = Number(value);
      if (!isFinite(n)) return fallback;
      return Math.min(1, Math.max(0, n));
    }

    function resolveSavedStation(raw) {
      if (!raw || typeof raw !== 'object') return null;
      var preset = typeof raw.id === 'string' ? findPreset(raw.id) : null;
      if (preset) return cloneStation(preset);
      var id = cleanText(raw.id, 160);
      if (id.indexOf('rb:') !== 0) return null;
      return normalizeStation(raw, { source: 'radio-browser' });
    }

    function normalizeStoreData(raw) {
      var out = {
        current: cloneStation(DEFAULT_PRESET),
        pins: [],
        volume: 0.6
      };
      if (!raw || typeof raw !== 'object' || raw.v !== STORE_VERSION) return out;
      var current = resolveSavedStation(raw.current);
      if (current) out.current = current;
      if (Array.isArray(raw.pins)) {
        var pins = [];
        for (var i = 0; i < raw.pins.length && pins.length < MAX_PINS; i++) {
          var pin = resolveSavedStation(raw.pins[i]);
          if (!pin) continue;
          var duplicate = false;
          for (var j = 0; j < pins.length; j++) {
            if (isSameStation(pins[j], pin)) { duplicate = true; break; }
          }
          if (!duplicate) pins.push(pin);
        }
        out.pins = pins;
      }
      out.volume = sanitizeVolume(raw.volume, 0.6);
      return out;
    }

    function storage() {
      try {
        if (typeof localStorage !== 'undefined') return localStorage;
      } catch (e) { /* blocked */ }
      try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
      } catch (e2) { /* blocked */ }
      return null;
    }

    function loadStored() {
      var loaded = null;
      try {
        var store = storage();
        var raw = store ? store.getItem(STORE_KEY) : null;
        if (raw) loaded = normalizeStoreData(JSON.parse(raw));
      } catch (e) { loaded = null; }
      if (!loaded) loaded = normalizeStoreData(null);
      state.current = loaded.current;
      state.pins = loaded.pins;
      state.volume = loaded.volume;
    }

    function persist() {
      try {
        var store = storage();
        if (!store) return;
        store.setItem(STORE_KEY, JSON.stringify({
          v: STORE_VERSION,
          current: state.current,
          pins: state.pins,
          volume: state.volume
        }));
      } catch (e) { /* storage unavailable or full */ }
    }

    /* ---------------- listener hub ---------------- */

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

    // The waveform refreshes ~18 times a second while music plays. Its own
    // channel keeps those updates from re-rendering the picker and station list;
    // only the small <Wave> readouts subscribe here.
    var waveListeners = [];

    function subscribeWave(fn) {
      waveListeners.push(fn);
      return function () {
        var i = waveListeners.indexOf(fn);
        if (i >= 0) waveListeners.splice(i, 1);
      };
    }

    function emitWave() {
      for (var i = 0; i < waveListeners.length; i++) {
        try { waveListeners[i](); } catch (e) { /* one broken listener must not silence the rest */ }
      }
    }

    /* ---------------- audio playback ---------------- */

    var audio = null;
    var audioCtx = null;
    var mediaSource = null;
    var analyser = null;
    var waveRaf = 0;
    var waveData = null;
    var waveLevels = new Array(WAVE_BANDS);
    var wavePrev = new Array(WAVE_BANDS);
    var analysisSignalSeen = false;
    var analysisZeroSince = 0;
    var lastWaveRead = 0;
    // 'cors' attempts real waveform analysis first (all presets support it);
    // 'plain' is the audible fallback for streams that cannot be analysed.
    var audioMode = 'cors';
    var wantPlaying = false;
    var generation = 0;
    var reconnects = 0;
    var playedOnce = false;
    var connectTimer = null;
    var reconnectTimer = null;
    var metaTimer = null;
    var metaAbort = null;
    var metaLastFetch = 0;
    var searchAbort = null;
    var searchToken = 0;
    var searchCache = Object.create(null);
    var disposed = false;

    function resetWaveLevels() {
      for (var i = 0; i < WAVE_BANDS; i++) {
        waveLevels[i] = 0;
        wavePrev[i] = 0;
      }
    }

    function resetWaveState() {
      resetWaveLevels();
      state.waveSmall = baselineBraille(SMALL_BANDS);
      state.waveLarge = baselineBraille(WAVE_BANDS);
      analysisSignalSeen = false;
      analysisZeroSince = 0;
      lastWaveRead = 0;
    }

    function stopWaveLoop() {
      if (waveRaf) {
        try { window.cancelAnimationFrame(waveRaf); } catch (e) { /* ignore */ }
        waveRaf = 0;
      }
    }

    function teardownGraph(closeContext) {
      stopWaveLoop();
      try { if (mediaSource) mediaSource.disconnect(); } catch (e) { /* ignore */ }
      try { if (analyser) analyser.disconnect(); } catch (e2) { /* ignore */ }
      mediaSource = null;
      analyser = null;
      waveData = null;
      if (closeContext && audioCtx) {
        try {
          if (audioCtx.state !== 'closed' && typeof audioCtx.close === 'function') {
            var closing = audioCtx.close();
            if (closing && typeof closing.catch === 'function') closing.catch(function () {});
          }
        } catch (e3) { /* ignore */ }
        audioCtx = null;
      }
    }

    function detachAudio(target) {
      if (!target) return;
      try {
        target.removeEventListener('playing', onAudioPlaying);
        target.removeEventListener('waiting', onAudioWaiting);
        target.removeEventListener('stalled', onAudioWaiting);
        target.removeEventListener('ended', onAudioEnded);
        target.removeEventListener('error', onAudioError);
        target.removeEventListener('pause', onAudioPause);
      } catch (e) { /* ignore */ }
      try {
        target.pause();
        target.removeAttribute('src');
        target.load();
      } catch (e2) { /* ignore */ }
    }

    function destroyAudio() {
      if (!audio) return;
      var target = audio;
      audio = null;
      detachAudio(target);
    }

    function createAudio(useCors) {
      destroyAudio();
      var target;
      try {
        target = new window.Audio();
      } catch (e) {
        return null;
      }
      target.preload = 'none';
      target.volume = state.volume;
      target.muted = !!state.muted;
      if (useCors) target.crossOrigin = 'anonymous';
      target.addEventListener('playing', onAudioPlaying);
      target.addEventListener('waiting', onAudioWaiting);
      target.addEventListener('stalled', onAudioWaiting);
      target.addEventListener('ended', onAudioEnded);
      target.addEventListener('error', onAudioError);
      target.addEventListener('pause', onAudioPause);
      audio = target;
      return target;
    }

    function clearConnectTimer() {
      if (connectTimer !== null) {
        window.clearTimeout(connectTimer);
        connectTimer = null;
      }
    }

    function clearReconnectTimer() {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    }

    function clearPlaybackTimers() {
      clearConnectTimer();
      clearReconnectTimer();
    }

    function setupCorsGraph(targetAudio) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AC();
        if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
          try {
            var resumed = audioCtx.resume();
            if (resumed && typeof resumed.catch === 'function') resumed.catch(function () {});
          } catch (e) { /* the watchdog below falls back if analysis never starts */ }
        }
        stopWaveLoop();
        try { if (mediaSource) mediaSource.disconnect(); } catch (e2) { /* ignore */ }
        try { if (analyser) analyser.disconnect(); } catch (e3) { /* ignore */ }
        mediaSource = audioCtx.createMediaElementSource(targetAudio);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.72;
        analyser.minDecibels = -90;
        analyser.maxDecibels = -15;
        mediaSource.connect(analyser);
        analyser.connect(audioCtx.destination);
        waveData = new Uint8Array(analyser.frequencyBinCount);
        resetWaveLevels();
        return true;
      } catch (e) {
        teardownGraph(false);
        return false;
      }
    }

    function startWaveLoop() {
      stopWaveLoop();
      if (!analyser) return;
      var g = generation;
      var observedAudio = audio;
      resetWaveLevels();
      waveData = new Uint8Array(analyser.frequencyBinCount);
      analysisSignalSeen = false;
      analysisZeroSince = 0;
      lastWaveRead = 0;

      function frame() {
        waveRaf = 0;
        if (!analyser || !audio || audio !== observedAudio || g !== generation || state.phase !== 'playing' || disposed) return;
        waveRaf = window.requestAnimationFrame(frame);
        var now = Date.now();
        if (now - lastWaveRead < 55) return;
        lastWaveRead = now;
        analyser.getByteFrequencyData(waveData);
        var bins = waveData.length;
        var sampleRate = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : 48000;
        var nyquist = sampleRate / 2;
        var peakLevel = 0;

        for (var b = 0; b < WAVE_BANDS; b++) {
          var f0 = 60 * Math.pow(200, b / WAVE_BANDS);
          var f1 = 60 * Math.pow(200, (b + 1) / WAVE_BANDS);
          var i0 = Math.floor(f0 / nyquist * bins);
          if (i0 < 0) i0 = 0;
          if (i0 >= bins) i0 = bins - 1;
          var i1 = Math.ceil(f1 / nyquist * bins);
          if (i1 <= i0) i1 = i0 + 1;
          if (i1 > bins) i1 = bins;
          var sum = 0;
          var peak = 0;
          var n = 0;
          for (var k = i0; k < i1; k++) {
            var value = waveData[k] / 255;
            sum += value;
            if (value > peak) peak = value;
            n++;
          }
          var average = n ? sum / n : 0;
          var amp = Math.max(peak * 0.55, average * 1.8);
          if (amp > 1) amp = 1;
          amp = Math.pow(amp, 0.75);
          wavePrev[b] = waveLevels[b];
          waveLevels[b] = Math.max(amp, waveLevels[b] * 0.6);
          if (waveLevels[b] > peakLevel) peakLevel = waveLevels[b];
        }

        if (peakLevel > 0.03) {
          analysisSignalSeen = true;
          analysisZeroSince = 0;
        } else if (!analysisSignalSeen) {
          if (!analysisZeroSince) {
            analysisZeroSince = now;
          } else if (now - analysisZeroSince > 4000) {
            // CORS permitted the load yet produced no samples (for example a
            // silent AudioContext). Retry as plain playback so sound is never
            // trapped behind an unavailable visualizer.
            if (audioMode === 'cors') fallbackToPlain();
            else {
              stopWaveLoop();
              resetWaveState();
              state.analysisMode = 'indicator';
              emit();
            }
            return;
          }
        }

        var small = levelsToBraille(waveLevels, wavePrev, SMALL_BANDS);
        var large = levelsToBraille(waveLevels, wavePrev, WAVE_BANDS);
        if (small !== state.waveSmall || large !== state.waveLarge) {
          state.waveSmall = small;
          state.waveLarge = large;
          emitWave();
        }
      }

      waveRaf = window.requestAnimationFrame(frame);
    }

    function armConnectWatchdog() {
      clearConnectTimer();
      var g = generation;
      var timeout = CONNECT_TIMEOUT_MS;
      if (state.current && typeof state.current.connectTimeoutMs === 'number' && isFinite(state.current.connectTimeoutMs)) {
        timeout = Math.min(20000, Math.max(4000, state.current.connectTimeoutMs));
      }
      connectTimer = window.setTimeout(function () {
        connectTimer = null;
        if (!wantPlaying || disposed || g !== generation || state.phase === 'playing') return;
        handleConnectTimeout();
      }, timeout);
    }

    function handleConnectTimeout() {
      if (!wantPlaying || disposed) return;
      if (audioMode === 'cors') {
        fallbackToPlain();
        return;
      }
      // A stream that never produced sound should not burn a second full
      // timeout retrying; once one did play, allow its single reconnect.
      if (playedOnce && reconnects < MAX_RECONNECTS) scheduleReconnect();
      else failPlayback();
    }

    function onAudioPlaying() {
      if (disposed) return;
      if (!wantPlaying) {
        // Adopt an external resume (media key / OS transport) of the element we
        // kept attached after an external pause. Our own Play goes through
        // playStation() and reconnects fresh at the live edge instead.
        if (!audio || audio.paused) return;
        wantPlaying = true;
        generation++;
      }
      reconnects = 0;
      playedOnce = true;
      clearConnectTimer();
      state.phase = 'playing';
      if (audioMode === 'cors' && analyser) {
        state.analysisMode = 'analyser';
        startWaveLoop();
      } else {
        state.analysisMode = 'indicator';
        resetWaveState();
      }
      startMetadataPolling();
      emit();
    }

    function onAudioWaiting() {
      if (!wantPlaying || disposed) return;
      if (state.phase === 'playing') {
        state.phase = 'connecting';
        armConnectWatchdog();
        emit();
      }
    }

    function onAudioEnded() {
      if (!wantPlaying || disposed) return;
      handleAttemptFailure();
    }

    function onAudioError() {
      if (!wantPlaying || disposed || !audio) return;
      handleAttemptFailure();
    }

    function onAudioPause() {
      // An external pause (media key, OS audio session) keeps the element,
      // source and analyser graph attached so a later external Play can resume
      // the still-live stream. Our own Pause uses pausePlayback(), which clears
      // wantPlaying first and releases everything; our internal reloads happen
      // in phase 'connecting', so neither reaches this branch.
      if (!wantPlaying || state.phase !== 'playing' || disposed) return;
      wantPlaying = false;
      generation++;
      clearPlaybackTimers();
      stopMetadataPolling();
      stopWaveLoop();
      resetWaveState();
      state.phase = 'idle';
      state.nowPlaying = null;
      state.metaState = 'idle';
      emit();
    }

    function loadStream() {
      var station = state.current;
      if (!station || disposed) return;
      if (!audio) {
        var useCors = audioMode === 'cors';
        var created = createAudio(useCors);
        if (!created) {
          failPlayback();
          return;
        }
        if (useCors) {
          if (setupCorsGraph(created)) {
            state.analysisMode = 'analyser';
          } else {
            // Web Audio cannot attach to this element; go straight to plain
            // playback so the station stays audible.
            teardownGraph(true);
            destroyAudio();
            audioMode = 'plain';
            state.analysisMode = 'indicator';
            created = createAudio(false);
            if (!created) {
              failPlayback();
              return;
            }
          }
        } else {
          state.analysisMode = 'indicator';
        }
      }

      var target = audio;
      var g = generation;
      try {
        target.volume = state.volume;
        target.muted = !!state.muted;
        // Releasing the old source before every tune guarantees a fresh live
        // edge instead of resuming a stale buffer.
        target.pause();
        target.removeAttribute('src');
        target.load();
        target.src = station.url;
        target.load();
        armConnectWatchdog();
        var attempt = target.play();
        if (attempt && typeof attempt.then === 'function') {
          attempt.then(null, function (err) {
            if (!wantPlaying || disposed || g !== generation || audio !== target) return;
            if (err && err.name === 'AbortError') return;
            if (err && err.name === 'NotAllowedError') {
              failPlayback();
              return;
            }
            handleAttemptFailure();
          });
        }
      } catch (e) {
        handleAttemptFailure();
      }
    }

    function handleAttemptFailure() {
      if (!wantPlaying || disposed) return;
      if (audioMode === 'cors') {
        fallbackToPlain();
        return;
      }
      if (reconnects < MAX_RECONNECTS) scheduleReconnect();
      else failPlayback();
    }

    function fallbackToPlain() {
      if (!wantPlaying || disposed) return;
      if (audioMode !== 'cors') {
        handleAttemptFailure();
        return;
      }
      clearPlaybackTimers();
      generation++;
      audioMode = 'plain';
      reconnects = 0;
      playedOnce = false;
      teardownGraph(true);
      destroyAudio();
      stopMetadataPolling();
      resetWaveState();
      state.analysisMode = 'indicator';
      state.phase = 'connecting';
      state.nowPlaying = null;
      state.metaState = 'idle';
      emit();
      loadStream();
    }

    function scheduleReconnect() {
      if (!wantPlaying || disposed || reconnectTimer !== null) return;
      if (reconnects >= MAX_RECONNECTS) {
        failPlayback();
        return;
      }
      reconnects++;
      clearConnectTimer();
      stopWaveLoop();
      resetWaveState();
      state.phase = 'connecting';
      state.nowPlaying = null;
      state.metaState = 'idle';
      emit();
      var g = generation;
      reconnectTimer = window.setTimeout(function () {
        reconnectTimer = null;
        if (!wantPlaying || disposed || g !== generation) return;
        loadStream();
      }, 900);
    }

    function failPlayback() {
      wantPlaying = false;
      generation++;
      clearPlaybackTimers();
      teardownGraph(true);
      destroyAudio();
      stopMetadataPolling();
      resetWaveState();
      state.phase = 'error';
      state.analysisMode = 'indicator';
      state.nowPlaying = null;
      state.metaState = 'idle';
      emit();
    }

    function pausePlayback() {
      wantPlaying = false;
      generation++;
      clearPlaybackTimers();
      teardownGraph(true);
      destroyAudio();
      stopMetadataPolling();
      resetWaveState();
      state.phase = 'idle';
      state.analysisMode = 'indicator';
      state.nowPlaying = null;
      state.metaState = 'idle';
      emit();
    }

    function playStation(station) {
      if (!station || disposed) return;
      wantPlaying = true;
      reconnects = 0;
      playedOnce = false;
      generation++;
      clearPlaybackTimers();
      teardownGraph(true);
      destroyAudio();
      stopMetadataPolling();
      resetWaveState();
      audioMode = 'cors';
      state.analysisMode = 'indicator';
      state.current = cloneStation(station);
      state.phase = 'connecting';
      state.nowPlaying = null;
      state.metaState = 'idle';
      persist();
      emit();
      loadStream();
    }

    function togglePlayback() {
      if (wantPlaying) pausePlayback();
      else playStation(state.current || DEFAULT_PRESET);
    }

    function selectStation(station) {
      if (!station) return;
      if (wantPlaying && isSameStation(state.current, station)) return;
      playStation(station);
    }

    function cycleStations() {
      return dedupeStations([
        state.pins,
        PRESETS,
        state.remoteResults,
        state.current ? [state.current] : []
      ]);
    }

    function nextInStations(list, currentId) {
      var stations = list || [];
      if (!stations.length) return null;
      var index = -1;
      for (var i = 0; i < stations.length; i++) {
        if (stations[i].id === currentId) {
          index = i;
          break;
        }
      }
      if (index < 0) return stations[0];
      return stations[(index + 1) % stations.length];
    }

    function nextStationAfter(currentId) {
      return nextInStations(cycleStations(), currentId);
    }

    function nextStation() {
      var next = nextStationAfter(state.current && state.current.id);
      if (next) playStation(next);
    }

    function setVolume(value) {
      state.volume = sanitizeVolume(value, state.volume);
      state.muted = false;
      if (audio) {
        try {
          audio.volume = state.volume;
          audio.muted = false;
        } catch (e) { /* ignore */ }
      }
      persist();
      emit();
    }

    function toggleMute() {
      // At zero volume the button is labelled "Unmute"; make that true by
      // restoring an audible level rather than leaving the slider at zero.
      if (state.volume === 0) {
        state.muted = false;
        state.volume = 0.6;
        if (audio) {
          try {
            audio.volume = state.volume;
            audio.muted = false;
          } catch (e) { /* ignore */ }
        }
        persist();
        emit();
        return;
      }
      state.muted = !state.muted;
      if (audio) {
        try { audio.muted = state.muted; } catch (e) { /* ignore */ }
      }
      emit();
    }

    function togglePin(station) {
      if (!station) return;
      var index = -1;
      for (var i = 0; i < state.pins.length; i++) {
        if (isSameStation(state.pins[i], station)) {
          index = i;
          break;
        }
      }
      if (index >= 0) {
        state.pins.splice(index, 1);
      } else {
        var saved = resolveSavedStation(station) || cloneStation(station);
        if (!saved) return;
        if (state.pins.length >= MAX_PINS) state.pins.shift();
        state.pins.push(saved);
      }
      persist();
      emit();
    }

    function teardownRadio() {
      wantPlaying = false;
      generation++;
      clearPlaybackTimers();
      teardownGraph(true);
      destroyAudio();
      stopMetadataPolling();
      abortRemoteSearch();
      resetWaveState();
      state.phase = 'idle';
      state.analysisMode = 'indicator';
      state.nowPlaying = null;
      state.metaState = 'idle';
      state.remoteResults = [];
      state.remoteQuery = '';
      state.searchState = 'idle';
      state.muted = false;
      disposed = true;
    }

    /* ---------------- Radio Browser search ---------------- */

    function newAbortController() {
      var Ctor = (typeof window !== 'undefined' && window.AbortController) ||
        (typeof AbortController !== 'undefined' ? AbortController : null);
      return Ctor ? new Ctor() : null;
    }

    function fetchJsonWithTimeout(url, outerSignal, timeoutMs) {
      var fetchFn = (typeof window !== 'undefined' && window.fetch) ||
        (typeof fetch !== 'undefined' ? fetch : null);
      if (!fetchFn) return Promise.reject(new Error('fetch unavailable'));
      var ctrl = newAbortController();
      var timer = null;
      var onOuterAbort = null;
      var signal = ctrl ? ctrl.signal : (outerSignal || undefined);

      function cleanup() {
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
        if (outerSignal && onOuterAbort && typeof outerSignal.removeEventListener === 'function') {
          outerSignal.removeEventListener('abort', onOuterAbort);
        }
      }

      if (ctrl) {
        timer = window.setTimeout(function () {
          timer = null;
          try { ctrl.abort(); } catch (e) { /* ignore */ }
        }, timeoutMs || SEARCH_TIMEOUT_MS);
        if (outerSignal) {
          if (outerSignal.aborted) ctrl.abort();
          else if (typeof outerSignal.addEventListener === 'function') {
            onOuterAbort = function () { try { ctrl.abort(); } catch (e) { /* ignore */ } };
            outerSignal.addEventListener('abort', onOuterAbort);
          }
        }
      }

      var request;
      try {
        request = fetchFn(url, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          signal: signal,
          credentials: 'omit',
          cache: 'no-store'
        });
      } catch (syncError) {
        cleanup();
        return Promise.reject(syncError);
      }
      return Promise.resolve(request).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'error'));
        return res.json();
      }).then(function (data) {
        cleanup();
        return data;
      }, function (err) {
        cleanup();
        throw err;
      });
    }

    function buildSearchQuery(query) {
      return [
        'name=' + encodeURIComponent(query),
        'limit=' + SEARCH_LIMIT,
        'hidebroken=true',
        'order=votes',
        'reverse=true',
        'is_https=true'
      ].join('&');
    }

    function fetchRadioBrowser(query, outerSignal) {
      function attempt(index) {
        if (index >= RB_BASES.length) return Promise.reject(new Error('All Radio Browser mirrors failed'));
        var url = RB_BASES[index] + '/json/stations/search?' + buildSearchQuery(query);
        return fetchJsonWithTimeout(url, outerSignal, SEARCH_TIMEOUT_MS).then(function (data) {
          if (!Array.isArray(data)) throw new Error('Unexpected Radio Browser response');
          return data;
        }).catch(function (err) {
          if (outerSignal && outerSignal.aborted) throw err;
          return attempt(index + 1);
        });
      }
      return attempt(0);
    }

    function abortRemoteSearch() {
      if (searchAbort) {
        try { searchAbort.abort(); } catch (e) { /* ignore */ }
        searchAbort = null;
      }
      searchToken++;
    }

    function clearRemoteSearch() {
      abortRemoteSearch();
      if (state.remoteResults.length || state.remoteQuery || state.searchState !== 'idle') {
        state.remoteResults = [];
        state.remoteQuery = '';
        state.searchState = 'idle';
        emit();
      }
    }

    function searchRemote(query) {
      var q = cleanText(query, 80);
      abortRemoteSearch();
      var token = searchToken;
      if (q.length < SEARCH_MIN_CHARS) {
        if (state.remoteResults.length || state.remoteQuery || state.searchState !== 'idle') {
          state.remoteResults = [];
          state.remoteQuery = '';
          state.searchState = 'idle';
          emit();
        }
        return;
      }
      var cached = searchCache[q];
      if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL) {
        state.remoteResults = filterRemoteRecords(cached.rows, dedupeStations([state.pins, PRESETS]));
        state.remoteQuery = q;
        state.searchState = 'done';
        emit();
        return;
      }
      state.remoteResults = [];
      state.remoteQuery = q;
      state.searchState = 'loading';
      emit();
      var ctrl = newAbortController();
      searchAbort = ctrl;
      var timedOut = false;
      var overallTimer = null;
      if (ctrl) {
        overallTimer = window.setTimeout(function () {
          timedOut = true;
          try { ctrl.abort(); } catch (e) { /* ignore */ }
        }, SEARCH_TOTAL_TIMEOUT_MS);
      }
      function clearOverallTimer() {
        if (overallTimer !== null) {
          window.clearTimeout(overallTimer);
          overallTimer = null;
        }
      }
      fetchRadioBrowser(q, ctrl ? ctrl.signal : null).then(function (rows) {
        clearOverallTimer();
        if (token !== searchToken || disposed) return;
        searchAbort = null;
        if (Object.keys(searchCache).length >= 30) searchCache = Object.create(null);
        searchCache[q] = { at: Date.now(), rows: rows };
        state.remoteResults = filterRemoteRecords(rows, dedupeStations([state.pins, PRESETS]));
        state.searchState = 'done';
        emit();
      }, function (err) {
        clearOverallTimer();
        if (token !== searchToken || disposed) return;
        searchAbort = null;
        if (err && err.name === 'AbortError' && !timedOut) return;
        state.remoteResults = [];
        state.searchState = 'error';
        emit();
      });
    }

    /* ---------------- now-playing metadata ---------------- */

    function metadataEndpoint(station) {
      var meta = station && station.meta;
      if (!meta || typeof meta !== 'object') return '';
      if (meta.kind === 'somafm') {
        return 'https://somafm.com/songs/' + encodeURIComponent(meta.slug || '') + '.json';
      }
      if (meta.kind === 'nightride') {
        return 'https://stream.nightride.fm/status-json.xsl';
      }
      if (meta.kind === 'eve') {
        return 'https://media01.gamingnow.net:8010/status-json.xsl';
      }
      return '';
    }

    function splitArtistTitle(text) {
      var s = cleanText(text, 160);
      if (!s) return null;
      var parts = s.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
      }
      return { artist: '', title: s };
    }

    function parseMetadata(spec, data) {
      if (!spec || !data || typeof data !== 'object') return null;
      if (spec.kind === 'somafm') {
        var songs = Array.isArray(data.songs) ? data.songs : (Array.isArray(data) ? data : []);
        if (!songs.length) return null;
        var song = songs[0] || {};
        var sArtist = cleanText(song.artist || '', 120);
        var sTitle = cleanText(song.title || '', 120);
        if (!sArtist && !sTitle) return null;
        return { artist: sArtist, title: sTitle || sArtist, album: cleanText(song.album || '', 120) };
      }
      if (spec.kind === 'nightride' || spec.kind === 'eve') {
        var sources = data.icestats && data.icestats.source;
        if (!sources) return null;
        if (!Array.isArray(sources)) sources = [sources];
        var wanted = '/' + String(spec.slug || '') + '.mp3';
        var match = null;
        for (var i = 0; i < sources.length; i++) {
          var source = sources[i] || {};
          var listen = String(source.listenurl || source.listen_url || '');
          if (listen.toLowerCase().slice(-wanted.length) === wanted) {
            match = source;
            break;
          }
        }
        if (!match) return null;
        var raw = match.title || match.songtitle || match.yp_currently_playing || '';
        var split = splitArtistTitle(raw);
        if (!split) return null;
        return { artist: split.artist, title: split.title, album: '' };
      }
      return null;
    }

    function stopMetadataPolling() {
      if (metaTimer !== null) {
        window.clearInterval(metaTimer);
        metaTimer = null;
      }
      if (metaAbort) {
        var pending = metaAbort;
        metaAbort = null;
        try { if (pending.ctrl) pending.ctrl.abort(); } catch (e) { /* ignore */ }
      }
      metaLastFetch = 0;
    }

    function refreshNowPlaying(force) {
      if (!wantPlaying || state.phase !== 'playing' || disposed) return;
      var station = state.current;
      var endpoint = metadataEndpoint(station);
      var spec = station && station.meta;
      if (!endpoint || !spec) {
        if (state.metaState !== 'unavailable') {
          state.metaState = 'unavailable';
          emit();
        }
        return;
      }
      if (metaAbort) return;
      if (!force && metaLastFetch && Date.now() - metaLastFetch < 8000) return;
      var g = generation;
      metaLastFetch = Date.now();
      var ctrl = newAbortController();
      var entry = { ctrl: ctrl, generation: g };
      metaAbort = entry;
      if (state.metaState !== 'loading' && !state.nowPlaying) {
        state.metaState = 'loading';
        emit();
      }
      fetchJsonWithTimeout(endpoint, ctrl ? ctrl.signal : null, META_TIMEOUT_MS).then(function (data) {
        if (metaAbort !== entry) return;
        metaAbort = null;
        if (g !== generation || !wantPlaying || state.phase !== 'playing' || disposed) return;
        var parsed = parseMetadata(spec, data);
        if (parsed) {
          state.nowPlaying = parsed;
          state.metaState = 'ready';
        } else {
          state.nowPlaying = null;
          state.metaState = 'unavailable';
        }
        emit();
      }, function (err) {
        if (metaAbort !== entry) return;
        metaAbort = null;
        if (g !== generation || !wantPlaying || disposed) return;
        if (err && err.name === 'AbortError' && !wantPlaying) return;
        state.nowPlaying = null;
        state.metaState = 'unavailable';
        emit();
      });
    }

    function startMetadataPolling() {
      stopMetadataPolling();
      if (!metadataEndpoint(state.current)) {
        if (state.metaState !== 'unavailable') {
          state.metaState = 'unavailable';
        }
        return;
      }
      var g = generation;
      refreshNowPlaying(true);
      metaTimer = window.setInterval(function () {
        if (g !== generation || !wantPlaying || state.phase !== 'playing' || disposed) return;
        refreshNowPlaying(false);
      }, META_POLL_MS);
    }

    /* ---------------- icons ---------------- */

    function GlyphPlay(props) {
      var size = props && props.size ? props.size : 16;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M5.2 3.2 12.8 8 5.2 12.8Z' }));
    }

    function GlyphPause(props) {
      var size = props && props.size ? props.size : 16;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true', focusable: 'false' },
        h('rect', { x: 4.3, y: 3.3, width: 2.6, height: 9.4, rx: 0.8 }),
        h('rect', { x: 9.1, y: 3.3, width: 2.6, height: 9.4, rx: 0.8 }));
    }

    function GlyphNext(props) {
      var size = props && props.size ? props.size : 16;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M2.8 3.6 7.3 8 2.8 12.4Z' }),
        h('path', { d: 'M8.2 3.6 12.7 8 8.2 12.4Z' }));
    }

    function GlyphChevron(props) {
      var size = props && props.size ? props.size : 10;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M3.4 5.9 8 10.5 12.6 5.9' }));
    }

    function GlyphClose(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5' }));
    }

    function GlyphSearch(props) {
      var size = props && props.size ? props.size : 15;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('circle', { cx: 7.1, cy: 7.1, r: 4.2 }),
        h('path', { d: 'M10.2 10.2 13.4 13.4' }));
    }

    function GlyphPin(props) {
      var size = props && props.size ? props.size : 14;
      var filled = !!(props && props.filled);
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: filled ? 'currentColor' : 'none', fillOpacity: filled ? 0.22 : 0, stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z' }));
    }

    function GlyphVolume(props) {
      var size = props && props.size ? props.size : 15;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M2.5 6.1H5.2L8.6 3.4V12.6L5.2 9.9H2.5Z', fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M10.7 5.6C11.7 6.7 11.7 9.3 10.7 10.4' }),
        h('path', { d: 'M12.5 4.1C14.4 6.1 14.4 9.9 12.5 11.9' }));
    }

    function GlyphMute(props) {
      var size = props && props.size ? props.size : 15;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M2.5 6.1H5.2L8.6 3.4V12.6L5.2 9.9H2.5Z', fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M10.8 6.2 13.8 9.8M13.8 6.2 10.8 9.8' }));
    }

    function GlyphExternal(props) {
      var size = props && props.size ? props.size : 15;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M6.8 3.5H4.2A1.4 1.4 0 0 0 2.8 4.9V11.8A1.4 1.4 0 0 0 4.2 13.2H11.1A1.4 1.4 0 0 0 12.5 11.8V9.2' }),
        h('path', { d: 'M9 2.8H13.2V7M13.2 2.8 7.2 8.8' }));
    }

    function GlyphAlert(props) {
      var size = props && props.size ? props.size : 15;
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('circle', { cx: 8, cy: 8, r: 5.8 }),
        h('path', { d: 'M8 4.8V8.5' }),
        h('circle', { cx: 8, cy: 11, r: 0.8, fill: 'currentColor', stroke: 'none' }));
    }

    function Spinner(props) {
      var size = props && props.size ? props.size : 14;
      return h('span', { className: 'rd-spinner', 'aria-hidden': 'true', style: { width: size + 'px', height: size + 'px' } });
    }

    function EqBars() {
      return h('span', { className: 'rd-eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
    }

    function ActivityDots() {
      return h('span', { className: 'rd-activity', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
    }

    function Wave(props) {
      var tickState = React.useState(0);
      var bump = tickState[1];
      React.useEffect(function () {
        return subscribeWave(function () {
          bump(function (n) { return n + 1; });
        });
      }, []);
      var large = !!(props && props.large);
      var cls = 'rd-wave ' + (large ? 'rd-wave-lg' : 'rd-wave-sm');
      if (state.phase === 'connecting') cls += ' rd-wave-dim';
      return h('span', { className: cls, 'aria-hidden': 'true' }, large ? state.waveLarge : state.waveSmall);
    }

    /* ---------------- view helpers ---------------- */

    function phaseText() {
      if (state.phase === 'playing') return tr('status.playing');
      if (state.phase === 'connecting') return tr('status.connecting');
      if (state.phase === 'error') return tr('status.error');
      return tr('status.idle');
    }

    function phaseDotClass() {
      if (state.phase === 'playing') return 'rd-dot-on';
      if (state.phase === 'connecting') return 'rd-dot-wait';
      if (state.phase === 'error') return 'rd-dot-err';
      return 'rd-dot-idle';
    }

    function playButtonLabel() {
      if (state.phase === 'playing' || state.phase === 'connecting') return tr('btn.pause');
      if (state.phase === 'error') return tr('btn.retry');
      return tr('btn.play');
    }

    function StationRow(props) {
      var station = props.station;
      var current = isSameStation(state.current, station);
      var pinned = isPinned(station);
      var glyph;
      if (current && state.phase === 'connecting') glyph = h(Spinner, { size: 13 });
      else if (current && state.phase === 'error') glyph = h(GlyphAlert, { size: 14 });
      else if (current && state.phase === 'playing') glyph = h(EqBars);
      else glyph = h('span', { className: 'rd-row-play' }, h(GlyphPlay, { size: 11 }));

      var pinLabel = pinned ? tr('btn.unpin', { name: station.name }) : tr('btn.pin', { name: station.name });
      return h('div', { className: 'rd-row' + (current ? ' rd-row-current' : '') },
        h('button', {
          type: 'button',
          className: 'rd-row-main',
          'aria-current': current ? 'true' : undefined,
          onClick: function () { props.onSelect(station); }
        },
          h('span', { className: 'rd-row-glyph' + (current ? ' rd-row-glyph-current' : ''), 'aria-hidden': 'true' }, glyph),
          h('span', { className: 'rd-row-text' },
            h('span', { className: 'rd-row-name' }, station.name),
            h('span', { className: 'rd-row-meta' }, formatStationLine(station)))),
        h('button', {
          type: 'button',
          className: 'rd-pin-btn' + (pinned ? ' rd-pin-on' : ''),
          'data-pin-station': station.id,
          'aria-label': pinLabel,
          'aria-pressed': pinned,
          title: pinLabel,
          onClick: function (event) {
            event.stopPropagation();
            props.onTogglePin(station);
          }
        }, h(GlyphPin, { size: 14, filled: pinned })));
    }

    function StationSection(props) {
      return h('section', { className: 'rd-section' },
        h('div', { className: 'rd-section-head' },
          h('span', { className: 'rd-section-title' }, props.title),
          props.note ? h('span', { className: 'rd-section-note' }, props.note) : null),
        h('div', { className: 'rd-rows' }, props.children));
    }

    function Picker(props) {
      var queryState = React.useState('');
      var query = queryState[0];
      var setQuery = queryState[1];
      var layoutState = React.useState(null);
      var layout = layoutState[0];
      var setLayout = layoutState[1];
      var composingState = React.useState(false);
      var composing = composingState[0];
      var setComposing = composingState[1];
      var popRef = React.useRef(null);
      var inputRef = React.useRef(null);
      var focusDoneRef = React.useRef(false);
      var pendingPinFocusRef = React.useRef(null);
      var composingRef = React.useRef(false);

      var trimmed = query.trim();
      var q = trimmed.length > 80 ? trimmed.slice(0, 80) : trimmed;
      var current = state.current || DEFAULT_PRESET;
      var inline = !!props.inline;

      function updateLayout() {
        var anchor = props.anchorRef && props.anchorRef.current;
        if (!anchor || typeof anchor.getBoundingClientRect !== 'function') return;
        var rect = anchor.getBoundingClientRect();
        var vw = window.innerWidth || 1024;
        var vh = window.innerHeight || 768;
        var next;
        if (vw < 640 || rect.top < 440) {
          next = {
            mobile: true,
            left: 12,
            bottom: 12,
            width: Math.max(240, vw - 24),
            maxHeight: Math.max(280, Math.round(vh * 0.78))
          };
        } else {
          var width = Math.min(420, vw - 24);
          next = {
            mobile: false,
            left: Math.round(Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), vw - width - 12)),
            bottom: Math.max(12, Math.round(vh - rect.top + 10)),
            width: width,
            maxHeight: Math.max(360, Math.min(600, Math.round(rect.top - 22)))
          };
        }
        setLayout(function (previous) {
          if (previous &&
            previous.mobile === next.mobile &&
            previous.left === next.left &&
            previous.bottom === next.bottom &&
            previous.width === next.width &&
            previous.maxHeight === next.maxHeight) return previous;
          return next;
        });
      }

      React.useEffect(function () {
        if (state.phase === 'playing') refreshNowPlaying(false);
        return function () { clearRemoteSearch(); };
      }, []);

      React.useEffect(function () {
        if (!layout || focusDoneRef.current) return;
        focusDoneRef.current = true;
        if (inputRef.current && typeof inputRef.current.focus === 'function') {
          try { inputRef.current.focus(); } catch (e) { /* ignore */ }
        }
      }, [layout]);

      React.useEffect(function () {
        var id = pendingPinFocusRef.current;
        if (!id) return;
        pendingPinFocusRef.current = null;
        var root = popRef.current;
        if (!root || typeof root.querySelectorAll !== 'function') return;
        var buttons = root.querySelectorAll('[data-pin-station]');
        var focused = false;
        for (var i = 0; i < buttons.length; i++) {
          if (buttons[i].getAttribute('data-pin-station') === id) {
            try { buttons[i].focus(); focused = true; } catch (e) { /* ignore */ }
            break;
          }
        }
        if (!focused && inputRef.current && typeof inputRef.current.focus === 'function') {
          try { inputRef.current.focus(); } catch (e) { /* ignore */ }
        }
      });

      React.useEffect(function () {
        if (composing) return undefined;
        if (q.length < SEARCH_MIN_CHARS) {
          searchRemote('');
          return undefined;
        }
        var timer = window.setTimeout(function () { searchRemote(q); }, SEARCH_DEBOUNCE_MS);
        return function () { window.clearTimeout(timer); };
      }, [q, composing]);

      React.useLayoutEffect(function () {
        function onPointerDown(event) {
          var pop = popRef.current;
          var anchor = props.anchorRef && props.anchorRef.current;
          if (pop && pop.contains(event.target)) return;
          if (anchor && anchor.contains(event.target)) return;
          props.onRequestClose(false);
        }
        function onKeyDown(event) {
          if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || composingRef.current) return;
          event.preventDefault();
          event.stopPropagation();
          props.onRequestClose(true);
        }
        function reposition() { updateLayout(); }
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('resize', reposition);
        window.addEventListener('scroll', reposition, true);
        var viewport = window.visualViewport;
        if (viewport && typeof viewport.addEventListener === 'function') {
          viewport.addEventListener('resize', reposition);
        }
        updateLayout();
        var observer = null;
        if (typeof ResizeObserver === 'function' && props.anchorRef && props.anchorRef.current) {
          observer = new ResizeObserver(reposition);
          observer.observe(props.anchorRef.current);
        }
        return function () {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown, true);
          window.removeEventListener('resize', reposition);
          window.removeEventListener('scroll', reposition, true);
          if (viewport && typeof viewport.removeEventListener === 'function') {
            viewport.removeEventListener('resize', reposition);
          }
          if (observer) observer.disconnect();
        };
      }, []);

      var localUniverse = dedupeStations([
        state.pins,
        state.current && !findPreset(state.current.id) ? [state.current] : [],
        PRESETS
      ]);
      var currentUnlisted = state.current && !findPreset(state.current.id) && !isPinned(state.current) ? state.current : null;
      var availablePresets = PRESETS.filter(function (preset) {
        if (isPinned(preset)) return false;
        if (currentUnlisted && isSameStation(currentUnlisted, preset)) return false;
        return true;
      });
      var zhPresetList = availablePresets.filter(function (preset) { return preset.group === 'zh'; });
      var intlPresetList = availablePresets.filter(function (preset) { return preset.group !== 'zh'; });
      var hasQuery = q.length > 0;
      var localMatches = hasQuery ? searchLocalStations(localUniverse, q) : [];
      var remoteReady = q.length >= SEARCH_MIN_CHARS && state.remoteQuery === q;
      var remoteLoading = q.length >= SEARCH_MIN_CHARS && (!remoteReady || state.searchState === 'loading');
      var remoteError = remoteReady && state.searchState === 'error';
      var remoteMatches = remoteReady && state.searchState === 'done' ? state.remoteResults : [];
      var results = dedupeStations([localMatches, remoteMatches]);
      var searchAnnouncement = '';
      if (q.length >= SEARCH_MIN_CHARS) {
        if (remoteLoading) searchAnnouncement = tr('search.loading');
        else if (remoteError) searchAnnouncement = tr('search.announce.error');
        else if (remoteReady && state.searchState === 'done') {
          searchAnnouncement = results.length
            ? tr('search.announce.results', { n: results.length })
            : tr('search.announce.empty');
        }
      }

      function select(station) { selectStation(station); }
      function pin(station) {
        pendingPinFocusRef.current = station.id;
        togglePin(station);
      }

      var listItems = [];
      if (!hasQuery) {
        if (currentUnlisted) {
          listItems.push(h(StationSection, { key: 'current', title: tr('section.current') },
            h(StationRow, { key: currentUnlisted.id, station: currentUnlisted, onSelect: select, onTogglePin: pin })));
        }
        if (state.pins.length) {
          listItems.push(h(StationSection, { key: 'pins', title: tr('section.pinned'), note: String(state.pins.length) },
            state.pins.map(function (station) {
              return h(StationRow, { key: station.id, station: station, onSelect: select, onTogglePin: pin });
            })));
        }
        if (zhPresetList.length) {
          listItems.push(h(StationSection, { key: 'zh', title: tr('section.zh'), note: String(zhPresetList.length) },
            zhPresetList.map(function (station) {
              return h(StationRow, { key: station.id, station: station, onSelect: select, onTogglePin: pin });
            })));
        }
        if (intlPresetList.length) {
          listItems.push(h(StationSection, { key: 'presets', title: tr('section.presets') },
            intlPresetList.map(function (station) {
              return h(StationRow, { key: station.id, station: station, onSelect: select, onTogglePin: pin });
            })));
        }
      } else if (results.length) {
        var resultNote = remoteReady && state.searchState === 'done' && state.remoteResults.length
          ? tr('search.count', { n: state.remoteResults.length })
          : '';
        listItems.push(h(StationSection, { key: 'results', title: tr('section.results'), note: resultNote },
          results.map(function (station) {
            return h(StationRow, { key: station.id, station: station, onSelect: select, onTogglePin: pin });
          })));
        if (remoteLoading) {
          listItems.push(h('div', { key: 'loading-more', className: 'rd-list-note' },
            h(Spinner, { size: 12 }), h('span', null, tr('search.loading'))));
        }
        if (remoteError) {
          listItems.push(h('div', { key: 'error-inline', className: 'rd-list-error' },
            h('span', null, tr('search.error')),
            h('button', { type: 'button', className: 'rd-text-btn', onClick: function () { searchRemote(q); } }, tr('btn.searchRetry'))));
        }
      } else if (q.length < SEARCH_MIN_CHARS) {
        listItems.push(h('div', { key: 'hint', className: 'rd-list-empty' }, tr('search.hint')));
      } else if (remoteError) {
        listItems.push(h('div', { key: 'error', className: 'rd-list-error' },
          h('span', null, tr('search.error')),
          h('button', { type: 'button', className: 'rd-text-btn', onClick: function () { searchRemote(q); } }, tr('btn.searchRetry'))));
      } else if (remoteLoading || !remoteReady) {
        listItems.push(h('div', { key: 'loading', className: 'rd-list-empty rd-list-loading' },
          h(Spinner, { size: 14 }), h('span', null, tr('search.loading'))));
      } else {
        listItems.push(h('div', { key: 'empty', className: 'rd-list-empty' }, tr('search.empty')));
      }

      var signalTrack;
      if (state.phase === 'error') {
        signalTrack = h('div', { className: 'rd-track rd-track-error' },
          h('span', { className: 'rd-error-text' }, tr('hero.error')),
          h('button', { type: 'button', className: 'rd-retry-btn', onClick: togglePlayback }, tr('btn.retry')));
      } else if (state.nowPlaying && state.nowPlaying.title) {
        var np = state.nowPlaying;
        var trackText = np.artist && np.artist.toLowerCase() !== np.title.toLowerCase()
          ? tr('track.by', { artist: np.artist, title: np.title })
          : np.title;
        signalTrack = h('div', { className: 'rd-track', title: trackText }, trackText);
      } else if (state.metaState === 'loading') {
        signalTrack = h('div', { className: 'rd-track' }, tr('meta.loading'));
      } else if (state.phase === 'connecting') {
        signalTrack = h('div', { className: 'rd-track' }, tr('hero.connecting'));
      } else if (state.phase === 'idle') {
        signalTrack = h('div', { className: 'rd-track' }, tr('hero.paused'));
      } else {
        signalTrack = h('div', { className: 'rd-track' }, tr('noMeta.live'));
      }

      var silent = state.muted || state.volume === 0;
      var playLabel = playButtonLabel();
      var playGlyph = state.phase === 'connecting'
        ? h(Spinner, { size: 15 })
        : (state.phase === 'playing' ? h(GlyphPause, { size: 15 }) : h(GlyphPlay, { size: 15 }));

      var popStyle;
      if (!layout) popStyle = { visibility: 'hidden' };
      else if (layout.mobile || inline) popStyle = { visibility: 'visible' };
      else popStyle = {
        left: layout.left + 'px',
        bottom: layout.bottom + 'px',
        width: layout.width + 'px',
        maxHeight: layout.maxHeight + 'px'
      };

      var popClass = 'rd-popover' + (layout && layout.mobile ? ' rd-popover-mobile' : '') + (inline ? ' rd-popover-inline' : '');

      return h('div', {
        className: popClass,
        ref: popRef,
        style: popStyle,
        role: 'dialog',
        'aria-label': tr('aria.picker'),
        'data-radio-picker': 'true'
      },
        h('span', { className: 'rd-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, searchAnnouncement),
        h('div', { className: 'rd-pop-head' },
          h('div', { className: 'rd-pop-titles' },
            h('div', { className: 'rd-pop-title' }, tr('title')),
            h('div', { className: 'rd-pop-sub' }, tr('aria.current', { name: current.name }))),
          h('button', {
            type: 'button',
            className: 'rd-pop-close',
            'aria-label': tr('btn.close'),
            title: tr('btn.close'),
            onClick: function () { props.onRequestClose(true); }
          }, h(GlyphClose, { size: 14 }))),

        h('div', { className: 'rd-search' },
          h('span', { className: 'rd-search-icon' }, h(GlyphSearch, { size: 15 })),
          h('input', {
            ref: inputRef,
            type: 'text',
            className: 'rd-search-input',
            placeholder: tr('search.placeholder'),
            value: query,
            'aria-label': tr('aria.search'),
            autoComplete: 'off',
            autoCorrect: 'off',
            autoCapitalize: 'none',
            spellCheck: false,
            enterKeyHint: 'search',
            inputMode: 'search',
            onChange: function (event) { setQuery(event.target.value); },
            onCompositionStart: function () {
              composingRef.current = true;
              setComposing(true);
            },
            onCompositionEnd: function (event) {
              composingRef.current = false;
              setComposing(false);
              setQuery(event.currentTarget.value);
            }
          }),
          query ? h('button', {
            type: 'button',
            className: 'rd-search-clear',
            'aria-label': tr('btn.clear'),
            title: tr('btn.clear'),
            onClick: function () {
              composingRef.current = false;
              setComposing(false);
              setQuery('');
              if (inputRef.current && typeof inputRef.current.focus === 'function') inputRef.current.focus();
            }
          }, h(GlyphClose, { size: 12 })) : null,
          remoteLoading ? h('span', { className: 'rd-search-spin' }, h(Spinner, { size: 14 })) : null),

        h('div', { className: 'rd-list', 'data-radio-list': 'true' }, listItems),

        h('div', { className: 'rd-signal' },
          h('div', { className: 'rd-signal-row' },
            h(Wave, { large: true }),
            state.phase === 'playing' && state.analysisMode === 'indicator' ? h(ActivityDots) : null,
            h('span', { className: 'rd-signal-state' },
              h('span', { className: 'rd-dot ' + phaseDotClass(), 'aria-hidden': 'true' }),
              phaseText())),
          signalTrack),

        h('div', { className: 'rd-transport' },
          h('button', {
            type: 'button',
            className: 'rd-transport-btn rd-transport-primary',
            'aria-label': playLabel,
            title: playLabel,
            onClick: togglePlayback
          }, playGlyph),
          h('button', {
            type: 'button',
            className: 'rd-transport-btn',
            'aria-label': tr('btn.next'),
            title: tr('btn.nextHint'),
            onClick: nextStation
          }, h(GlyphNext, { size: 15 })),
          h('button', {
            type: 'button',
            className: 'rd-transport-btn',
            'aria-label': tr('btn.mute'),
            'aria-pressed': silent,
            title: silent ? tr('btn.unmute') : tr('btn.mute'),
            onClick: toggleMute
          }, silent ? h(GlyphMute, { size: 15 }) : h(GlyphVolume, { size: 15 })),
          h('input', {
            type: 'range',
            className: 'rd-volume',
            min: 0,
            max: 100,
            step: 1,
            value: String(Math.round(state.volume * 100)),
            'aria-label': tr('aria.volume'),
            title: tr('aria.volume') + ' ' + Math.round(state.volume * 100) + '%',
            onChange: function (event) { setVolume(Number(event.target.value) / 100); }
          }),
          current.homepage ? h('a', {
            className: 'rd-transport-btn',
            href: current.homepage,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': tr('btn.website'),
            title: tr('btn.website')
          }, h(GlyphExternal, { size: 15 })) : null),

        h('div', { className: 'rd-foot' },
          h('a', {
            className: 'rd-foot-link',
            href: 'https://www.radio-browser.info/',
            target: '_blank',
            rel: 'noopener noreferrer'
          }, tr('footer.catalog'))));
    }

    function RadioDock() {
      var tickState = React.useState(0);
      var setTick = tickState[1];
      var openState = React.useState(false);
      var open = openState[0];
      var setOpen = openState[1];
      var anchorRef = React.useRef(null);
      var triggerRef = React.useRef(null);

      React.useEffect(function () {
        return subscribe(function () {
          setTick(function (n) { return n + 1; });
        });
      }, []);

      function closePicker(restoreFocus) {
        setOpen(false);
        if (restoreFocus && triggerRef.current && typeof triggerRef.current.focus === 'function') {
          try { triggerRef.current.focus(); } catch (e) { /* ignore */ }
        }
      }

      var current = state.current || DEFAULT_PRESET;
      var label = playButtonLabel();
      var glyph;
      if (state.phase === 'connecting') glyph = h(Spinner, { size: 13 });
      else if (state.phase === 'playing') glyph = h(GlyphPause, { size: 13 });
      else glyph = h(GlyphPlay, { size: 13 });

      var portalTarget = ReactDOM && typeof ReactDOM.createPortal === 'function' &&
        typeof document !== 'undefined' && document.body ? document.body : null;
      var picker = null;
      var portalPicker = null;
      if (open) {
        picker = h(Picker, {
          anchorRef: anchorRef,
          inline: !portalTarget,
          onRequestClose: closePicker
        });
        if (portalTarget) {
          portalPicker = ReactDOM.createPortal(picker, portalTarget);
          picker = null;
        }
      }

      var stationLabel = tr('aria.station', { name: current.name });
      var showStatus = state.phase === 'connecting' || state.phase === 'error';

      return h(React.Fragment, null,
        h('div', { className: 'rd-dock', 'data-radio-dock': 'true' },
          h('div', { className: 'rd-bar' + (state.phase === 'error' ? ' rd-bar-error' : ''), ref: anchorRef },
            h(Wave, { large: false }),
            state.phase === 'playing' && state.analysisMode === 'indicator' ? h(ActivityDots) : null,
            h('button', {
              type: 'button',
              className: 'rd-station-trigger',
              ref: triggerRef,
              'aria-haspopup': 'dialog',
              'aria-expanded': open,
              'aria-label': stationLabel,
              title: showStatus ? stationLabel + ' · ' + phaseText() : stationLabel,
              onClick: function () {
                if (open) closePicker(true);
                else setOpen(true);
              }
            },
              h('span', { className: 'rd-station-name' }, current.name),
              h('span', { className: 'rd-station-caret' + (open ? ' rd-station-caret-open' : ''), 'aria-hidden': 'true' }, h(GlyphChevron, { size: 9 })),
              showStatus ? h('span', { className: 'rd-bar-status' + (state.phase === 'error' ? ' rd-bar-status-error' : ''), 'aria-hidden': 'true' }, phaseText()) : null),
            h('button', {
              type: 'button',
              className: 'rd-bar-btn',
              'aria-label': label,
              title: label,
              onClick: togglePlayback
            }, glyph),
            h('button', {
              type: 'button',
              className: 'rd-bar-btn',
              'aria-label': tr('btn.next'),
              title: tr('btn.next'),
              onClick: nextStation
            }, h(GlyphNext, { size: 13 }))),
          h('span', { className: 'rd-sr', role: 'status', 'aria-live': 'polite' },
            tr('aria.current', { name: current.name }) + ' · ' + phaseText()),
          picker),
        portalPicker);
    }

    /* ---------------- styles ---------------- */

    var CSS = [
      '.rd-dock, .rd-dock *, .rd-popover, .rd-popover * { box-sizing: border-box; }',
      '.rd-dock { position: relative; display: inline-flex; align-items: center; justify-content: center; flex: 0 1 auto; max-width: 100%; min-width: 0; color: var(--dsw-alias-label-primary); font-family: inherit; }',
      '.rd-bar { display: inline-flex; align-items: center; gap: 1px; height: 24px; max-width: 100%; min-width: 0; padding: 0 4px 0 8px; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); }',
      '.rd-bar-error { border-color: var(--dsw-alias-state-error-primary); }',
      '.rd-wave { flex: none; font-family: "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "Cascadia Mono", monospace; font-weight: 400; line-height: 1; letter-spacing: 0; color: var(--dsw-alias-label-secondary); white-space: nowrap; user-select: none; -webkit-user-select: none; }',
      '.rd-wave-sm { font-size: 8px; line-height: 10px; }',
      '.rd-wave-lg { font-size: 14px; line-height: 18px; }',
      '.rd-wave-dim { opacity: 0.65; }',
      '.rd-activity { display: inline-flex; align-items: center; gap: 2px; flex: none; height: 10px; margin: 0 1px 0 2px; }',
      '.rd-activity i { width: 2.5px; height: 2.5px; border-radius: 50%; background: var(--dsw-alias-label-secondary); animation: rd-pulse 1s ease-in-out infinite; }',
      '.rd-activity i:nth-child(2) { animation-delay: 0.15s; }',
      '.rd-activity i:nth-child(3) { animation-delay: 0.3s; }',
      '.rd-station-trigger { display: inline-flex; align-items: center; gap: 4px; min-width: 0; height: 22px; padding: 0 5px; border: none; border-radius: 6px; background: transparent; color: inherit; font: inherit; font-size: 12px; font-weight: 400; line-height: 20px; cursor: pointer; white-space: nowrap; }',
      '.rd-station-trigger:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.rd-station-trigger:focus-visible, .rd-bar-btn:focus-visible, .rd-row-main:focus-visible, .rd-pin-btn:focus-visible, .rd-pop-close:focus-visible, .rd-search-clear:focus-visible, .rd-text-btn:focus-visible, .rd-transport-btn:focus-visible, .rd-volume:focus-visible, .rd-foot-link:focus-visible, .rd-retry-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.rd-station-name { overflow: hidden; text-overflow: ellipsis; max-width: 168px; }',
      '.rd-station-caret { display: inline-flex; align-items: center; justify-content: center; flex: none; margin-left: -2px; color: var(--dsw-alias-label-secondary); transition: transform 0.15s ease; }',
      '.rd-station-caret-open { transform: rotate(180deg); }',
      '.rd-station-trigger:hover .rd-station-caret { color: var(--dsw-alias-label-primary); }',
      '.rd-bar-status { flex: none; font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-secondary); }',
      '.rd-bar-status-error { color: var(--dsw-alias-state-error-primary); }',
      '.rd-bar-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 22px; padding: 0; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.rd-bar-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.rd-spinner { display: inline-block; flex: none; border: 1.6px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: rd-spin 0.8s linear infinite; }',
      '.rd-popover { position: fixed; z-index: 1200; display: flex; flex-direction: column; width: 420px; max-width: calc(100vw - 24px); overflow: hidden; border: 1px solid var(--dsw-alias-border-l2); border-radius: 16px; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; line-height: 1.4; }',
      '.rd-popover-inline { position: absolute; left: 50%; bottom: 32px; transform: translateX(-50%); width: min(420px, calc(100vw - 24px)); max-height: 70vh; }',
      '.rd-popover-mobile { position: fixed; left: 12px; right: 12px; top: auto; bottom: max(12px, env(safe-area-inset-bottom)); width: auto; max-width: none; max-height: 78vh; max-height: 78dvh; transform: none; }',
      '.rd-pop-head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 12px 8px 14px; }',
      '.rd-pop-titles { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.rd-pop-title { font-size: 14px; font-weight: 700; line-height: 1.25; }',
      '.rd-pop-sub { font-size: 11.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.rd-pop-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.rd-pop-close:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.rd-search { flex: none; display: flex; align-items: center; gap: 7px; height: 34px; margin: 0 12px 8px; padding: 0 8px 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); }',
      '.rd-search:focus-within { border-color: var(--dsw-alias-brand-primary); }',
      '.rd-search-icon { display: inline-flex; flex: none; color: var(--dsw-alias-label-secondary); }',
      '.rd-search-input { flex: 1 1 auto; min-width: 0; height: 30px; padding: 0; border: none; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }',
      '.rd-search-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.8; }',
      '.rd-search-clear { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.rd-search-clear:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.rd-search-spin { display: inline-flex; flex: none; }',
      '.rd-list { flex: 0 1 auto; min-height: 84px; max-height: 292px; overflow-y: auto; overscroll-behavior: contain; padding: 0 6px 4px; scrollbar-width: thin; scrollbar-color: var(--dsw-alias-border-l2) transparent; }',
      '.rd-section + .rd-section { margin-top: 4px; }',
      '.rd-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px 4px; }',
      '.rd-section-title { font-size: 11px; font-weight: 700; letter-spacing: 0.02em; color: var(--dsw-alias-label-secondary); }',
      '.rd-section-note { font-size: 10.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.rd-rows { display: flex; flex-direction: column; gap: 1px; }',
      '.rd-row { display: flex; align-items: center; gap: 2px; min-width: 0; border-radius: 8px; }',
      '.rd-row:hover { background: var(--dsw-alias-bg-layer-1); }',
      '.rd-row-current { background: var(--dsw-alias-bg-layer-1); }',
      '.rd-row-main { flex: 1 1 auto; display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 6px 6px 7px; border: none; border-radius: 8px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }',
      '.rd-row-glyph { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }',
      '.rd-row-glyph-current { background: transparent; color: var(--dsw-alias-brand-primary); }',
      '.rd-row-play { display: inline-flex; align-items: center; justify-content: center; transform: translateX(0.5px); }',
      '.rd-row-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }',
      '.rd-row-name { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.25; }',
      '.rd-row-current .rd-row-name { font-weight: 700; }',
      '.rd-row-meta { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.25; }',
      '.rd-pin-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin-right: 2px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.rd-pin-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.rd-pin-on { color: var(--dsw-alias-brand-primary); }',
      '.rd-eq { display: inline-flex; align-items: flex-end; justify-content: center; gap: 1.5px; width: 13px; height: 12px; }',
      '.rd-eq i { display: block; width: 2px; border-radius: 1px; background: currentColor; transform-origin: center bottom; animation: rd-eq 0.9s ease-in-out infinite; }',
      '.rd-eq i:nth-child(1) { height: 55%; animation-delay: -0.2s; }',
      '.rd-eq i:nth-child(2) { height: 95%; animation-delay: -0.5s; }',
      '.rd-eq i:nth-child(3) { height: 72%; animation-delay: -0.1s; }',
      '.rd-list-empty, .rd-list-error { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 84px; padding: 12px 14px; text-align: center; font-size: 12px; color: var(--dsw-alias-label-secondary); }',
      '.rd-list-loading { flex-direction: row; }',
      '.rd-list-note { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 6px 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }',
      '.rd-text-btn { padding: 0; border: none; background: transparent; color: var(--dsw-alias-brand-primary); font: inherit; font-weight: 600; cursor: pointer; }',
      '.rd-signal { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 10px 14px 8px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }',
      '.rd-signal-row { display: flex; align-items: center; gap: 7px; min-width: 0; min-height: 18px; }',
      '.rd-signal-state { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary); }',
      '.rd-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); flex: none; }',
      '.rd-dot-on { background: var(--dsw-alias-state-success-primary); }',
      '.rd-dot-wait { background: var(--dsw-alias-state-warn-primary); animation: rd-blink 1.2s ease-in-out infinite; }',
      '.rd-dot-err { background: var(--dsw-alias-state-error-primary); }',
      '.rd-dot-idle { background: var(--dsw-alias-state-idle-primary); }',
      '.rd-track { min-height: 18px; font-size: 12.5px; color: var(--dsw-alias-label-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.4; }',
      '.rd-track-error { display: flex; align-items: center; justify-content: space-between; gap: 8px; white-space: normal; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }',
      '.rd-error-text { min-width: 0; flex: 1 1 auto; }',
      '.rd-retry-btn { flex: none; height: 24px; padding: 0 9px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 6px; background: transparent; color: var(--dsw-alias-state-error-primary); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }',
      '.rd-retry-btn:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.rd-transport { flex: none; display: flex; align-items: center; gap: 5px; padding: 2px 12px 8px; background: var(--dsw-alias-bg-layer-1); }',
      '.rd-transport-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; text-decoration: none; }',
      '.rd-transport-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.rd-transport-primary { color: var(--dsw-alias-label-primary); }',
      '.rd-volume { flex: 1 1 auto; min-width: 54px; height: 20px; margin: 0 4px; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }',
      '.rd-foot { flex: none; padding: 0 14px 9px; background: var(--dsw-alias-bg-layer-1); }',
      '.rd-foot-link { font-size: 10.5px; color: var(--dsw-alias-label-secondary); text-decoration: none; }',
      '.rd-foot-link:hover { color: var(--dsw-alias-label-primary); text-decoration: underline; }',
      '.rd-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }',
      '@keyframes rd-spin { to { transform: rotate(360deg); } }',
      '@keyframes rd-pulse { 0%, 100% { opacity: 0.35; transform: translateY(0); } 50% { opacity: 1; transform: translateY(-2px); } }',
      '@keyframes rd-blink { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }',
      '@keyframes rd-eq { 0%, 100% { transform: scaleY(0.45); } 50% { transform: scaleY(1); } }',
      '@media (max-width: 520px) { .rd-bar { padding-left: 7px; padding-right: 3px; } .rd-station-name { max-width: 112px; } .rd-bar-status { display: none; } }',
      '@media (max-width: 380px) { .rd-wave-sm, .rd-station-caret { display: none; } }',
      '@media (pointer: coarse) { .rd-bar { height: 32px; padding-left: 10px; padding-right: 6px; } .rd-bar-btn { width: 30px; height: 30px; } .rd-station-trigger { height: 30px; } .rd-wave-sm { font-size: 10px; } .rd-search { height: 38px; } .rd-search-clear { width: 28px; height: 28px; } .rd-pin-btn { width: 32px; height: 32px; } .rd-pop-close { width: 32px; height: 32px; } .rd-row-main { padding-top: 7px; padding-bottom: 7px; } .rd-transport-btn { width: 34px; height: 34px; } }',
      '@media (prefers-reduced-motion: reduce) { .rd-spinner, .rd-activity i, .rd-eq i, .rd-dot-wait { animation: none !important; } .rd-activity i { opacity: 0.8; } .rd-station-caret { transition: none; } }'
    ].join('\n');

    /* ---------------- activation ---------------- */

    function apply(ctx) {
      C = ctx;
      disposed = false;
      wantPlaying = false;
      generation++;
      clearPlaybackTimers();
      teardownGraph(true);
      destroyAudio();
      stopMetadataPolling();
      abortRemoteSearch();
      state.phase = 'idle';
      state.analysisMode = 'indicator';
      state.nowPlaying = null;
      state.metaState = 'idle';
      state.muted = false;
      state.remoteResults = [];
      state.remoteQuery = '';
      state.searchState = 'idle';
      resetWaveState();
      loadStored();

      ctx.effect(function () {
        return ctx.locale && typeof ctx.locale.register === 'function'
          ? ctx.locale.register(NS, { zh: zhDict, en: enDict })
          : undefined;
      }, 'radio: dictionaries');

      ctx.effect(function () {
        if (!ctx.locale || typeof ctx.locale.subscribe !== 'function') return undefined;
        return ctx.locale.subscribe(function () { emit(); });
      }, 'radio: locale changes');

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
      }, 'radio: styles');

      ctx.effect(function () {
        return function () { teardownRadio(); };
      }, 'radio: playback');

      ctx.slots.inject(SLOT, function () {
        return ctx.slots.register({
          name: SLOT,
          id: ROW_ID,
          order: SLOT_ORDER,
          label: function () { return tr('title'); }
        }, RadioDock);
      });
    }

    return {
      inject: ['slots', 'locale'],
      apply: apply,
      __test__: {
        STORE_KEY: STORE_KEY,
        SLOT: SLOT,
        ROW_ID: ROW_ID,
        SLOT_ORDER: SLOT_ORDER,
        DEFAULT_STATION_ID: DEFAULT_STATION_ID,
        PRESETS: PRESETS,
        RB_BASES: RB_BASES,
        buildSearchQuery: buildSearchQuery,
        normalizeStation: normalizeStation,
        mapRadioBrowserStation: mapRadioBrowserStation,
        filterRemoteRecords: filterRemoteRecords,
        dedupeStations: dedupeStations,
        isPlayableStreamUrl: isPlayableStreamUrl,
        sanitizeHomepage: sanitizeHomepage,
        normalizeStoreData: normalizeStoreData,
        searchLocalStations: searchLocalStations,
        levelsToBraille: levelsToBraille,
        baselineBraille: baselineBraille,
        sanitizeVolume: sanitizeVolume,
        nextInStations: nextInStations,
        cycleStations: cycleStations,
        nextStationAfter: nextStationAfter,
        parseMetadata: parseMetadata,
        metadataEndpoint: metadataEndpoint,
        getState: function () { return state; },
        playStation: playStation,
        pausePlayback: pausePlayback,
        togglePlayback: togglePlayback,
        nextStation: nextStation,
        selectStation: selectStation,
        setVolume: setVolume,
        toggleMute: toggleMute,
        togglePin: togglePin,
        searchRemote: searchRemote,
        clearRemoteSearch: clearRemoteSearch,
        refreshNowPlaying: refreshNowPlaying,
        teardownRadio: teardownRadio
      }
    };
  }
});
