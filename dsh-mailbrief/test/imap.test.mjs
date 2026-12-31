import assert from 'node:assert/strict';
import net from 'node:net';
import { openImap, ImapError, __test__ } from '../lib/imap.js';
import { parseMessage } from '../lib/mime.js';

function makeHeaders(uid) {
  const subject = `邮件 ${uid}`;
  const body = [
    `Subject: ${subject}`,
    `From: Sender ${uid} <sender${uid}@example.com>`,
    `To: user@example.com`,
    `Date: Wed, 30 Dec 2026 12:${String(uid % 60).padStart(2, '0')}:00 +0800`,
    `Message-ID: <msg-${uid}@example.com>`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    '',
  ].join('\r\n');
  return { subject, body };
}

function createMockImapServer({
  username = 'user@example.com',
  password = 'app-password-123',
  count = 3,
  capabilities = 'IMAP4rev1 UIDPLUS MOVE',
  trashMissing = false,
  trashName = '[Gmail]/Trash',
} = {}) {
  const commands = [];
  const sockets = new Set();
  const flags = new Map();
  const removed = new Set();
  for (let i = 1; i <= count; i += 1) flags.set(i, new Set(i % 2 === 1 ? ['\\Seen'] : []));
  const flagText = (uid) => Array.from(flags.get(uid) || []).join(' ');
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
          const expected = `LOGIN "${username}" "${password}"`;
          socket.write(`${tag} ${command === expected ? 'OK' : 'NO'} LOGIN completed\r\n`);
        } else if (upper.startsWith('ID ')) {
          // BAD verifies that servers without ID support are tolerated.
          socket.write(`${tag} BAD Unknown command\r\n`);
        } else if (upper === 'CAPABILITY') {
          socket.write(`* CAPABILITY ${capabilities}\r\n${tag} OK CAPABILITY completed\r\n`);
        } else if (upper.startsWith('LIST ')) {
          socket.write('* LIST (\\HasNoChildren) "/" "INBOX"\r\n');
          if (!trashMissing) socket.write(`* LIST (\\HasNoChildren \\Trash) "/" "${trashName}"\r\n`);
          socket.write(`${tag} OK LIST completed\r\n`);
        } else if (upper.startsWith('SELECT ')) {
          socket.write(`* ${count} EXISTS\r\n* 0 RECENT\r\n* OK [UIDVALIDITY 42] UIDs valid\r\n* OK [UIDNEXT 100] Predicted next UID\r\n* FLAGS (\\Seen)\r\n${tag} OK [READ-WRITE] SELECT completed\r\n`);
        } else if (upper === 'UID SEARCH ALL') {
          const ids = Array.from({ length: count }, (_, i) => i + 1).filter(id => !removed.has(id)).join(' ');
          socket.write(`* SEARCH ${ids}\r\n${tag} OK UID SEARCH completed\r\n`);
        } else if (upper === 'UID SEARCH UNSEEN') {
          const ids = Array.from({ length: count }, (_, i) => i + 1)
            .filter(id => !removed.has(id) && !(flags.get(id) || new Set()).has('\\Seen')).join(' ');
          socket.write(`* SEARCH ${ids}\r\n${tag} OK UID SEARCH completed\r\n`);
        } else if (/^UID SEARCH UID \d+$/i.test(command)) {
          const uid = Number(command.split(/\s+/).pop());
          if (uid >= 1 && uid <= count && !removed.has(uid)) socket.write(`* SEARCH ${uid}\r\n`);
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
              } else {
                ids.push(Number(part));
              }
            }
          }
          if (command.includes('BODY.PEEK[HEADER.FIELDS')) {
            for (const uid of ids) {
              if (uid < 1 || uid > count || removed.has(uid)) continue;
              const { body } = makeHeaders(uid);
              const literal = Buffer.from(body, 'utf8');
              socket.write(`* ${uid} FETCH (UID ${uid} FLAGS (${flagText(uid)}) INTERNALDATE "30-Dec-2026 12:${String(uid % 60).padStart(2, '0')}:00 +0800" RFC822.SIZE ${literal.length} BODY[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE)] {${literal.length}}\r\n`);
              socket.write(literal);
              socket.write(')\r\n');
            }
            socket.write(`${tag} OK UID FETCH completed\r\n`);
          } else {
            const uid = ids[0];
            if (!uid || uid < 1 || uid > count || removed.has(uid)) {
              socket.write(`${tag} OK UID FETCH completed\r\n`);
              continue;
            }
            const raw = Buffer.from([
              `From: Sender ${uid} <sender${uid}@example.com>`,
              'To: user@example.com',
              `Subject: 邮件 ${uid}`,
              'Date: Wed, 30 Dec 2026 12:00:00 +0800',
              'Content-Type: text/plain; charset=UTF-8',
              '',
              `这是第 ${uid} 封邮件正文。`,
              // A fake tagged line inside the literal must not end the command.
              `MB99 OK this is mail content, not IMAP protocol`,
              '第二行内容。',
            ].join('\r\n'), 'utf8');
            // UID 1 stands in for a 50 MB message; the bounded fetch still asks
            // for only the configured prefix (verified via the recorded command).
            const advertisedSize = uid === 1 && /BODY\.PEEK\[\]<0\.\d+>/.test(command) ? 50 * 1024 * 1024 : raw.length;
            socket.write(`* 1 FETCH (UID ${uid} FLAGS (${flagText(uid)}) INTERNALDATE "30-Dec-2026 12:00:00 +0800" RFC822.SIZE ${advertisedSize} BODY[] {${raw.length}}\r\n`);
            socket.write(raw);
            socket.write(')\r\n');
            socket.write(`${tag} OK UID FETCH completed\r\n`);
          }
        } else if (/^UID STORE \d+ [+-]FLAGS\.SILENT \([^)]*\)$/i.test(command)) {
          const match = /^UID STORE (\d+) ([+-])FLAGS\.SILENT \(([^)]*)\)$/i.exec(command);
          const uid = Number(match[1]);
          if (uid < 1 || uid > count || removed.has(uid)) {
            socket.write(`${tag} NO Mailbox item not found\r\n`);
          } else {
            const set = flags.get(uid);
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
            const uid = Number(/^UID MOVE (\d+) /i.exec(command)[1]);
            removed.add(uid);
            socket.write(`${tag} OK UID MOVE completed\r\n`);
          }
        } else if (/^UID EXPUNGE \d+$/i.test(command)) {
          const uid = Number(command.split(/\s+/).pop());
          if ((flags.get(uid) || new Set()).has('\\Deleted')) removed.add(uid);
          socket.write(`${tag} OK UID EXPUNGE completed\r\n`);
        } else if (upper === 'EXPUNGE') {
          for (const [uid, set] of flags) if (set.has('\\Deleted')) removed.add(uid);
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
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        server,
        port: server.address().port,
        commands,
        close: () => new Promise((done) => {
          for (const socket of sockets) socket.destroy();
          server.close(() => done());
        }),
      });
    });
  });
}

