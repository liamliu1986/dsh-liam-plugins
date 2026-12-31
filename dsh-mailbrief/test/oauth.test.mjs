import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import {
  createMailbriefHost,
  apply,
  CREDENTIAL_KEY,
  OAUTH_CALLBACK_PATH,
  normalizeOAuthStartInput,
  normalizeGoogleOAuthClient,
  normalizeMicrosoftOAuthClient,
  canonicalEmail,
} from '../index.js';
import { openImap, ImapError } from '../lib/imap.js';

function b64url(value) {
  return Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function makeIdToken(payload) {
  return b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify(payload)) + '.signature';
}

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return JSON.stringify(data); },
  };
}

/* ---------------- mock IMAP server with XOAUTH2 ---------------- */
function createOAuthImapServer() {
  const acceptedTokens = new Map([
    ['access-token-1', 'oauth@example.com'],
    ['access-token-2', 'oauth@example.com'],
    ['ms-access-token-1', 'ms@example.com'],
  ]);
  const total = 4;
  const oauthLogins = [];
  const commands = [];
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.write('* OK [CAPABILITY IMAP4rev1 AUTH=XOAUTH2] Mock OAuth IMAP ready\r\n');
    let buffer = '';
    let authTag = null;
    let authStage = 0; // 1 awaiting SASL response, 2 awaiting empty line after error challenge
    let authUser = null;
    const handleLine = (line) => {
      commands.push(line);
      if (authStage === 1) {
        let user = '';
        let token = '';
        try {
          const decoded = Buffer.from(line.trim(), 'base64').toString('utf8');
          user = /^user=([^\u0001]*)\u0001/.exec(decoded)?.[1] || '';
          token = /auth=Bearer ([^\u0001]*)\u0001\u0001$/.exec(decoded)?.[1] || '';
        } catch { /* invalid base64 */ }
        if (token && acceptedTokens.get(token) === user) {
          authUser = user;
          oauthLogins.push({ user, token });
          authStage = 0;
          socket.write(`${authTag} OK AUTHENTICATE completed\r\n`);
          authTag = null;
        } else {
          authStage = 2;
          socket.write('+ ' + Buffer.from(JSON.stringify({ status: '401', schemes: 'bearer' })).toString('base64') + '\r\n');
        }
        return;
      }
      if (authStage === 2) {
        authStage = 0;
        socket.write(`${authTag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`);
        authTag = null;
        return;
      }
      const space = line.indexOf(' ');
      if (space < 0) return;
      const tag = line.slice(0, space);
      const command = line.slice(space + 1);
      const upper = command.toUpperCase();
      if (upper === 'AUTHENTICATE XOAUTH2') {
        authTag = tag;
        authStage = 1;
        socket.write('+\r\n');
      } else if (!authUser) {
        socket.write(`${tag} NO Authenticate first\r\n`);
      } else if (upper.startsWith('ID ')) {
        socket.write(`${tag} BAD Unknown command\r\n`);
      } else if (upper.startsWith('SELECT ')) {
        socket.write(`* ${total} EXISTS\r\n* OK [UIDVALIDITY 55] UIDs valid\r\n${tag} OK [READ-WRITE] SELECT completed\r\n`);
      } else if (upper === 'UID SEARCH ALL') {
        socket.write('* SEARCH 1 2 3 4\r\n' + `${tag} OK UID SEARCH completed\r\n`);
      } else if (upper === 'UID SEARCH UNSEEN') {
        socket.write('* SEARCH 1 3\r\n' + `${tag} OK UID SEARCH completed\r\n`);
      } else if (upper.startsWith('UID FETCH ')) {
        const setMatch = /UID FETCH ([0-9,:*]+) \(/i.exec(command);
        const ids = [];
        for (const part of (setMatch ? setMatch[1] : '').split(',')) {
          if (!part) continue;
          if (part.includes(':')) {
            const [a, b] = part.split(':').map(Number);
            for (let i = a; i <= b; i++) ids.push(i);
          } else ids.push(Number(part));
        }
        if (command.includes('BODY.PEEK[HEADER.FIELDS')) {
          for (const uid of ids) {
            if (uid < 1 || uid > total) continue;
            const header = Buffer.from([
              `From: OAuth Sender ${uid} <sender${uid}@example.com>`,
              'To: user@example.com',
              `Subject: OAuth 邮件 ${uid}`,
              `Date: Wed, 30 Dec 2026 12:0${uid}:00 +0800`,
              'Content-Type: text/plain; charset=UTF-8',
              '',
              '',
            ].join('\r\n'), 'utf8');
            const flags = [1, 3].includes(uid) ? '' : '\\Seen ';
            socket.write(`* ${uid} FETCH (UID ${uid} FLAGS (${flags}) INTERNALDATE "30-Dec-2026 12:0${uid}:00 +0800" RFC822.SIZE 900 BODY[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE)] {${header.length}}\r\n`);
            socket.write(header);
            socket.write(')\r\n');
          }
          socket.write(`${tag} OK UID FETCH completed\r\n`);
        } else {
          const uid = ids[0];
          if (!uid || uid < 1 || uid > total) {
            socket.write(`${tag} OK UID FETCH completed\r\n`);
          } else {
            const raw = Buffer.from([
              `From: OAuth Sender ${uid} <sender${uid}@example.com>`,
              'To: user@example.com',
              `Subject: OAuth 邮件 ${uid}`,
              `Date: Wed, 30 Dec 2026 12:0${uid}:00 +0800`,
              'Content-Type: text/plain; charset=UTF-8',
              '',
              `这是 OAuth 测试第 ${uid} 封邮件正文。请于 2026-12-31 前确认会议安排。`,
            ].join('\r\n'), 'utf8');
            socket.write(`* 1 FETCH (UID ${uid} FLAGS () INTERNALDATE "30-Dec-2026 12:0${uid}:00 +0800" RFC822.SIZE ${raw.length} BODY[] {${raw.length}}\r\n`);
            socket.write(raw);
            socket.write(')\r\n');
            socket.write(`${tag} OK UID FETCH completed\r\n`);
          }
        }
      } else if (upper === 'LOGOUT') {
        socket.write('* BYE Mock logging out\r\n' + `${tag} OK LOGOUT completed\r\n`);
        socket.end();
      } else {
        socket.write(`${tag} BAD Unknown command\r\n`);
      }
    };
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        const newline = buffer.indexOf('\r\n');
        if (newline < 0) break;
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 2);
        handleLine(line);
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        port: server.address().port,
        oauthLogins,
        commands,
        stop: () => new Promise((done) => {
          for (const socket of sockets) socket.destroy();
          server.close(() => done());
        }),
      });
    });
  });
}

