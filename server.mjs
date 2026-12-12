import http from 'node:http';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const built = process.argv.includes('--built');
const root = fileURLToPath(new URL(built ? './dist/' : './', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};
let session;
const port = Number(process.env.PORT || 4173);
const fail = (res, code, message) => {
  res.writeHead(code, { 'Content-Type': 'text/plain' });
  res.end(message);
};
async function body(req, max) {
  const chunks = [];
  let n = 0;
  for await (const b of req) {
    n += b.length;
    if (n > max) throw Error('Request too large');
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}
function localHost(h) {
  if (h === 'localhost' || h === '::1') return true;
  if (!net.isIPv4(h)) return false;
  const [a, b] = h.split('.').map(Number);
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}
const server = http.createServer(async (req, res) => {
  try {
    if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host))
      return fail(res, 403, 'Local access only');
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) {
      if (req.method !== 'GET' && req.headers.origin !== 'http://' + req.headers.host)
        return fail(res, 403, 'Local origin required');
      res.setHeader('Cache-Control', 'no-store');
      if (path === '/api/capabilities' && req.method === 'GET') {
        res.end('{"tcp":true}');
        return;
      }
      if (path === '/api/tcp' && req.method === 'POST') {
        const { host } = JSON.parse(await body(req, 256));
        if (typeof host !== 'string' || !localHost(host))
          return fail(res, 400, 'Enter localhost or the private IP address of your companion.');
        if (session) return fail(res, 409, 'A TCP companion session is already open in another window.');
        const socket = new net.Socket();
        const s = { socket, token: randomBytes(24).toString('hex') };
        session = s;
        socket.on('error', () => socket.destroy());
        socket.once('close', () => {
          clearTimeout(s.timer);
          s.reader?.end();
          if (session === s) session = null;
        });
        socket.setTimeout(6000, () => socket.destroy(Error('Connection timed out')));
        await new Promise((ok, bad) => {
          socket.once('error', bad);
          socket.connect(5000, host, ok);
        });
        socket.setTimeout(0);
        s.timer = setTimeout(() => socket.destroy(), 10000);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ token: s.token }));
        return;
      }
      const s = session;
      if (!s || req.headers.authorization !== 'Bearer ' + s.token)
        return fail(res, 403, 'TCP session closed');
      if (path === '/api/tcp/read' && req.method === 'GET' && !s.reader) {
        clearTimeout(s.timer);
        s.reader = res;
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.flushHeaders();
        s.socket.pipe(res);
        res.on('close', () => s.socket.destroy());
        return;
      }
      if (path === '/api/tcp/write' && req.method === 'POST') {
        const data = await body(req, 179);
        if (data.length < 4 || data[0] !== 60 || data.readUInt16LE(1) !== data.length - 3)
          return fail(res, 400, 'Invalid companion frame');
        await new Promise((ok, bad) => s.socket.write(data, (e) => (e ? bad(e) : ok())));
        res.writeHead(204);
        res.end();
        return;
      }
      if (path === '/api/tcp' && req.method === 'DELETE') {
        s.socket.destroy();
        res.writeHead(204);
        res.end();
        return;
      }
      return fail(res, 404, 'Unknown endpoint');
    }
    if (!['GET', 'HEAD'].includes(req.method)) return fail(res, 405, 'Method unavailable');
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : decodeURIComponent(path)));
    if (
      file !== resolve(root, 'index.html') &&
      !file.startsWith(resolve(root, built ? 'assets' : 'src') + sep)
    )
      return fail(res, 404, 'File unavailable');
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'text/plain',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-cache',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    if (!res.headersSent)
      fail(res, e.code === 'ENOENT' ? 404 : 400, e.code === 'ENOENT' ? 'File unavailable' : e.message);
    else res.end();
  }
});
server.on('error', (e) => {
  console.error(e.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => console.log('Mesh Arcade is ready at http://127.0.0.1:' + port));
