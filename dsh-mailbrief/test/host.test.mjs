import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createMailbriefHost,
  CREDENTIAL_KEY,
  LEGACY_CREDENTIAL_KEY,
  isTrustedRequest,
  normalizeAccountInput,
} from '../index.js';

function createMockImapServer(options) {
  const {
    username, password, total, prefix, uidValidity, day, weekday,
    unseenParity = 'odd',
    capabilities = 'IMAP4rev1 UIDPLUS MOVE',
    trashMissing = false,
  } = options;
  const month = 'Dec';
  const commands = [];
  const sockets = new Set();
  const counts = { login: 0, select: 0, search: 0, unseenSearch: 0, headerFetch: 0, messageFetch: 0 };
  const isUnseen = (uid) => (uid % 2 === 1 ? unseenParity === 'odd' : unseenParity === 'even');
  const flagSets = new Map();
  const removed = new Set();
  for (let i = 1; i <= total; i += 1) flagSets.set(i, new Set(isUnseen(i) ? [] : ['\\Seen']));
  const flagsFor = (uid) => Array.from(flagSets.get(uid) || []).join(' ');
  const timeFor = (uid) => `12:${String(uid % 60).padStart(2, '0')}:00`;

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.write('* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN] Mock IMAP ready\r\n');
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        const newline = buffer.indexOf('\r\n');
        if (newline < 0) break;
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 2);
        commands.push(line);
        const space = line.indexOf(' ');
        if (space < 0) continue;
        const tag = line.slice(0, space);
        const command = line.slice(space + 1);
        const upper = command.toUpperCase();
        if (upper.startsWith('LOGIN ')) {
          counts.login += 1;
          const expected = `LOGIN "${username}" "${password}"`;
          socket.write(`${tag} ${command === expected ? 'OK' : 'NO'} LOGIN completed\r\n`);
        } else if (upper.startsWith('ID ')) {
          socket.write(`${tag} BAD Unknown command\r\n`);
        } else if (upper === 'CAPABILITY') {
          socket.write(`* CAPABILITY ${capabilities}\r\n${tag} OK CAPABILITY completed\r\n`);
        } else if (upper.startsWith('LIST ')) {
          socket.write('* LIST (\\HasNoChildren) "/" "INBOX"\r\n');
          if (!trashMissing) socket.write('* LIST (\\HasNoChildren \\Trash) "/" "Deleted Items"\r\n');
          socket.write(`${tag} OK LIST completed\r\n`);
        } else if (upper.startsWith('SELECT ')) {
          counts.select += 1;
          socket.write(`* ${total} EXISTS\r\n* 0 RECENT\r\n* OK [UIDVALIDITY ${uidValidity}] UIDs valid\r\n* OK [UIDNEXT 100] Predicted next UID\r\n* FLAGS (\\Seen)\r\n${tag} OK [READ-WRITE] SELECT completed\r\n`);
        } else if (upper === 'UID SEARCH ALL') {
          counts.search += 1;
          const ids = Array.from({ length: total }, (_, i) => i + 1).filter(id => !removed.has(id)).join(' ');
          socket.write(`* SEARCH ${ids}\r\n${tag} OK UID SEARCH completed\r\n`);
        } else if (upper === 'UID SEARCH UNSEEN') {
          counts.unseenSearch += 1;
          const ids = Array.from({ length: total }, (_, i) => i + 1)
            .filter(id => !removed.has(id) && !(flagSets.get(id) || new Set()).has('\\Seen')).join(' ');
          socket.write(`* SEARCH ${ids}\r\n${tag} OK UID SEARCH completed\r\n`);
        } else if (/^UID SEARCH UID \d+$/i.test(command)) {
          const uid = Number(command.split(/\s+/).pop());
          if (uid >= 1 && uid <= total && !removed.has(uid)) socket.write(`* SEARCH ${uid}\r\n`);
          else socket.write('* SEARCH\r\n');
          socket.write(`${tag} OK UID SEARCH completed\r\n`);
        } else if (upper.startsWith('UID FETCH ')) {
          const setMatch = /UID FETCH ([0-9,:*]+) \(/i.exec(command);
          const ids = [];
          if (setMatch) {
            for (const part of setMatch[1].split(',')) {
              if (part.includes(':')) {
                const [a, b] = part.split(':').map(Number);
                for (let i = a; i <= b; i++) ids.push(i);
              } else ids.push(Number(part));
            }
          }
          if (command.includes('BODY.PEEK[HEADER.FIELDS')) {
            counts.headerFetch += 1;
            for (const uid of ids) {
              if (uid < 1 || uid > total || removed.has(uid)) continue;
              const header = [
                `From: Sender ${prefix} ${uid} <sender${uid}@${prefix.toLowerCase()}.example.com>`,
                'To: user@example.com',
                `Subject: ${prefix} 邮件 ${uid}`,
                `Date: ${weekday}, ${day} ${month} 2026 ${timeFor(uid)} +0800`,
                `Message-ID: <${prefix}-${uid}@example.com>`,
                'Content-Type: text/plain; charset=UTF-8',
                '',
                '',
              ].join('\r\n');
              const literal = Buffer.from(header, 'utf8');
              socket.write(`* ${uid} FETCH (UID ${uid} FLAGS (${flagsFor(uid)}) INTERNALDATE "${day}-${month}-2026 ${timeFor(uid)} +0800" RFC822.SIZE 900 BODY[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE)] {${literal.length}}\r\n`);
              socket.write(literal);
              socket.write(')\r\n');
            }
            socket.write(`${tag} OK UID FETCH completed\r\n`);
          } else {
            counts.messageFetch += 1;
            const uid = ids[0];
            if (!uid || uid < 1 || uid > total || removed.has(uid)) {
              socket.write(`${tag} OK UID FETCH completed\r\n`);
              continue;
            }
            const boundary = 'mix-test';
            const raw = Buffer.from([
              `From: Sender ${prefix} ${uid} <sender${uid}@${prefix.toLowerCase()}.example.com>`,
              'To: user@example.com',
              'Cc: copy@example.com',
              `Subject: ${prefix} 邮件 ${uid}`,
              `Date: ${weekday}, ${day} ${month} 2026 ${timeFor(uid)} +0800`,
              `Content-Type: multipart/mixed; boundary="${boundary}"`,
              '',
              `--${boundary}`,
              'Content-Type: text/plain; charset=UTF-8',
              '',
              `这是 ${prefix} 第 ${uid} 封邮件正文。请于 2026-12-31 前确认会议安排，预算审批已经完成，报销请在 1 月 5 日之前提交。`,
              `--${boundary}`,
              'Content-Type: application/pdf',
              'Content-Disposition: attachment; filename="=?UTF-8?B?5oql5ZGKLnBkZg==?="',
              'Content-Transfer-Encoding: base64',
              '',
              Buffer.from('%PDF-1.7 mock').toString('base64'),
              `--${boundary}--`,
              '',
            ].join('\r\n'), 'utf8');
            socket.write(`* 1 FETCH (UID ${uid} FLAGS (${flagsFor(uid)}) INTERNALDATE "${day}-${month}-2026 ${timeFor(uid)} +0800" RFC822.SIZE ${raw.length} BODY[] {${raw.length}}\r\n`);
            socket.write(raw);
            socket.write(')\r\n');
            socket.write(`${tag} OK UID FETCH completed\r\n`);
          }
        } else if (/^UID STORE \d+ [+-]FLAGS\.SILENT \([^)]*\)$/i.test(command)) {
          const match = /^UID STORE (\d+) ([+-])FLAGS\.SILENT \(([^)]*)\)$/i.exec(command);
          const uid = Number(match[1]);
          if (uid < 1 || uid > total || removed.has(uid)) {
            socket.write(`${tag} NO Mailbox item not found\r\n`);
          } else {
            const set = flagSets.get(uid);
            for (const flag of match[3].split(/\s+/).filter(Boolean)) {
              if (match[2] === '+') set.add(flag);
              else set.delete(flag);
            }
            socket.write(`${tag} OK UID STORE completed\r\n`);
          }
        } else if (/^UID COPY \d+ ".+"$/i.test(command)) {
          socket.write(`${tag} OK UID COPY completed\r\n`);
        } else if (/^UID MOVE \d+ ".+"$/i.test(command)) {
          if (!capabilities.split(/\s+/).includes('MOVE')) {
            socket.write(`${tag} BAD UID MOVE is not supported\r\n`);
          } else {
            removed.add(Number(/^UID MOVE (\d+) /i.exec(command)[1]));
            socket.write(`${tag} OK UID MOVE completed\r\n`);
          }
        } else if (/^UID EXPUNGE \d+$/i.test(command)) {
          const uid = Number(command.split(/\s+/).pop());
          if ((flagSets.get(uid) || new Set()).has('\\Deleted')) removed.add(uid);
          socket.write(`${tag} OK UID EXPUNGE completed\r\n`);
        } else if (upper === 'EXPUNGE') {
          for (const [uid, set] of flagSets) if (set.has('\\Deleted')) removed.add(uid);
          socket.write(`${tag} OK EXPUNGE completed\r\n`);
        } else if (upper === 'LOGOUT') {
          socket.write('* BYE Mock logging out\r\n' + `${tag} OK LOGOUT completed\r\n`);
          socket.end();
        } else {
          socket.write(`${tag} BAD Unknown command\r\n`);
        }
      }
    });
  });

  let closed = false;
  function stop() {
    if (closed) return Promise.resolve();
    closed = true;
    return new Promise((done) => {
      for (const socket of sockets) socket.destroy();
      server.close(() => done());
    });
  }
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ port: server.address().port, commands, counts, stop });
    });
  });
}

