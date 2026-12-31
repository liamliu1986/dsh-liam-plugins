/**
 * Small IMAP client used by Mailbrief.
 *
 * It speaks IMAP4rev1 over implicit TLS and uses BODY.PEEK so reading a brief
 * never marks messages as seen. The implementation covers the flow the plugin
 * needs: LOGIN, optional ID, SELECT INBOX, UID SEARCH ALL, UID FETCH headers or
 * one full message, UID STORE for explicit Seen/Flagged actions and moving a
 * message to the Trash mailbox.
 */

import tls from 'node:tls';
import { isIP } from 'node:net';
import { connectTlsThroughProxy } from './proxy.js';

const MAX_LINE_BYTES = 4 * 1024 * 1024;
const MAX_LITERAL_BYTES = 12 * 1024 * 1024;
const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;
const PARTIAL_MESSAGE_BYTES = 512 * 1024;
const DEFAULT_TIMEOUT_MS = 25_000;
const CONTROL_TIMEOUT_MS = 45_000;
const FETCH_TIMEOUT_MS = 120_000;

export class ImapError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ImapError';
    this.code = code;
  }
}

class SocketReader {
  constructor(socket, { maxLine = MAX_LINE_BYTES, maxLiteral = MAX_LITERAL_BYTES } = {}) {
    this.socket = socket;
    this.maxLine = maxLine;
    this.maxLiteral = maxLiteral;
    // A chunk queue avoids repeatedly copying a multi-megabyte pending literal
    // whenever the next TLS record arrives.
    this.chunks = [];
    this.length = 0;
    this.waiter = null;
    this.failure = null;
    this.ended = false;
    socket.on('data', (chunk) => {
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (data.length === 0) return;
      this.chunks.push(data);
      this.length += data.length;
      this.wake();
    });
    socket.on('error', (error) => {
      this.failure = error;
      this.wake();
    });
    socket.on('close', () => {
      this.ended = true;
      this.wake();
    });
  }

  wake() {
    if (!this.waiter) return;
    const resolve = this.waiter;
    this.waiter = null;
    resolve();
  }

  waitForData() {
    if (this.failure) return Promise.reject(this.failure);
    if (this.ended) return Promise.reject(new ImapError('connection', 'IMAP 服务器已断开连接'));
    return new Promise((resolve) => { this.waiter = resolve; });
  }

  findCRLF() {
    let offset = 0;
    let previousWasCR = false;
    for (const chunk of this.chunks) {
      if (chunk.length === 0) continue;
      if (previousWasCR && chunk[0] === 0x0a) return offset - 1;
      const index = chunk.indexOf('\r\n');
      if (index >= 0) return offset + index;
      previousWasCR = chunk[chunk.length - 1] === 0x0d;
      offset += chunk.length;
    }
    return -1;
  }

  consume(length) {
    if (length <= 0) return Buffer.alloc(0);
    const out = Buffer.allocUnsafe(length);
    let filled = 0;
    while (filled < length) {
      const chunk = this.chunks[0];
      const take = Math.min(chunk.length, length - filled);
      chunk.copy(out, filled, 0, take);
      filled += take;
      if (take === chunk.length) this.chunks.shift();
      else this.chunks[0] = chunk.subarray(take);
    }
    this.length -= length;
    return out;
  }

  async readLine() {
    for (;;) {
      const index = this.findCRLF();
      if (index >= 0) {
        if (index > this.maxLine) throw new ImapError('protocol', 'IMAP 响应行过长');
        const bytes = this.consume(index + 2);
        return bytes.subarray(0, index).toString('utf8');
      }
      if (this.length > this.maxLine) throw new ImapError('protocol', 'IMAP 响应行过长');
      if (this.failure) throw this.failure;
      if (this.ended) throw new ImapError('connection', 'IMAP 服务器在返回完整响应前断开连接');
      await this.waitForData();
    }
  }

  async readExact(length) {
    if (length > this.maxLiteral) {
      throw new ImapError('too-large', '邮件内容过大，已超过 Mailbrief 的安全读取上限');
    }
    while (this.length < length) {
      if (this.failure) throw this.failure;
      if (this.ended) throw new ImapError('connection', 'IMAP 服务器在返回完整内容前断开连接');
      await this.waitForData();
    }
    return this.consume(length);
  }

