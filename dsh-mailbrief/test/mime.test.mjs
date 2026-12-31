import assert from 'node:assert/strict';
import {
  decodeEncodedWords,
  decodeQuotedPrintable,
  parseMessage,
  parseHeaders,
  parseHeaderParams,
  parseAddressList,
  htmlToText,
} from '../lib/mime.js';

function buildMail({ headers = [], parts = [], body = '' }) {
  return headers.join('\r\n') + '\r\n\r\n' + (parts.length ? parts.join('\r\n') : body);
}

// RFC 2047 + address parsing.
assert.equal(decodeEncodedWords('=?UTF-8?B?5L2g5aW9?='), '你好');
assert.equal(decodeEncodedWords('=?UTF-8?Q?Hello_=E4=BD=A0=E5=A5=BD?='), 'Hello 你好');
assert.equal(decodeEncodedWords('Re: =?UTF-8?B?5L2g5aW9?= =?UTF-8?B?5LiW55WM?='), 'Re: 你好世界');
assert.equal(decodeQuotedPrintable('a=3Db=\r\nc').toString(), 'a=bc');

const addresses = parseAddressList('=?UTF-8?B?5byg5LiJ?= <zhang@example.com>, "Doe, John" <john@example.com>');
assert.equal(addresses.length, 2);
assert.deepEqual(addresses[0], { name: '张三', email: 'zhang@example.com' });
assert.deepEqual(addresses[1], { name: 'Doe, John', email: 'john@example.com' });

assert.deepEqual(parseHeaderParams('multipart/mixed; boundary="abc"; charset=UTF-8'), { value: 'multipart/mixed', params: { boundary: 'abc', charset: 'UTF-8' } });
assert.deepEqual(parseHeaders('From: a@example.com\r\nSubject: one\r\n  two\r\nSubject: ignored'), {
  from: 'a@example.com', subject: 'one two',
});

// HTML is stripped to readable text; scripts/styles never survive.
const html = '<html><head><style>.x{color:red}</style></head><body><script>alert(1)</script><p>第一段 &amp; 内容</p><p>第二段<br>换行</p><ul><li>事项</li></ul></body></html>';
assert.equal(htmlToText(html), '第一段 & 内容\n\n第二段\n换行\n\n• 事项');
assert.equal(htmlToText('<p>a < b and c > d</p><p>next</p>'), 'a < b and c > d\n\nnext');

// multipart/alternative prefers text/plain and decodes base64 UTF-8.
const altBoundary = 'alt-boundary';
const altMail = buildMail({
  headers: [
    'From: =?UTF-8?B?5byg5LiJ?= <zhang@example.com>',
    'To: li@example.com',
    'Subject: =?UTF-8?B?5rWL6K+V6YKu5Lu2?=',
    'Date: Wed, 30 Dec 2026 12:00:00 +0800',
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
  ],
  parts: [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from('纯文本正文，包含日期 2026-12-31。').toString('base64'),
    `--${altBoundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '<p>HTML =E6=AD=A3=E6=96=87</p>',
    `--${altBoundary}--`,
  ],
});
const altParsed = parseMessage(altMail);
assert.equal(altParsed.subject, '测试邮件');
assert.deepEqual(altParsed.from, { name: '张三', email: 'zhang@example.com' });
assert.equal(altParsed.to[0].email, 'li@example.com');
assert.equal(altParsed.date, '2026-12-30T04:00:00.000Z');
assert.equal(altParsed.text, '纯文本正文，包含日期 2026-12-31。');
assert.equal(altParsed.attachments.length, 0);

// Nested multipart/mixed: HTML-only body plus a named attachment.
const mixedBoundary = 'mix-boundary';
const mixedMail = [
  'From: sender@example.com',
  'To: receiver@example.com',
  'Subject: Report',
  `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
  '',
  `--${mixedBoundary}`,
  `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
  '',
  `--${altBoundary}`,
  'Content-Type: text/html; charset=UTF-8',
  '',
  '<div>Only <b>HTML</b> body</div>',
  `--${altBoundary}--`,
  `--${mixedBoundary}`,
  'Content-Type: application/pdf; name="report.pdf"',
  'Content-Disposition: attachment; filename="=?UTF-8?B?5oql5ZGKLnBkZg==?="',
  'Content-Transfer-Encoding: base64',
  '',
  Buffer.from('%PDF-1.4 test').toString('base64'),
  `--${mixedBoundary}--`,
].join('\r\n');
const mixedParsed = parseMessage(mixedMail);
assert.equal(mixedParsed.text, 'Only HTML body');
assert.equal(mixedParsed.attachments.length, 1);
assert.equal(mixedParsed.attachments[0].filename, '报告.pdf');
assert.equal(mixedParsed.attachments[0].contentType, 'application/pdf');
assert.equal(mixedParsed.attachments[0].size, 13);

// A partially fetched or malformed multipart without its closing boundary
// must keep the final part instead of dropping the readable body.
const cutStart = mixedMail.indexOf('--alt-boundary--');
const cutMail = [
  'From: sender@example.com',
  'Subject: Cut message',
  `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
  '',
  `--${mixedBoundary}`,
  `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
  '',
  `--${altBoundary}`,
  'Content-Type: text/plain; charset=UTF-8',
  '',
  '正文仍然可读。',
  `--${altBoundary}`,
  'Content-Type: text/html; charset=UTF-8',
  '',
  '<p>HTML part that was cut off mid-stream',
].join('\r\n');
assert.ok(cutStart > 0);
const cutParsed = parseMessage(cutMail);
assert.equal(cutParsed.text, '正文仍然可读。');

// A single opening boundary with no closing delimiter still yields one part.
const singleBoundary = parseMessage([
  'Content-Type: multipart/mixed; boundary="only-one"',
  '',
  '--only-one',
  'Content-Type: text/plain; charset=UTF-8',
  '',
  '剩余正文没有结束边界。',
].join('\r\n'));
assert.equal(singleBoundary.text, '剩余正文没有结束边界。');

// Empty body and fallback date.
const minimal = parseMessage('From: solo@example.com\r\nSubject: hi\r\n\r\n', { fallbackDate: '2026-12-30T00:00:00Z' });
assert.equal(minimal.text, '');
assert.equal(minimal.subject, 'hi');
assert.equal(minimal.date, '2026-12-30T00:00:00.000Z');

// RFC 2231 attachment filename and quoted filename.
assert.equal(parseHeaderParams("attachment; filename*=UTF-8''%E6%8A%A5%E5%91%8A.pdf").params.filename, '报告.pdf');
assert.equal(parseHeaderParams('attachment; filename="a b.pdf"').params.filename, 'a b.pdf');

console.log('PASS mime parsing and HTML sanitization');