function makeRequest(method, path, body, headers = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  return {
    method,
    url: path,
    headers: { host: '127.0.0.1:23456', ...headers },
    async *[Symbol.asyncIterator]() {
      if (payload) yield payload;
    },
  };
}

function makeResponse() {
  return {
    headersSent: false,
    statusCode: 0,
    headers: null,
    raw: '',
    body: null,
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers;
      this.headersSent = true;
    },
    end(chunk) {
      this.raw = String(chunk ?? '');
      this.body = this.raw ? JSON.parse(this.raw) : null;
    },
  };
}

async function call(host, method, path, body, headers) {
  const req = makeRequest(method, path, body, headers);
  const res = makeResponse();
  await host.handleRequest(req, res);
  return res;
}

function createCredentials() {
  const records = new Map();
  return {
    records,
    service: {
      async readRecord(key) { return records.get(key); },
      async modifyRecord(key, mutate) {
        const next = await mutate(records.get(key));
        if (next !== undefined) records.set(key, next);
        return records.get(key);
      },
      async deleteRecord(key) { records.delete(key); },
    },
  };
}

const mockA = await createMockImapServer({
  username: 'alice@example.com', password: 'alice-secret', total: 17, prefix: 'A', uidValidity: 77,
  day: '30', weekday: 'Wed', unseenParity: 'odd',
});
const mockB = await createMockImapServer({
  username: 'bob@example.com', password: 'bob-secret', total: 5, prefix: 'B', uidValidity: 88,
  day: '31', weekday: 'Thu', unseenParity: 'even',
});

const credentials = createCredentials();
let llmMode = 'ok';
let llmCalls = 0;
let selectionModel = 'mock-model';
const llmRequests = [];
let fakeNow = Date.parse('2026-12-30T12:00:00Z');
const fakeLlm = {
  listProviders() {
    return [
      { id: 'mock-provider', name: 'Mock Provider' },
      { id: 'mock-provider-2', name: 'Second Provider' },
    ];
  },
  async listModels(provider) {
    if (provider === 'mock-provider') {
      return [
        { id: 'mock-model', name: 'Mock Model' },
        { id: 'mock-model-2', name: 'Mock Model 2' },
        { id: 'mock-model-3', name: 'Mock Model 3' },
      ];
    }
    if (provider === 'mock-provider-2') return [{ id: 'other-model', name: 'Other Model' }];
    return [];
  },
  async *stream(options) {
    llmCalls += 1;
    llmRequests.push({ provider: options.provider, model: options.model });
    if (llmMode === 'fail') throw new Error('mock provider unavailable');
    const text = options.model === 'mock-model-3' || options.model === 'other-model'
      ? `第一行：这是 ${options.model} 生成的 AI 摘要。`
      : '第一行：这是 AI 摘要。\n• 关键事项：请确认会议安排。';
    yield { type: 'text-delta', index: 0, text };
    yield { type: 'finish', reason: { kind: 'stop' } };
  },
};
const ctx = {
  credentials: credentials.service,
  get(name) {
    if (name === 'llm') return fakeLlm;
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock-provider', model: selectionModel }) };
    if (name === 'credentials') return credentials.service;
    return undefined;
  },
};
const host = createMailbriefHost(ctx, {
  now: () => fakeNow,
  imapOptions: {
    createSocket: (options) => net.connect({ host: options.host, port: options.port }),
    connectEvent: 'connect',
    connectTimeoutMs: 2000,
  },
});

