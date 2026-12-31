/**
 * Minimal zero-dependency HTTP proxy transport for the Host plugin.
 *
 * Windows users commonly run a local HTTP proxy (Clash/mixed port, etc.) and
 * configure it as the system proxy. Electron's browser traffic follows it,
 * while Node sockets and fetch do not. Gmail OAuth and IMAP therefore need an
 * explicit CONNECT tunnel here.
 */
import http from 'node:http';
import net, { isIP } from 'node:net';
import tls from 'node:tls';

function parseProxyUrl(proxyUrl) {
  const url = new URL(String(proxyUrl).trim());
  if (url.protocol !== 'http:') throw new Error('仅支持 HTTP 系统代理');
  if (!url.hostname || !url.port) throw new Error('系统代理地址或端口无效');
  let auth = '';
  if (url.username || url.password) {
    auth = 'Basic ' + Buffer.from(decodeURIComponent(url.username) + ':' + decodeURIComponent(url.password)).toString('base64');
  }
  return { host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port), auth };
}

/** Open a TLS socket to host:port through an HTTP CONNECT proxy. */
export async function connectTlsThroughProxy({ host, port, proxyUrl, timeoutMs = 12_000 }) {
  const proxy = parseProxyUrl(proxyUrl);
  const deadline = Date.now() + timeoutMs;
  const raw = net.connect({ host: proxy.host, port: proxy.port });
  const remaining = () => Math.max(1, deadline - Date.now());
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('连接代理服务器超时')), remaining());
      const onError = (error) => { clearTimeout(timer); reject(error); };
      raw.once('error', onError);
      raw.once('connect', () => {
        clearTimeout(timer);
        raw.removeListener('error', onError);
        resolve();
      });
    });
    raw.on('error', () => { /* handled by the TLS socket */ });
    const headers = [
      `CONNECT ${host}:${port} HTTP/1.1`,
      `Host: ${host}:${port}`,
      'Proxy-Connection: keep-alive',
    ];
    if (proxy.auth) headers.push('Proxy-Authorization: ' + proxy.auth);
    raw.write(headers.join('\r\n') + '\r\n\r\n');

    const responseHead = await new Promise((resolve, reject) => {
      let buffer = Buffer.alloc(0);
      let settled = false;
      const timer = setTimeout(() => finish(new Error('代理 CONNECT 超时')), remaining());
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        raw.removeListener('data', onData);
        raw.removeListener('error', onError);
        if (error) reject(error);
        else resolve(value);
      };
      const onError = (error) => finish(error);
      const onData = (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length > 64 * 1024) {
          finish(new Error('代理响应头过大'));
          return;
        }
        const end = buffer.indexOf('\r\n\r\n');
        if (end < 0) return;
        raw.pause();
        finish(null, buffer.subarray(0, end).toString('latin1'));
        if (end + 4 < buffer.length) raw.unshift(buffer.subarray(end + 4));
      };
      raw.on('data', onData);
      raw.once('error', onError);
    });
    const statusLine = responseHead.split('\r\n')[0] || '';
    const match = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine);
    if (!match || match[1] !== '200') {
      throw new Error('代理 CONNECT 失败（' + (statusLine || '无响应') + '）');
    }

    const secure = tls.connect({
      socket: raw,
      ...(isIP(host) ? {} : { servername: host }),
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
    });
    secure.on('error', () => { /* handled by caller */ });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('代理 TLS 握手超时')), remaining());
      const onError = (error) => { clearTimeout(timer); reject(error); };
      secure.once('error', onError);
      secure.once('secureConnect', () => {
        clearTimeout(timer);
        secure.removeListener('error', onError);
        resolve();
      });
    });
    return secure;
  } catch (error) {
    try { raw.destroy(); } catch { /* ignore */ }
    throw error;
  }
}

/**
 * HTTPS request through an HTTP CONNECT proxy. Returns the small Fetch-like
 * response shape used by oauthFetchJson ({ ok, status, text() }).
 */
export async function proxyFetch(url, options = {}, proxyUrl) {
  const target = new URL(url);
  if (target.protocol !== 'https:') throw new Error('仅支持 HTTPS OAuth 端点');
  const secure = await connectTlsThroughProxy({
    host: target.hostname,
    port: Number(target.port || 443),
    proxyUrl,
    timeoutMs: 20_000,
  });
  const body = options.body === undefined || options.body === null ? null : String(options.body);
  const headers = {
    ...(options.headers || {}),
    Host: target.host,
    Connection: 'close',
  };
  if (body !== null) headers['Content-Length'] = Buffer.byteLength(body);
  return await new Promise((resolve, reject) => {
    const request = http.request({
      host: target.hostname,
      port: Number(target.port || 443),
      method: options.method || 'GET',
      path: target.pathname + target.search,
      headers,
      createConnection: () => secure,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      response.on('error', reject);
      response.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve({
          ok: (response.statusCode || 0) >= 200 && (response.statusCode || 0) < 300,
          status: response.statusCode || 0,
          async text() { return raw; },
        });
      });
    });
    request.setTimeout(25_000, () => request.destroy(new Error('OAuth 代理请求超时')));
    request.on('error', reject);
    if (body !== null) request.write(body);
    request.end();
  });
}
