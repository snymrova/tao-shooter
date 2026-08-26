/* test/pick-window.test.js — share.js pickWindow: best 20 s from telemetry.
 * Plain node: `node test/pick-window.test.js`. */
'use strict';
const assert = require('node:assert');
const { pickWindow } = require('../share.js');

// synthetic 120 s run at 10 Hz; `hot(t)` returns per-sample intensity
function run(hot, events) {
  const samples = [];
  for (let i = 0; i < 1200; i++) {
    const t = i / 10, h = hot(t);
    samples.push({ t: +t.toFixed(2), combo: Math.round(h * 5), eapm: Math.round(h * 120), enemies: Math.round(h * 20), intensity: +h.toFixed(2) });
  }
  return { samples, events: events || [] };
}
const TOTAL = 120 * 60;
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('  ✓ ' + name); }

test('peak in the middle → window covers the peak, ends on it', () => {
  const r = run((t) => (t > 50 && t < 62) ? 1 : 0.05);
  const w = pickWindow(r, TOTAL, 20);
  assert(!w.fallback);
  assert(w.start / 60 >= 42 && w.start / 60 <= 51, 'start ' + w.start / 60);   // any start in [42, 50] covers the peak; later wins
  assert.equal(w.end - w.start, 1200);
  assert(w.end < TOTAL - 5 * 60, 'does not keep the ending');
});

test('peak at the end → keeps the death/victory', () => {
  const r = run((t) => t > 105 ? 1 : 0.05);
  const w = pickWindow(r, TOTAL, 20);
  assert.equal(w.end, TOTAL);
  assert.equal(w.start, TOTAL - 1200);
});

test('flat run → later window wins the tie', () => {
  const w = pickWindow(run(() => 0.5), TOTAL, 20);
  assert.equal(w.end, TOTAL);
});

test('event bonus beats a mild sample bump', () => {
  const r = run((t) => (t > 20 && t < 30) ? 0.15 : 0.05, [{ t: 70, type: 'bossKilled' }, { t: 72, type: 'anchorDestroyed', tier: 3 }]);
  const w = pickWindow(r, TOTAL, 20);
  assert(w.start / 60 <= 70 && w.end / 60 >= 72, 'window ' + w.start / 60 + '-' + w.end / 60);
});

test('no telemetry → tail fallback', () => {
  for (const r of [null, {}, { samples: [] }, { samples: [{ t: 0 }] }]) {
    const w = pickWindow(r, TOTAL, 20);
    assert(w.fallback); assert.equal(w.start, TOTAL - 1200); assert.equal(w.end, TOTAL);
  }
});

test('run shorter than the window → whole run', () => {
  const w = pickWindow(run(() => 1), 600, 20);
  assert.equal(w.start, 0); assert.equal(w.end, 600);
});

console.log(`\n✓ ${passed} passed`);