  /**
   * Read one logical response. IMAP literals are length-prefixed, so read the
   * exact bytes before parsing the trailing line; this avoids treating mail
   * content as protocol text.
   */
  async readResponse() {
    let line = await this.readLine();
    const literals = [];
    let guard = 0;
    for (;;) {
      const match = /\{(\d+)(\+)?\}[ \t]*$/.exec(line);
      if (!match) break;
      if (++guard > 20) throw new ImapError('protocol', 'IMAP 响应包含过多字面量片段');
      const length = Number(match[1]);
      const literal = await this.readExact(length);
      literals.push(literal);
      line = line.slice(0, match.index) + '{literal}';
      line += await this.readLine();
    }
    return { line, literals };
  }
}

function quoteImap(value) {
  const text = String(value ?? '');
  if (/[\r\n\0]/.test(text)) throw new ImapError('config', '邮箱账号或密码包含不支持的控制字符');
  return '"' + text.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

function parseInternalDate(value) {
  if (!value) return null;
  const direct = new Date(value);
  if (Number.isFinite(direct.getTime())) return direct.toISOString();
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  const month = months[match[2].toLowerCase()];
  if (!month) return null;
  const iso = `${match[3]}-${month}-${match[1].padStart(2, '0')}T${match[4]}:${match[5]}:${match[6]}${match[7]}${match[8]}${match[9]}`;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function compactUidSet(uids) {
  const sorted = [...new Set(uids)].sort((a, b) => a - b);
  const ranges = [];
  let start = null;
  let previous = null;
  for (const uid of sorted) {
    if (start === null) { start = uid; previous = uid; continue; }
    if (uid === previous + 1) { previous = uid; continue; }
    ranges.push(start === previous ? String(start) : `${start}:${previous}`);
    start = uid;
    previous = uid;
  }
  if (start !== null) ranges.push(start === previous ? String(start) : `${start}:${previous}`);
  return ranges.join(',');
}

function parseFetchFields(line) {
  const uidMatch = /\bUID (\d+)/i.exec(line);
  const flagsMatch = /FLAGS \(([^)]*)\)/i.exec(line);
  const dateMatch = /INTERNALDATE "([^"]*)"/i.exec(line);
  const sizeMatch = /\bRFC822\.SIZE (\d+)/i.exec(line);
  return {
    uid: uidMatch ? Number(uidMatch[1]) : null,
    flags: flagsMatch ? flagsMatch[1] : '',
    internalDate: dateMatch ? parseInternalDate(dateMatch[1]) : null,
    size: sizeMatch ? Number(sizeMatch[1]) : null,
  };
}

export class ImapSession {
  constructor(socket, reader) {
    this.socket = socket;
    this.reader = reader;
    this.tagCounter = 0;
    this.closed = false;
    this.cachedCapabilities = null;
  }