// Origin / host fence.
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456' } }), true);
assert.equal(isTrustedRequest({ headers: { host: 'localhost:23456', origin: 'http://127.0.0.1:23456' } }), true);
assert.equal(isTrustedRequest({ headers: { host: 'evil.example' } }), false);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', origin: 'http://evil.example' } }), false);
assert.equal(isTrustedRequest({ headers: { host: 'localhost:23456', origin: 'http://localhost:9999' } }), false);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', origin: 'dsh-app://app' } }), true);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', 'sec-fetch-site': 'cross-site' } }), false);
assert.equal(isTrustedRequest({ headers: { host: '127.0.0.1:23456', 'sec-fetch-site': 'same-origin' } }), true);

// AI summaries are opt-in for new accounts; a stored choice is kept on edits.
assert.equal(normalizeAccountInput({ provider: 'qq', email: 'new@example.com', password: 'secret' }, null).useAiSummary, false);
const storedPolicy = {
  provider: 'qq', email: 'new@example.com', imapHost: 'imap.qq.com', imapPort: 993,
  username: 'new@example.com', password: 'secret', useAiSummary: false,
};
assert.equal(normalizeAccountInput({ provider: 'qq', email: 'new@example.com' }, { ...storedPolicy, useAiSummary: true }).useAiSummary, true);
assert.equal(normalizeAccountInput({ provider: 'qq', email: 'new@example.com' }, storedPolicy).useAiSummary, false);

// A saved secret may be reused only for an identical connection identity.
assert.equal(normalizeAccountInput({ provider: 'qq', email: 'new@example.com', displayName: 'Renamed' }, storedPolicy).password, 'secret');
assert.throws(
  () => normalizeAccountInput({ provider: 'gmail', email: 'new@example.com' }, storedPolicy),
  (error) => error.code === 'bad-request' && /重新填写授权码/.test(error.message),
  'changing provider requires a fresh secret',
);
assert.throws(() => normalizeAccountInput({ provider: 'qq', email: 'other@example.com' }, storedPolicy), error => error.code === 'bad-request');
assert.throws(() => normalizeAccountInput({ provider: 'custom', email: 'new@example.com', imapHost: 'imap.evil.example' }, storedPolicy), error => error.code === 'bad-request');
assert.throws(() => normalizeAccountInput({ provider: 'qq', email: 'new@example.com', username: 'other-user' }, storedPolicy), error => error.code === 'bad-request');

// Empty inventory: unconfigured but well-formed, with a zero count.
let response = await call(host, 'GET', '/mailbrief/inbox');
assert.equal(response.statusCode, 200);
assert.equal(response.body.configured, false);
assert.deepEqual(response.body.accounts, []);
assert.deepEqual(response.body.emails, []);
assert.equal(response.body.unreadCount, 0);
assert.equal(response.body.failedCount, 0);
assert.doesNotMatch(JSON.stringify(response.body), /password|secret/i);

response = await call(host, 'GET', '/mailbrief/accounts');
assert.equal(response.statusCode, 200);
assert.deepEqual(response.body, { ok: true, configured: false, accounts: [] });

response = await call(host, 'GET', '/mailbrief/inbox', undefined, { host: 'evil.example' });
assert.equal(response.statusCode, 403);
response = await call(host, 'GET', '/mailbrief/inbox', undefined, { origin: 'http://evil.example' });
assert.equal(response.statusCode, 403);
response = await call(host, 'GET', '/mailbrief/inbox', undefined, { origin: 'dsh-app://app' });
assert.equal(response.statusCode, 200);
response = await call(host, 'GET', '/mailbrief/nope');
assert.equal(response.statusCode, 404);
response = await call(host, 'PUT', '/mailbrief/accounts');
assert.equal(response.statusCode, 405);
response = await call(host, 'POST', '/mailbrief/accounts/remove', { id: 'missing' });
assert.equal(response.statusCode, 200);
assert.deepEqual(response.body, { ok: true, removed: false, id: 'missing' });
response = await call(host, 'GET', '/mailbrief/email?uid=1');
assert.equal(response.statusCode, 400);

const baseA = {
  provider: 'custom', email: 'alice@example.com', displayName: '工作邮箱',
  imapHost: '127.0.0.1', imapPort: mockA.port, username: 'alice@example.com',
  password: 'alice-secret', credentialType: 'authCode', useAiSummary: true,
};
const baseB = {
  provider: 'custom', email: 'bob@example.com', displayName: '个人邮箱',
  imapHost: '127.0.0.1', imapPort: mockB.port, username: 'bob@example.com',
  password: 'bob-secret', credentialType: 'password', useAiSummary: false,
};

// Validation failures never create accounts or trigger logins.
response = await call(host, 'POST', '/mailbrief/accounts', { ...baseA, email: 'bad-email' });
assert.equal(response.statusCode, 400);
response = await call(host, 'POST', '/mailbrief/accounts', { ...baseA, imapHost: 'bad host!' });
assert.equal(response.statusCode, 400);
response = await call(host, 'POST', '/mailbrief/accounts', { ...baseA, password: 'wrong-password' });
assert.equal(response.statusCode, 401);
assert.equal(response.body.error.code, 'auth');
assert.equal(JSON.stringify(response.body).includes('wrong-password'), false, 'password never appears in errors');
assert.equal(credentials.records.size, 0);

// Add two accounts independently.
response = await call(host, 'POST', '/mailbrief/accounts', baseA);
assert.equal(response.statusCode, 200);
assert.equal(response.body.ok, true);
const accountA = response.body.account;
assert.ok(/^mb-[a-f0-9]{12}$/.test(accountA.id), 'new account gets a generated id');
assert.equal(accountA.email, 'alice@example.com');
assert.equal(accountA.displayName, '工作邮箱');
assert.equal(accountA.useAiSummary, true);
assert.equal(accountA.hasPassword, true);
assert.equal(accountA.credentialType, 'authCode');
assert.equal('password' in accountA, false);
assert.equal(JSON.stringify(response.body).includes('alice-secret'), false);
assert.equal(credentials.records.get(CREDENTIAL_KEY).payload.version, 2);
assert.equal(credentials.records.get(CREDENTIAL_KEY).payload.accounts.length, 1);
assert.equal(credentials.records.get(CREDENTIAL_KEY).payload.accounts[0].password, 'alice-secret');
assert.equal(credentials.records.has(LEGACY_CREDENTIAL_KEY), false);

