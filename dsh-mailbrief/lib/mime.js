/**
 * Minimal MIME reader for Mailbrief.
 *
 * It intentionally extracts only what the brief needs: headers, readable text
 * body, and attachment names. HTML is converted to plain text and is never
 * returned for direct rendering, so email markup and scripts cannot reach the
 * Web UI.
 */

const MAX_MIME_DEPTH = 12;
const MAX_HTML_CHARS = 500_000;
const MAX_TEXT_CHARS = 200_000;

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', copy: '©', reg: '®', trade: '™',
  laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  bull: '•', middot: '·', euro: '€', pound: '£', yen: '¥', times: '×',
  divide: '÷', plusmn: '±', deg: '°', para: '¶', sect: '§', agrave: 'à',
  eacute: 'é', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß', ccedil: 'ç',
};

/** Decode bytes with a MIME charset label, falling back to UTF-8. */
export function decodeBytes(buffer, charset = 'utf-8') {
  const label = normalizeCharset(charset);
  try {
    return new TextDecoder(label, { fatal: false }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    } catch {
      return Buffer.from(buffer).toString('utf8');
    }
  }
}

export function normalizeCharset(charset) {
  let c = String(charset || 'utf-8').trim().toLowerCase().replace(/^["']|["']$/g, '');
  if (c.includes('*')) c = c.slice(0, c.indexOf('*'));
  if (c === 'utf8' || c === 'unicode-1-1-utf-8') return 'utf-8';
  if (c === 'gb2312' || c === 'gbk' || c === 'x-gbk' || c === 'cp936' || c === 'gb_2312-80') return 'gb18030';
  if (c === 'big5' || c === 'x-big5' || c === 'cp950') return 'big5';
  if (c === 'shift-jis' || c === 'sjis' || c === 'x-sjis' || c === 'ms_kanji') return 'shift_jis';
  if (c === 'euc-kr' || c === 'ks_c_5601-1987' || c === 'cp949') return 'euc-kr';
  if (c === 'us-ascii' || c === 'ascii' || c === 'ansi_x3.4-1968') return 'windows-1252';
  return c || 'utf-8';
}

/** Decode quoted-printable text into its raw bytes. */
export function decodeQuotedPrintable(input, { underscoreAsSpace = false } = {}) {
  const source = Buffer.isBuffer(input) ? input.toString('latin1') : String(input ?? '');
  const bytes = [];
  for (let i = 0; i < source.length; i++) {
    let ch = source[i];
    if (underscoreAsSpace && ch === '_') { bytes.push(0x20); continue; }
    if (ch !== '=') { bytes.push(source.charCodeAt(i) & 0xff); continue; }
    const next = source[i + 1];
    const after = source[i + 2];
    if (next === '\r' && after === '\n') { i += 2; continue; }
    if (next === '\n') { i += 1; continue; }
    if (next && after && /^[0-9a-fA-F]{2}$/.test(next + after)) {
      bytes.push(parseInt(next + after, 16));
      i += 2;
      continue;
    }
    bytes.push(0x3d);
  }
  return Buffer.from(bytes);
}

/** Decode RFC 2047 encoded words, removing whitespace between adjacent words. */
export function decodeEncodedWords(value) {
  const source = String(value ?? '');
  const pattern = /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g;
  let out = '';
  let lastIndex = 0;
  let previousWasEncoded = false;
  for (const match of source.matchAll(pattern)) {
    const between = source.slice(lastIndex, match.index);
    if (!(previousWasEncoded && between.trim() === '')) out += between;
    const charset = match[1];
    const encoding = match[2].toUpperCase();
    let bytes;
    if (encoding === 'B') {
      bytes = Buffer.from(match[3].replace(/\s+/g, ''), 'base64');
    } else {
      bytes = decodeQuotedPrintable(match[3], { underscoreAsSpace: true });
    }
    out += decodeBytes(bytes, charset);
    lastIndex = match.index + match[0].length;
    previousWasEncoded = true;
  }
  out += source.slice(lastIndex);
  return out;
}

function decodeHeaderValue(raw) {
  let value = String(raw ?? '');
  // Some providers emit raw UTF-8 header bytes despite RFC 2047. Convert only
  // when the bytes are valid UTF-8 so a genuine Latin-1 header is preserved.
  if (/[\u0080-\u00ff]/.test(value)) {
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(value, 'latin1'));
    } catch { /* keep the original bytes */ }
  }
  return decodeEncodedWords(value);
}