function makeRequest(method, path, body, headers = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  return {
    method,
    url: path,
    headers: { host: '127.0.0.1:29123', ...headers },
    async *[Symbol.asyncIterator]() { if (payload) yield payload; },
  };
}

function makeJsonResponse() {
  return {
    headersSent: false,
    statusCode: 0,
    headers: null,
    raw: '',
    body: null,
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; this.headersSent = true; },
    end(chunk) { this.raw = String(chunk ?? ''); this.body = this.raw ? JSON.parse(this.raw) : null; },
  };
}

async function call(host, method, path, body, headers) {
  const response = makeJsonResponse();
  await host.handleRequest(makeRequest(method, path, body, headers), response);
  return response;
}

async function callback(host, params) {
  const response = {
    headersSent: false,
    statusCode: 0,
    headers: null,
    raw: '',
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; this.headersSent = true; },
    end(chunk) { this.raw = String(chunk ?? ''); },
  };
  const query = new URLSearchParams(params).toString();
  await host.handleOAuthCallback(makeRequest('GET', `${OAUTH_CALLBACK_PATH}?${query}`), response);
  return response;
}

function loopbackCallback(redirectUri, params) {
  const target = new URL(redirectUri);
  target.search = '?' + new URLSearchParams(params).toString();
  return new Promise((resolve, reject) => {
    const request = http.get(target, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        statusCode: res.statusCode,
        headers: res.headers,
        raw: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    request.on('error', reject);
    request.setTimeout(10_000, () => request.destroy(new Error('loopback callback timed out')));
  });
}

/* ---------------- XOAUTH2 protocol test ---------------- */
const imap = await createOAuthImapServer();
const imapDeps = {
  createSocket: () => net.connect({ host: '127.0.0.1', port: imap.port }),
  connectEvent: 'connect',
  connectTimeoutMs: 2000,
};

const xoauthSession = await openImap(
  { host: 'imap.gmail.com', port: 993, username: 'oauth@example.com', oauthAccessToken: 'access-token-1' },
  imapDeps,
);
assert.equal((await xoauthSession.selectInbox()).uidValidity, 55);
await xoauthSession.logout();
assert.deepEqual(imap.oauthLogins[0], { user: 'oauth@example.com', token: 'access-token-1' });
assert.ok(imap.commands.some(line => /\bAUTHENTICATE XOAUTH2$/.test(line)));

await assert.rejects(
  () => openImap(
    { host: 'imap.gmail.com', port: 993, username: 'oauth@example.com', oauthAccessToken: 'bad-token' },
    imapDeps,
  ),
  (error) => error instanceof ImapError && error.code === 'auth',
  'an invalid XOAUTH2 token is rejected without hanging on the error challenge',
);
const oauthLoginsAfterProtocol = imap.oauthLogins.length;
assert.equal(oauthLoginsAfterProtocol, 1);

/* ---------------- host OAuth flow ---------------- */
const records = new Map();
const credentials = {
  async readRecord(key) { return records.get(key); },
  async modifyRecord(key, mutate) {
    const next = await mutate(records.get(key));
    if (next !== undefined) records.set(key, next);
    return records.get(key);
  },
  async deleteRecord(key) { records.delete(key); },
};

let fakeNow = Date.parse('2026-12-30T12:00:00Z');
let lastNonce = '';
let userinfoShouldFail = false;
let slowExchangeResolve = null;
const tokenRequests = [];
const userinfoRequests = [];
const GOOGLE_CLIENT_ID = 'google-client-123.apps.googleusercontent.com';
const MS_CLIENT_ID = '11111111-2222-3333-4444-555555555555';
const googleClaims = (email, nonce) => ({
  iss: 'https://accounts.google.com', aud: GOOGLE_CLIENT_ID, email, nonce,
  iat: Math.floor(fakeNow / 1000), exp: Math.floor(fakeNow / 1000) + 3600,
});
const msClaims = (email, nonce) => ({
  iss: 'https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0', aud: MS_CLIENT_ID,
  preferred_username: email, nonce, iat: Math.floor(fakeNow / 1000), exp: Math.floor(fakeNow / 1000) + 3600,
});
const fakeOAuthFetch = async (url, options = {}) => {
  if (String(url).includes('userinfo')) {
    userinfoRequests.push({ url, headers: options.headers || {} });
    if (userinfoShouldFail) return jsonResponse(500, { error: 'unavailable' });
    return jsonResponse(200, { email: 'oauth@example.com' });
  }
  const params = new URLSearchParams(String(options.body || ''));
  tokenRequests.push({ url, params: Object.fromEntries(params.entries()) });
  if (String(url).includes('oauth2.googleapis.com')) {
    if (params.get('grant_type') === 'refresh_token') {
      if (params.get('refresh_token') === 'refresh-token-1') {
        return jsonResponse(200, { access_token: 'access-token-2', refresh_token: 'refresh-token-2', expires_in: 3600 });
      }
      return jsonResponse(400, { error: 'invalid_grant', error_description: 'Token has been revoked' });
    }
    if (params.get('code') === 'google-ok') {
      return jsonResponse(200, {
        access_token: 'access-token-1', refresh_token: 'refresh-token-1', expires_in: 3600,
        id_token: makeIdToken(googleClaims('oauth@example.com', lastNonce)),
      });
    }
    if (params.get('code') === 'google-mismatch') {
      return jsonResponse(200, {
        access_token: 'access-token-1', refresh_token: 'refresh-token-1', expires_in: 3600,
        id_token: makeIdToken(googleClaims('someone-else@example.com', lastNonce)),
      });
    }
    if (params.get('code') === 'google-no-refresh') {
      return jsonResponse(200, {
        access_token: 'access-token-1', expires_in: 3600,
        id_token: makeIdToken(googleClaims('oauth@example.com', lastNonce)),
      });
    }
    if (params.get('code') === 'google-no-email') {
      return jsonResponse(200, {
        access_token: 'access-token-1', refresh_token: 'refresh-token-1', expires_in: 3600,
        id_token: makeIdToken(googleClaims(undefined, lastNonce)),
      });
    }
    if (params.get('code') === 'google-bad-nonce') {
      return jsonResponse(200, {
        access_token: 'access-token-1', refresh_token: 'refresh-token-1', expires_in: 3600,
        id_token: makeIdToken(googleClaims('oauth@example.com', 'wrong-nonce')),
      });
    }
    if (params.get('code') === 'google-slow') {
      const nonceAtExchange = lastNonce;
      return new Promise((resolve) => {
        slowExchangeResolve = () => resolve(jsonResponse(200, {
          access_token: 'access-token-1', refresh_token: 'slow-refresh', expires_in: 3600,
          id_token: makeIdToken(googleClaims('oauth@example.com', nonceAtExchange)),
        }));
      });
    }
    return jsonResponse(400, { error: 'invalid_grant', error_description: 'Bad code' });
  }
  if (String(url).includes('login.microsoftonline.com')) {
    if (params.get('grant_type') === 'authorization_code' && params.get('code') === 'ms-ok') {
      return jsonResponse(200, {
        access_token: 'ms-access-token-1', refresh_token: 'ms-refresh-1', expires_in: 3600,
        id_token: makeIdToken(msClaims('ms@example.com', lastNonce)),
      });
    }
    if (params.get('grant_type') === 'refresh_token' && params.get('refresh_token') === 'ms-refresh-1') {
      return jsonResponse(200, { access_token: 'ms-access-token-1', expires_in: 3600 });
    }
    return jsonResponse(400, { error: 'invalid_grant', error_description: 'Bad Microsoft code' });
  }
  return jsonResponse(404, { error: 'not_found' });
};

const ctx = {
  credentials,
  get(name) {
    if (name === 'credentials') return credentials;
    return undefined;
  },
};
const host = createMailbriefHost(ctx, {
  now: () => fakeNow,
  oauthOrigin: 'http://127.0.0.1:29123',
  googleOAuthClient: { clientId: GOOGLE_CLIENT_ID, clientSecret: 'google-secret' },
  microsoftOAuthClient: { clientId: MS_CLIENT_ID },
  oauthFetch: fakeOAuthFetch,
  imapOptions: imapDeps,
});
const hostWithoutGoogleConfig = createMailbriefHost(ctx, {
  now: () => fakeNow,
  googleOAuthClientFile: join(tmpdir(), 'mailbrief-missing-google-oauth-' + process.pid + '.json'),
  oauthFetch: fakeOAuthFetch,
});
const hostWithoutMicrosoftConfig = createMailbriefHost(ctx, {
  now: () => fakeNow,
  microsoftOAuthClientFile: join(tmpdir(), 'mailbrief-missing-microsoft-oauth-' + process.pid + '.json'),
  oauthFetch: fakeOAuthFetch,
});

// OAuth capability metadata is exposed without redirects or secrets.
let response = await call(host, 'GET', '/mailbrief/oauth/config');
assert.equal(response.statusCode, 200);
assert.equal('redirectUri' in response.body, false);
assert.equal('redirectUris' in response.body, false);
assert.deepEqual(response.body.providers, ['gmail', 'outlook']);
assert.deepEqual(response.body.oneClickProviders, ['gmail', 'outlook']);
assert.equal('clientSecret' in response.body, false);
assert.equal(JSON.stringify(response.body).includes('secret'), false);
response = await call(hostWithoutGoogleConfig, 'POST', '/mailbrief/oauth/start', { provider: 'gmail', authType: 'oauth' });
assert.equal(response.statusCode, 500);
assert.equal(response.body.error.code, 'oauth-config');
response = await call(hostWithoutMicrosoftConfig, 'POST', '/mailbrief/oauth/start', { provider: 'outlook', authType: 'oauth' });
assert.equal(response.statusCode, 500);
assert.equal(response.body.error.code, 'oauth-config');

// Validation of OAuth start input.
assert.throws(() => normalizeOAuthStartInput({ provider: 'qq', email: 'a@example.com', clientId: 'abcdef' }, null), /** @type {any} */ (error) => error.code === 'bad-request');
assert.throws(() => normalizeOAuthStartInput({ provider: 'gmail', email: 'a@example.com', clientId: 'abcdef' }, null), (error) => error.code === 'bad-request' && /Client Secret/.test(error.message));
assert.throws(() => normalizeOAuthStartInput({ provider: 'gmail', email: 'a@example.com', clientId: 'bad id', clientSecret: 's' }, null), (error) => error.code === 'bad-request');
assert.equal(normalizeOAuthStartInput({ provider: 'outlook', email: 'a@example.com', clientId: '11111111-2222-3333-4444-555555555555' }, null).clientSecret, '');
assert.equal(canonicalEmail('用户@例子.公司'), '用户@xn--fsqu00a.xn--55qx5d');
assert.equal(normalizeOAuthStartInput({ provider: 'outlook', email: '用户@例子.公司', clientId: '11111111-2222-3333-4444-555555555555' }, null).email, '用户@xn--fsqu00a.xn--55qx5d');
assert.deepEqual(
  normalizeGoogleOAuthClient({ installed: { client_id: GOOGLE_CLIENT_ID, client_secret: 'google-secret' } }),
  { clientId: GOOGLE_CLIENT_ID, clientSecret: 'google-secret' },
);
assert.throws(() => normalizeGoogleOAuthClient({ installed: { client_id: GOOGLE_CLIENT_ID } }), (error) => error.code === 'oauth-config');
assert.deepEqual(normalizeMicrosoftOAuthClient({ clientId: MS_CLIENT_ID }), { clientId: MS_CLIENT_ID, clientSecret: '' });
assert.throws(() => normalizeMicrosoftOAuthClient({}), (error) => error.code === 'oauth-config');
const minimalGoogleConfig = normalizeOAuthStartInput(
  { provider: 'gmail', authType: 'oauth' },
  null,
  { clientId: GOOGLE_CLIENT_ID, clientSecret: 'google-secret' },
);
assert.equal(minimalGoogleConfig.email, '');
assert.equal(minimalGoogleConfig.clientId, GOOGLE_CLIENT_ID);
assert.equal(minimalGoogleConfig.clientSecret, 'google-secret');
const minimalMicrosoftConfig = normalizeOAuthStartInput(
  { provider: 'outlook', authType: 'oauth' },
  null,
  null,
  { clientId: MS_CLIENT_ID },
);
assert.equal(minimalMicrosoftConfig.email, '');
assert.equal(minimalMicrosoftConfig.clientId, MS_CLIENT_ID);
assert.equal(minimalMicrosoftConfig.clientSecret, '');
response = await call(host, 'POST', '/mailbrief/oauth/start', { provider: 'qq', authType: 'oauth', email: 'a@example.com', clientId: 'abcdef' });
assert.equal(response.statusCode, 400);
response = await call(host, 'POST', '/mailbrief/oauth/start', { provider: 'gmail', authType: 'oauth', email: 'a@example.com', clientId: 'abcdef' });
assert.equal(response.statusCode, 200, 'Gmail ignores form credentials and uses the local Desktop client');
assert.equal(new URL(response.body.authUrl).searchParams.get('client_id'), GOOGLE_CLIENT_ID);
assert.equal(new URL(response.body.authUrl).searchParams.get('login_hint'), null);
assert.match(response.body.redirectUri, /^http:\/\/127\.0\.0\.1:\d+\/$/);
await call(host, 'POST', '/mailbrief/oauth/cancel', { state: response.body.state });
response = await call(host, 'POST', '/mailbrief/oauth/start', { provider: 'outlook', authType: 'oauth', email: 'ignored@example.com', clientId: 'not-used' });
assert.equal(response.statusCode, 200, 'Outlook ignores form credentials and uses the local public client');
assert.equal(new URL(response.body.authUrl).searchParams.get('client_id'), MS_CLIENT_ID);
assert.equal(new URL(response.body.authUrl).searchParams.get('login_hint'), null);
assert.match(response.body.redirectUri, /^http:\/\/localhost:\d+\/mailbrief-oauth-callback$/);
await call(host, 'POST', '/mailbrief/oauth/cancel', { state: response.body.state });

// ---- Google start + PKCE + callback + token storage ----
const googleStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'gmail', authType: 'oauth', useAiSummary: false,
});
assert.equal(googleStart.statusCode, 200);
assert.match(googleStart.body.redirectUri, /^http:\/\/127\.0\.0\.1:\d+\/$/, 'Gmail uses its own ephemeral loopback callback');
const googleUrl = new URL(googleStart.body.authUrl);
assert.equal(googleUrl.origin + googleUrl.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
assert.equal(googleUrl.searchParams.get('client_id'), GOOGLE_CLIENT_ID);
assert.equal(googleUrl.searchParams.get('redirect_uri'), googleStart.body.redirectUri);
assert.equal(googleUrl.searchParams.get('response_type'), 'code');
assert.equal(googleUrl.searchParams.get('code_challenge_method'), 'S256');
assert.match(googleUrl.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
assert.match(googleUrl.searchParams.get('scope'), /https:\/\/mail\.google\.com\//);
assert.equal(googleUrl.searchParams.get('access_type'), 'offline');
assert.equal(googleUrl.searchParams.get('prompt'), 'consent');
assert.equal(googleUrl.searchParams.get('login_hint'), null, 'the Google account chooser decides the identity');
assert.equal(googleUrl.searchParams.get('state'), googleStart.body.state);
const googleChallenge = googleUrl.searchParams.get('code_challenge');
lastNonce = googleUrl.searchParams.get('nonce');
assert.ok(lastNonce && lastNonce.length >= 16);

// Pending status until the provider callback arrives.
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(googleStart.body.state)}`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.status, 'pending');
response = await call(host, 'GET', '/mailbrief/oauth/config');
assert.equal(JSON.stringify(response.body).includes('secret'), false);

const googleCallback = await loopbackCallback(googleStart.body.redirectUri, { state: googleStart.body.state, code: 'google-ok' });
assert.equal(googleCallback.statusCode, 200);
assert.match(googleCallback.raw, /授权成功/);
assert.match(googleCallback.headers['content-type'], /text\/html/);
assert.equal(googleCallback.headers['cache-control'], 'no-store');
assert.equal(googleCallback.headers['x-content-type-options'], 'nosniff');

const exchange = tokenRequests.find(item => item.url === 'https://oauth2.googleapis.com/token' && item.params.grant_type === 'authorization_code');
assert.ok(exchange);
assert.equal(exchange.params.code, 'google-ok');
assert.equal(exchange.params.redirect_uri, googleStart.body.redirectUri);
assert.equal(exchange.params.client_id, GOOGLE_CLIENT_ID);
assert.equal(exchange.params.client_secret, 'google-secret');
assert.equal(exchange.params.code_verifier.length >= 43, true);
assert.equal(b64url(createHash('sha256').update(exchange.params.code_verifier).digest()), googleChallenge, 'PKCE verifier matches the authorization challenge');
assert.equal(imap.oauthLogins.length, oauthLoginsAfterProtocol + 1, 'IMAP verification used XOAUTH2 with the new access token');
assert.deepEqual(imap.oauthLogins.at(-1), { user: 'oauth@example.com', token: 'access-token-1' });

response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(googleStart.body.state)}`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.status, 'completed');
assert.equal(response.body.account.email, 'oauth@example.com');
assert.equal(response.body.account.authType, 'oauth');
assert.equal(response.body.account.hasPassword, false);
assert.equal(response.body.account.oauth.provider, 'google');
assert.equal(response.body.account.oauth.clientId, GOOGLE_CLIENT_ID);
assert.equal(response.body.account.oauth.hasClientSecret, true);
assert.equal(JSON.stringify(response.body).includes('google-secret'), false);
assert.equal(JSON.stringify(response.body).includes('refresh-token-1'), false);
assert.equal(JSON.stringify(response.body).includes('access-token-1'), false);
const oauthAccount = response.body.account;
assert.match(oauthAccount.id, /^mb-[a-f0-9]{12}$/);
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 1);
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts[0].oauth.refreshToken, 'refresh-token-1');
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts[0].oauth.clientSecret, 'google-secret');