response = await call(host, 'POST', '/mailbrief/accounts', baseB);
assert.equal(response.statusCode, 200);
const accountB = response.body.account;
assert.ok(/^mb-[a-f0-9]{12}$/.test(accountB.id));
assert.notEqual(accountB.id, accountA.id);
assert.equal(accountB.useAiSummary, false);
assert.equal(accountB.credentialType, 'password');
assert.equal(credentials.records.get(CREDENTIAL_KEY).payload.accounts.length, 2);
assert.equal(JSON.stringify(response.body).includes('bob-secret'), false);

response = await call(host, 'GET', '/mailbrief/accounts');
assert.equal(response.statusCode, 200);
assert.equal(response.body.configured, true);
assert.deepEqual(response.body.accounts.map(item => item.email), ['alice@example.com', 'bob@example.com']);
assert.equal(JSON.stringify(response.body).includes('alice-secret'), false);
assert.equal(JSON.stringify(response.body).includes('bob-secret'), false);

// Aggregated inbox: unread totals come from UID SEARCH UNSEEN across whole
// inboxes (A has 9 total while its latest 15 contain 8 unread), and the merged
// list keeps the newest 15 by date across accounts (5 from B + 10 from A).
const beforeInbox = { a: { ...mockA.counts }, b: { ...mockB.counts } };
response = await call(host, 'GET', '/mailbrief/inbox');
assert.equal(response.statusCode, 200);
assert.equal(response.body.ok, true);
assert.equal(response.body.configured, true);
assert.equal(response.body.accounts.length, 2);
assert.equal(response.body.failedCount, 0);
assert.equal(response.body.unreadCount, 11, '9 unread in A plus 2 unread in B');
assert.deepEqual(response.body.accounts.map(item => [item.email, item.ok, item.unreadCount, item.totalCount]), [
  ['alice@example.com', true, 9, 17],
  ['bob@example.com', true, 2, 5],
]);
assert.equal(response.body.accounts[0].uidValidity, 77);
assert.equal(response.body.accounts[1].uidValidity, 88);
assert.equal(response.body.emails.length, 15);
assert.equal(response.body.emails[0].accountId, accountB.id);
assert.equal(response.body.emails[0].uid, 5);
assert.equal(response.body.emails[0].subject, 'B 邮件 5');
assert.equal(response.body.emails[0].accountName, '个人邮箱');
assert.equal(response.body.emails[0].accountEmail, 'bob@example.com');
assert.equal(response.body.emails[0].fromEmail, 'sender5@b.example.com');
assert.equal(response.body.emails[0].unread, false);
assert.equal(response.body.emails[1].unread, true, 'even UIDs are unseen on B');
assert.equal(response.body.emails[4].uid, 1);
assert.equal(response.body.emails[5].accountId, accountA.id);
assert.equal(response.body.emails[5].uid, 17);
assert.equal(response.body.emails[5].subject, 'A 邮件 17');
assert.equal(response.body.emails[5].accountName, '工作邮箱');
assert.equal(response.body.emails[5].fromEmail, 'sender17@a.example.com');
assert.equal(response.body.emails[5].unread, true);
assert.equal(response.body.emails.at(-1).uid, 8);
assert.equal(response.body.emails.filter(item => item.accountId === accountA.id).length, 10);
assert.equal(response.body.emails.filter(item => item.accountId === accountB.id).length, 5);
for (let i = 1; i < response.body.emails.length; i++) {
  assert.ok(Date.parse(response.body.emails[i - 1].date) >= Date.parse(response.body.emails[i].date), 'merged newest-first by date');
}
assert.equal(mockA.counts.unseenSearch, beforeInbox.a.unseenSearch + 1);
assert.equal(mockB.counts.unseenSearch, beforeInbox.b.unseenSearch + 1);
assert.equal(mockA.counts.headerFetch, beforeInbox.a.headerFetch + 1);
assert.equal(mockB.counts.headerFetch, beforeInbox.b.headerFetch + 1);
assert.equal(JSON.stringify(response.body).includes('alice-secret'), false);
assert.equal(JSON.stringify(response.body).includes('bob-secret'), false);
assert.equal('password' in response.body.accounts[0], false);

// Cached aggregate list; explicit refresh reconnects both mailboxes.
const afterFirstInbox = { a: { ...mockA.counts }, b: { ...mockB.counts } };
response = await call(host, 'GET', '/mailbrief/inbox');
assert.equal(response.statusCode, 200);
assert.equal(mockA.counts.select, afterFirstInbox.a.select, 'cached inbox does not reconnect A');
assert.equal(mockB.counts.select, afterFirstInbox.b.select, 'cached inbox does not reconnect B');
response = await call(host, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(mockA.counts.select, afterFirstInbox.a.select + 1);
assert.equal(mockB.counts.select, afterFirstInbox.b.select + 1);

// Detail for A: AI summary, account attribution, attachments, and caches.
const beforeDetail = { a: { ...mockA.counts }, llm: llmCalls };
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=17`);
assert.equal(response.statusCode, 200);
const detailA = response.body.email;
assert.equal(detailA.accountId, accountA.id);
assert.equal(detailA.accountEmail, 'alice@example.com');
assert.equal(detailA.accountName, '工作邮箱');
assert.equal(detailA.uid, 17);
assert.equal(detailA.subject, 'A 邮件 17');
assert.equal(detailA.from.email, 'sender17@a.example.com');
assert.deepEqual(detailA.to, [{ name: '', email: 'user@example.com' }]);
assert.deepEqual(detailA.cc, [{ name: '', email: 'copy@example.com' }]);
assert.match(detailA.bodyExcerpt, /这是 A 第 17 封邮件正文/);
assert.equal(detailA.attachments.length, 1);
assert.equal(detailA.attachments[0].filename, '报告.pdf');
assert.equal(detailA.summaryKind, 'ai');
assert.equal(detailA.summary, '第一行：这是 AI 摘要。\n• 关键事项：请确认会议安排。');
assert.equal(detailA.password, undefined);
assert.equal(JSON.stringify(response.body).includes('alice-secret'), false);
assert.equal(mockA.counts.messageFetch, beforeDetail.a.messageFetch + 1);
assert.equal(llmCalls, beforeDetail.llm + 1);

response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=17&uidv=77`);
assert.equal(response.statusCode, 200);
assert.equal(mockA.counts.messageFetch, beforeDetail.a.messageFetch + 1, 'detail cache avoids a second fetch');
assert.equal(llmCalls, beforeDetail.llm + 1, 'summary cache avoids a second model call');

