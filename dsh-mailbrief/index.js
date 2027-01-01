/**
 * Host half of Mailbrief.
 *
 * Owns multiple mailbox credential records, IMAP access (BODY.PEEK reads plus
 * explicit flag/read/Trash actions), merged inbox data, unread totals, summary caches and same-origin HTTP endpoints
 * consumed by the Client half. Passwords never leave the host.
 */

import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';
import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openImap, ImapError } from './lib/imap.js';
import { proxyFetch } from './lib/proxy.js';
import { parseMessage } from './lib/mime.js';
import { summarizeEmail, excerptOf } from './lib/summary.js';

export const inject = ['webServer', 'credentials'];

export const PROVIDERS = {
  qq: { host: 'imap.qq.com', port: 993, label: 'QQ 邮箱' },
  '163': { host: 'imap.163.com', port: 993, label: '163 邮箱' },
  '126': { host: 'imap.126.com', port: 993, label: '126 邮箱' },
  gmail: { host: 'imap.gmail.com', port: 993, label: 'Gmail' },
  outlook: { host: 'outlook.office365.com', port: 993, label: 'Outlook' },
  icloud: { host: 'imap.mail.me.com', port: 993, label: 'iCloud 邮件' },
  custom: { host: '', port: 993, label: '自定义 IMAP' },
};

export const CREDENTIAL_KEY = 'mailbrief/accounts';
export const LEGACY_CREDENTIAL_KEY = 'mailbrief/account';
export const INBOX_LIMIT = 15;
export const INBOX_CACHE_MS = 30_000;
export const DETAIL_CACHE_MS = 10 * 60_000;
export const MAX_ACCOUNTS = 20;
export const OAUTH_CALLBACK_PATH = '/mailbrief-oauth-callback';
export const GOOGLE_OAUTH_CLIENT_FILE = join(homedir(), '.dsh', 'mailbrief-google-oauth.json');
export const MICROSOFT_OAUTH_CLIENT_FILE = join(homedir(), '.dsh', 'mailbrief-microsoft-oauth.json');
export const SUMMARY_CACHE_FILE = join(homedir(), '.dsh', 'mailbrief-summary-cache.json');
export const PREFERENCES_FILE = join(homedir(), '.dsh', 'mailbrief-preferences.json');
const MAX_PERSISTED_SUMMARIES = 500;
const OAUTH_PENDING_TTL_MS = 10 * 60_000;
const OAUTH_COMPLETED_TTL_MS = 5 * 60_000;
const MAX_OAUTH_PENDING = 50;
const OAUTH_PROVIDERS = {
  google: {
    id: 'google',
    mailProvider: 'gmail',
    label: 'Google',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userinfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scopes: 'openid email https://mail.google.com/',
    imapHost: 'imap.gmail.com',
    imapPort: 993,
    requireClientSecret: true,
  },
  microsoft: {
    id: 'microsoft',
    mailProvider: 'outlook',
    label: 'Microsoft',
    authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    userinfoUrl: 'https://graph.microsoft.com/oidc/userinfo',
    scopes: 'openid profile email offline_access https://outlook.office.com/IMAP.AccessAsUser.All',
    imapHost: 'outlook.office365.com',
    imapPort: 993,
    requireClientSecret: false,
  },
};
export const OAUTH_SUPPORTED_MAIL_PROVIDERS = ['gmail', 'outlook'];
const MAX_BODY_BYTES = 24 * 1024;
const MAX_SUMMARY_TIMEOUT_MS = 30_000;
const MAX_CACHE_ENTRIES = 200;
const ACCOUNT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export class MailbriefError extends Error {
  constructor(code, message, status = 500) {
    super(message);
    this.name = 'MailbriefError';
    this.code = code;
    this.status = status;
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value, max = 256) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function isValidHostname(host) {
  if (isIP(host)) return true;
  return /^(?=.{1,253}$)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(host);
}

function isValidEmail(email) {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) && email.length <= 254;
}

/** Canonicalize email identity (case-insensitive, IDN domains as A-labels). */
export function canonicalEmail(value) {
  const text = cleanText(value, 254).toLowerCase();
  const at = text.lastIndexOf('@');
  if (at <= 0 || at === text.length - 1) return text;
  const local = text.slice(0, at);
  let domain = text.slice(at + 1);
  if (/[^\x00-\x7f]/.test(domain)) {
    try {
      const ascii = domainToASCII(domain);
      if (ascii) domain = ascii;
    } catch { /* keep the original domain */ }
  }
  return local + '@' + domain.toLowerCase();
}

function isValidAccountId(id) {
  return typeof id === 'string' && ACCOUNT_ID_RE.test(id);
}

function redact(text, password) {
  let out = String(text ?? '');
  if (password) out = out.split(String(password)).join('••••••');
  return out;
}

function accountConfigKey(account) {
  return JSON.stringify([account.provider, account.email, account.imapHost, account.imapPort, account.username]);
}

function oauthProviderForMail(provider) {
  if (provider === 'gmail') return 'google';
  if (provider === 'outlook') return 'microsoft';
  return null;
}

export function sanitizeAccount(account) {
  const authType = account.authType === 'oauth' ? 'oauth' : 'password';
  return {
    id: account.id,
    provider: account.provider,
    email: account.email,
    displayName: account.displayName || '',
    imapHost: account.imapHost,
    imapPort: account.imapPort,
    tls: true,
    username: account.username,
    authType,
    credentialType: authType === 'password' ? (account.credentialType === 'password' ? 'password' : 'authCode') : '',
    useAiSummary: account.useAiSummary === true,
    hasPassword: typeof account.password === 'string' && account.password.length > 0,
    oauth: authType === 'oauth' && account.oauth
      ? {
          provider: account.oauth.provider,
          clientId: account.oauth.clientId,
          hasClientSecret: Boolean(account.oauth.clientSecret),
        }
      : null,
  };
}

/** Validate user-editable account fields. A stored secret is reused only for an identical connection identity. */
export function normalizeAccountInput(input, current = null) {
  if (!isRecord(input)) throw new MailbriefError('bad-request', '邮箱配置格式无效', 400);
  const requestedAuth = typeof input.authType === 'string' ? input.authType.trim().toLowerCase() : 'password';
  if (requestedAuth === 'oauth') {
    throw new MailbriefError('bad-request', 'OAuth 邮箱请使用浏览器授权登录', 400);
  }
  if (requestedAuth !== 'password') throw new MailbriefError('bad-request', '不支持的邮箱认证方式', 400);
  const provider = typeof input.provider === 'string' ? input.provider.trim().toLowerCase() : 'custom';
  if (!Object.prototype.hasOwnProperty.call(PROVIDERS, provider)) {
    throw new MailbriefError('bad-request', '不支持的邮箱服务商', 400);
  }
  const email = canonicalEmail(input.email);
  if (!isValidEmail(email)) throw new MailbriefError('bad-request', '请填写有效的邮箱地址', 400);
  let imapHost;
  let imapPort;
  if (provider === 'custom') {
    imapHost = cleanText(input.imapHost, 253).toLowerCase();
    imapPort = Number(input.imapPort || 993);
    if (!imapHost || !isValidHostname(imapHost)) throw new MailbriefError('bad-request', 'IMAP 服务器地址无效', 400);
    if (!Number.isInteger(imapPort) || imapPort < 1 || imapPort > 65535) throw new MailbriefError('bad-request', 'IMAP 端口必须在 1–65535 之间', 400);
  } else {
    imapHost = PROVIDERS[provider].host;
    imapPort = PROVIDERS[provider].port;
  }
  const username = cleanText(input.username || email, 254);
  if (!username) throw new MailbriefError('bad-request', '请填写 IMAP 用户名', 400);
  const sameIdentity = Boolean(current)
    && current.email === email
    && current.imapHost === imapHost
    && current.imapPort === imapPort
    && current.username === username;
  const suppliedPassword = typeof input.password === 'string' ? input.password : '';
  const password = suppliedPassword !== '' ? suppliedPassword : (sameIdentity ? current.password : '');
  if (!password) {
    throw new MailbriefError(
      'bad-request',
      sameIdentity
        ? '请填写邮箱授权码或应用专用密码'
        : '更改邮箱地址、用户名、IMAP 服务器或端口后，请重新填写授权码或登录密码',
      400,
    );
  }
  if (/[\r\n\0]/.test(password)) throw new MailbriefError('bad-request', '邮箱授权码包含不支持的控制字符', 400);
  return {
    provider,
    email,
    displayName: cleanText(input.displayName || '', 80),
    imapHost,
    imapPort,
    tls: true,
    username,
    password,
    authType: 'password',
    credentialType: input.credentialType === 'password' ? 'password' : 'authCode',
    oauth: null,
    useAiSummary: input.useAiSummary === undefined
      ? (current ? current.useAiSummary === true : false)
      : Boolean(input.useAiSummary),
  };
}

/** Validate a Google Desktop OAuth client JSON (or the equivalent object). */
export function normalizeGoogleOAuthClient(value) {
  if (!isRecord(value)) {
    throw new MailbriefError('oauth-config', 'Gmail 授权配置格式无效。', 500);
  }
  const container = isRecord(value.installed) ? value.installed
    : (isRecord(value.web) ? value.web : value);
  const clientId = cleanText(container.client_id || container.clientId, 256);
  const rawSecret = container.client_secret || container.clientSecret;
  const clientSecret = typeof rawSecret === 'string' ? rawSecret.trim() : '';
  if (!clientId || !/^[A-Za-z0-9._~-]{6,256}$/.test(clientId)) {
    throw new MailbriefError('oauth-config', 'Gmail 授权配置缺少有效的 Client ID。', 500);
  }
  if (!clientSecret || /[\r\n\0]/.test(clientSecret)) {
    throw new MailbriefError('oauth-config', 'Gmail 授权配置缺少有效的 Client Secret。', 500);
  }
  return { clientId, clientSecret };
}

/** Validate a Microsoft Entra desktop/public-client config (secret optional). */
export function normalizeMicrosoftOAuthClient(value) {
  if (!isRecord(value)) {
    throw new MailbriefError('oauth-config', 'Outlook 授权配置格式无效。', 500);
  }
  const container = isRecord(value.installed) ? value.installed : value;
  const clientId = cleanText(
    container.clientId || container.client_id || container.applicationId || container.appId,
    256,
  );
  if (!clientId || !/^[A-Za-z0-9._~-]{6,256}$/.test(clientId)) {
    throw new MailbriefError('oauth-config', 'Outlook 授权配置缺少有效的 Client ID。', 500);
  }
  const rawSecret = container.clientSecret || container.client_secret || '';
  const clientSecret = typeof rawSecret === 'string' ? rawSecret.trim() : '';
  if (/[\r\n\0]/.test(clientSecret)) {
    throw new MailbriefError('oauth-config', 'Outlook 授权配置包含不支持的 Client Secret 字符。', 500);
  }
  return { clientId, clientSecret };
}

