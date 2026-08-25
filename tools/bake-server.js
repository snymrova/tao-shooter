/* Dev-only bake server: serves the repo over HTTP (the game refuses file://)
 * and accepts PUT /assets/atlas/<name> so tools/bake.html can write its baked
 * atlases + manifest straight into the repo. Never shipped, never required
 * at runtime — the game loads the committed PNGs statically.
 *   node tools/bake-server.js [port=8791]
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PORT = parseInt(process.argv[2], 10) || 8791;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
               '.png': 'image/png', '.glb': 'model/gltf-binary', '.css': 'text/css' };

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (req.method === 'PUT' && url.startsWith('/assets/atlas/')) {
    const name = path.basename(url);                       // no traversal
    if (!/^[\w.-]+\.(png|json)$/.test(name)) { res.writeHead(400); return res.end('bad name'); }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      fs.mkdirSync(path.join(ROOT, 'assets/atlas'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'assets/atlas', name), Buffer.concat(chunks));
      console.log('wrote assets/atlas/' + name, Buffer.concat(chunks).length, 'bytes');
      res.writeHead(200); res.end('ok');
    });
    return;
  }
  const file = path.join(ROOT, url === '/' ? 'index.html' : url.slice(1));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => console.log('bake server on http://localhost:' + PORT));
