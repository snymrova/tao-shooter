/* ============================================================================
 * test/studio.test.js — the studio's load-bearing plumbing (platform plan §3).
 * ----------------------------------------------------------------------------
 * The render itself needs Chrome, ffmpeg and about a minute, so it lives behind
 * `npm run studio:gate`. What is here is everything the studio HAND-ROLLED
 * rather than imported, because the repo installs nothing and a bug in any of
 * it would be found the slow way — as a corrupt video, or as a render that
 * silently stopped being reproducible.
 *
 *   - the WebSocket frame reader (studio/cdp.js): 7-bit, 16-bit and 64-bit
 *     lengths, continuation frames, and a message split across TCP reads. A
 *     batch of encoded video is megabytes; every one of those paths runs.
 *   - the static server's path guard (studio/serve.js) — specifically the
 *     %2f case, which is the one the URL parser hands through intact.
 *   - the IVF file header (studio/render.js), which is the difference between
 *     a video file and a pile of frames.
 *   - the WAV reader used by the determinism gate, including a file with a
 *     chunk in front of `data` — a reader that assumes byte 44 works until the
 *     day it doesn't, and then the gate compares noise against noise.
 *
 *   node test/studio.test.js   (or npm test)
 * ========================================================================== */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const { WS } = require('../studio/cdp.js');
const { serve } = require('../studio/serve.js');
const { parseArgs, prependIvfHeader, wavSamples } = require('../studio/render.js');

let passed = 0, failed = 0;
const pending = [];
function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') {
      pending.push(r.then(() => { passed++; console.log('  ✓ ' + name); },
                          (e) => { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); }));
    } else { passed++; console.log('  ✓ ' + name); }
  } catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); }
}

console.log('\nStudio suite');

/* ---- the WebSocket reader ------------------------------------------------ */

/** Build a server→client frame (unmasked, as Chrome sends). */
function frame(payload, opts) {
  const o = opts || {};
  const body = Buffer.from(payload, 'utf8');
  const n = body.length;
  let head;
  if (n < 126) { head = Buffer.alloc(2); head[1] = n; }
  else if (n < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(n, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  head[0] = (o.fin === false ? 0 : 0x80) | (o.op != null ? o.op : 0x1);
  return Buffer.concat([head, body]);
}

/** A WS bound to a socket stub, so the reader can be fed bytes directly. */
function reader() {
  const sock = { on() {}, write() {}, end() {}, setNoDelay() {} };
  const ws = new WS(sock);
  const got = [];
  ws.onmessage = (m) => got.push(m);
  return { ws, got };
}

test('short frame (7-bit length)', () => {
  const { ws, got } = reader();
  ws._feed(frame('hello'));
  assert.deepStrictEqual(got, ['hello']);
});

test('16-bit length frame', () => {
  const { ws, got } = reader();
  const s = 'x'.repeat(5000);
  ws._feed(frame(s));
  assert.deepStrictEqual(got, [s]);
});

test('64-bit length frame — the megabyte path a video batch takes', () => {
  const { ws, got } = reader();
  const s = 'y'.repeat(70000);
  ws._feed(frame(s));
  assert.strictEqual(got.length, 1);
  assert.strictEqual(got[0].length, 70000);
});

test('two frames arriving in one read', () => {
  const { ws, got } = reader();
  ws._feed(Buffer.concat([frame('one'), frame('two')]));
  assert.deepStrictEqual(got, ['one', 'two']);
});

test('one frame split across three reads', () => {
  const { ws, got } = reader();
  const f = frame('abcdefghij');
  ws._feed(f.slice(0, 1));
  assert.deepStrictEqual(got, [], 'must not emit on a partial header');
  ws._feed(f.slice(1, 5));
  assert.deepStrictEqual(got, [], 'must not emit on a partial body');
  ws._feed(f.slice(5));
  assert.deepStrictEqual(got, ['abcdefghij']);
});

test('continuation frames reassemble in order', () => {
  const { ws, got } = reader();
  ws._feed(frame('{"id":1,', { fin: false, op: 0x1 }));
  ws._feed(frame('"result"', { fin: false, op: 0x0 }));
  ws._feed(frame(':null}', { fin: true, op: 0x0 }));
  assert.deepStrictEqual(got, ['{"id":1,"result":null}']);
});

test('a masked frame is unmasked (servers do not mask, but be correct)', () => {
  const { ws, got } = reader();
  const body = Buffer.from('masked!', 'utf8');
  const mask = Buffer.from([0x11, 0x22, 0x33, 0x44]);
  const head = Buffer.alloc(2);
  head[0] = 0x81; head[1] = 0x80 | body.length;
  const masked = Buffer.allocUnsafe(body.length);
  for (let i = 0; i < body.length; i++) masked[i] = body[i] ^ mask[i & 3];
  ws._feed(Buffer.concat([head, mask, masked]));
  assert.deepStrictEqual(got, ['masked!']);
});

/* ---- the static server --------------------------------------------------- */

function get(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, (r) => {
      let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => res({ code: r.statusCode, body: b, type: r.headers['content-type'] }));
    }).on('error', rej);
  });
}