// Duplicate callback and repeated status are idempotent.
const duplicateCallback = await callback(host, { state: googleStart.body.state, code: 'google-ok' });
assert.equal(duplicateCallback.statusCode, 200);
assert.match(duplicateCallback.raw, /授权已完成/);
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 1);

// ---- OAuth-backed inbox and cached token ----
response = await call(host, 'GET', '/mailbrief/inbox');
assert.equal(response.statusCode, 200);
assert.equal(response.body.configured, true);
assert.equal(response.body.accounts.length, 1);
assert.equal(response.body.accounts[0].ok, true);
assert.equal(response.body.accounts[0].authType, 'oauth');
assert.equal(response.body.accounts[0].unreadCount, 2);
assert.equal(response.body.accounts[0].totalCount, 4);
assert.equal(response.body.unreadCount, 2);
assert.equal(response.body.emails.length, 4);
assert.equal(response.body.emails[0].accountId, oauthAccount.id);
assert.equal(response.body.emails[0].subject, 'OAuth 邮件 4');
assert.equal(imap.oauthLogins.length, oauthLoginsAfterProtocol + 2);
assert.deepEqual(imap.oauthLogins.at(-1), { user: 'oauth@example.com', token: 'access-token-1' });
const refreshBeforeExpiry = tokenRequests.filter(item => item.params.grant_type === 'refresh_token').length;
response = await call(host, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(tokenRequests.filter(item => item.params.grant_type === 'refresh_token').length, refreshBeforeExpiry, 'a cached access token needs no refresh');

// Detail via OAuth.
response = await call(host, 'GET', `/mailbrief/email?account=${oauthAccount.id}&uid=1&uidv=55`);
assert.equal(response.statusCode, 200);
assert.equal(response.body.email.accountEmail, 'oauth@example.com');
assert.equal(response.body.email.subject, 'OAuth 邮件 1');
assert.equal(response.body.email.summaryKind, 'local');
assert.match(response.body.email.bodyExcerpt, /这是 OAuth 测试第 1 封邮件正文/);
assert.equal(JSON.stringify(response.body).includes('refresh-token-1'), false);

// ---- Access-token refresh after expiry + rotated refresh-token persistence ----
fakeNow += 3_700_000;
response = await call(host, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.accounts[0].ok, true);
const refreshes = tokenRequests.filter(item => item.params.grant_type === 'refresh_token');
assert.equal(refreshes.length, 1);
assert.equal(refreshes[0].url, 'https://oauth2.googleapis.com/token');
assert.equal(refreshes[0].params.refresh_token, 'refresh-token-1');
assert.equal(refreshes[0].params.client_id, GOOGLE_CLIENT_ID);
assert.equal(refreshes[0].params.client_secret, 'google-secret');
assert.equal(imap.oauthLogins.at(-1).token, 'access-token-2');
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.find(item => item.id === oauthAccount.id).oauth.refreshToken, 'refresh-token-2');
assert.equal(JSON.stringify(response.body).includes('refresh-token-2'), false);

