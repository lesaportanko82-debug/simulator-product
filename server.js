// Посредник Aksline AI: принимает запросы в России и пересылает их на основной сервер.
// Без зависимостей — только встроенные модули Node.js.
const http = require('http');
const https = require('https');

const TARGET_IP = process.env.TARGET_IP || '195.133.66.22';
const TARGET_HOST = process.env.TARGET_HOST || '195-133-66-22.sslip.io';
const PORT = Number(process.env.PORT) || 3000;
const agent = new https.Agent({ keepAlive: true, maxSockets: 256 });

const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);

const server = http.createServer((req, res) => {
  if (req.url === '/__proxy_health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
  const client = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  headers.host = TARGET_HOST;
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = 'https';
  headers['x-aksline-client'] = client;

  const up = https.request({ host: TARGET_IP, servername: TARGET_HOST, port: 443, method: req.method, path: req.url, headers, agent }, (r) => {
    const out = {};
    for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k)) out[k] = v;
    out['x-accel-buffering'] = 'no'; // не копить потоковые ответы ИИ
    res.writeHead(r.statusCode || 502, out);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    r.pipe(res);
  });
  up.setTimeout(15 * 60 * 1000, () => up.destroy(new Error('timeout')));
  up.on('error', (e) => {
    console.error('upstream error:', e.message);
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Сервер Aksline AI временно недоступен. Попробуйте через минуту.');
  });
  req.on('aborted', () => up.destroy());
  req.pipe(up);
});
server.requestTimeout = 0;
server.headersTimeout = 65000;
server.keepAliveTimeout = 61000;
server.listen(PORT, () => console.log(`Aksline AI proxy on :${PORT} -> ${TARGET_HOST} (${TARGET_IP})`));