/**
 * Validate the fields needed to start or re-run a Gmail/Outlook OAuth redirect
 * flow. When a fixed client is supplied, that provider uses the locally
 * configured public/Desktop client and needs neither an email address nor any
 * form credentials.
 */
export function normalizeOAuthStartInput(input, current = null, fixedGoogleClient = null, fixedMicrosoftClient = null) {
  if (!isRecord(input)) throw new MailbriefError('bad-request', 'OAuth 配置格式无效', 400);
  const provider = typeof input.provider === 'string' ? input.provider.trim().toLowerCase() : '';
  const oauthKey = oauthProviderForMail(provider);
  if (!oauthKey) {
    throw new MailbriefError('bad-request', '只有 Gmail 和 Outlook 支持浏览器授权登录', 400);
  }
  const requestedAuth = typeof input.authType === 'string' ? input.authType.trim().toLowerCase() : 'oauth';
  if (requestedAuth !== 'oauth') throw new MailbriefError('bad-request', '认证方式与 OAuth 请求不匹配', 400);
  const providerInfo = OAUTH_PROVIDERS[oauthKey];
  const usesLocalGoogleClient = oauthKey === 'google' && isRecord(fixedGoogleClient);
  const usesLocalMicrosoftClient = oauthKey === 'microsoft' && isRecord(fixedMicrosoftClient);
  let email;
  let clientId;
  let clientSecret = typeof input.clientSecret === 'string' ? input.clientSecret.trim() : '';
  if (usesLocalGoogleClient || usesLocalMicrosoftClient) {
    const fixed = usesLocalGoogleClient
      ? normalizeGoogleOAuthClient(fixedGoogleClient)
      : normalizeMicrosoftOAuthClient(fixedMicrosoftClient);
    // The identity is established by the provider's ID token / userinfo; the
    // user only clicks the authorize button. When editing an OAuth account its
    // existing address is the expected identity.
    email = current && current.authType === 'oauth' ? current.email : '';
    clientId = fixed.clientId;
    clientSecret = fixed.clientSecret || '';
  } else {
    email = canonicalEmail(input.email);
    if (!isValidEmail(email)) throw new MailbriefError('bad-request', '请填写有效的邮箱地址', 400);
    clientId = cleanText(input.clientId, 256);
    if (!clientId || !/^[A-Za-z0-9._~-]{6,256}$/.test(clientId)) {
      throw new MailbriefError('bad-request', '请填写有效的 OAuth Client ID', 400);
    }
    if (!clientSecret && current && current.authType === 'oauth' && current.oauth
      && current.oauth.provider === oauthKey && current.oauth.clientId === clientId) {
      clientSecret = current.oauth.clientSecret || '';
    }
    if (providerInfo.requireClientSecret && !clientSecret) {
      throw new MailbriefError('bad-request', 'Google OAuth 需要填写 Client Secret', 400);
    }
  }
  if (/[\r\n\0]/.test(clientSecret)) throw new MailbriefError('bad-request', 'OAuth Client Secret 包含不支持的控制字符', 400);
  return {
    accountId: current ? current.id : null,
    provider,
    oauthProvider: oauthKey,
    email,
    displayName: cleanText(input.displayName !== undefined ? input.displayName : (current ? current.displayName || '' : ''), 80),
    username: email,
    imapHost: providerInfo.imapHost,
    imapPort: providerInfo.imapPort,
    clientId,
    clientSecret,
    useAiSummary: input.useAiSummary === undefined
      ? (current ? current.useAiSummary === true : false)
      : Boolean(input.useAiSummary),
  };
}