  async execute(command, { timeoutMs = DEFAULT_TIMEOUT_MS, continuations = [] } = {}) {
    if (this.closed) throw new ImapError('connection', 'IMAP 连接已关闭');
    const tag = 'MB' + (++this.tagCounter);
    const events = [];
    const pendingContinuations = Array.isArray(continuations) ? continuations.slice() : [];
    let timedOut = false;
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        this.close();
        reject(new ImapError('timeout', 'IMAP 请求超时，请检查网络或稍后重试'));
      }, timeoutMs);
    });
    const work = (async () => {
      this.socket.write(`${tag} ${command}\r\n`);
      for (;;) {
        const response = await this.reader.readResponse();
        if (response.line.startsWith(tag + ' ')) {
          const parsed = /^\S+ (\S+)(?: (.*))?$/.exec(response.line);
          return {
            tag,
            status: (parsed?.[1] || 'BAD').toUpperCase(),
            text: parsed?.[2] || '',
            events,
          };
        }
        if (response.line.startsWith('+')) {
          const payload = pendingContinuations.length > 0 ? pendingContinuations.shift() : '';
          this.socket.write(String(payload) + '\r\n');
          events.push(response);
          continue;
        }
        events.push(response);
      }
    })();
    try {
      return await Promise.race([work, timeout]);
    } catch (error) {
      if (timedOut) throw error;
      if (error instanceof ImapError) throw error;
      throw new ImapError('connection', error instanceof Error ? error.message : String(error));
    } finally {
      clearTimeout(timer);
    }
  }

  async start(config) {
    const greeting = await this.reader.readResponse();
    if (!/^\* (OK|PREAUTH)\b/i.test(greeting.line)) {
      throw new ImapError('connection', 'IMAP 服务器拒绝了连接');
    }
    if (!/^\* PREAUTH\b/i.test(greeting.line)) {
      if (typeof config.oauthAccessToken === 'string' && config.oauthAccessToken.length > 0) {
        if (/[\r\n\0\x01]/.test(String(config.username || ''))) {
          throw new ImapError('config', 'OAuth 邮箱地址包含不支持的控制字符');
        }
        const sasl = Buffer.from(
          `user=${config.username}\x01auth=Bearer ${config.oauthAccessToken}\x01\x01`,
          'utf8',
        ).toString('base64');
        const auth = await this.execute('AUTHENTICATE XOAUTH2', {
          timeoutMs: 30_000,
          continuations: [sasl, ''],
        });
        if (auth.status !== 'OK') {
          throw new ImapError('auth', `XOAUTH2 登录失败：${auth.text || '请检查 OAuth 授权范围或重新授权'}`);
        }
      } else {
        const login = await this.execute(`LOGIN ${quoteImap(config.username)} ${quoteImap(config.password)}`);
        if (login.status !== 'OK') {
          throw new ImapError('auth', `IMAP 登录失败：${login.text || '请检查邮箱地址与授权码'}`);
        }
      }
    }
    // NetEase/QQ mailboxes require the IMAP ID command after login. Servers
    // without ID support answer BAD/NO, which is harmless.
    const id = await this.execute('ID ("name" "Mailbrief" "version" "1.0.0" "vendor" "DSH" "support-email" "mailbrief@local")', { timeoutMs: 10_000 });
    void id.status;
  }

  async selectInbox() {
    const result = await this.execute('SELECT "INBOX"', { timeoutMs: CONTROL_TIMEOUT_MS });
    if (result.status !== 'OK') {
      throw new ImapError('select', `无法打开收件箱：${result.text || '未知错误'}`);
    }
    let exists = 0;
    let uidValidity = null;
    let uidNext = null;
    for (const event of result.events) {
      const existsMatch = /^\* (\d+) EXISTS\b/i.exec(event.line);
      if (existsMatch) exists = Number(existsMatch[1]);
      const validityMatch = /\[UIDVALIDITY (\d+)\]/i.exec(event.line);
      if (validityMatch) uidValidity = Number(validityMatch[1]);
      const nextMatch = /\[UIDNEXT (\d+)\]/i.exec(event.line);
      if (nextMatch) uidNext = Number(nextMatch[1]);
    }
    return { exists, uidValidity, uidNext };
  }

  async search(term, label) {
    const result = await this.execute(`UID SEARCH ${term}`, { timeoutMs: CONTROL_TIMEOUT_MS });
    if (result.status !== 'OK') {
      throw new ImapError('search', `无法${label}：${result.text || '未知错误'}`);
    }
    for (const event of result.events) {
      const match = /^\* SEARCH(?: (.*))?$/i.exec(event.line);
      if (!match) continue;
      const ids = (match[1] || '').split(/\s+/).filter(Boolean).map(Number).filter(value => Number.isSafeInteger(value) && value > 0);
      return ids;
    }
    return [];
  }

  async searchAllUids() {
    return this.search('ALL', '检索收件箱');
  }

  async searchUnseen() {
    return this.search('UNSEEN', '统计未读邮件');
  }

  async fetchHeaders(uids) {
    if (!Array.isArray(uids) || uids.length === 0) return [];
    const set = compactUidSet(uids);
    const result = await this.execute(
      `UID FETCH ${set} (UID FLAGS INTERNALDATE RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE)])`,
      { timeoutMs: CONTROL_TIMEOUT_MS },
    );
    if (result.status !== 'OK') {
      throw new ImapError('fetch', `无法读取邮件列表：${result.text || '未知错误'}`);
    }
    const headers = [];
    for (const event of result.events) {
      if (!/\bFETCH\b/i.test(event.line) || event.literals.length === 0) continue;
      const fields = parseFetchFields(event.line);
      if (!fields.uid) continue;
      headers.push({
        uid: fields.uid,
        flags: fields.flags,
        unread: !/\\Seen\b/i.test(fields.flags),
        flagged: /\\Flagged\b/i.test(fields.flags),
        internalDate: fields.internalDate,
        size: fields.size,
        headersRaw: event.literals[0],
      });
    }
    return headers;
  }

  async fetchMessage(uid, { sizeHint = null } = {}) {
    const knownTooLarge = Number.isFinite(sizeHint) && sizeHint > MAX_MESSAGE_BYTES;
    // Always bound the request. Without a trusted size hint, ask for at most
    // the full-message cap (the server returns fewer bytes for smaller mail).
    const limit = knownTooLarge ? PARTIAL_MESSAGE_BYTES : MAX_MESSAGE_BYTES;
    const bodySpec = `BODY.PEEK[]<0.${limit}>`;
    const result = await this.execute(
      `UID FETCH ${Number(uid)} (UID FLAGS INTERNALDATE RFC822.SIZE ${bodySpec})`,
      { timeoutMs: FETCH_TIMEOUT_MS },
    );
    if (result.status !== 'OK') {
      throw new ImapError('fetch', `无法读取邮件内容：${result.text || '未知错误'}`);
    }
    for (const event of result.events) {
      if (!/\bFETCH\b/i.test(event.line) || event.literals.length === 0) continue;
      const fields = parseFetchFields(event.line);
      const raw = event.literals[0];
      const knownSize = Number.isFinite(fields.size) ? fields.size : null;
      const truncated = knownSize !== null ? knownSize > limit : raw.length >= limit;
      return {
        raw,
        flags: fields.flags,
        unread: !/\\Seen\b/i.test(fields.flags),
        flagged: /\\Flagged\b/i.test(fields.flags),
        internalDate: fields.internalDate,
        size: fields.size,
        truncated,
        limit,
      };
    }
    throw new ImapError('not-found', '这封邮件已不在收件箱中，请刷新列表');
  }

  async capabilities() {
    if (this.cachedCapabilities) return this.cachedCapabilities;
    const result = await this.execute('CAPABILITY', { timeoutMs: 10_000 });
    if (result.status !== 'OK') {
      throw new ImapError('protocol', `无法读取 IMAP 服务器能力：${result.text || '未知错误'}`);
    }
    const capabilities = new Set();
    for (const event of result.events) {
      const match = /^\* CAPABILITY (.+)$/i.exec(event.line);
      if (!match) continue;
      for (const token of match[1].trim().split(/\s+/)) {
        if (token) capabilities.add(token.toUpperCase());
      }
    }
    this.cachedCapabilities = capabilities;
    return capabilities;
  }

  async listMailboxes() {
    const result = await this.execute('LIST "" "*"', { timeoutMs: CONTROL_TIMEOUT_MS });
    if (result.status !== 'OK') {
      throw new ImapError('protocol', `无法读取邮箱文件夹列表：${result.text || '未知错误'}`);
    }
    const mailboxes = [];
    for (const event of result.events) {
      const match = /^\* LIST \(([^)]*)\) (?:"(?:\\.|[^"])*"|NIL) (.+)$/i.exec(event.line);
      if (!match) continue;
      const flags = match[1].trim().split(/\s+/).filter(Boolean).map(flag => flag.toUpperCase());
      let name = match[2].trim();
      if (name === '{literal}') {
        if (event.literals.length === 0) continue;
        name = event.literals[0].toString('utf8');
      } else if (name.startsWith('"') && name.endsWith('"')) {
        name = name.slice(1, -1).replace(/\\(["\\])/g, '$1');
      }
      if (name) mailboxes.push({ name, flags });
    }
    return mailboxes;
  }

  async storeFlags(uid, flag, add) {
    const id = Number(uid);
    if (!Number.isInteger(id) || id <= 0) throw new ImapError('config', '邮件编号无效');
    if (flag !== '\\Seen' && flag !== '\\Flagged') {
      throw new ImapError('config', '不支持的邮件标记');
    }
    const result = await this.execute(
      `UID STORE ${id} ${add ? '+' : '-'}FLAGS.SILENT (${flag})`,
      { timeoutMs: CONTROL_TIMEOUT_MS },
    );
    if (result.status !== 'OK') {
      throw new ImapError('store', `无法更新邮件标记：${result.text || '未知错误'}`);
    }
    return { unread: flag === '\\Seen' ? !add : undefined, flagged: flag === '\\Flagged' ? add : undefined };
  }

  async moveToTrash(uid) {
    const id = Number(uid);
    if (!Number.isInteger(id) || id <= 0) throw new ImapError('config', '邮件编号无效');
    const mailboxes = await this.listMailboxes();
    const fallbackNames = new Set(['[gmail]/trash', '[gmail]/bin', 'trash', 'deleted items', 'deleted messages', 'bin']);
    const trash = mailboxes.find(box => box.flags.includes('\\TRASH'))
      || mailboxes.find(box => fallbackNames.has(box.name.toLowerCase()));
    if (!trash) {
      throw new ImapError('trash-not-found', '未找到废纸篓文件夹，已取消删除（不会直接永久删除邮件）');
    }
    const capabilities = await this.capabilities();
    if (capabilities.has('MOVE')) {
      const moved = await this.execute(`UID MOVE ${id} ${quoteImap(trash.name)}`, { timeoutMs: CONTROL_TIMEOUT_MS });
      if (moved.status === 'OK') return { folder: trash.name };
    }
    const copied = await this.execute(`UID COPY ${id} ${quoteImap(trash.name)}`, { timeoutMs: CONTROL_TIMEOUT_MS });
    if (copied.status !== 'OK') {
      throw new ImapError('copy', `无法将邮件复制到废纸篓：${copied.text || '未知错误'}`);
    }
    const stamped = await this.execute(`UID STORE ${id} +FLAGS.SILENT (\\Deleted)`, { timeoutMs: CONTROL_TIMEOUT_MS });
    if (stamped.status !== 'OK') {
      throw new ImapError('store', `邮件已复制到废纸篓，但无法标记原邮件：${stamped.text || '未知错误'}`);
    }
    const expunge = await this.execute(
      capabilities.has('UIDPLUS') ? `UID EXPUNGE ${id}` : 'EXPUNGE',
      { timeoutMs: CONTROL_TIMEOUT_MS },
    );
    if (expunge.status !== 'OK') {
      throw new ImapError('expunge', `邮件已复制到废纸篓，但无法从收件箱移除：${expunge.text || '未知错误'}`);
    }
    return { folder: trash.name };
  }

  async logout() {
    if (this.closed) return;
    try { await this.execute('LOGOUT', { timeoutMs: 3000 }); } catch { /* closing anyway */ }
    this.close();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.destroy(); } catch { /* ignore */ }
  }
}