// ---- Microsoft public client start + callback ----
const msStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'outlook', authType: 'oauth', useAiSummary: false,
});
assert.equal(msStart.statusCode, 200);
assert.match(msStart.body.redirectUri, /^http:\/\/localhost:\d+\/mailbrief-oauth-callback$/);
const msUrl = new URL(msStart.body.authUrl);
assert.equal(msUrl.origin + msUrl.pathname, 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
assert.equal(msUrl.searchParams.get('response_mode'), 'query');
assert.equal(msUrl.searchParams.get('prompt'), 'select_account');
assert.match(msUrl.searchParams.get('scope'), /offline_access/);
assert.match(msUrl.searchParams.get('scope'), /https:\/\/outlook\.office\.com\/IMAP\.AccessAsUser\.All/);
assert.equal(msUrl.searchParams.get('redirect_uri'), msStart.body.redirectUri);
assert.equal(msUrl.searchParams.get('login_hint'), null);
assert.equal(msUrl.searchParams.get('code_challenge_method'), 'S256');
lastNonce = msUrl.searchParams.get('nonce');
const msCallback = await loopbackCallback(msStart.body.redirectUri, { state: msStart.body.state, code: 'ms-ok' });
assert.equal(msCallback.statusCode, 200);
assert.match(msCallback.raw, /授权成功/);
const msExchange = tokenRequests.find(item => item.url === 'https://login.microsoftonline.com/common/oauth2/v2.0/token' && item.params.code === 'ms-ok');
assert.ok(msExchange);
assert.equal('client_secret' in msExchange.params, false, 'public client sends no client_secret');
assert.equal(msExchange.params.redirect_uri, msStart.body.redirectUri);
assert.equal(imap.oauthLogins.at(-1).user, 'ms@example.com');
assert.equal(imap.oauthLogins.at(-1).token, 'ms-access-token-1');
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(msStart.body.state)}`);
assert.equal(response.body.status, 'completed');
assert.equal(response.body.account.provider, 'outlook');
assert.equal(response.body.account.email, 'ms@example.com');
assert.equal(response.body.account.authType, 'oauth');
assert.equal(response.body.account.oauth.provider, 'microsoft');
assert.equal(response.body.account.oauth.hasClientSecret, false);
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 2);
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.find(item => item.email === 'ms@example.com').oauth.clientSecret, '');

// Aggregated inbox now covers both OAuth mailboxes.
response = await call(host, 'GET', '/mailbrief/inbox?refresh=1');
assert.equal(response.statusCode, 200);
assert.equal(response.body.accounts.length, 2);
assert.equal(response.body.unreadCount, 4, 'two unread from each OAuth mailbox');
assert.equal(response.body.failedCount, 0);
assert.equal(response.body.emails.length, 8);
assert.deepEqual([...new Set(response.body.emails.map(item => item.accountId))].sort(), [oauthAccount.id, response.body.accounts.find(item => item.email === 'ms@example.com').id].sort());

// ---- Re-authorizing the wrong Google account is rejected before IMAP ----
const mismatchStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  id: oauthAccount.id, provider: 'gmail', authType: 'oauth', useAiSummary: false,
});
assert.equal(mismatchStart.statusCode, 200);
lastNonce = new URL(mismatchStart.body.authUrl).searchParams.get('nonce');
const loginCountBeforeMismatch = imap.oauthLogins.length;
const mismatchCallback = await loopbackCallback(mismatchStart.body.redirectUri, { state: mismatchStart.body.state, code: 'google-mismatch' });
assert.equal(mismatchCallback.statusCode, 400);
assert.match(mismatchCallback.raw, /授权失败/);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(mismatchStart.body.state)}`);
assert.equal(response.body.status, 'error');
assert.equal(response.body.errorCode, 'oauth-mismatch');
assert.equal(imap.oauthLogins.length, loginCountBeforeMismatch, 'mismatch never attempts IMAP login');
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 2);