test('serve: files, index, 404 — and never above the root', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tao-serve-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<p>root</p>');
  fs.writeFileSync(path.join(dir, 'a.js'), 'const x=1;');
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'b.json'), '{"k":1}');
  const secret = path.join(dir, '..', 'tao-serve-secret.txt');
  fs.writeFileSync(secret, 'do not serve me');
  const s = await serve(dir);
  try {
    assert.strictEqual((await get(s.port, '/')).body, '<p>root</p>');
    const js = await get(s.port, '/a.js');
    assert.strictEqual(js.code, 200);
    assert.match(js.type, /javascript/);
    assert.strictEqual((await get(s.port, '/sub/b.json')).body, '{"k":1}');
    assert.strictEqual((await get(s.port, '/nope.js')).code, 404);
    // Plain `../` never reaches the guard: the WHATWG URL parser resolves dot
    // segments — percent-encoded ones included — before the handler sees them.
    // What it does NOT decode is %2f, so these arrive as a single path segment
    // and only become `..` separators when decodeURIComponent runs afterwards.
    // That is the case the explicit guard exists for; confirmed to serve the
    // file with the guard commented out.
    for (const attack of ['/../tao-serve-secret.txt', '/%2e%2e/tao-serve-secret.txt',
                          '/%2e%2e%2ftao-serve-secret.txt',
                          '/sub/%2e%2e%2f%2e%2e%2ftao-serve-secret.txt',
                          '/sub%2f..%2f..%2ftao-serve-secret.txt']) {
      const r = await get(s.port, attack);
      assert.ok(r.code === 403 || r.code === 404, attack + ' returned ' + r.code);
      assert.ok(!r.body.includes('do not serve me'), attack + ' escaped the root');
    }
  } finally { await s.close(); fs.rmSync(secret, { force: true }); fs.rmSync(dir, { recursive: true, force: true }); }
});

/* ---- the IVF header ------------------------------------------------------ */

test('IVF header: magic, codec, size, timebase, frame count', () => {
  const f = path.join(os.tmpdir(), 'tao-ivf-' + process.pid + '.bin');
  fs.writeFileSync(f, Buffer.from([1, 2, 3, 4]));
  prependIvfHeader(f, { codec: 'vp09.00.10.08', frames: 1234 });
  const b = fs.readFileSync(f);
  assert.strictEqual(b.length, 36, 'header is 32 bytes and the body survives');
  assert.strictEqual(b.toString('ascii', 0, 4), 'DKIF');
  assert.strictEqual(b.readUInt16LE(6), 32);
  assert.strictEqual(b.toString('ascii', 8, 12), 'VP90');
  assert.strictEqual(b.readUInt16LE(12), 1080);
  assert.strictEqual(b.readUInt16LE(14), 1920);
  // timebase den/num = 60/1: one frame is 1/60 s, so a pts IS a frame index
  assert.strictEqual(b.readUInt32LE(16), 60);
  assert.strictEqual(b.readUInt32LE(20), 1);
  assert.strictEqual(b.readUInt32LE(24), 1234);
  assert.deepStrictEqual([...b.slice(32)], [1, 2, 3, 4]);
  fs.rmSync(f, { force: true });
});

