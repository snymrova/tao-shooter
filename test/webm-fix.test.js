/* test/webm-fix.test.js — share/webm-fix.js patches Segment→Info→Duration.
 * Plain node: `node test/webm-fix.test.js`. Builds a synthetic MediaRecorder-
 * style header (EBML, Segment of unknown size, Info without Duration, one
 * Cluster) and asserts the patched header parses back with the duration. */
'use strict';
const assert = require('node:assert');
const W = require('../share/webm-fix.js');

const hex = (s) => Uint8Array.from(s.replace(/\s+/g, '').match(/../g), (h) => parseInt(h, 16));
// EBML header (empty body), Segment (unknown size), Info { TimecodeScale 1e6, MuxingApp "x" }, Cluster { Timecode 0 }
const src = hex(`
  1A45DFA3 80
  18538067 01FFFFFFFFFFFFFF
  1549A966 8B  2AD7B1 83 0F4240  4D80 81 78
  1F43B675 83  E7 81 00
`);

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('  ✓ ' + name); }

test('inserts Duration (ms at default TimecodeScale)', () => {
  const r = W.patchDuration(src, 20500);
  assert(r, 'patched');
  const out = new Uint8Array(r.header.length + src.length - r.tail);
  out.set(r.header); out.set(src.subarray(r.tail), r.header.length);
  // walk: EBML, Segment, Info, and read Duration back
  const ebml = W.readElement(out, 0); assert.equal(ebml.id, 0x1A45DFA3);
  const seg = W.readElement(out, ebml.dataEnd); assert.equal(seg.id, 0x18538067); assert(seg.unknown);
  const info = W.readElement(out, seg.dataStart); assert.equal(info.id, 0x1549A966);
  let dur = null, n = 0;
  for (let p = info.dataStart; p < info.dataEnd; n++) {
    const c = W.readElement(out, p);
    if (c.id === 0x4489) dur = new DataView(out.buffer, out.byteOffset + c.dataStart, 8).getFloat64(0, false);
    p = c.dataEnd;
  }
  assert.equal(n, 3, 'TimecodeScale, MuxingApp, Duration');
  assert.equal(dur, 20500);
  // the cluster that followed Info is intact
  const cl = W.readElement(out, info.dataEnd); assert.equal(cl.id, 0x1F43B675);
  assert.equal(out.length, src.length + 11);
});

test('replaces an existing Duration instead of adding a second', () => {
  const r1 = W.patchDuration(src, 1000);
  const once = new Uint8Array(r1.header.length + src.length - r1.tail);
  once.set(r1.header); once.set(src.subarray(r1.tail), r1.header.length);
  const r2 = W.patchDuration(once, 5000);
  assert.equal(r2.header.length + once.length - r2.tail, once.length);
});

test('honours a non-default TimecodeScale', () => {
  const s2 = hex(`1A45DFA3 80 18538067 01FFFFFFFFFFFFFF 1549A966 86 2AD7B1 82 01F4 1F43B675 80`); // 500 ns
  const r = W.patchDuration(s2, 10);
  const dv = new DataView(r.header.buffer, r.header.byteOffset + r.header.length - 8, 8);
  assert.equal(dv.getFloat64(0, false), 10 * 1e6 / 500);
});

test('returns null on garbage / bad duration', () => {
  assert.equal(W.patchDuration(hex('00 11 22 33'), 1000), null);
  assert.equal(W.patchDuration(src, 0), null);
  assert.equal(W.patchDuration(src, Infinity), null);
});

console.log(`\n✓ ${passed} passed`);