/**
 * Open an authenticated IMAP session over implicit TLS.
 * Tests may inject `createSocket` and `connectEvent` to exercise the protocol
 * against a local plain socket; production callers leave them unset.
 */
export async function openImap(config, deps = {}) {
  const host = String(config?.host || '').trim();
  const port = Number(config?.port);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ImapError('config', 'IMAP 服务器地址或端口无效');
  }
  const hasOAuthToken = typeof config?.oauthAccessToken === 'string' && config.oauthAccessToken.length > 0;
  if (!String(config?.username || '').trim() || (!config?.password && !hasOAuthToken)) {
    throw new ImapError('config', '请填写邮箱账号和密码/授权码');
  }
  let socket;
  let secureViaProxy = false;
  if (typeof deps.createSocket === 'function') {
    socket = deps.createSocket({ host, port });
  } else if (typeof deps.proxyUrl === 'string' && deps.proxyUrl.trim() !== '') {
    try {
      socket = await connectTlsThroughProxy({
        host,
        port,
        proxyUrl: deps.proxyUrl,
        timeoutMs: deps.connectTimeoutMs ?? 12_000,
      });
    } catch (error) {
      throw new ImapError('connection', `无法通过代理连接 IMAP 服务器：${error.message || error}`);
    }
    secureViaProxy = true;
  } else {
    socket = tls.connect({
      host,
      port,
      ...(isIP(host) ? {} : { servername: host }),
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
    });
  }
  socket.setNoDelay(true);
  const reader = new SocketReader(socket, {
    maxLine: deps.maxLine ?? MAX_LINE_BYTES,
    maxLiteral: deps.maxLiteral ?? MAX_LITERAL_BYTES,
  });

  const connectEvent = deps.connectEvent || (typeof deps.createSocket === 'function' ? 'connect' : 'secureConnect');
  try {
    if (!secureViaProxy) await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(new ImapError('timeout', '连接 IMAP 服务器超时，请检查服务器地址与网络'));
      }, deps.connectTimeoutMs ?? 12_000);
      const onError = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new ImapError('connection', `无法连接 IMAP 服务器：${error.message || error}`));
      };
      socket.once('error', onError);
      socket.once(connectEvent, () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.removeListener('error', onError);
        socket.setTimeout(0);
        resolve();
      });
    });
    const session = new ImapSession(socket, reader);
    await session.start({
      username: config.username,
      password: config.password,
      oauthAccessToken: config.oauthAccessToken,
    });
    return session;
  } catch (error) {
    try { socket.destroy(); } catch { /* ignore */ }
    throw error;
  }
}

export const __test__ = {
  SocketReader,
  quoteImap,
  parseInternalDate,
  compactUidSet,
  parseFetchFields,
  MAX_MESSAGE_BYTES,
  PARTIAL_MESSAGE_BYTES,
};
