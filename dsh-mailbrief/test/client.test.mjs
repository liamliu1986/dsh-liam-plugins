import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client.js');

globalThis.window = { __ModuleLoader__: { load(definition) { globalThis.__mailbriefDef = definition; } } };
await import(pathToFileURL(CLIENT).href + '?test=' + Date.now());
const def = globalThis.__mailbriefDef;
assert.equal(def.id, '@local/mailbrief', 'module id equals installed package name');

const api = def.factory((name) => {
  if (name === 'react') return { createElement() { return null; } };
  throw new Error('unexpected module: ' + name);
});
assert.deepEqual(api.inject, ['slots', 'locale']);
const T = api.__test__;
assert.equal(T.ROW_ID, 'mailbrief');
assert.equal(T.INBOX_LIMIT, 15);

const emails = T.createDemoEmails(Date.parse('2026-12-30T12:00:00Z'));
assert.equal(emails.length, 15, 'demo shows exactly 15 emails');
assert.equal(emails[0].uid, 9015);
assert.equal(emails.at(-1).uid, 9001);
assert.equal(new Set(emails.map(item => item.uid)).size, 15, 'UIDs are unique in the demo');
for (let i = 0; i < emails.length; i++) {
  assert.ok(emails[i].subject && emails[i].fromName && emails[i].date);
  assert.ok(emails[i].accountId && emails[i].accountName && emails[i].accountEmail);
  if (i > 0) {
    assert.ok(emails[i - 1].uid > emails[i].uid, 'newest UID first');
    assert.ok(Date.parse(emails[i - 1].date) > Date.parse(emails[i].date), 'newest date first');
  }
}
const accountIds = new Set(emails.map(item => item.accountId));
assert.deepEqual([...accountIds].sort(), ['demo-personal', 'demo-work'], 'demo aggregates two mailboxes');
assert.equal(emails.filter(item => item.accountId === 'demo-work').length, 11);
assert.equal(emails.filter(item => item.accountId === 'demo-personal').length, 4);

const unread = emails.filter(item => item.unread).length;
assert.equal(unread, 7, 'demo unread count');
const demoAccounts = T.createDemoAccounts(emails);
assert.equal(demoAccounts.length, 2);
assert.equal(demoAccounts.reduce((sum, account) => sum + account.unreadCount, 0), unread);
assert.deepEqual(demoAccounts.map(account => [account.id, account.unreadCount]), [['demo-work', 6], ['demo-personal', 1]]);
assert.ok(demoAccounts.every(account => account.ok === true));

const demoDetail = T.demoDetailFor(emails[0].uid, Date.parse('2026-12-30T12:00:00Z'));
assert.equal(demoDetail.summaryKind, 'demo');
assert.equal(demoDetail.accountId, 'demo-work');
assert.equal(demoDetail.accountName, '示例工作邮箱');
assert.ok(demoDetail.summary.split('\n').length >= 2);
assert.ok(demoDetail.bodyExcerpt.length > 20);
assert.equal(demoDetail.uid, emails[0].uid);
assert.equal(T.demoDetailFor(999999), null);

assert.equal(T.clampIndex(-5, 15), 0);
assert.equal(T.clampIndex(99, 15), 14);
assert.equal(T.clampIndex(3, 15), 3);
assert.equal(T.clampIndex(3, 0), 0);
assert.equal(T.clampIndex('x', 15), 0);

assert.equal(T.formatUnreadCount(0), '0');
assert.equal(T.formatUnreadCount(7), '7');
assert.equal(T.formatUnreadCount(999), '999');
assert.equal(T.formatUnreadCount(1000), '999+');
assert.equal(T.formatUnreadCount(-3), '0');
assert.equal(T.formatUnreadCount('bad'), '0');

assert.equal(T.formatFileSize(512), '512 B');
assert.equal(T.formatFileSize(2048), '2.0 KB');
assert.equal(T.formatFileSize(120000), '117 KB');
assert.equal(T.formatFileSize(2 * 1024 * 1024), '2.0 MB');
assert.equal(T.formatFileSize(-1), '');
assert.equal(T.initialOf('林晓'), '林');
assert.equal(T.initialOf('alice'), 'A');
assert.equal(T.initialOf(''), '?');

assert.equal(T.webmailUrl({ provider: 'qq' }), 'https://mail.qq.com/');
assert.equal(T.webmailUrl({ provider: 'gmail' }), 'https://mail.google.com/');
assert.equal(T.webmailUrl({ provider: 'custom' }), null);
assert.equal(T.webmailUrl({ provider: 'demo' }), null);
assert.equal(T.webmailUrl(null), null);

assert.equal(T.summaryBadge('ai'), 'AI 摘要');
assert.equal(T.summaryBadge('local'), '本地摘要');
assert.equal(T.summaryBadge('demo'), '示例摘要');
assert.deepEqual(T.PROVIDER_OPTIONS.map(item => item.id), ['gmail', 'outlook', 'custom']);
assert.equal(T.PROVIDER_OPTIONS.find(item => item.id === 'outlook').host, 'outlook.office365.com');
assert.equal(T.PROVIDER_OPTIONS.find(item => item.id === 'custom').host, '');