function cleanHeaderText(raw) {
  return decodeHeaderValue(raw).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function decodeRfc2231(value) {
  let raw = String(value ?? '');
  if (raw.startsWith('"') && raw.endsWith('"')) raw = raw.slice(1, -1);
  const parts = raw.split("'");
  if (parts.length >= 3) {
    const charset = parts[0] || 'utf-8';
    const encoded = parts.slice(2).join("'");
    const bytes = [];
    for (let i = 0; i < encoded.length; i++) {
      if (encoded[i] === '%' && /^[0-9a-fA-F]{2}$/.test(encoded.slice(i + 1, i + 3))) {
        bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        bytes.push(encoded.charCodeAt(i) & 0xff);
      }
    }
    return decodeBytes(Buffer.from(bytes), charset);
  }
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function splitParams(value) {
  const parts = [];
  let current = '';
  let quoted = false;
  let escaped = false;
  for (const ch of String(value ?? '')) {
    if (escaped) { current += ch; escaped = false; continue; }
    if (ch === '\\' && quoted) { current += ch; escaped = true; continue; }
    if (ch === '"') { quoted = !quoted; current += ch; continue; }
    if (ch === ';' && !quoted) { parts.push(current); current = ''; continue; }
    current += ch;
  }
  parts.push(current);
  return parts;
}

/** Parse `type/subtype; a=b; c="d"` including RFC 2231 parameter continuations. */
export function parseHeaderParams(value) {
  const segments = splitParams(value);
  const head = (segments.shift() || '').trim().toLowerCase();
  const rawParams = {};
  const extended = new Map();
  for (const segment of segments) {
    const eq = segment.indexOf('=');
    if (eq < 0) continue;
    const key = segment.slice(0, eq).trim().toLowerCase();
    let val = segment.slice(eq + 1).trim();
    const contMatch = /^(.+?)\*(\d+)(\*?)$/.exec(key);
    if (contMatch) {
      const base = contMatch[1];
      if (!extended.has(base)) extended.set(base, []);
      extended.get(base).push({ index: Number(contMatch[2]), encoded: contMatch[3] === '*', value: val });
      continue;
    }
    if (key.endsWith('*')) {
      rawParams[key.slice(0, -1)] = decodeRfc2231(val);
      continue;
    }
    if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
      val = val.slice(1, -1).replace(/\\(["\\])/g, '$1');
    }
    rawParams[key] = val;
  }
  for (const [base, list] of extended) {
    list.sort((a, b) => a.index - b.index);
    if (list.some(item => item.encoded)) {
      const joined = list.map(item => item.value.replace(/^"|"$/g, '')).join('');
      rawParams[base] = decodeRfc2231(joined);
    } else {
      rawParams[base] = list.map(item => item.value.replace(/^"|"$/g, '')).join('');
    }
  }
  return { value: head, params: rawParams };
}

function splitHeaderBody(raw) {
  const crlf = raw.indexOf('\r\n\r\n');
  const lf = raw.indexOf('\n\n');
  if (crlf >= 0 && (lf < 0 || crlf < lf)) {
    return { headerText: raw.slice(0, crlf), bodyText: raw.slice(crlf + 4) };
  }
  if (lf >= 0) return { headerText: raw.slice(0, lf), bodyText: raw.slice(lf + 2) };
  return { headerText: raw, bodyText: '' };
}

function unfoldHeaderText(headerText) {
  return String(headerText ?? '').replace(/\r\n[ \t]+/g, ' ').replace(/\n[ \t]+/g, ' ');
}

/** Parse headers, keeping the first occurrence of each field. */
export function parseHeaders(headerText) {
  const result = {};
  const unfolded = unfoldHeaderText(headerText);
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    if (!key || Object.prototype.hasOwnProperty.call(result, key)) continue;
    result[key] = line.slice(colon + 1).trim();
  }
  return result;
}

export function parseHeadersOnly(headerBytes) {
  const raw = Buffer.isBuffer(headerBytes) ? headerBytes.toString('latin1') : String(headerBytes ?? '');
  return parseHeaders(splitHeaderBody(raw).headerText);
}

function splitAddressSegments(raw) {
  const segments = [];
  let current = '';
  let quoted = false;
  let angle = 0;
  let escaped = false;
  for (const ch of String(raw ?? '')) {
    if (escaped) { current += ch; escaped = false; continue; }
    if (ch === '\\' && quoted) { current += ch; escaped = true; continue; }
    if (ch === '"') { quoted = !quoted; current += ch; continue; }
    if (!quoted && ch === '<') angle += 1;
    if (!quoted && ch === '>' && angle > 0) angle -= 1;
    if (!quoted && angle === 0 && ch === ',') { segments.push(current); current = ''; continue; }
    current += ch;
  }
  if (current.trim() !== '') segments.push(current);
  return segments;
}

export function parseAddressList(raw) {
  const list = [];
  for (const segment of splitAddressSegments(raw)) {
    const text = segment.trim();
    if (!text) continue;
    const angle = text.lastIndexOf('<');
    const close = text.lastIndexOf('>');
    if (angle >= 0 && close > angle) {
      const name = cleanHeaderText(text.slice(0, angle)).replace(/^"|"$/g, '').trim();
      const email = text.slice(angle + 1, close).trim();
      list.push({ name, email });
    } else if (/^[^\s@<>]+@[^\s@<>]+$/.test(text)) {
      list.push({ name: '', email: text });
    } else {
      list.push({ name: cleanHeaderText(text).replace(/^"|"$/g, '').trim(), email: '' });
    }
  }
  return list;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitMultipart(body, boundary) {
  if (!boundary) return [];
  const re = new RegExp('(?:^|\\r?\\n)--' + escapeRegExp(boundary) + '(--)?[ \\t]*(?:\\r?\\n|$)', 'g');
  const matches = [...body.matchAll(re)];
  if (matches.length === 0) return [];
  const parts = [];
  for (let i = 0; i < matches.length; i++) {
    if (matches[i][1] === '--') break;
    const start = matches[i].index + matches[i][0].length;
    // A message cut short (for example the bounded partial fetch of a large
    // email) can end after an opening boundary without the closing delimiter.
    // The remainder is still that part's content.
    const end = i + 1 < matches.length ? matches[i + 1].index : body.length;
    if (end >= start) parts.push(body.slice(start, end));
    if (i + 1 >= matches.length || matches[i + 1][1] === '--') break;
  }
  return parts;
}

function decodeTransfer(body, encoding) {
  const enc = String(encoding || '7bit').trim().toLowerCase();
  if (enc === 'base64') return Buffer.from(body.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
  if (enc === 'quoted-printable') return decodeQuotedPrintable(body);
  return Buffer.from(body, 'latin1');
}

function decodeEntity(entity) {
  if (entity.startsWith('#x') || entity.startsWith('#X')) {
    const code = parseInt(entity.slice(2), 16);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }
  if (entity.startsWith('#')) {
    const code = parseInt(entity.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }
  const lower = entity.toLowerCase();
  return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : null;
}

export function decodeHtmlEntities(value) {
  return String(value ?? '').replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]+);/g, (whole, entity) => {
    const decoded = decodeEntity(entity);
    return decoded === null ? whole : decoded;
  });
}

/** Convert HTML email content to readable plain text without keeping any tags. */
export function htmlToText(html) {
  let source = String(html ?? '').slice(0, MAX_HTML_CHARS);
  source = source.replace(/<!--[\s\S]*?-->/g, ' ');
  source = source.replace(/<(script|style|head|title|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  source = source.replace(/<br\s*\/?>/gi, '\n');
  source = source.replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|table|ul|ol)\s*>/gi, '\n');
  source = source.replace(/<(p|div|tr|h[1-6]|section|article|blockquote|ul|ol)\b[^>]*>/gi, '\n');
  source = source.replace(/<li\b[^>]*>/gi, '\n• ');
  source = source.replace(/<td\b[^>]*>/gi, '\t');
  // Strip tag-like sequences only. A bare comparison such as `a < b and c > d`
  // must keep its text instead of being treated as one giant tag.
  source = source.replace(/<![^<>]*>/g, '');
  source = source.replace(/<\/?[a-zA-Z][^<>]*>/g, '');
  source = decodeHtmlEntities(source);
  source = source.replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n');
  source = source.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/[ \t]{2,}/g, ' ');
  source = source.replace(/\n{3,}/g, '\n\n').trim();
  return source.slice(0, MAX_TEXT_CHARS);
}

function collectLeaves(rawBuffer, depth, out) {
  if (depth > MAX_MIME_DEPTH) return;
  const raw = rawBuffer.toString('latin1');
  const { headerText, bodyText } = splitHeaderBody(raw);
  const headers = parseHeaders(headerText);
  const contentType = parseHeaderParams(headers['content-type'] || 'text/plain');
  const disposition = parseHeaderParams(headers['content-disposition'] || '');
  const type = contentType.value || 'text/plain';
  const boundary = contentType.params.boundary;
  if (type.startsWith('multipart/') && boundary) {
    const rawParts = splitMultipart(bodyText, boundary);
    if (rawParts.length > 0) {
      for (const part of rawParts) collectLeaves(Buffer.from(part, 'latin1'), depth + 1, out);
      return;
    }
  }
  const encoding = headers['content-transfer-encoding'] || '7bit';
  const content = decodeTransfer(bodyText, encoding);
  let filename = disposition.params.filename || contentType.params.name || '';
  filename = cleanHeaderText(filename).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 160);
  out.push({
    headers,
    contentType: type,
    contentTypeRaw: headers['content-type'] || 'text/plain',
    disposition: disposition.value,
    filename,
    content,
  });
}

function fallbackAttachmentName(part) {
  const type = part.contentType || 'application/octet-stream';
  if (type === 'application/pdf') return 'document.pdf';
  if (type.startsWith('image/')) return 'image.' + (type.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '');
  if (type === 'text/calendar' || type === 'text/plain') return 'content.txt';
  return 'attachment';
}

/**
 * Parse one RFC 822/MIME message into the compact shape used by Mailbrief.
 * @param {Buffer|string} raw
 * @param {{ fallbackDate?: string|number|Date, maxBodyChars?: number }} [options]
 */
export function parseMessage(raw, options = {}) {
  // Raw IMAP input arrives as a Buffer. A plain string caller is treated as
  // Unicode text; internal binary slicing stays on Buffer/latin1 paths.
  const rawBuffer = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw ?? ''), 'utf8');
  const rawText = rawBuffer.toString('latin1');
  const top = splitHeaderBody(rawText);
  const headers = parseHeaders(top.headerText);
  const leaves = [];
  collectLeaves(rawBuffer, 0, leaves);

  const plainTexts = [];
  const htmlTexts = [];
  const attachments = [];
  for (const leaf of leaves) {
    const type = leaf.contentType;
    const isText = type === 'text/plain' || type === 'text/html';
    const isBodyCandidate = isText && leaf.disposition !== 'attachment' && !leaf.filename;
    if (isBodyCandidate) {
      const charset = parseHeaderParams(leaf.contentTypeRaw || '').params.charset || 'utf-8';
      const decoded = decodeBytes(leaf.content, charset);
      if (type === 'text/plain') plainTexts.push(decoded);
      else htmlTexts.push(htmlToText(decoded));
      continue;
    }
    if (leaf.content.length > 0 || leaf.filename) {
      attachments.push({
        filename: leaf.filename || fallbackAttachmentName(leaf),
        contentType: type || 'application/octet-stream',
        size: leaf.content.length,
      });
    }
  }

  let body = plainTexts.join('\n\n').replace(/\r\n?/g, '\n').trim();
  if (!body) body = htmlTexts.filter(Boolean).join('\n\n').trim();
  if (!body) body = '';
  const maxBodyChars = Number.isFinite(options.maxBodyChars) ? options.maxBodyChars : MAX_TEXT_CHARS;
  body = body.slice(0, Math.max(0, maxBodyChars));

  let date = null;
  const parsedDate = headers.date ? Date.parse(headers.date) : NaN;
  if (Number.isFinite(parsedDate)) date = new Date(parsedDate).toISOString();
  else if (options.fallbackDate !== undefined && options.fallbackDate !== null) {
    const fallback = new Date(options.fallbackDate);
    if (Number.isFinite(fallback.getTime())) date = fallback.toISOString();
  }

  const fromList = parseAddressList(headers.from || '');
  return {
    headers,
    subject: cleanHeaderText(headers.subject || '') || '(无主题)',
    from: fromList[0] || { name: '', email: '' },
    to: parseAddressList(headers.to || ''),
    cc: parseAddressList(headers.cc || ''),
    date,
    messageId: cleanHeaderText(headers['message-id'] || ''),
    text: body,
    attachments,
  };
}

export const __test__ = {
  decodeHeaderValue,
  splitHeaderBody,
  splitMultipart,
  decodeTransfer,
};
