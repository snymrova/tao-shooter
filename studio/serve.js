/* ==========================================================================
 *  studio/serve.js — a static file server for the render host.
 *
 *  The game must be served over HTTP: `file://` blocks module fetches and the
 *  frozen-engine loader, and a secure context is what gives SubtleCrypto (the
 *  bundle digest check) and WebCodecs their footing. localhost counts as
 *  secure, so this is enough.
 *
 *  Deliberately small and deliberately local: binds 127.0.0.1, refuses any
 *  path that escapes the root, and serves nothing it was not asked for.
 * ========================================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
  '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.md': 'text/markdown; charset=utf-8',
};

/** Serve `root` on an ephemeral port. Resolves { port, close() }. */
function serve(root, port) {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { rel = '/'; }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(base, rel);
    // path.join normalises `..`, so this one test is the whole guard.
    if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403).end('forbidden'); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }).end('not found: ' + rel); return; }
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'content-length': buf.length,
        'cache-control': 'no-store',
      });
      res.end(buf);
    });
  });
  return new Promise((res, rej) => {
    server.on('error', rej);
    server.listen(port || 0, '127.0.0.1', () => {
      res({ port: server.address().port, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

module.exports = { serve };

if (require.main === module) {
  const root = process.argv[3] || process.cwd();
  serve(root, Number(process.argv[2]) || 8000).then((s) =>
    console.log(`serving ${root} on http://127.0.0.1:${s.port}/`));
}