// The cache key follows the selected model; refresh=1 forces a fresh summary.
selectionModel = 'mock-model-2';
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=17&uidv=77`);
assert.equal(response.statusCode, 200);
assert.equal(mockA.counts.messageFetch, beforeDetail.a.messageFetch + 2, 'a new model route refetches the detail');
assert.equal(llmCalls, beforeDetail.llm + 2, 'a new model route gets a fresh summary');
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=17&uidv=77`);
assert.equal(response.statusCode, 200);
assert.equal(llmCalls, beforeDetail.llm + 2, 'the new model summary is cached');
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=17&uidv=77&refresh=1`);
assert.equal(response.statusCode, 200);
assert.equal(mockA.counts.messageFetch, beforeDetail.a.messageFetch + 3);
assert.equal(llmCalls, beforeDetail.llm + 2, 'refresh reuses the persisted summary for the same email and model');

// A stale UIDVALIDITY from an older list is rejected before reading a body.
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=14&uidv=999`);
assert.equal(response.statusCode, 409);
assert.equal(response.body.error.code, 'uidvalidity-changed');
assert.equal(mockA.counts.messageFetch, beforeDetail.a.messageFetch + 3);

// Missing / unknown account identifiers and bad UIDs are rejected clearly.
response = await call(host, 'GET', `/mailbrief/email?uid=1`);
assert.equal(response.statusCode, 400);
response = await call(host, 'GET', '/mailbrief/email?account=missing&uid=1');
assert.equal(response.statusCode, 404);
assert.equal(response.body.error.code, 'account-not-found');
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=abc`);
assert.equal(response.statusCode, 400);
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=9999`);
assert.equal(response.statusCode, 404);
assert.equal(response.body.error.code, 'not-found');

// Detail for B uses its own account and local summary because AI is off for B.
const callsBeforeB = llmCalls;
response = await call(host, 'GET', `/mailbrief/email?account=${accountB.id}&uid=2`);
assert.equal(response.statusCode, 200);
const detailB = response.body.email;
assert.equal(detailB.accountId, accountB.id);
assert.equal(detailB.accountName, '个人邮箱');
assert.equal(detailB.subject, 'B 邮件 2');
assert.match(detailB.bodyExcerpt, /这是 B 第 2 封邮件正文/);
assert.equal(detailB.summaryKind, 'local');
assert.equal(detailB.fallbackReason, '');
assert.equal(detailB.unread, true);
assert.equal(llmCalls, callsBeforeB, 'B did not trigger a model call');
assert.equal(JSON.stringify(response.body).includes('bob-secret'), false);

// A failed AI summary is cached briefly, then retried after 30 s.
llmMode = 'fail';
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=16`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'local');
assert.equal(response.body.email.fallbackReason, 'mock provider unavailable');
const callsAfterAiFailure = llmCalls;
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=16`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'local');
assert.equal(llmCalls, callsAfterAiFailure, 'fallback cache prevents an immediate model retry');
fakeNow += 31_000;
llmMode = 'ok';
response = await call(host, 'GET', `/mailbrief/email?account=${accountA.id}&uid=16`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'ai', 'fallback expires after 30 seconds');
assert.equal(llmCalls, callsAfterAiFailure + 1);

// Editing an account in place: same identity may keep the saved secret.
response = await call(host, 'POST', '/mailbrief/accounts', {
  id: accountA.id,
  provider: 'custom', email: 'alice@example.com', displayName: '工作邮箱（改）',
  imapHost: '127.0.0.1', imapPort: mockA.port, username: 'alice@example.com', useAiSummary: true,
});
assert.equal(response.statusCode, 200);
assert.equal(response.body.account.id, accountA.id);
assert.equal(response.body.account.displayName, '工作邮箱（改）');
assert.equal(response.body.account.hasPassword, true);
assert.equal(credentials.records.get(CREDENTIAL_KEY).payload.accounts.length, 2);
const recordA1 = credentials.records.get(CREDENTIAL_KEY).payload.accounts.find(item => item.id === accountA.id);
assert.equal(recordA1.password, 'alice-secret', 'blank password keeps the saved one for the same identity');

// Changing identity without a new secret is rejected before any IMAP login.
const loginCountsBeforeIdentityChange = { a: mockA.counts.login, b: mockB.counts.login };
response = await call(host, 'POST', '/mailbrief/accounts', {
  id: accountB.id,
  provider: 'custom', email: 'bob2@example.com', displayName: '个人邮箱',
  imapHost: '127.0.0.1', imapPort: mockB.port, username: 'bob@example.com', useAiSummary: false,
});
assert.equal(response.statusCode, 400);
assert.equal(response.body.error.code, 'bad-request');
assert.match(response.body.error.message, /重新填写授权码/);
assert.equal(mockA.counts.login, loginCountsBeforeIdentityChange.a);
assert.equal(mockB.counts.login, loginCountsBeforeIdentityChange.b);
const recordB1 = credentials.records.get(CREDENTIAL_KEY).payload.accounts.find(item => item.id === accountB.id);
assert.equal(recordB1.email, 'bob@example.com');
assert.equal(recordB1.password, 'bob-secret');
response = await call(host, 'POST', '/mailbrief/accounts', {
  id: accountB.id, provider: 'gmail', email: 'bob@example.com', useAiSummary: false,
});
assert.equal(response.statusCode, 400);
assert.equal(mockB.counts.login, loginCountsBeforeIdentityChange.b, 'switching provider without a new secret never logs in');
response = await call(host, 'POST', '/mailbrief/accounts', { ...baseB, id: 'missing-account' });
assert.equal(response.statusCode, 404);
assert.equal(response.body.error.code, 'account-not-found');