function validateStoredAccount(raw, fallbackId = null) {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id : fallbackId;
  if (!isValidAccountId(id)) return null;
  if (typeof raw.email !== 'string' || typeof raw.imapHost !== 'string' || typeof raw.username !== 'string') return null;
  const email = canonicalEmail(raw.email);
  if (!isValidEmail(email)) return null;
  if (!Object.prototype.hasOwnProperty.call(PROVIDERS, raw.provider)) return null;
  const imapPort = Number(raw.imapPort);
  if (!Number.isInteger(imapPort) || imapPort < 1 || imapPort > 65535) return null;
  const authType = raw.authType === 'oauth' ? 'oauth' : 'password';
  let oauth = null;
  let password = '';
  let credentialType = '';
  if (authType === 'oauth') {
    const oauthKey = oauthProviderForMail(raw.provider);
    if (!oauthKey || !isRecord(raw.oauth)) return null;
    const provider = OAUTH_PROVIDERS[oauthKey];
    if (raw.oauth.provider !== oauthKey) return null;
    if (typeof raw.oauth.clientId !== 'string' || raw.oauth.clientId.length === 0) return null;
    if (typeof raw.oauth.clientSecret !== 'string') return null;
    if (typeof raw.oauth.refreshToken !== 'string' || raw.oauth.refreshToken.length === 0) return null;
    if (raw.imapHost !== provider.imapHost || imapPort !== provider.imapPort) return null;
    oauth = {
      provider: oauthKey,
      clientId: raw.oauth.clientId,
      clientSecret: raw.oauth.clientSecret,
      refreshToken: raw.oauth.refreshToken,
    };
    password = '';
  } else {
    if (typeof raw.password !== 'string' || raw.password.length === 0) return null;
    password = raw.password;
    credentialType = raw.credentialType === 'password' ? 'password' : 'authCode';
  }
  return {
    id,
    provider: raw.provider,
    email,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
    imapHost: raw.imapHost,
    imapPort,
    tls: true,
    username: raw.username,
    password,
    authType,
    credentialType,
    oauth,
    useAiSummary: raw.useAiSummary === true,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

function parseAccountsRecord(record) {
  if (!isRecord(record) || record.kind !== 'grant' || !isRecord(record.payload)) {
    throw new MailbriefError('bad-request', '已保存的邮箱凭据格式无效，请重新配置邮箱', 400);
  }
  const payload = record.payload;
  if (payload.version !== 2 || !Array.isArray(payload.accounts)) {
    throw new MailbriefError('bad-request', '已保存的邮箱凭据格式无效，请重新配置邮箱', 400);
  }
  const accounts = [];
  const seen = new Set();
  for (const raw of payload.accounts) {
    const account = validateStoredAccount(raw);
    if (!account || seen.has(account.id)) {
      throw new MailbriefError('bad-request', '已保存的邮箱凭据格式无效，请重新配置邮箱', 400);
    }
    seen.add(account.id);
    accounts.push(account);
  }
  return accounts;
}

function parseLegacyAccountRecord(record) {
  if (!isRecord(record) || record.kind !== 'grant' || !isRecord(record.payload)) return null;
  const payload = record.payload;
  if (payload.version !== 1) return null;
  return validateStoredAccount({
    id: 'account-1',
    provider: payload.provider,
    email: payload.email,
    displayName: payload.displayName,
    imapHost: payload.imapHost,
    imapPort: payload.imapPort,
    username: payload.username,
    password: payload.password,
    authType: 'password',
    oauth: null,
    useAiSummary: payload.useAiSummary === true,
  });
}

function toImapConfig(account) {
  return {
    host: account.imapHost,
    port: account.imapPort,
    username: account.username,
    password: account.password,
  };
}

function publicError(error, account) {
  if (error instanceof MailbriefError) {
    return { code: error.code, message: redact(error.message, account?.password), status: error.status };
  }
  if (error instanceof ImapError) {
    let status = 502;
    let message;
    switch (error.code) {
      case 'auth':
        status = 401;
        message = '邮箱登录失败，请检查邮箱地址和授权码/应用专用密码。QQ、163 等邮箱需要先开启 IMAP 服务并使用授权码。';
        break;
      case 'timeout':
        status = 504;
        message = '连接邮箱超时，请检查服务器地址、端口和网络后重试。';
        break;
      case 'connection':
        message = '无法连接邮箱服务器：' + (error.message || '网络或 TLS 连接失败');
        break;
      case 'select':
        message = '无法打开收件箱：' + (error.message || '请确认邮箱已开启 IMAP 服务');
        break;
      case 'too-large':
        status = 413;
        message = '这封邮件过大，Mailbrief 无法读取其正文。';
        break;
      case 'not-found':
        status = 404;
        message = '这封邮件已不在收件箱中，请刷新列表。';
        break;
      case 'trash-not-found':
        status = 409;
        message = error.message || '未找到废纸篓文件夹，已取消删除。';
        break;
      case 'store':
      case 'move':
      case 'copy':
      case 'expunge':
        message = '无法同步邮箱操作：' + (error.message || '服务器拒绝了这次修改');
        break;
      case 'config':
        status = 400;
        message = error.message;
        break;
      case 'fetch':
      case 'search':
      case 'protocol':
      default:
        message = '读取邮箱失败：' + (error.message || '服务器返回了无法解析的响应');
        break;
    }
    return { code: error.code || 'imap-error', message: redact(message, account?.password), status };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { code: 'internal-error', message: redact(message || '未知错误', account?.password), status: 500 };
}

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function loopbackAuthority(authority) {
  try {
    const parsed = new URL(`http://${authority}`);
    if (!LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase())) return null;
    return `loopback:${parsed.port === '' ? '80' : parsed.port}`;
  } catch {
    return null;
  }
}

/** Same-origin fence for every route, plus DNS-rebinding and cross-site fetch protection. */
export function isTrustedRequest(request) {
  const headers = request?.headers || {};
  const fetchSite = headers['sec-fetch-site'];
  if (typeof fetchSite === 'string' && fetchSite.trim().toLowerCase() === 'cross-site') return false;
  const host = headers.host;
  const hostKey = host === undefined ? null : loopbackAuthority(host);
  if (hostKey === null) return false;
  const origin = headers.origin;
  if (origin === undefined || origin === '') return true;
  try {
    const url = new URL(origin);
    if (url.protocol === 'dsh-app:') return true;
    return loopbackAuthority(url.host) === hostKey;
  } catch {
    return false;
  }
}

function sendJson(response, status, value) {
  if (response.headersSent) return;
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  response.end(JSON.stringify(value));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendOAuthPage(response, status, title, message) {
  if (response.headersSent) return;
  const html = [
    '<!doctype html>',
    '<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(title)} · Mailbrief</title>`,
    '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#17181b;color:#e8e8ea;font:15px/1.65 system-ui,"Segoe UI","Microsoft YaHei",sans-serif;padding:24px;box-sizing:border-box}main{max-width:520px;padding:28px 30px;border:1px solid #34353a;border-radius:16px;background:#202126}h1{margin:0 0 10px;font-size:20px}p{margin:0 0 10px;color:#c7c7c7}button{margin-top:14px;height:34px;padding:0 14px;border:1px solid #4d4f57;border-radius:8px;background:#2a2b30;color:#e8e8ea;font:inherit;cursor:pointer}.en{color:#9a9ca4;font-size:12.5px}</style>',
    '</head><body><main>',
    `<h1>${escapeHtml(title)}</h1>`,
    `<p>${escapeHtml(message)}</p>`,
    '<p class="en">You can close this tab and return to DeepSeek Harness.</p>',
    '<button type="button" onclick="window.close()">关闭此页面 / Close</button>',
    '</main></body></html>',
  ].join('');
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  response.end(html);
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new MailbriefError('bad-request', '请求内容过大', 413);
    chunks.push(buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new MailbriefError('bad-request', '请求内容不是有效的 JSON', 400);
  }
}

function compareEmailsNewestFirst(a, b) {
  const aTime = a.date ? Date.parse(a.date) : NaN;
  const bTime = b.date ? Date.parse(b.date) : NaN;
  const aValue = Number.isFinite(aTime) ? aTime : 0;
  const bValue = Number.isFinite(bTime) ? bTime : 0;
  if (aValue !== bValue) return bValue - aValue;
  if (a.accountId !== b.accountId) return String(a.accountId).localeCompare(String(b.accountId));
  return b.uid - a.uid;
}

function newAccountId() {
  return 'mb-' + randomUUID().replace(/-/g, '').slice(0, 12);
}

/** Read the process environment proxy or the Windows per-user system proxy. */
function detectSystemProxyUrl() {
  const env = process.env || {};
  const fromEnv = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy
    || env.ALL_PROXY || env.all_proxy || '';
  if (fromEnv) {
    const text = String(fromEnv).trim();
    if (!text || /^socks/i.test(text)) return '';
    return /^[a-z]+:\/\//i.test(text) ? text : 'http://' + text;
  }
  if (process.platform !== 'win32') return '';
  try {
    const regExe = process.env.SystemRoot ? join(process.env.SystemRoot, 'System32', 'reg.exe') : 'reg';
    const output = execFileSync(regExe, [
      'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
    ], { encoding: 'utf8', windowsHide: true, timeout: 2000 });
    const enabled = /ProxyEnable\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(output);
    const server = /ProxyServer\s+REG_(?:SZ|EXPAND_SZ)\s+(.+)/i.exec(output);
    if (!enabled || parseInt(enabled[1], 16) === 0 || !server) return '';
    const raw = server[1].trim();
    const parts = raw.split(';').map(part => part.trim()).filter(Boolean);
    let selected = raw;
    if (parts.some(part => part.includes('='))) {
      const pick = parts.find(part => /^https=/i.test(part)) || parts.find(part => /^http=/i.test(part));
      selected = pick ? pick.replace(/^[^=]+=/, '') : '';
    }
    if (!selected || /^socks/i.test(selected)) return '';
    if (!/^[a-z]+:\/\//i.test(selected)) selected = 'http://' + selected;
    return selected;
  } catch {
    return '';
  }
}

function normalizeModelSelection(value) {
  if (!isRecord(value)) return null;
  const provider = cleanText(value.provider, 160);
  const model = cleanText(value.model, 240);
  if (!provider || !model || /[\r\n\0]/.test(provider) || /[\r\n\0]/.test(model)) return null;
  return { provider, model };
}

function normalizePreferences(value) {
  return {
    summaryModel: isRecord(value) ? normalizeModelSelection(value.summaryModel) : null,
  };
}

/**
 * Build the host feature object. `deps` is for tests: `imapOptions` is passed
 * to openImap and `now` overrides the clock for cache tests.
 */
export function createMailbriefHost(ctx, deps = {}) {
  const credentials = ctx.credentials || (typeof ctx.get === 'function' ? ctx.get('credentials') : undefined);
  if (!credentials) throw new Error('mailbrief requires the credentials service');
  let generation = 0;
  const inboxCache = new Map();
  const inboxInflight = new Map();
  const detailCache = new Map();
  const detailInflight = new Map();
  const oauthTokenCache = new Map();
  const oauthPending = new Map();
  const oauthRefreshInflight = new Map();
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  let proxyCacheAt = 0;
  let proxyCacheValue = '';
  const summaryCacheFile = typeof deps.summaryCacheFile === 'string' ? deps.summaryCacheFile : '';
  const preferencesFile = typeof deps.preferencesFile === 'string' ? deps.preferencesFile : '';
  const persistedSummaries = new Map();
  let currentPageKeys = null;
  let summaryCacheLoaded = false;
  let summaryCacheLoadPromise = null;
  let summaryWriteChain = Promise.resolve();
  let preferences = { summaryModel: null };
  let preferencesLoaded = false;
  let preferencesLoadPromise = null;
  let preferencesWriteChain = Promise.resolve();

  function getSystemProxyUrl() {
    if (deps.proxyUrl !== undefined) return deps.proxyUrl ? String(deps.proxyUrl) : '';
    const at = Date.now();
    if (at - proxyCacheAt < 30_000) return proxyCacheValue;
    proxyCacheValue = detectSystemProxyUrl();
    proxyCacheAt = at;
    return proxyCacheValue;
  }

  function imapTransportOptions(host) {
    const base = deps.imapOptions || {};
    if (base.createSocket || base.proxyUrl !== undefined) return base;
    const name = String(host || '').toLowerCase();
    if (name === 'localhost' || name === '127.0.0.1' || name === '::1' || name === '[::1]') return base;
    const proxyUrl = getSystemProxyUrl();
    return proxyUrl ? { ...base, proxyUrl } : base;
  }

  function clearMailCaches() {
    generation += 1;
    inboxCache.clear();
    inboxInflight.clear();
    detailCache.clear();
    detailInflight.clear();
  }

  function clearCaches() {
    clearMailCaches();
    oauthTokenCache.clear();
    oauthRefreshInflight.clear();
    for (const pending of oauthPending.values()) disposePending(pending);
    oauthPending.clear();
  }

  async function loadGoogleOAuthClient() {
    if (isRecord(deps.googleOAuthClient)) {
      return normalizeGoogleOAuthClient(deps.googleOAuthClient);
    }
    const file = deps.googleOAuthClientFile || GOOGLE_OAUTH_CLIENT_FILE;
    let raw;
    try {
      raw = await readFile(file, 'utf8');
    } catch {
      throw new MailbriefError('oauth-config', '未找到本机 Gmail 授权配置，请重新安装或配置 Google OAuth 客户端。', 500);
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new MailbriefError('oauth-config', '本机 Gmail 授权配置不是有效的 JSON。', 500);
    }
    return normalizeGoogleOAuthClient(parsed);
  }

  async function loadMicrosoftOAuthClient() {
    if (isRecord(deps.microsoftOAuthClient)) {
      return normalizeMicrosoftOAuthClient(deps.microsoftOAuthClient);
    }
    const file = deps.microsoftOAuthClientFile || MICROSOFT_OAUTH_CLIENT_FILE;
    let raw;
    try {
      raw = await readFile(file, 'utf8');
    } catch {
      throw new MailbriefError('oauth-config', '未找到本机 Outlook 授权配置，请重新安装或配置 Microsoft Entra 客户端。', 500);
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new MailbriefError('oauth-config', '本机 Outlook 授权配置不是有效的 JSON。', 500);
    }
    return normalizeMicrosoftOAuthClient(parsed);
  }

  function closePendingLoopback(pending) {
    const server = pending && pending.loopbackServer;
    if (!server) return;
    pending.loopbackServer = null;
    try { server.close(); } catch { /* already closed */ }
  }

  function disposePending(pending) {
    if (!pending) return;
    if (pending.expiryTimer) {
      clearTimeout(pending.expiryTimer);
      pending.expiryTimer = null;
    }
    closePendingLoopback(pending);
  }

  function getLlmService() {
    return typeof ctx.get === 'function' ? ctx.get('llm') : undefined;
  }

  function getDefaultSelection() {
    const defaultModel = typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined;
    try {
      const selection = defaultModel && typeof defaultModel.currentSelection === 'function'
        ? defaultModel.currentSelection()
        : null;
      return normalizeModelSelection(selection);
    } catch {
      return null;
    }
  }

  async function ensurePreferencesLoaded() {
    if (preferencesLoaded) return preferences;
    if (!preferencesLoadPromise) {
      preferencesLoadPromise = (async () => {
        if (preferencesFile) {
          try {
            preferences = normalizePreferences(JSON.parse(await readFile(preferencesFile, 'utf8')));
          } catch {
            preferences = { summaryModel: null };
          }
        }
        preferencesLoaded = true;
        return preferences;
      })();
    }
    return preferencesLoadPromise;
  }

  async function savePreferences(next) {
    preferences = normalizePreferences(next);
    preferencesLoaded = true;
    if (!preferencesFile) return preferences;
    preferencesWriteChain = preferencesWriteChain.catch(() => {}).then(async () => {
      await mkdir(dirname(preferencesFile), { recursive: true });
      const temp = preferencesFile + '.' + process.pid + '.tmp';
      await writeFile(temp, JSON.stringify({ version: 1, ...preferences }, null, 2), 'utf8');
      await rename(temp, preferencesFile);
    });
    try {
      await preferencesWriteChain;
    } catch {
      throw new MailbriefError('save-failed', '无法保存邮件摘要设置，请检查本机磁盘权限。', 500);
    }
    return preferences;
  }

  function isValidSummaryEntry(value) {
    return isRecord(value)
      && typeof value.summary === 'string' && value.summary.trim() !== ''
      && typeof value.provider === 'string' && value.provider !== ''
      && typeof value.model === 'string' && value.model !== '';
  }

  async function ensureSummaryCacheLoaded() {
    if (summaryCacheLoaded) return;
    if (!summaryCacheLoadPromise) {
      summaryCacheLoadPromise = (async () => {
        if (summaryCacheFile) {
          try {
            const parsed = JSON.parse(await readFile(summaryCacheFile, 'utf8'));
            const entries = isRecord(parsed) && isRecord(parsed.entries) ? parsed.entries : {};
            for (const [key, value] of Object.entries(entries)) {
              if (persistedSummaries.size >= MAX_PERSISTED_SUMMARIES) break;
              if (isValidSummaryEntry(value)) persistedSummaries.set(key, value);
            }
          } catch {
            // Missing or corrupt summary caches are non-fatal; they are regenerated.
          }
        }
        summaryCacheLoaded = true;
      })();
    }
    await summaryCacheLoadPromise;
  }

  function persistSummaryCache() {
    if (!summaryCacheFile) return Promise.resolve();
    const snapshot = Object.fromEntries(persistedSummaries);
    summaryWriteChain = summaryWriteChain.catch(() => {}).then(async () => {
      await mkdir(dirname(summaryCacheFile), { recursive: true });
      const temp = summaryCacheFile + '.' + process.pid + '.tmp';
      await writeFile(temp, JSON.stringify({ version: 1, entries: snapshot }), 'utf8');
      await rename(temp, summaryCacheFile);
    });
    return summaryWriteChain.catch(() => {});
  }

  function summaryCacheKey(account, configKey, validity, uid, modelKey) {
    return JSON.stringify([account.id, configKey, validity ?? null, uid, modelKey]);
  }

  function pageIdentityKey(accountId, validity, uid) {
    return JSON.stringify([accountId, validity ?? null, uid]);
  }

  async function prunePersistedSummariesToCurrentPage() {
    if (!currentPageKeys) return;
    await ensureSummaryCacheLoaded();
    let changed = false;
    for (const key of Array.from(persistedSummaries.keys())) {
      try {
        const parts = JSON.parse(key);
        if (!Array.isArray(parts) || !currentPageKeys.has(pageIdentityKey(parts[0], parts[2], parts[3]))) {
          persistedSummaries.delete(key);
          changed = true;
        }
      } catch {
        persistedSummaries.delete(key);
        changed = true;
      }
    }
    if (changed) await persistSummaryCache();
  }

  async function rememberAiSummary(key, summary, selection) {
    await ensureSummaryCacheLoaded();
    if (persistedSummaries.has(key)) persistedSummaries.delete(key);
    persistedSummaries.set(key, {
      summary,
      provider: selection.provider,
      model: selection.model,
      createdAt: new Date(now()).toISOString(),
    });
    while (persistedSummaries.size > MAX_PERSISTED_SUMMARIES) {
      const oldest = persistedSummaries.keys().next().value;
      if (oldest === undefined) break;
      persistedSummaries.delete(oldest);
    }
    await persistSummaryCache();
  }

  async function forgetAccountSummaries(accountId) {
    await ensureSummaryCacheLoaded();
    let changed = false;
    for (const key of Array.from(persistedSummaries.keys())) {
      try {
        const parts = JSON.parse(key);
        if (Array.isArray(parts) && parts[0] === accountId) {
          persistedSummaries.delete(key);
          changed = true;
        }
      } catch {
        persistedSummaries.delete(key);
        changed = true;
      }
    }
    if (changed) await persistSummaryCache();
  }

  async function listSummaryModels() {
    const prefs = await ensurePreferencesLoaded();
    const llm = getLlmService();
    if (!llm || typeof llm.listProviders !== 'function') {
      throw new MailbriefError('models-unavailable', '当前 DSH 未提供模型列表接口。', 503);
    }
    let rawProviders;
    try {
      rawProviders = await llm.listProviders();
    } catch {
      throw new MailbriefError('models-unavailable', '无法读取 DSH 模型列表，请稍后重试。', 503);
    }
    const providers = [];
    for (const provider of Array.isArray(rawProviders) ? rawProviders : []) {
      const providerId = typeof provider?.id === 'string' ? provider.id : '';
      if (!providerId) continue;
      let rawModels = [];
      try {
        if (typeof llm.listModels === 'function') rawModels = await llm.listModels(providerId);
      } catch {
        rawModels = [];
      }
      const models = (Array.isArray(rawModels) ? rawModels : [])
        .filter(model => model && typeof model.id === 'string' && model.id)
        .map(model => ({
          id: model.id,
          name: typeof model.name === 'string' && model.name ? model.name : model.id,
          description: typeof model.description === 'string' ? model.description : '',
        }));
      if (models.length > 0) {
        providers.push({
          id: providerId,
          name: typeof provider.name === 'string' && provider.name ? provider.name : providerId,
          models,
        });
      }
    }
    return {
      providers,
      selected: prefs.summaryModel,
      defaultModel: getDefaultSelection(),
    };
  }

  async function setSummaryModel(value) {
    let normalized = null;
    if (value !== null) {
      normalized = normalizeModelSelection(value);
      if (!normalized) {
        throw new MailbriefError('bad-request', '摘要模型参数无效。', 400);
      }
      const catalog = await listSummaryModels();
      const provider = catalog.providers.find(item => item.id === normalized.provider);
      if (!provider || !provider.models.some(model => model.id === normalized.model)) {
        throw new MailbriefError('bad-request', '所选摘要模型当前不可用，请重新选择。', 400);
      }
    }
    await ensurePreferencesLoaded();
    const saved = await savePreferences({ ...preferences, summaryModel: normalized });
    return saved.summaryModel;
  }

  function getOAuthRedirectUri(providerOrKey = 'gmail') {
    if (deps.oauthRedirectUri) return String(deps.oauthRedirectUri);
    let origin = deps.oauthOrigin || '';
    if (!origin && ctx.webServer && typeof ctx.webServer.getOrigin === 'function') {
      try { origin = ctx.webServer.getOrigin(); } catch { origin = ''; }
    }
    if (!origin && ctx.webApp && typeof ctx.webApp.getAdvertisedUrl === 'function') {
      try { origin = ctx.webApp.getAdvertisedUrl(); } catch { origin = ''; }
    }
    if (!origin) origin = 'http://127.0.0.1:23456';
    const oauthKey = providerOrKey === 'outlook' || providerOrKey === 'microsoft'
      ? 'microsoft'
      : 'google';
    try {
      const url = new URL(String(origin));
      // Microsoft Entra rejects raw 127.0.0.1 loopback redirect URIs in the
      // portal's Web platform form; `localhost` is accepted and still resolves
      // to this machine's DSH server.
      if (oauthKey === 'microsoft' && (url.hostname === '127.0.0.1' || url.hostname === '[::1]' || url.hostname === '::1')) {
        url.hostname = 'localhost';
      }
      return url.origin + OAUTH_CALLBACK_PATH;
    } catch {
      return String(origin).replace(/\/+$/, '') + OAUTH_CALLBACK_PATH;
    }
  }

  async function oauthFetchJson(url, options = {}) {
    const fetchImpl = typeof deps.oauthFetch === 'function' ? deps.oauthFetch : globalThis.fetch;
    if (typeof fetchImpl !== 'function') {
      throw new MailbriefError('oauth-network', '当前运行环境不支持 OAuth 网络请求', 500);
    }
    let response;
    try {
      const proxyUrl = typeof deps.oauthFetch === 'function' ? '' : getSystemProxyUrl();
      response = proxyUrl ? await proxyFetch(url, options, proxyUrl) : await fetchImpl(url, options);
    } catch (error) {
      throw new MailbriefError('oauth-network', '无法连接 OAuth 服务，请检查网络后重试。', 502);
    }
    let data = null;
    try {
      const text = await response.text();
      data = text ? JSON.parse(text) : null;
    } catch { data = null; }
    if (!response || !response.ok) {
      const detail = isRecord(data) && (data.error_description || data.error)
        ? String(data.error_description || data.error).replace(/[\r\n]+/g, ' ').slice(0, 240)
        : '';
      throw new MailbriefError(
        'oauth-token',
        'OAuth 请求失败' + (detail ? `：${detail}` : `（HTTP ${response ? response.status : '?'}）`),
        502,
      );
    }
    return isRecord(data) ? data : {};
  }

  async function updateOAuthRefreshToken(accountId, refreshToken, expected) {
    try {
      await credentials.modifyRecord(CREDENTIAL_KEY, async (current) => {
        if (!current) return undefined;
        const accounts = parseAccountsRecord(current);
        const index = accounts.findIndex(account => account.id === accountId);
        if (index < 0 || accounts[index].authType !== 'oauth') return undefined;
        const existing = accounts[index].oauth;
        // A slow refresh must never overwrite a newer re-authorization (or a
        // different provider/client) that committed while this refresh ran.
        if (existing.refreshToken !== expected.refreshToken
          || existing.provider !== expected.provider
          || existing.clientId !== expected.clientId) return undefined;
        const nextAccount = {
          ...accounts[index],
          oauth: { ...accounts[index].oauth, refreshToken },
          updatedAt: new Date(now()).toISOString(),
        };
        const nextAccounts = accounts.map((account, accountIndex) => accountIndex === index ? nextAccount : account);
        return { kind: 'grant', payload: { version: 2, accounts: nextAccounts } };
      });
    } catch { /* token rotation persistence is best-effort */ }
  }

  async function getOAuthAccessToken(account) {
    const oauth = account.oauth;
    if (!oauth || !oauth.refreshToken) {
      throw new MailbriefError('oauth-refresh', '邮箱授权信息不完整，请在邮箱设置中重新授权。', 401);
    }
    const cached = oauthTokenCache.get(account.id);
    if (cached && cached.refreshToken === oauth.refreshToken && cached.expiresAt > now() + 30_000) {
      return cached.accessToken;
    }
    const providerInfo = OAUTH_PROVIDERS[oauth.provider];
    if (!providerInfo) throw new MailbriefError('oauth-refresh', '不支持的 OAuth 服务商，请重新授权。', 401);
    const inflightKey = account.id + ':' + oauth.refreshToken;
    if (oauthRefreshInflight.has(inflightKey)) return oauthRefreshInflight.get(inflightKey);
    const startedGeneration = generation;
    const expectedRefresh = {
      refreshToken: oauth.refreshToken,
      provider: oauth.provider,
      clientId: oauth.clientId,
    };
    const promise = (async () => {
      const params = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: oauth.refreshToken,
        client_id: oauth.clientId,
      });
      if (oauth.clientSecret) params.set('client_secret', oauth.clientSecret);
      if (oauth.provider === 'microsoft') params.set('scope', providerInfo.scopes);
      let data;
      try {
        data = await oauthFetchJson(providerInfo.tokenUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: params.toString(),
        });
      } catch (error) {
        throw new MailbriefError('oauth-refresh', '邮箱授权已失效或无法刷新，请在邮箱设置中重新授权该账号。', 401);
      }
      if (!data.access_token) {
        throw new MailbriefError('oauth-refresh', '邮箱授权已失效或无法刷新，请在邮箱设置中重新授权该账号。', 401);
      }
      if (generation !== startedGeneration) {
        throw new MailbriefError('oauth-refresh', '邮箱授权信息已更新，请重试。', 409);
      }
      const expiresIn = Number(data.expires_in);
      const effectiveExpires = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600;
      const nextRefreshToken = typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : oauth.refreshToken;
      oauthTokenCache.set(account.id, {
        accessToken: data.access_token,
        expiresAt: now() + Math.max(30, effectiveExpires - 60) * 1000,
        refreshToken: nextRefreshToken,
      });
      if (nextRefreshToken !== oauth.refreshToken) {
        oauth.refreshToken = nextRefreshToken;
        await updateOAuthRefreshToken(account.id, nextRefreshToken, expectedRefresh);
      }
      return data.access_token;
    })();
    oauthRefreshInflight.set(inflightKey, promise);
    try {
      return await promise;
    } finally {
      if (oauthRefreshInflight.get(inflightKey) === promise) oauthRefreshInflight.delete(inflightKey);
    }
  }

  async function readAccountsState() {
    const stored = await credentials.readRecord(CREDENTIAL_KEY);
    if (stored) return { accounts: parseAccountsRecord(stored), legacy: false };
    const legacy = await credentials.readRecord(LEGACY_CREDENTIAL_KEY);
    if (!legacy) return { accounts: [], legacy: false };
    const migrated = parseLegacyAccountRecord(legacy);
    if (!migrated) throw new MailbriefError('bad-request', '已保存的邮箱凭据格式无效，请重新配置邮箱', 400);
    return { accounts: [migrated], legacy: true };
  }

  async function writeAccounts(accounts) {
    await credentials.modifyRecord(CREDENTIAL_KEY, async () => ({
      kind: 'grant',
      payload: { version: 2, accounts },
    }));
    // The single-account v1 record is migrated on the first successful write.
    try { await credentials.deleteRecord(LEGACY_CREDENTIAL_KEY); } catch { /* legacy record cleanup is best-effort */ }
  }

  async function getAccounts() {
    return (await readAccountsState()).accounts;
  }

  function purgeOAuthPending() {
    const at = now();
    for (const [state, pending] of oauthPending) {
      if ((pending.status === 'pending' || pending.status === 'processing') && pending.expiresAt <= at) {
        disposePending(pending);
        oauthPending.delete(state);
      } else if (pending.finishedAt && at - pending.finishedAt > OAUTH_COMPLETED_TTL_MS) {
        disposePending(pending);
        oauthPending.delete(state);
      }
    }
  }

  async function beginOAuth(input, current = null) {
    const requestedProvider = isRecord(input) && typeof input.provider === 'string'
      ? input.provider.trim().toLowerCase()
      : '';
    const fixedGoogleClient = requestedProvider === 'gmail' ? await loadGoogleOAuthClient() : null;
    let fixedMicrosoftClient = null;
    if (requestedProvider === 'outlook') {
      try {
        fixedMicrosoftClient = await loadMicrosoftOAuthClient();
      } catch (error) {
        // Existing Outlook OAuth accounts can still be re-authorized with the
        // client id/secret already stored for that account when no local
        // Microsoft client file is available yet.
        if (current && current.authType === 'oauth' && current.oauth
          && current.oauth.provider === 'microsoft' && current.oauth.clientId) {
          fixedMicrosoftClient = { clientId: current.oauth.clientId, clientSecret: current.oauth.clientSecret || '' };
        } else {
          throw error;
        }
      }
    }
    const config = normalizeOAuthStartInput(input, current, fixedGoogleClient, fixedMicrosoftClient);
    purgeOAuthPending();
    while (oauthPending.size >= MAX_OAUTH_PENDING) {
      const oldest = oauthPending.keys().next().value;
      if (oldest === undefined) break;
      disposePending(oauthPending.get(oldest));
      oauthPending.delete(oldest);
    }
    const providerInfo = OAUTH_PROVIDERS[config.oauthProvider];
    const state = randomBytes(24).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
    const nonce = randomBytes(16).toString('base64url');
    const at = now();
    const pending = {
      ...config,
      state,
      codeVerifier,
      nonce,
      redirectUri: '',
      status: 'pending',
      error: '',
      errorCode: '',
      result: null,
      createdAt: at,
      expiresAt: at + OAUTH_PENDING_TTL_MS,
      finishedAt: 0,
      loopbackServer: null,
      expiryTimer: null,
    };
    if (config.provider === 'gmail' || config.provider === 'outlook') {
      let server = null;
      try {
        server = createServer((request, response) => {
          if (request.method !== 'GET') {
            response.writeHead(405, { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' });
            response.end('Method Not Allowed');
            return;
          }
          let localUrl;
          try {
            localUrl = new URL(request.url || '/', 'http://127.0.0.1');
          } catch {
            response.writeHead(400, { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' });
            response.end('Bad Request');
            return;
          }
          if (localUrl.pathname !== '/' && localUrl.pathname !== OAUTH_CALLBACK_PATH) {
            response.writeHead(404, { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' });
            response.end('Not Found');
            return;
          }
          if (!localUrl.searchParams.get('state')) {
            sendOAuthPage(response, 400, '授权请求已失效', '请回到 DeepSeek Harness 的邮件设置中重新发起邮箱授权。');
            return;
          }
          response.once('finish', () => closePendingLoopback(pending));
          Promise.resolve(handleOAuthCallback({ url: localUrl.pathname + localUrl.search }, response)).catch(() => {
            if (!response.headersSent) {
              sendOAuthPage(response, 500, '授权失败', '授权回调处理失败，请返回 DeepSeek Harness 重试。');
            } else if (!response.writableEnded) {
              try { response.end(); } catch { /* response already closed */ }
            }
          });
        });
        await new Promise((resolve, reject) => {
          server.once('error', reject);
          server.listen(0, '127.0.0.1', () => {
            server.removeListener('error', reject);
            resolve();
          });
        });
        server.on('error', () => { /* best-effort loopback listener */ });
      } catch {
        if (server) {
          try { server.close(); } catch { /* ignore */ }
        }
        throw new MailbriefError('oauth-network', '无法启动本机邮箱授权回调端口，请检查本机网络后重试。', 500);
      }
      pending.loopbackServer = server;
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      if (!port) {
        closePendingLoopback(pending);
        throw new MailbriefError('oauth-network', '无法启动本机邮箱授权回调端口，请检查本机网络后重试。', 500);
      }
      if (config.provider === 'gmail') {
        // Google's Desktop OAuth endpoint rejects a loopback URI without a path
        // (it reports a misleading PKCE/base64 error). The root path is accepted.
        pending.redirectUri = 'http://127.0.0.1:' + port + '/';
      } else {
        // Microsoft ignores the port for localhost reply URIs, so the app
        // registration only needs http://localhost/mailbrief-oauth-callback.
        pending.redirectUri = 'http://localhost:' + port + OAUTH_CALLBACK_PATH;
      }
    }
    if (!pending.redirectUri) pending.redirectUri = getOAuthRedirectUri(config.provider);
    const redirectUri = pending.redirectUri;
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: providerInfo.scopes,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      nonce,
    });
    if (config.provider === 'gmail') {
      params.set('access_type', 'offline');
      params.set('prompt', 'consent');
    } else {
      params.set('response_mode', 'query');
      params.set('prompt', 'select_account');
    }
    if (config.email) params.set('login_hint', config.email);
    const authUrl = providerInfo.authorizeUrl + '?' + params.toString();
    oauthPending.set(state, pending);
    const expiryTimer = setTimeout(() => {
      if (oauthPending.get(state) === pending) {
        disposePending(pending);
        oauthPending.delete(state);
      }
    }, OAUTH_PENDING_TTL_MS + 1000);
    if (typeof expiryTimer.unref === 'function') expiryTimer.unref();
    pending.expiryTimer = expiryTimer;
    return { state, authUrl, redirectUri };
  }

  async function exchangeOAuthCode(pending, code) {
    const providerInfo = OAUTH_PROVIDERS[pending.oauthProvider];
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.redirectUri,
      client_id: pending.clientId,
      code_verifier: pending.codeVerifier,
    });
    if (pending.clientSecret) params.set('client_secret', pending.clientSecret);
    const data = await oauthFetchJson(providerInfo.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: params.toString(),
    });
    if (!data.access_token) {
      throw new MailbriefError('oauth-token', 'OAuth 未返回访问令牌，请检查应用配置后重试。', 502);
    }
    return data;
  }

  function emailFromIdToken(idToken, pending) {
    if (typeof idToken !== 'string') return null;
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    let payload;
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      payload = JSON.parse(Buffer.from(normalized, 'base64').toString('utf8'));
    } catch {
      return null;
    }
    if (!isRecord(payload)) return null;
    const issuer = typeof payload.iss === 'string' ? payload.iss : '';
    const issuerOk = pending.oauthProvider === 'google'
      ? (issuer === 'https://accounts.google.com' || issuer === 'accounts.google.com')
      : /^https:\/\/login\.microsoftonline\.com\/[^/]+\/v2\.0$/i.test(issuer);
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const audOk = audiences.includes(pending.clientId);
    const nonceOk = typeof payload.nonce === 'string' && typeof pending.nonce === 'string' && payload.nonce === pending.nonce;
    const expOk = typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp * 1000 > now() - 60_000;
    if (!issuerOk || !audOk || !nonceOk || !expOk) {
      throw new MailbriefError('oauth-failed', 'OAuth 响应校验失败，请重新授权。', 400);
    }
    const email = payload.email || payload.preferred_username || payload.upn || '';
    if (typeof email !== 'string') return null;
    const normalized = canonicalEmail(email);
    return isValidEmail(normalized) ? normalized : null;
  }

  async function fetchOAuthUserEmail(pending, accessToken) {
    // Microsoft's UserInfo endpoint requires a Graph-audience token, which an
    // Outlook IMAP token is not. Rely on the OpenID Connect ID token claims.
    if (pending.oauthProvider !== 'google') return null;
    const providerInfo = OAUTH_PROVIDERS[pending.oauthProvider];
    try {
      const data = await oauthFetchJson(providerInfo.userinfoUrl, {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/json' },
      });
      const email = data.email || '';
      if (typeof email !== 'string') return null;
      const normalized = canonicalEmail(email);
      return isValidEmail(normalized) ? normalized : null;
    } catch {
      return null;
    }
  }

  async function completeOAuthAccount(pending, tokens) {
    const accessToken = tokens.access_token;
    if (!accessToken) throw new MailbriefError('oauth-token', 'OAuth 未返回访问令牌，请重新授权。', 502);
    const tokenEmail = emailFromIdToken(tokens.id_token, pending);
    const actualEmail = tokenEmail || await fetchOAuthUserEmail(pending, accessToken);
    if (!actualEmail) {
      throw new MailbriefError('oauth-no-email', '未能从 OAuth 响应中确认邮箱地址，请重新授权，并确认同意 email 权限。', 400);
    }
    if (pending.email && actualEmail !== pending.email) {
      throw new MailbriefError(
        'oauth-mismatch',
        `授权账号（${actualEmail}）与填写的邮箱（${pending.email}）不一致，请核对后重新授权。`,
        400,
      );
    }
    if (pending.cancelled) throw new MailbriefError('oauth-cancelled', '授权已取消。', 409);
    let session = null;
    try {
      session = await openImap({
        host: pending.imapHost,
        port: pending.imapPort,
        username: actualEmail,
        oauthAccessToken: accessToken,
      }, imapTransportOptions(pending.imapHost));
      await session.selectInbox();
    } catch (error) {
      const info = publicError(error);
      throw new MailbriefError(
        'oauth-imap',
        'OAuth 授权成功，但无法通过 IMAP 登录邮箱，请确认邮箱已启用 IMAP 且管理员允许相应访问。' + (info.message ? `（${info.message}）` : ''),
        502,
      );
    } finally {
      if (session) await session.logout();
    }
    if (pending.cancelled) throw new MailbriefError('oauth-cancelled', '授权已取消。', 409);

    let legacyBase = [];
    const legacy = await credentials.readRecord(LEGACY_CREDENTIAL_KEY);
    if (legacy) {
      const migrated = parseLegacyAccountRecord(legacy);
      if (!migrated) throw new MailbriefError('bad-request', '已保存的邮箱凭据格式无效，请重新配置邮箱', 400);
      legacyBase = [migrated];
    }
    const timestamp = new Date(now()).toISOString();
    let saved = null;
    await credentials.modifyRecord(CREDENTIAL_KEY, async (currentRecord) => {
      if (pending.cancelled) return undefined;
      const currentAccounts = currentRecord ? parseAccountsRecord(currentRecord) : legacyBase;
      if (pending.cancelled) return undefined;
      const current = pending.accountId ? currentAccounts.find(account => account.id === pending.accountId) || null : null;
      if (pending.accountId && !current) {
        throw new MailbriefError('oauth-failed', '原邮箱账号已不存在，请返回设置重新添加。', 404);
      }
      if (!current && currentAccounts.length >= MAX_ACCOUNTS) {
        throw new MailbriefError('bad-request', `最多支持 ${MAX_ACCOUNTS} 个邮箱账号`, 400);
      }
      const existingOAuth = current && current.authType === 'oauth' && current.oauth ? current.oauth : null;
      const refreshToken = (typeof tokens.refresh_token === 'string' && tokens.refresh_token)
        ? tokens.refresh_token
        : (existingOAuth && existingOAuth.provider === pending.oauthProvider && existingOAuth.clientId === pending.clientId
            ? existingOAuth.refreshToken
            : '');
      if (!refreshToken) {
        throw new MailbriefError('oauth-no-refresh', '未获得刷新令牌，请在授权页面同意离线访问后重试。', 400);
      }
      const savedAccount = {
        id: current ? current.id : newAccountId(),
        provider: pending.provider,
        email: actualEmail,
        displayName: pending.displayName,
        imapHost: pending.imapHost,
        imapPort: pending.imapPort,
        tls: true,
        username: actualEmail,
        password: '',
        authType: 'oauth',
        oauth: {
          provider: pending.oauthProvider,
          clientId: pending.clientId,
          clientSecret: pending.clientSecret,
          refreshToken,
        },
        useAiSummary: pending.useAiSummary === true,
        createdAt: current && current.createdAt ? current.createdAt : timestamp,
        updatedAt: timestamp,
      };
      saved = savedAccount;
      const nextAccounts = current
        ? currentAccounts.map(account => account.id === current.id ? savedAccount : account)
        : [...currentAccounts, savedAccount];
      return { kind: 'grant', payload: { version: 2, accounts: nextAccounts } };
    });
    if (!saved) throw new MailbriefError('oauth-cancelled', '授权已取消。', 409);
    try { await credentials.deleteRecord(LEGACY_CREDENTIAL_KEY); } catch { /* best-effort */ }
    oauthTokenCache.delete(saved.id);
    clearMailCaches();
    const expiresIn = Number(tokens.expires_in);
    const effectiveExpires = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600;
    oauthTokenCache.set(saved.id, {
      accessToken,
      expiresAt: now() + Math.max(30, effectiveExpires - 60) * 1000,
      refreshToken: saved.oauth.refreshToken,
    });
    return saved;
  }

  function oauthStatus(state) {
    purgeOAuthPending();
    const pending = oauthPending.get(state);
    if (!pending) {
      return { status: 'error', errorCode: 'oauth-expired', error: '授权请求已失效，请重新发起授权。' };
    }
    if (pending.status === 'completed') {
      closePendingLoopback(pending);
      return { status: 'completed', account: pending.result ? pending.result.account : null };
    }
    if (pending.status === 'error') {
      closePendingLoopback(pending);
      return { status: 'error', errorCode: pending.errorCode || 'oauth-failed', error: pending.error || '授权失败，请重试。' };
    }
    return { status: 'pending' };
  }

  function oauthCancel(state) {
    purgeOAuthPending();
    const pending = oauthPending.get(state);
    if (!pending) return { cancelled: false, status: 'missing' };
    if (pending.status === 'completed' || pending.status === 'error') {
      return { cancelled: false, status: pending.status };
    }
    // Also flag a callback that is currently exchanging the code or verifying
    // IMAP: completeOAuthAccount checks this flag before committing credentials.
    pending.cancelled = true;
    pending.status = 'error';
    pending.errorCode = 'oauth-cancelled';
    pending.error = '你已取消授权。';
    pending.finishedAt = now();
    closePendingLoopback(pending);
    return { cancelled: true, status: 'cancelled' };
  }

  async function handleOAuthCallback(request, response) {
    const requestUrl = new URL(request?.url || '/', 'http://dsh.internal');
    const state = requestUrl.searchParams.get('state') || '';
    purgeOAuthPending();
    const pending = oauthPending.get(state);
    if (!pending) {
      sendOAuthPage(response, 400, '授权请求已失效', '请回到 DeepSeek Harness 的邮件设置中重新发起授权。');
      return;
    }
    if (pending.status === 'completed') {
      sendOAuthPage(response, 200, '授权已完成', '可以关闭此页面并返回 DeepSeek Harness。');
      return;
    }
    if (pending.status === 'processing') {
      sendOAuthPage(response, 200, '正在完成授权', '请稍候，随后可以关闭此页面。');
      return;
    }
    if (pending.status === 'error') {
      sendOAuthPage(response, 400, '授权未完成', pending.error || '请回到 DeepSeek Harness 重新授权。');
      return;
    }
    const providerError = requestUrl.searchParams.get('error');
    if (providerError) {
      pending.status = 'error';
      pending.errorCode = providerError === 'access_denied' ? 'oauth-denied' : 'oauth-failed';
      pending.error = providerError === 'access_denied'
        ? '你已取消授权，或授权被拒绝。'
        : `授权服务返回错误：${providerError}`;
      pending.finishedAt = now();
      sendOAuthPage(response, 400, '授权未完成', pending.error);
      return;
    }
    const code = requestUrl.searchParams.get('code');
    if (!code) {
      pending.status = 'error';
      pending.errorCode = 'oauth-failed';
      pending.error = '授权回调缺少授权码，请重试。';
      pending.finishedAt = now();
      sendOAuthPage(response, 400, '授权未完成', pending.error);
      return;
    }
    pending.status = 'processing';
    try {
      const tokens = await exchangeOAuthCode(pending, code);
      const saved = await completeOAuthAccount(pending, tokens);
      pending.status = 'completed';
      pending.result = { account: sanitizeAccount(saved) };
      pending.finishedAt = now();
      sendOAuthPage(response, 200, '授权成功', 'Mailbrief 已连接该邮箱，可以关闭此页面并返回 DeepSeek Harness。');
    } catch (error) {
      const info = publicError(error);
      pending.status = 'error';
      if (pending.cancelled) {
        pending.errorCode = 'oauth-cancelled';
        pending.error = '你已取消授权。';
      } else {
        pending.errorCode = info.code || 'oauth-failed';
        pending.error = info.message || '授权失败，请重试。';
      }
      pending.finishedAt = now();
      sendOAuthPage(response, 400, '授权失败', pending.error);
    }
  }

  async function openAccount(account) {
    if (account.authType === 'oauth') {
      const accessToken = await getOAuthAccessToken(account);
      return openImap({
        host: account.imapHost,
        port: account.imapPort,
        username: account.username,
        oauthAccessToken: accessToken,
      }, imapTransportOptions(account.imapHost));
    }
    return openImap(toImapConfig(account), imapTransportOptions(account.imapHost));
  }

  async function fetchAccountInbox(account, force) {
    const cacheKey = accountConfigKey(account);
    const at = now();
    const cached = inboxCache.get(account.id);
    if (!force && cached && cached.key === cacheKey && cached.generation === generation && cached.expiresAt > at) {
      return cached.value;
    }
    const inflightKey = account.id + ':' + cacheKey;
    if (inboxInflight.has(inflightKey)) return inboxInflight.get(inflightKey);
    const startedGeneration = generation;
    const promise = (async () => {
      let session = null;
      try {
        session = await openAccount(account);
        const selected = await session.selectInbox();
        const allUids = await session.searchAllUids();
        const unseenUids = await session.searchUnseen();
        const latestUids = allUids.slice(-INBOX_LIMIT);
        const headers = latestUids.length > 0 ? await session.fetchHeaders(latestUids) : [];
        const emails = headers.map((header) => {
          const parsed = parseMessage(header.headersRaw, { fallbackDate: header.internalDate });
          return {
            accountId: account.id,
            accountEmail: account.email,
            accountName: account.displayName || account.email,
            accountProvider: account.provider,
            uid: header.uid,
            subject: parsed.subject,
            fromName: parsed.from.name || parsed.from.email || '未知发件人',
            fromEmail: parsed.from.email || '',
            date: parsed.date || header.internalDate || null,
            unread: header.unread,
            flagged: header.flagged === true,
            size: header.size,
          };
        });
        const value = {
          accountId: account.id,
          unreadCount: unseenUids.length,
          totalCount: allUids.length,
          uidValidity: selected.uidValidity,
          fetchedAt: new Date(now()).toISOString(),
          emails,
        };
        if (generation === startedGeneration) {
          inboxCache.set(account.id, { key: cacheKey, generation, expiresAt: now() + INBOX_CACHE_MS, value });
        }
        return value;
      } finally {
        if (session) await session.logout();
      }
    })();
    inboxInflight.set(inflightKey, promise);
    try {
      return await promise;
    } finally {
      if (inboxInflight.get(inflightKey) === promise) inboxInflight.delete(inflightKey);
    }
  }

  async function listInbox(force) {
    const accounts = await getAccounts();
    const fetchedAt = new Date(now()).toISOString();
    if (accounts.length === 0) {
      currentPageKeys = new Set();
      await prunePersistedSummariesToCurrentPage();
      return { configured: false, accounts: [], emails: [], unreadCount: 0, failedCount: 0, fetchedAt };
    }
    const results = await Promise.all(accounts.map(async (account) => {
      try {
        const value = await fetchAccountInbox(account, force);
        return { account, ok: true, value };
      } catch (error) {
        return { account, ok: false, error: publicError(error, account) };
      }
    }));
    let unreadCount = 0;
    let failedCount = 0;
    const merged = [];
    const statusAccounts = [];
    for (const result of results) {
      const { account, ok } = result;
      if (ok) {
        unreadCount += result.value.unreadCount;
        merged.push(...result.value.emails);
        statusAccounts.push({
          ...sanitizeAccount(account),
          ok: true,
          unreadCount: result.value.unreadCount,
          totalCount: result.value.totalCount,
          uidValidity: result.value.uidValidity,
          error: '',
          errorCode: '',
        });
      } else {
        failedCount += 1;
        statusAccounts.push({
          ...sanitizeAccount(account),
          ok: false,
          unreadCount: 0,
          totalCount: null,
          uidValidity: null,
          error: result.error.message,
          errorCode: result.error.code,
        });
      }
    }
    merged.sort(compareEmailsNewestFirst);
    const pageEmails = merged.slice(0, INBOX_LIMIT);
    // A temporary full outage is not a new page: keep the last known page's
    // summaries instead of wiping them merely because the mailboxes are offline.
    if (failedCount < accounts.length) {
      const validityByAccount = new Map(statusAccounts.map(account => [account.id, account.uidValidity]));
      currentPageKeys = new Set(pageEmails.map(email => pageIdentityKey(
        email.accountId,
        validityByAccount.get(email.accountId),
        email.uid,
      )));
      await prunePersistedSummariesToCurrentPage();
    }
    return {
      configured: true,
      accounts: statusAccounts,
      emails: pageEmails,
      unreadCount,
      failedCount,
      fetchedAt,
    };
  }

  async function getEmailDetail(accountId, uid, options = {}) {
    const id = Number(uid);
    if (!Number.isInteger(id) || id <= 0) throw new MailbriefError('bad-request', '邮件编号无效', 400);
    if (typeof accountId !== 'string' || !isValidAccountId(accountId)) {
      throw new MailbriefError('bad-request', '请指定有效的邮箱账号', 400);
    }
    const accounts = await getAccounts();
    const account = accounts.find(item => item.id === accountId);
    if (!account) throw new MailbriefError('account-not-found', '未找到该邮箱账号，请刷新列表', 404);
    const force = Boolean(options.force);
    const claimedValidity = Number.isInteger(options.uidValidity) && options.uidValidity > 0
      ? options.uidValidity
      : null;
    const configKey = accountConfigKey(account);
    const cachedInbox = inboxCache.get(account.id);
    const validInboxCache = cachedInbox && cachedInbox.key === configKey && cachedInbox.generation === generation
      ? cachedInbox
      : null;
    const preKnownValidity = claimedValidity !== null
      ? claimedValidity
      : (validInboxCache ? validInboxCache.value.uidValidity : null);

    const preferencesSnapshot = await ensurePreferencesLoaded();
    const llm = getLlmService();
    const selection = preferencesSnapshot.summaryModel || getDefaultSelection();
    const useAi = account.useAiSummary === true;
    const modelKey = useAi
      ? (selection && selection.provider && selection.model ? `${selection.provider}|${selection.model}` : 'ai|unavailable')
      : 'local';
    const cacheBase = account.id + ':' + configKey;
    const makeKey = (validity) => `${cacheBase}:${validity ?? 'na'}:${id}:${modelKey}`;

    if (!force && preKnownValidity !== null) {
      const cached = detailCache.get(makeKey(preKnownValidity));
      if (cached && cached.expiresAt > now()) return cached.value;
    }
    const requestKey = makeKey(preKnownValidity);
    if (!force && detailInflight.has(requestKey)) return detailInflight.get(requestKey);

    const startedGeneration = generation;
    const promise = (async () => {
      let session = null;
      let timeoutTimer;
      try {
        session = await openAccount(account);
        const selected = await session.selectInbox();
        if (claimedValidity !== null && selected.uidValidity !== null && claimedValidity !== selected.uidValidity) {
          throw new MailbriefError('uidvalidity-changed', '邮箱的邮件编号已更新，列表已刷新，请重新选择邮件', 409);
        }
        const actualValidity = selected.uidValidity ?? preKnownValidity;
        const onCurrentPage = Boolean(currentPageKeys && currentPageKeys.has(pageIdentityKey(account.id, actualValidity, id)));
        const key = makeKey(actualValidity);
        if (!force) {
          const cached = detailCache.get(key);
          if (cached && cached.expiresAt > now()) return cached.value;
        }

        let sizeHint = null;
        if (validInboxCache) {
          const listItem = validInboxCache.value.emails.find(item => item.uid === id);
          if (listItem && Number.isFinite(listItem.size)) sizeHint = listItem.size;
        }
        const fetched = await session.fetchMessage(id, { sizeHint });
        const parsed = parseMessage(fetched.raw, { fallbackDate: fetched.internalDate });
        await ensureSummaryCacheLoaded();
        const persistentKey = onCurrentPage && useAi && selection
          ? summaryCacheKey(account, configKey, actualValidity, id, modelKey)
          : '';
        const persisted = persistentKey ? persistedSummaries.get(persistentKey) : null;
        let summarized;
        if (persisted) {
          summarized = {
            summary: persisted.summary,
            summaryKind: 'ai',
            fallbackReason: '',
            summaryModel: { provider: persisted.provider, model: persisted.model },
          };
        } else {
          let timeoutSignal;
          if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
            timeoutSignal = AbortSignal.timeout(MAX_SUMMARY_TIMEOUT_MS);
          } else if (typeof AbortController !== 'undefined') {
            const controller = new AbortController();
            timeoutTimer = setTimeout(() => controller.abort(), MAX_SUMMARY_TIMEOUT_MS);
            timeoutSignal = controller.signal;
            if (typeof timeoutTimer.unref === 'function') timeoutTimer.unref();
          }
          const generated = await summarizeEmail({
            email: parsed,
            llm,
            selection,
            useAi,
            signal: timeoutSignal,
          });
          if (timeoutTimer) {
            clearTimeout(timeoutTimer);
            timeoutTimer = undefined;
          }
          summarized = generated;
          if (useAi && generated.summaryKind === 'ai' && selection && persistentKey) {
            await rememberAiSummary(persistentKey, generated.summary, selection);
            summarized = { ...generated, summaryModel: { provider: selection.provider, model: selection.model } };
          }
        }
        const value = {
          accountId: account.id,
          accountEmail: account.email,
          accountName: account.displayName || account.email,
          accountProvider: account.provider,
          uid: id,
          subject: parsed.subject,
          from: parsed.from,
          fromName: parsed.from.name || parsed.from.email || '未知发件人',
          fromEmail: parsed.from.email || '',
          to: parsed.to,
          cc: parsed.cc,
          date: parsed.date || fetched.internalDate || null,
          unread: fetched.unread,
          flagged: fetched.flagged === true,
          bodyLength: parsed.text.length,
          bodyExcerpt: excerptOf(parsed.text),
          attachments: parsed.attachments,
          summary: summarized.summary,
          summaryKind: summarized.summaryKind,
          summaryModel: summarized.summaryModel || null,
          fallbackReason: summarized.fallbackReason ? redact(summarized.fallbackReason, account.password) : '',
          truncated: Boolean(fetched.truncated),
          uidValidity: actualValidity,
          fetchedAt: new Date(now()).toISOString(),
        };
        if (generation === startedGeneration) {
          if (detailCache.size >= MAX_CACHE_ENTRIES) {
            const oldest = detailCache.keys().next().value;
            if (oldest !== undefined) detailCache.delete(oldest);
          }
          // A failed AI summary is cached briefly so repeated opens do not
          // hammer a broken/rate-limited provider, while an explicit refresh
          // or a retry after 30 s can use AI again.
          const ttl = useAi && summarized.summaryKind !== 'ai' ? 30_000 : DETAIL_CACHE_MS;
          detailCache.set(key, { expiresAt: now() + ttl, value });
        }
        return value;
      } finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        if (session) await session.logout();
      }
    })();
    detailInflight.set(requestKey, promise);
    try {
      return await promise;
    } finally {
      if (detailInflight.get(requestKey) === promise) detailInflight.delete(requestKey);
    }
  }

  async function emailAction(accountId, uid, uidValidity, action) {
    const allowed = new Set(['markRead', 'markUnread', 'flag', 'unflag', 'delete']);
    if (!allowed.has(action)) throw new MailbriefError('bad-request', '不支持的邮件操作', 400);
    const messageUid = Number(uid);
    if (!Number.isInteger(messageUid) || messageUid <= 0) {
      throw new MailbriefError('bad-request', '邮件编号无效', 400);
    }
    if (typeof accountId !== 'string' || !isValidAccountId(accountId)) {
      throw new MailbriefError('bad-request', '请指定有效的邮箱账号', 400);
    }
    const accounts = await getAccounts();
    const account = accounts.find(item => item.id === accountId);
    if (!account) throw new MailbriefError('account-not-found', '未找到该邮箱账号，请刷新列表', 404);
    let session = null;
    try {
      session = await openAccount(account);
      const selected = await session.selectInbox();
      if (uidValidity !== null && uidValidity !== undefined && selected.uidValidity !== null
        && Number(uidValidity) !== selected.uidValidity) {
        throw new MailbriefError('uidvalidity-changed', '邮箱的邮件编号已更新，列表已刷新，请重新选择邮件', 409);
      }
      const found = await session.search(`UID ${messageUid}`, '定位邮件');
      if (!found.includes(messageUid)) {
        throw new MailbriefError('not-found', '这封邮件已不在收件箱中，请刷新列表', 404);
      }
      let changed;
      if (action === 'markRead') changed = await session.storeFlags(messageUid, '\\Seen', true);
      else if (action === 'markUnread') changed = await session.storeFlags(messageUid, '\\Seen', false);
      else if (action === 'flag') changed = await session.storeFlags(messageUid, '\\Flagged', true);
      else if (action === 'unflag') changed = await session.storeFlags(messageUid, '\\Flagged', false);
      else {
        await session.moveToTrash(messageUid);
        changed = { deleted: true };
      }
      clearMailCaches();
      return { action, uid: messageUid, uidValidity: selected.uidValidity, ...changed };
    } finally {
      if (session) await session.logout();
    }
  }

  async function saveAccount(input, idArg = null) {
    const state = await readAccountsState();
    let accounts = state.accounts.slice();
    let current = null;
    let id = null;
    if (idArg !== null && idArg !== undefined) {
      id = String(idArg);
      if (!isValidAccountId(id)) throw new MailbriefError('bad-request', '邮箱账号标识无效', 400);
      current = accounts.find(account => account.id === id) || null;
      if (!current) throw new MailbriefError('account-not-found', '未找到该邮箱账号，请刷新列表', 404);
    } else if (accounts.length >= MAX_ACCOUNTS) {
      throw new MailbriefError('bad-request', `最多支持 ${MAX_ACCOUNTS} 个邮箱账号`, 400);
    }
    const candidate = normalizeAccountInput(input, current);
    let session = null;
    try {
      session = await openAccount(candidate);
      await session.selectInbox();
    } finally {
      if (session) await session.logout();
    }
    const timestamp = new Date(now()).toISOString();
    const saved = {
      ...candidate,
      id: current ? current.id : newAccountId(),
      createdAt: current?.createdAt || timestamp,
      updatedAt: timestamp,
    };
    if (current) accounts = accounts.map(account => account.id === current.id ? saved : account);
    else accounts.push(saved);
    await writeAccounts(accounts);
    oauthTokenCache.delete(saved.id);
    clearMailCaches();
    return sanitizeAccount(saved);
  }

  async function removeAccount(idArg) {
    const id = String(idArg ?? '');
    if (!isValidAccountId(id)) throw new MailbriefError('bad-request', '邮箱账号标识无效', 400);
    const state = await readAccountsState();
    const exists = state.accounts.some(account => account.id === id);
    if (!exists) return { removed: false, id };
    const accounts = state.accounts.filter(account => account.id !== id);
    await writeAccounts(accounts);
    oauthTokenCache.delete(id);
    clearMailCaches();
    await forgetAccountSummaries(id);
    return { removed: true, id };
  }

  async function disconnectAll() {
    await credentials.deleteRecord(CREDENTIAL_KEY);
    await credentials.deleteRecord(LEGACY_CREDENTIAL_KEY);
    await ensureSummaryCacheLoaded();
    persistedSummaries.clear();
    await persistSummaryCache();
    clearCaches();
  }

  async function getInbox(options = {}) {
    return listInbox(Boolean(options.force));
  }

  async function handleRequest(request, response) {
    const requestUrl = new URL(request?.url || '/', 'http://dsh.internal');
    const path = requestUrl.pathname;
    const method = String(request?.method || 'GET').toUpperCase();
    let accountForError = null;
    try {
      if (!isTrustedRequest(request)) {
        sendJson(response, 403, { ok: false, error: { code: 'forbidden', message: '仅允许来自本机 DSH 页面的请求' } });
        return;
      }
      if (path === '/mailbrief/accounts' && method === 'GET') {
        const accounts = await getAccounts();
        sendJson(response, 200, { ok: true, configured: accounts.length > 0, accounts: accounts.map(sanitizeAccount) });
        return;
      }
      if (path === '/mailbrief/accounts' && method === 'POST') {
        const body = await readJsonBody(request);
        const account = await saveAccount(body, isRecord(body) && body.id !== undefined && body.id !== null ? body.id : null);
        sendJson(response, 200, { ok: true, account });
        return;
      }
      if (path === '/mailbrief/accounts/remove' && method === 'POST') {
        const body = await readJsonBody(request);
        const result = await removeAccount(isRecord(body) ? body.id : null);
        sendJson(response, 200, { ok: true, ...result });
        return;
      }
      if (path === '/mailbrief/disconnect' && method === 'POST') {
        await disconnectAll();
        sendJson(response, 200, { ok: true, configured: false });
        return;
      }
      if (path === '/mailbrief/inbox' && method === 'GET') {
        const force = requestUrl.searchParams.get('refresh') === '1';
        const value = await listInbox(force);
        sendJson(response, 200, { ok: true, ...value });
        return;
      }
      if (path === '/mailbrief/email' && method === 'GET') {
        const accountId = requestUrl.searchParams.get('account') || '';
        const uid = Number(requestUrl.searchParams.get('uid'));
        const rawUidValidity = requestUrl.searchParams.get('uidv');
        const parsedValidity = rawUidValidity === null ? NaN : Number(rawUidValidity);
        const uidValidity = Number.isInteger(parsedValidity) && parsedValidity > 0 ? parsedValidity : null;
        const force = requestUrl.searchParams.get('refresh') === '1';
        const accounts = await getAccounts();
        accountForError = accounts.find(account => account.id === accountId) || null;
        const value = await getEmailDetail(accountId, uid, { uidValidity, force });
        sendJson(response, 200, { ok: true, email: value });
        return;
      }
      if (path === '/mailbrief/email/action' && method === 'POST') {
        const body = await readJsonBody(request);
        const accountId = isRecord(body) && typeof body.account === 'string' ? body.account : '';
        const uid = Number(isRecord(body) ? body.uid : NaN);
        const action = isRecord(body) && typeof body.action === 'string' ? body.action : '';
        const rawUidValidity = isRecord(body) ? body.uidv : null;
        const parsedValidity = rawUidValidity === null || rawUidValidity === undefined ? NaN : Number(rawUidValidity);
        const uidValidity = Number.isInteger(parsedValidity) && parsedValidity > 0 ? parsedValidity : null;
        const accounts = await getAccounts();
        accountForError = accounts.find(account => account.id === accountId) || null;
        const result = await emailAction(accountId, uid, uidValidity, action);
        sendJson(response, 200, { ok: true, ...result });
        return;
      }
      if (path === '/mailbrief/models' && method === 'GET') {
        const value = await listSummaryModels();
        sendJson(response, 200, { ok: true, ...value });
        return;
      }
      if (path === '/mailbrief/summary-model' && method === 'POST') {
        const body = await readJsonBody(request);
        if (!isRecord(body) || !Object.prototype.hasOwnProperty.call(body, 'summaryModel')) {
          throw new MailbriefError('bad-request', '缺少摘要模型设置。', 400);
        }
        const summaryModel = await setSummaryModel(body.summaryModel);
        sendJson(response, 200, {
          ok: true,
          summaryModel,
          defaultModel: getDefaultSelection(),
        });
        return;
      }
      if (path === '/mailbrief/oauth/config' && method === 'GET') {
        sendJson(response, 200, {
          ok: true,
          providers: OAUTH_SUPPORTED_MAIL_PROVIDERS,
          oneClickProviders: ['gmail', 'outlook'],
        });
        return;
      }
      if (path === '/mailbrief/oauth/start' && method === 'POST') {
        const body = await readJsonBody(request);
        const id = isRecord(body) && body.id !== undefined && body.id !== null ? String(body.id) : null;
        let current = null;
        if (id !== null) {
          if (!isValidAccountId(id)) throw new MailbriefError('bad-request', '邮箱账号标识无效', 400);
          const accounts = await getAccounts();
          current = accounts.find(account => account.id === id) || null;
          if (!current) throw new MailbriefError('account-not-found', '未找到该邮箱账号，请刷新列表', 404);
        }
        const started = await beginOAuth(body, current);
        sendJson(response, 200, { ok: true, ...started });
        return;
      }
      if (path === '/mailbrief/oauth/status' && method === 'GET') {
        const state = requestUrl.searchParams.get('state') || '';
        sendJson(response, 200, { ok: true, ...oauthStatus(state) });
        return;
      }
      if (path === '/mailbrief/oauth/cancel' && method === 'POST') {
        const body = await readJsonBody(request);
        const state = isRecord(body) && typeof body.state === 'string' ? body.state : '';
        sendJson(response, 200, { ok: true, ...oauthCancel(state) });
        return;
      }
      const knownPaths = new Set([
        '/mailbrief/accounts',
        '/mailbrief/accounts/remove',
        '/mailbrief/disconnect',
        '/mailbrief/inbox',
        '/mailbrief/email',
        '/mailbrief/email/action',
        '/mailbrief/models',
        '/mailbrief/summary-model',
        '/mailbrief/oauth/config',
        '/mailbrief/oauth/start',
        '/mailbrief/oauth/status',
        '/mailbrief/oauth/cancel',
      ]);
      if (knownPaths.has(path)) {
        sendJson(response, 405, { ok: false, error: { code: 'method-not-allowed', message: '不支持的请求方法' } });
        return;
      }
      sendJson(response, 404, { ok: false, error: { code: 'not-found', message: '未找到该接口' } });
    } catch (error) {
      const info = publicError(error, accountForError);
      sendJson(response, info.status, { ok: false, error: { code: info.code, message: info.message } });
    }
  }

  return {
    getInbox,
    getEmailDetail,
    emailAction,
    saveAccount,
    removeAccount,
    disconnectAll,
    clearCaches,
    handleRequest,
    handleOAuthCallback,
    __test__: { getAccounts, readAccountsState },
  };
}

export function apply(ctx) {
  const host = createMailbriefHost(ctx, {
    summaryCacheFile: SUMMARY_CACHE_FILE,
    preferencesFile: PREFERENCES_FILE,
  });
  if (!ctx.webServer || typeof ctx.webServer.register !== 'function') {
    throw new Error('mailbrief requires the webServer service');
  }
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/mailbrief',
    handler: (request, response) => host.handleRequest(request, response),
  }), 'mailbrief: http routes');
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: OAUTH_CALLBACK_PATH,
    auth: 'anonymous',
    handler: (request, response) => host.handleOAuthCallback(request, response),
  }), 'mailbrief: oauth callback');
  ctx.effect(() => () => host.clearCaches(), 'mailbrief: caches');
}