const mock = await createMockImapServer();
const connect = () => net.connect({ host: '127.0.0.1', port: mock.port });

const session = await openImap(
  { host: '127.0.0.1', port: mock.port, username: 'user@example.com', password: 'app-password-123' },
  { createSocket: connect, connectEvent: 'connect', connectTimeoutMs: 2000 },
);
const selected = await session.selectInbox();
assert.deepEqual(selected, { exists: 3, uidValidity: 42, uidNext: 100 });
assert.deepEqual(await session.searchAllUids(), [1, 2, 3]);
assert.deepEqual(await session.searchUnseen(), [2], 'unread search matches the server \\Seen flags');

const headers = await session.fetchHeaders([1, 2, 3]);
assert.equal(headers.length, 3);
assert.deepEqual(headers.map(item => item.uid), [1, 2, 3]);
assert.equal(headers[0].unread, false, 'uid 1 has \\Seen');
assert.equal(headers[1].unread, true, 'uid 2 is unread');
assert.equal(headers[0].internalDate, '2026-12-30T04:01:00.000Z');
const parsedHeader = parseMessage(headers[0].headersRaw);
assert.equal(parsedHeader.subject, '邮件 1');
assert.equal(parsedHeader.from.email, 'sender1@example.com');

const message = await session.fetchMessage(2);
assert.equal(message.truncated, false);
assert.equal(message.unread, true);
const parsed = parseMessage(message.raw);
assert.equal(parsed.text.includes('MB99 OK this is mail content'), true, 'literal content is not parsed as protocol');
assert.equal(parsed.text.includes('第二行内容'), true);
await session.logout();