// ---- Missing refresh token is reported and not saved ----
const noRefreshStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'gmail', authType: 'oauth',
});
lastNonce = new URL(noRefreshStart.body.authUrl).searchParams.get('nonce');
const noRefreshCallback = await loopbackCallback(noRefreshStart.body.redirectUri, { state: noRefreshStart.body.state, code: 'google-no-refresh' });
assert.equal(noRefreshCallback.statusCode, 400);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(noRefreshStart.body.state)}`);
assert.equal(response.body.errorCode, 'oauth-no-refresh');
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 2);

// ---- Provider identity must be confirmed: bad nonce and missing email fail closed ----
const badNonceStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'gmail', authType: 'oauth',
});
lastNonce = new URL(badNonceStart.body.authUrl).searchParams.get('nonce');
const loginsBeforeBadNonce = imap.oauthLogins.length;
const badNonceCallback = await loopbackCallback(badNonceStart.body.redirectUri, { state: badNonceStart.body.state, code: 'google-bad-nonce' });
assert.equal(badNonceCallback.statusCode, 400);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(badNonceStart.body.state)}`);
assert.equal(response.body.errorCode, 'oauth-failed');
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 2);
assert.equal(imap.oauthLogins.length, loginsBeforeBadNonce, 'a mismatched nonce is rejected before IMAP');