// One failing mailbox must not hide the others. Stopping B makes it fail
// while A still supplies the merged list and unread total.
await mockB.stop();
response = await call(host, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.configured, true);
assert.equal(response.body.failedCount, 1);
assert.equal(response.body.unreadCount, 9, 'unread total still comes from the healthy mailbox');
assert.equal(response.body.accounts.length, 2);
assert.equal(response.body.accounts.find(item => item.id === accountA.id).ok, true);
const failedB = response.body.accounts.find(item => item.id === accountB.id);
assert.equal(failedB.ok, false);
assert.ok(failedB.error && failedB.error.length > 0);
assert.equal(response.body.emails.length, 15);
assert.ok(response.body.emails.every(item => item.accountId === accountA.id), 'emails from failed B are omitted');
assert.equal(response.body.emails[0].uid, 17);
assert.equal(response.body.emails.at(-1).uid, 3);
assert.equal(JSON.stringify(response.body).includes('bob-secret'), false);

// Removing B does not require connecting to it; the aggregate recovers.
response = await call(host, 'POST', '/mailbrief/accounts/remove', { id: accountB.id });
assert.equal(response.statusCode, 200);
assert.deepEqual(response.body, { ok: true, removed: true, id: accountB.id });
assert.equal(credentials.records.get(CREDENTIAL_KEY).payload.accounts.length, 1);
response = await call(host, 'POST', '/mailbrief/accounts/remove', { id: accountB.id });
assert.deepEqual(response.body, { ok: true, removed: false, id: accountB.id });
response = await call(host, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.failedCount, 0);
assert.equal(response.body.unreadCount, 9);
assert.equal(response.body.accounts.length, 1);
assert.equal(response.body.emails.length, 15);
assert.ok(response.body.emails.every(item => item.accountId === accountA.id));

// When every mailbox fails, the aggregate reports per-account failure (not an
// empty inbox) and the unread total is zero until a mailbox recovers.
await mockA.stop();
response = await call(host, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.configured, true);
assert.equal(response.body.failedCount, 1);
assert.equal(response.body.unreadCount, 0);
assert.deepEqual(response.body.emails, []);
assert.equal(response.body.accounts[0].ok, false);
response = await call(host, 'POST', '/mailbrief/accounts/remove', { id: accountA.id });
assert.equal(response.body.removed, true);
response = await call(host, 'GET', '/mailbrief/accounts');
assert.deepEqual(response.body, { ok: true, configured: false, accounts: [] });
response = await call(host, 'GET', '/mailbrief/inbox');
assert.equal(response.statusCode, 200);
assert.equal(response.body.configured, false);
assert.equal(response.body.unreadCount, 0);

// Migration from the previous single-account credential record.
const legacyCredentials = createCredentials();
legacyCredentials.records.set(LEGACY_CREDENTIAL_KEY, {
  kind: 'grant',
  payload: {
    version: 1,
    provider: 'custom',
    email: 'legacy@example.com',
    displayName: '旧账号',
    imapHost: '127.0.0.1',
    imapPort: mockA.port,
    username: 'legacy@example.com',
    password: 'legacy-secret',
    useAiSummary: false,
  },
});
const legacyCtx = {
  credentials: legacyCredentials.service,
  get(name) {
    if (name === 'llm') return fakeLlm;
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock-provider', model: 'mock-model' }) };
    if (name === 'credentials') return legacyCredentials.service;
    return undefined;
  },
};
const legacyHost = createMailbriefHost(legacyCtx, {
  imapOptions: { createSocket: (options) => net.connect({ host: options.host, port: options.port }), connectEvent: 'connect', connectTimeoutMs: 2000 },
});
response = await call(legacyHost, 'GET', '/mailbrief/accounts');
assert.equal(response.statusCode, 200);
assert.equal(response.body.configured, true);
assert.equal(response.body.accounts.length, 1);
assert.equal(response.body.accounts[0].id, 'account-1');
assert.equal(response.body.accounts[0].email, 'legacy@example.com');
assert.equal(response.body.accounts[0].hasPassword, true);
assert.equal(response.body.accounts[0].credentialType, 'authCode', 'legacy password accounts default to authorization code');
assert.equal(JSON.stringify(response.body).includes('legacy-secret'), false);

// A legacy provider (e.g. QQ) edited through the Custom IMAP form keeps its
// stored password when the actual connection target did not change.
const legacyRecord = {
  id: 'account-1', provider: 'qq', email: 'legacy@example.com', displayName: '旧账号',
  imapHost: '127.0.0.1', imapPort: mockA.port, tls: true, username: 'legacy@example.com',
  password: 'legacy-secret', authType: 'password', oauth: null, useAiSummary: false,
};
const remapped = normalizeAccountInput({
  provider: 'custom', email: 'legacy@example.com', displayName: '旧账号',
  imapHost: '127.0.0.1', imapPort: mockA.port, username: 'legacy@example.com',
  credentialType: 'password', password: '', useAiSummary: false,
}, legacyRecord);
assert.equal(remapped.provider, 'custom');
assert.equal(remapped.credentialType, 'password');
assert.equal(remapped.password, 'legacy-secret');
assert.equal(normalizeAccountInput({ ...remapped, credentialType: 'authCode' }, remapped).credentialType, 'authCode');
assert.equal(normalizeAccountInput({ ...remapped, credentialType: 'anything-else' }, remapped).credentialType, 'authCode');
assert.throws(
  () => normalizeAccountInput({ ...remapped, imapPort: mockA.port + 1, password: '' }, remapped),
  /重新填写授权码或登录密码/,
  'a credential is never reused for a different IMAP endpoint',
);
response = await call(legacyHost, 'POST', '/mailbrief/accounts/remove', { id: 'account-1' });
assert.deepEqual(response.body, { ok: true, removed: true, id: 'account-1' });
assert.equal(legacyCredentials.records.has(LEGACY_CREDENTIAL_KEY), false);
assert.equal(legacyCredentials.records.get(CREDENTIAL_KEY).payload.accounts.length, 0);
response = await call(legacyHost, 'GET', '/mailbrief/accounts');
assert.equal(response.body.configured, false);