test('IVF header names AV01 for an AV1 master', () => {
  const f = path.join(os.tmpdir(), 'tao-ivf2-' + process.pid + '.bin');
  fs.writeFileSync(f, Buffer.alloc(0));
  prependIvfHeader(f, { codec: 'av01.0.04M.08', frames: 7 });
  assert.strictEqual(fs.readFileSync(f).toString('ascii', 8, 12), 'AV01');
  fs.rmSync(f, { force: true });
});

/* ---- the WAV reader the gate compares with ------------------------------- */

function wavFile(samples, extraChunk) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(v, i * 2));
  const fmt = Buffer.alloc(24);
  fmt.write('fmt ', 0, 'ascii'); fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8); fmt.writeUInt16LE(2, 10); fmt.writeUInt32LE(48000, 12);
  fmt.writeUInt32LE(48000 * 4, 16); fmt.writeUInt16LE(4, 20); fmt.writeUInt16LE(16, 22);
  const parts = [fmt];
  if (extraChunk) {
    const c = Buffer.alloc(8 + extraChunk.length);
    c.write('LIST', 0, 'ascii'); c.writeUInt32LE(extraChunk.length, 4);
    Buffer.from(extraChunk).copy(c, 8);
    parts.push(c);
  }
  const head = Buffer.alloc(8);
  head.write('data', 0, 'ascii'); head.writeUInt32LE(data.length, 4);
  parts.push(head, data);
  const body = Buffer.concat(parts);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'ascii'); riff.writeUInt32LE(4 + body.length, 4); riff.write('WAVE', 8, 'ascii');
  const f = path.join(os.tmpdir(), 'tao-wav-' + process.pid + (extraChunk ? '-x' : '') + '.wav');
  fs.writeFileSync(f, Buffer.concat([riff, body]));
  return f;
}

test('wavSamples reads interleaved 16-bit PCM', () => {
  const f = wavFile([0, 1, -1, 32767, -32768, 12345]);
  assert.deepStrictEqual([...wavSamples(f)], [0, 1, -1, 32767, -32768, 12345]);
  fs.rmSync(f, { force: true });
});

test('wavSamples finds data past an intervening chunk, not at byte 44', () => {
  const f = wavFile([7, 8, 9], 'metadata that is not audio');
  assert.deepStrictEqual([...wavSamples(f)], [7, 8, 9]);
  fs.rmSync(f, { force: true });
});

/* ---- the CLI's own contract ---------------------------------------------- */

test('parseArgs: defaults are the reproducible ones', () => {
  const o = parseArgs(['node', 'render.js', '--seed', '7']);
  assert.strictEqual(o.seed, 7);
  assert.match(o.codec, /^vp0?9/, 'the default master must be a codec that can pass the gate');
  assert.strictEqual(o.quantizer, 24, 'constant quantizer, not a bitrate target');
  assert.strictEqual(o.seconds, 20);
  assert.strictEqual(o.from, 'best');
  assert.strictEqual(o.tail, 1);
  assert.ok(o.url.startsWith('https://'), 'the HUD must not advertise a loopback address');
});

test('parseArgs: --from takes best, start, or a time', () => {
  assert.strictEqual(parseArgs(['n', 'r', '--from', 'start']).from, 'start');
  assert.strictEqual(parseArgs(['n', 'r', '--from', 'best']).from, 'best');
  assert.strictEqual(parseArgs(['n', 'r', '--from', '42.5']).from, 42.5);
});

test('parseArgs refuses what it cannot do', () => {
  assert.throws(() => parseArgs(['n', 'r', '--nope']), /unknown argument/);
  assert.throws(() => parseArgs(['n', 'r', '--aspect', '16:9']), /9:16/);
});

Promise.all(pending).then(() => {
  console.log(failed ? `\n✗ ${passed} passed, ${failed} failed` : `\n✓ ${passed} passed, 0 failed`);
  process.exit(failed ? 1 : 0);
});