userinfoShouldFail = true;
const noEmailStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'gmail', authType: 'oauth',
});
lastNonce = new URL(noEmailStart.body.authUrl).searchParams.get('nonce');
const loginsBeforeNoEmail = imap.oauthLogins.length;
const noEmailCallback = await loopbackCallback(noEmailStart.body.redirectUri, { state: noEmailStart.body.state, code: 'google-no-email' });
assert.equal(noEmailCallback.statusCode, 400);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(noEmailStart.body.state)}`);
assert.equal(response.body.errorCode, 'oauth-no-email');
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 2);
assert.equal(imap.oauthLogins.length, loginsBeforeNoEmail, 'unconfirmed identity never reaches IMAP or storage');
userinfoShouldFail = false;

// ---- Cancelling while the token exchange is in flight prevents any commit ----
const slowStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'gmail', authType: 'oauth', useAiSummary: false,
});
lastNonce = new URL(slowStart.body.authUrl).searchParams.get('nonce');
const accountsBeforeSlowCancel = records.get(CREDENTIAL_KEY).payload.accounts.length;
const loginsBeforeSlowCancel = imap.oauthLogins.length;
const slowCallbackPromise = loopbackCallback(slowStart.body.redirectUri, { state: slowStart.body.state, code: 'google-slow' });
await new Promise(resolve => setTimeout(resolve, 30));
assert.equal(typeof slowExchangeResolve, 'function', 'slow token exchange is pending');
response = await call(host, 'POST', '/mailbrief/oauth/cancel', { state: slowStart.body.state });
assert.equal(response.body.cancelled, true, 'cancel is accepted while the callback is processing');
slowExchangeResolve();
const slowCallback = await slowCallbackPromise;
assert.equal(slowCallback.statusCode, 400);
assert.match(slowCallback.raw, /授权已取消|授权失败/);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(slowStart.body.state)}`);
assert.equal(response.body.status, 'error');
assert.equal(response.body.errorCode, 'oauth-cancelled');
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, accountsBeforeSlowCancel, 'a cancelled in-flight authorization never adds an account');
assert.equal(imap.oauthLogins.length, loginsBeforeSlowCancel, 'a cancelled in-flight authorization never reaches IMAP verification');