// Explicit actions synchronize flags and Trash moves to the remote mailbox.
const actionMock = await createMockImapServer({
  username: 'carol@example.com', password: 'carol-secret', total: 5, prefix: 'C',
  uidValidity: 88, day: '30', weekday: 'Wed', unseenParity: 'odd',
});
const actionCredentials = createCredentials();
const actionCtx = {
  credentials: actionCredentials.service,
  get(name) {
    if (name === 'credentials') return actionCredentials.service;
    return undefined;
  },
};
const actionHost = createMailbriefHost(actionCtx, {
  imapOptions: {
    createSocket: (options) => net.connect({ host: options.host, port: options.port }),
    connectEvent: 'connect',
    connectTimeoutMs: 2000,
  },
});
response = await call(actionHost, 'POST', '/mailbrief/accounts', {
  provider: 'custom', email: 'carol@example.com', displayName: '操作测试',
  imapHost: '127.0.0.1', imapPort: actionMock.port, username: 'carol@example.com',
  password: 'carol-secret', credentialType: 'password', useAiSummary: false,
});
assert.equal(response.statusCode, 200);
const actionAccount = response.body.account;

response = await call(actionHost, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.unreadCount, 3);
assert.equal(response.body.emails.length, 5);
assert.equal(response.body.emails[0].uid, 5);

response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 5, uidv: 88, action: 'markRead',
});
assert.equal(response.statusCode, 200);
assert.equal(response.body.unread, false);
assert.equal(actionMock.commands.some(line => /\bUID STORE 5 \+FLAGS\.SILENT \(\\Seen\)$/.test(line)), true);
response = await call(actionHost, 'GET', '/mailbrief/inbox');
assert.equal(response.body.unreadCount, 2, 'markRead invalidates the inbox cache and syncs the count');
assert.equal(response.body.emails.find(item => item.uid === 5).unread, false);

response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 5, uidv: 88, action: 'markUnread',
});
assert.equal(response.statusCode, 200);
assert.equal(response.body.unread, true);
response = await call(actionHost, 'GET', '/mailbrief/inbox');
assert.equal(response.body.unreadCount, 3);

response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 4, uidv: 88, action: 'flag',
});
assert.equal(response.statusCode, 200);
assert.equal(response.body.flagged, true);
response = await call(actionHost, 'GET', `/mailbrief/email?account=${actionAccount.id}&uid=4&uidv=88`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.flagged, true);
response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 4, uidv: 88, action: 'unflag',
});
assert.equal(response.body.flagged, false);

response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 5, uidv: 88, action: 'delete',
});
assert.equal(response.statusCode, 200);
assert.equal(response.body.deleted, true);
assert.equal(actionMock.commands.some(line => /\bUID MOVE 5 "Deleted Items"$/.test(line)), true);
response = await call(actionHost, 'GET', '/mailbrief/inbox');
assert.equal(response.statusCode, 200);
assert.equal(response.body.emails.length, 4);
assert.equal(response.body.emails.some(item => item.uid === 5), false);
assert.equal(response.body.unreadCount, 2);

// Stale UIDVALIDITY never touches the remote message; missing UIDs and methods fail clearly.
const beforeStale = actionMock.commands.length;
response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 4, uidv: 999, action: 'markRead',
});
assert.equal(response.statusCode, 409);
assert.equal(response.body.error.code, 'uidvalidity-changed');
assert.equal(actionMock.commands.slice(beforeStale).some(line => /\bUID STORE\b/.test(line)), false);
response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 99, uidv: 88, action: 'flag',
});
assert.equal(response.statusCode, 404);
assert.equal(response.body.error.code, 'not-found');
response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: 'missing', uid: 1, uidv: 88, action: 'markRead',
});
assert.equal(response.statusCode, 404);
assert.equal(response.body.error.code, 'account-not-found');
response = await call(actionHost, 'POST', '/mailbrief/email/action', {
  account: actionAccount.id, uid: 4, uidv: 88, action: 'archive',
});
assert.equal(response.statusCode, 400);
response = await call(actionHost, 'GET', '/mailbrief/email/action');
assert.equal(response.statusCode, 405);
await actionMock.stop();

// AI summaries are persisted per mailbox, UIDVALIDITY, UID and model, and
// survive a host restart; the user can pin a specific summary model.
const summaryDir = await mkdtemp(join(tmpdir(), 'mailbrief-summary-'));
const summaryCacheFile = join(summaryDir, 'summaries.json');
const preferencesFile = join(summaryDir, 'preferences.json');
const summaryMock = await createMockImapServer({
  username: 'dave@example.com', password: 'dave-secret', total: 2, prefix: 'S',
  uidValidity: 66, day: '30', weekday: 'Wed', unseenParity: 'odd',
});
const summaryCredentials = createCredentials();
const summaryCtx = {
  credentials: summaryCredentials.service,
  get(name) {
    if (name === 'llm') return fakeLlm;
    if (name === 'credentials') return summaryCredentials.service;
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'mock-provider', model: selectionModel }) };
    return undefined;
  },
};
const summaryDeps = {
  now: () => fakeNow,
  imapOptions: {
    createSocket: (options) => net.connect({ host: options.host, port: options.port }),
    connectEvent: 'connect',
    connectTimeoutMs: 2000,
  },
  summaryCacheFile,
  preferencesFile,
};
const summaryHost = createMailbriefHost(summaryCtx, summaryDeps);
selectionModel = 'mock-model';
llmMode = 'ok';
response = await call(summaryHost, 'POST', '/mailbrief/accounts', {
  provider: 'custom', email: 'dave@example.com', displayName: '摘要测试',
  imapHost: '127.0.0.1', imapPort: summaryMock.port, username: 'dave@example.com',
  password: 'dave-secret', credentialType: 'password', useAiSummary: true,
});
assert.equal(response.statusCode, 200);
const summaryAccount = response.body.account;

response = await call(summaryHost, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.emails.length, 2);

response = await call(summaryHost, 'GET', '/mailbrief/models');
assert.equal(response.statusCode, 200);
assert.deepEqual(response.body.providers.map(item => item.id), ['mock-provider', 'mock-provider-2']);
assert.deepEqual(response.body.providers[0].models.map(item => item.id), ['mock-model', 'mock-model-2', 'mock-model-3']);
assert.equal(response.body.selected, null);
assert.deepEqual(response.body.defaultModel, { provider: 'mock-provider', model: 'mock-model' });