// Source-level contract checks for the UI shell and privacy-sensitive defaults.
const source = fs.readFileSync(CLIENT, 'utf8');
assert.match(source, /slots\.inject\('sidebar\.panellist'/, 'registers the left-sidebar entry');
assert.match(source, /slots\.inject\('sidebar\.panellist\.trailing'/, 'registers the unread count beside the entry');
assert.match(source, /slots\.inject\('main'/, 'registers the main-column mail page');
assert.equal(source.includes('conversation.composer.dock'), false, 'no composer-dock ticker remains');
assert.equal(source.includes('mb-ticker'), false, 'no summary ticker remains');
assert.match(source, /var badgeText = summaryBadge\(summaryKind\);/, 'badge resolves to text, never a function child');
assert.match(source, /acc \? acc\.useAiSummary === true : false/, 'AI summaries start opt-in');
assert.match(source, /if \(!canReusePassword && password === ''\)/, 'a changed identity requires a fresh secret');
assert.match(source, /status: allFailed \? 'error' : 'ready'/, 'all-account failures are not shown as an empty inbox');
assert.match(source, /apiFetch\('\/oauth\/start'/, 'the form starts the browser OAuth flow through the host');
assert.match(source, /setOAuthPending\(pendingItem\)/, 'pending browser authorization is surfaced in the form');
assert.match(source, /id: 'mb-customMethod'/, 'Custom IMAP exposes the authorization code / password method select');
assert.match(source, /credentialType: customMethod/, 'the selected Custom IMAP method is submitted to the host');
assert.equal(source.includes("id: 'mb-authType'"), false, 'Gmail and Outlook no longer offer a password-mode switch');
assert.match(source, /var isGmail = provider === 'gmail'/, 'Gmail has a dedicated one-click mode');
assert.match(source, /oauth\.googleStartButton/, 'Gmail shows a single Google sign-in button');
assert.match(source, /var isOneClick = isGmail \|\| isMicrosoft/, 'Outlook shares the one-click OAuth mode');
assert.match(source, /oauth\.microsoftStartButton/, 'Outlook shows a single Microsoft sign-in button');
assert.match(source, /var oauthFields = oauthPendingCard/, 'OAuth forms render only the pending/cancel card');
assert.equal(source.includes("id: 'mb-oauthClientId'"), false, 'Outlook no longer renders Client ID fields');
assert.equal(source.includes("id: 'mb-oauthClientSecret'"), false, 'Outlook no longer renders Client Secret fields');
assert.equal(source.includes("id: 'mb-oauth-redirect'"), false, 'Outlook no longer renders Redirect URI fields');
assert.match(source, /apiFetch\('\/email\/action'/, 'the client posts explicit mail actions to the host');
assert.match(source, /className: 'mb-message-actions'/, 'the detail view exposes read, flag and delete actions');
assert.match(source, /props\.onEmailAction\(isUnread \? 'markRead' : 'markUnread'\)/, 'the read button toggles read state');
assert.match(source, /props\.onEmailAction\(isFlagged \? 'unflag' : 'flag'\)/, 'the flag button toggles flagged state');
assert.match(source, /id: 'mb-fetch-mail'/, 'the main page has a visible fetch-mail button');
assert.match(source, /tr\('page\.fetchMail'\)/, 'the fetch button is labelled Check mail');
assert.match(source, /className: 'mb-list-fetched'/, 'the list shows when mail was last fetched');
assert.match(source, /id: 'mb-summary-model'/, 'settings expose the summary model selector');
assert.match(source, /apiFetch\('\/models'/, 'the client loads available DSH models');
assert.match(source, /apiFetch\('\/summary-model'/, 'the client saves the selected summary model');
assert.match(source, /className: 'mb-summary-model'/, 'the summary card shows which model produced an AI summary');
assert.match(source, /initialProvider = accUsesOAuth \? acc\.provider : \(acc \? 'custom' : 'gmail'\)/, 'new accounts start on the one-click Gmail form');

// Every literal tr() key must exist in both dictionaries; dynamic prefix keys
// are verified by the provider/error checks below.
const keys = new Set([...source.matchAll(/\btr\('([^']+)'/g)].map(match => match[1]));
for (const key of keys) {
  if (key.endsWith('.')) continue;
  assert.ok(Object.prototype.hasOwnProperty.call(T.dictionaries.zh, key), 'missing zh key: ' + key);
  assert.ok(Object.prototype.hasOwnProperty.call(T.dictionaries.en, key), 'missing en key: ' + key);
}
for (const option of T.PROVIDER_OPTIONS) {
  assert.ok(T.dictionaries.zh['provider.' + option.id], 'missing zh provider: ' + option.id);
  assert.ok(T.dictionaries.en['provider.' + option.id], 'missing en provider: ' + option.id);
  assert.ok(T.dictionaries.zh['settings.hint.' + option.id], 'missing zh hint: ' + option.id);
  assert.ok(T.dictionaries.en['settings.hint.' + option.id], 'missing en hint: ' + option.id);
}
for (const code of ['auth', 'timeout', 'not-configured', 'forbidden', 'too-large', 'not-found', 'uidvalidity-changed', 'account-not-found', 'oauth-config', 'oauth-expired', 'oauth-denied', 'oauth-failed', 'oauth-network', 'oauth-token', 'oauth-no-refresh', 'oauth-no-email', 'oauth-cancelled', 'oauth-mismatch', 'oauth-imap', 'oauth-refresh', 'trash-not-found', 'store', 'move', 'copy', 'expunge']) {
  assert.ok(T.dictionaries.zh['error.' + code], 'missing zh error: ' + code);
  assert.ok(T.dictionaries.en['error.' + code], 'missing en error: ' + code);
}

// The stylesheet must inherit the host theme instead of hard-coded colours.
const cssMatch = /var CSS = \[([\s\S]*?)\]\.join\('\\n'\);/.exec(source);
assert.ok(cssMatch, 'stylesheet found');
const css = cssMatch[1];
assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, 'no literal hex colours in CSS');
assert.equal(/\brgba?\(/.test(css), false, 'no literal rgb colours in CSS');
assert.match(css, /\.mb-page/);
assert.match(css, /\.mb-side-count/);
assert.match(css, /prefers-reduced-motion/);

console.log('PASS sidebar/page client module, multi-account demo data, formatting, translations and theme CSS');