assert.ok(mock.commands.some(line => line.startsWith('MB') && /\bLOGIN "user@example\.com" "app-password-123"$/.test(line)));
assert.ok(mock.commands.some(line => /\bID \("name" "Mailbrief"/.test(line)), 'ID is sent after login');
assert.ok(mock.commands.some(line => /\bBODY\.PEEK\[HEADER\.FIELDS/.test(line)), 'header fetch peeks');
assert.ok(mock.commands.some(line => /\bBODY\.PEEK\[\]/.test(line)), 'message fetch peeks');

// Oversized message uses a bounded partial fetch.
const bigHintSession = await openImap(
  { host: '127.0.0.1', port: mock.port, username: 'user@example.com', password: 'app-password-123' },
  { createSocket: connect, connectEvent: 'connect', connectTimeoutMs: 2000 },
);
const big = await bigHintSession.fetchMessage(1, { sizeHint: 50 * 1024 * 1024 });
assert.equal(big.truncated, true);
assert.ok(mock.commands.some(line => /\bBODY\.PEEK\[\]<0\.524288>/.test(line)), 'partial body fetch syntax');
await bigHintSession.logout();

// Missing message yields a clear not-found error.
const missingSession = await openImap(
  { host: '127.0.0.1', port: mock.port, username: 'user@example.com', password: 'app-password-123' },
  { createSocket: connect, connectEvent: 'connect', connectTimeoutMs: 2000 },
);
await assert.rejects(() => missingSession.fetchMessage(99), (error) => error instanceof ImapError && error.code === 'not-found');
missingSession.close();

// Wrong password fails cleanly without leaking the supplied password.
await assert.rejects(
  () => openImap(
    { host: '127.0.0.1', port: mock.port, username: 'user@example.com', password: 'wrong-secret' },
    { createSocket: connect, connectEvent: 'connect', connectTimeoutMs: 2000 },
  ),
  (error) => error instanceof ImapError && error.code === 'auth' && !error.message.includes('wrong-secret'),
);

// Flag updates and moving to Trash use real IMAP write commands.
const writeSession = await openImap(
  { host: '127.0.0.1', port: mock.port, username: 'user@example.com', password: 'app-password-123' },
  { createSocket: connect, connectEvent: 'connect', connectTimeoutMs: 2000 },
);
await writeSession.selectInbox();
assert.equal((await writeSession.capabilities()).has('MOVE'), true);
assert.equal((await writeSession.listMailboxes()).some(box => box.flags.includes('\\TRASH')), true);
assert.equal((await writeSession.storeFlags(2, '\\Seen', true)).unread, false);
assert.deepEqual(await writeSession.searchUnseen(), [], 'UID 2 becomes read on the server');
assert.equal((await writeSession.storeFlags(2, '\\Seen', false)).unread, true);
assert.equal((await writeSession.storeFlags(2, '\\Flagged', true)).flagged, true);
assert.equal((await writeSession.fetchHeaders([2]))[0].flagged, true, 'FLAGS exposes \\Flagged');
assert.equal((await writeSession.fetchHeaders([2]))[0].unread, true, 'FLAGS exposes \\Seen');
assert.equal((await writeSession.moveToTrash(3)).folder, '[Gmail]/Trash');
assert.deepEqual(await writeSession.searchAllUids(), [1, 2], 'UID MOVE removes the message from INBOX');
await writeSession.logout();
assert.ok(mock.commands.some(line => /\bUID STORE 2 \+FLAGS\.SILENT \(\\Flagged\)$/.test(line)));
assert.ok(mock.commands.some(line => /\bUID MOVE 3 "\[Gmail\]\/Trash"$/.test(line)));

// Servers without MOVE use COPY + \\Deleted + UID EXPUNGE.
const fallbackServer = await createMockImapServer({ capabilities: 'IMAP4rev1 UIDPLUS', trashName: 'Deleted Items' });
const fallbackConnect = () => net.connect({ host: '127.0.0.1', port: fallbackServer.port });
const fallbackSession = await openImap(
  { host: '127.0.0.1', port: fallbackServer.port, username: 'user@example.com', password: 'app-password-123' },
  { createSocket: fallbackConnect, connectEvent: 'connect', connectTimeoutMs: 2000 },
);
await fallbackSession.selectInbox();
assert.equal((await fallbackSession.moveToTrash(2)).folder, 'Deleted Items');
assert.deepEqual(await fallbackSession.searchAllUids(), [1, 3]);
assert.ok(fallbackServer.commands.some(line => /\bUID COPY 2 "Deleted Items"$/.test(line)));
assert.ok(fallbackServer.commands.some(line => /\bUID STORE 2 \+FLAGS\.SILENT \(\\Deleted\)$/.test(line)));
assert.ok(fallbackServer.commands.some(line => /\bUID EXPUNGE 2$/.test(line)));
await fallbackSession.logout();
await fallbackServer.close();

// Servers without UIDPLUS fall back to EXPUNGE; a missing Trash folder aborts safely.
const oldServer = await createMockImapServer({ capabilities: 'IMAP4rev1', trashName: 'Trash' });
const oldConnect = () => net.connect({ host: '127.0.0.1', port: oldServer.port });
const oldSession = await openImap(
  { host: '127.0.0.1', port: oldServer.port, username: 'user@example.com', password: 'app-password-123' },
  { createSocket: oldConnect, connectEvent: 'connect', connectTimeoutMs: 2000 },
);
await oldSession.selectInbox();
await oldSession.moveToTrash(1);
assert.ok(oldServer.commands.some(line => /\bEXPUNGE$/.test(line) && !/\bUID EXPUNGE$/.test(line)));
assert.deepEqual(await oldSession.searchAllUids(), [2, 3]);
await oldSession.logout();
await oldServer.close();

const noTrashServer = await createMockImapServer({ trashMissing: true });
const noTrashConnect = () => net.connect({ host: '127.0.0.1', port: noTrashServer.port });
const noTrashSession = await openImap(
  { host: '127.0.0.1', port: noTrashServer.port, username: 'user@example.com', password: 'app-password-123' },
  { createSocket: noTrashConnect, connectEvent: 'connect', connectTimeoutMs: 2000 },
);
await noTrashSession.selectInbox();
await assert.rejects(() => noTrashSession.moveToTrash(1), (error) => error instanceof ImapError && error.code === 'trash-not-found');
assert.deepEqual(await noTrashSession.searchAllUids(), [1, 2, 3], 'a missing Trash folder leaves the message untouched');
await noTrashSession.logout();
await noTrashServer.close();

await mock.close();

// Pure helper checks.
assert.equal(__test__.parseInternalDate('30-Dec-2026 21:00:00 +0800'), '2026-12-30T13:00:00.000Z');
assert.equal(__test__.compactUidSet([5, 1, 2, 3, 9, 11, 12]), '1:3,5,9,11:12');
assert.throws(() => __test__.quoteImap('a\r\nb'), /控制字符/);

console.log('PASS IMAP protocol, literals, partial fetch and auth errors');