const beforeSummary = llmCalls;
response = await call(summaryHost, 'GET', `/mailbrief/email?account=${summaryAccount.id}&uid=2&uidv=66`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'ai');
assert.deepEqual(response.body.email.summaryModel, { provider: 'mock-provider', model: 'mock-model' });
assert.equal(llmCalls, beforeSummary + 1);
response = await call(summaryHost, 'GET', `/mailbrief/email?account=${summaryAccount.id}&uid=2&uidv=66&refresh=1`);
assert.equal(response.statusCode, 200);
assert.equal(llmCalls, beforeSummary + 1, 'forced detail refresh reuses the same model summary');
const cacheAfterFirst = JSON.parse(await readFile(summaryCacheFile, 'utf8'));
assert.equal(Object.keys(cacheAfterFirst.entries).length, 1);
assert.equal(JSON.stringify(cacheAfterFirst).includes('这是第 2 封邮件正文'), false, 'summary cache never stores the raw email body');

// A new host process reading the same native files does not call the model again.
const summaryHost2 = createMailbriefHost(summaryCtx, summaryDeps);
const beforeRestartReuse = llmCalls;
response = await call(summaryHost2, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
response = await call(summaryHost2, 'GET', `/mailbrief/email?account=${summaryAccount.id}&uid=2&uidv=66`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'ai');
assert.equal(llmCalls, beforeRestartReuse, 'persisted AI summary is reused after restart');

// Pin a different model; the same message gets one new summary for that model.
response = await call(summaryHost, 'POST', '/mailbrief/summary-model', {
  summaryModel: { provider: 'mock-provider', model: 'mock-model-3' },
});
assert.equal(response.statusCode, 200);
assert.deepEqual(response.body.summaryModel, { provider: 'mock-provider', model: 'mock-model-3' });
response = await call(summaryHost, 'GET', '/mailbrief/models');
assert.deepEqual(response.body.selected, { provider: 'mock-provider', model: 'mock-model-3' });
const beforePinned = llmCalls;
response = await call(summaryHost, 'GET', `/mailbrief/email?account=${summaryAccount.id}&uid=2&uidv=66&refresh=1`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'ai');
assert.deepEqual(response.body.email.summaryModel, { provider: 'mock-provider', model: 'mock-model-3' });
assert.match(response.body.email.summary, /mock-model-3/);
assert.equal(llmCalls, beforePinned + 1);
assert.deepEqual(llmRequests.at(-1), { provider: 'mock-provider', model: 'mock-model-3' });
response = await call(summaryHost, 'GET', `/mailbrief/email?account=${summaryAccount.id}&uid=2&uidv=66&refresh=1`);
assert.equal(llmCalls, beforePinned + 1, 'pinned model summary is reused');

// Changing the DSH default does not affect an explicit summary model.
selectionModel = 'mock-model-2';
response = await call(summaryHost, 'GET', `/mailbrief/email?account=${summaryAccount.id}&uid=2&uidv=66&refresh=1`);
assert.equal(response.statusCode, 200);
assert.deepEqual(response.body.email.summaryModel, { provider: 'mock-provider', model: 'mock-model-3' });
assert.equal(llmCalls, beforePinned + 1);

// Clearing the pinned model follows the current DSH default again.
response = await call(summaryHost, 'POST', '/mailbrief/summary-model', { summaryModel: null });
assert.equal(response.statusCode, 200);
assert.equal(response.body.summaryModel, null);
const beforeFollowDefault = llmCalls;
response = await call(summaryHost, 'GET', `/mailbrief/email?account=${summaryAccount.id}&uid=2&uidv=66&refresh=1`);
assert.equal(response.statusCode, 200);
assert.deepEqual(response.body.email.summaryModel, { provider: 'mock-provider', model: 'mock-model-2' });
assert.equal(llmCalls, beforeFollowDefault + 1);
response = await call(summaryHost, 'POST', '/mailbrief/summary-model', {
  summaryModel: { provider: 'mock-provider', model: 'not-a-model' },
});
assert.equal(response.statusCode, 400);
const savedPreferences = JSON.parse(await readFile(preferencesFile, 'utf8'));
assert.equal(savedPreferences.summaryModel, null);

// The cache file follows the current aggregated page: only the latest 15
// messages may have persisted summaries, and messages outside it are not stored.
const summaryMock2 = await createMockImapServer({
  username: 'erin@example.com', password: 'erin-secret', total: 20, prefix: 'N',
  uidValidity: 67, day: '31', weekday: 'Thu', unseenParity: 'odd',
});
response = await call(summaryHost, 'POST', '/mailbrief/accounts', {
  provider: 'custom', email: 'erin@example.com', displayName: '第二页邮箱',
  imapHost: '127.0.0.1', imapPort: summaryMock2.port, username: 'erin@example.com',
  password: 'erin-secret', credentialType: 'password', useAiSummary: true,
});
assert.equal(response.statusCode, 200);
const secondSummaryAccount = response.body.account;
response = await call(summaryHost, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.emails.length, 15);
assert.ok(response.body.emails.every(item => item.accountId === secondSummaryAccount.id));
assert.equal(response.body.emails[0].uid, 20);
assert.equal(response.body.emails.at(-1).uid, 6);
let pageCache = JSON.parse(await readFile(summaryCacheFile, 'utf8'));
assert.equal(Object.keys(pageCache.entries).length, 0, 'summaries for messages leaving the page are pruned');

response = await call(summaryHost, 'GET', `/mailbrief/email?account=${secondSummaryAccount.id}&uid=20&uidv=67`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'ai');
pageCache = JSON.parse(await readFile(summaryCacheFile, 'utf8'));
const pageKeys = Object.keys(pageCache.entries);
assert.equal(pageKeys.length, 1);
assert.equal(JSON.parse(pageKeys[0])[3], 20);

response = await call(summaryHost, 'GET', `/mailbrief/email?account=${secondSummaryAccount.id}&uid=5&uidv=67`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.summaryKind, 'ai');
pageCache = JSON.parse(await readFile(summaryCacheFile, 'utf8'));
assert.equal(Object.keys(pageCache.entries).length, 1, 'a message outside the current page is never persisted');
assert.equal(JSON.parse(Object.keys(pageCache.entries)[0])[3], 20);

await summaryMock2.stop();
await summaryMock.stop();
await rm(summaryDir, { recursive: true, force: true });

console.log('PASS multi-mailbox host routes, unread totals, aggregation, credentials, caches and privacy fences');