// ---- Provider denial and user cancellation ----
const deniedStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'outlook', authType: 'oauth',
});
const deniedCallback = await loopbackCallback(deniedStart.body.redirectUri, { state: deniedStart.body.state, error: 'access_denied' });
assert.equal(deniedCallback.statusCode, 400);
assert.match(deniedCallback.raw, /授权未完成/);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(deniedStart.body.state)}`);
assert.equal(response.body.errorCode, 'oauth-denied');

const cancelledStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  provider: 'outlook', authType: 'oauth',
});
response = await call(host, 'POST', '/mailbrief/oauth/cancel', { state: cancelledStart.body.state });
assert.equal(response.statusCode, 200);
assert.equal(response.body.cancelled, true);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(cancelledStart.body.state)}`);
assert.equal(response.body.status, 'error');
assert.equal(response.body.errorCode, 'oauth-cancelled');
const expiredCallback = await callback(host, { state: cancelledStart.body.state, code: 'late-code' });
assert.equal(expiredCallback.statusCode, 400);
assert.match(expiredCallback.raw, /授权未完成/);

// ---- Editing/re-auth of an existing Gmail account preserves its id and uses the local Desktop client ----
const reauthStart = await call(host, 'POST', '/mailbrief/oauth/start', {
  id: oauthAccount.id, provider: 'gmail', authType: 'oauth', useAiSummary: true,
});
assert.equal(reauthStart.statusCode, 200);
lastNonce = new URL(reauthStart.body.authUrl).searchParams.get('nonce');
const reauthCallback = await loopbackCallback(reauthStart.body.redirectUri, { state: reauthStart.body.state, code: 'google-ok' });
assert.equal(reauthCallback.statusCode, 200);
response = await call(host, 'GET', `/mailbrief/oauth/status?state=${encodeURIComponent(reauthStart.body.state)}`);
assert.equal(response.body.status, 'completed');
assert.equal(response.body.account.id, oauthAccount.id);
assert.equal(response.body.account.displayName, '', 'one-click re-authorization preserves an empty display name');
assert.equal(response.body.account.useAiSummary, true);
assert.equal(records.get(CREDENTIAL_KEY).payload.accounts.length, 2, 're-auth replaces the account instead of duplicating it');
const reauthRecord = records.get(CREDENTIAL_KEY).payload.accounts.find(item => item.id === oauthAccount.id);
assert.equal(reauthRecord.oauth.clientSecret, 'google-secret');
assert.equal(reauthRecord.oauth.refreshToken, 'refresh-token-1');

// ---- Callback route is registered anonymously (provider redirect carries no DSH session) ----
const routes = [];
const fakeCtx = {
  credentials,
  webServer: { register(route) { routes.push(route); return () => {}; } },
  effect(fn) { const dispose = fn(); if (typeof dispose === 'function') routes.push(dispose); },
  get(name) { return name === 'credentials' ? credentials : undefined; },
};
apply(fakeCtx);
const prefixRoute = routes.find(item => item && item.kind === 'prefix' && item.path === '/mailbrief');
const callbackRoute = routes.find(item => item && item.kind === 'exact' && item.path === OAUTH_CALLBACK_PATH);
assert.ok(prefixRoute);
assert.ok(callbackRoute);
assert.equal(callbackRoute.auth, 'anonymous');
assert.equal(typeof callbackRoute.handler, 'function');
assert.equal(prefixRoute.auth, undefined, 'all other API routes keep the host session requirement');

await imap.stop();
console.log('PASS OAuth PKCE flow for Gmail/Outlook, XOAUTH2 IMAP, token refresh, and error handling');
