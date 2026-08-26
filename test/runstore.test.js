/* ============================================================================
 * test/runstore.test.js — the run store, on its memory backend.
 * ----------------------------------------------------------------------------
 * IndexedDB is browser-only, so these run against the fallback backend
 * (RunStore._forceMemory) — which is the SAME code path a player in a private
 * window gets, so it is worth having covered rather than being the untested
 * half of an if.
 *
 * What matters here is not that a Map holds objects. It is:
 *   - a stored run still replays to its recorded end hash (the point of storing)
 *   - the same run stored twice is one row (content addressing, D9 dedupe)
 *   - samples[] never reaches storage (235 KB vs a 13 KB token)
 *   - eviction never takes the run you are proudest of
 * ========================================================================== */
'use strict';

const assert = require('node:assert');

const sim = require('../sim.js');
require('../world.js');
require('../amp.js');
require('../director.js');
require('../bot.js');
const replay = require('../replay.js');
const RunStore = require('../runstore.js');

const { Game, hashState } = sim;
const Bot = globalThis.Bot;

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); }
}

function recordBotRun(seed, steps) {
  const game = new Game({ headless: true });
  game.controller = new Bot({ skill: 1.0 });
  game.useSeed(seed);
  const rec = new replay.Recorder(game).start();
  game.state = 'title';
  const cap = steps * 2 + 256;
  for (let i = 0; i < cap && rec.steps < steps; i++) {
    game.step(1 / 60);
    if (game.state === 'gameover' || game.state === 'victory') break;
  }
  return { token: rec.token({ seed }), endHash: hashState(game) };
}

console.log('\nRun store suite');

(async () => {
RunStore._forceMemory(true);
await RunStore.clear();

// 1) The point of the whole module: what comes back out still replays.
await test('a stored run replays to its recorded end hash', async () => {
  const { token, endHash } = recordBotRun(7, 2400);
  const entry = await RunStore.put({ token, run: { mastery: 61, rank: 'Adept', outcome: 'gameover' }, seed: 7 });
  assert.ok(entry.id && entry.id.length === 64, 'id should be a sha-256 hex digest');
  const back = await RunStore.token(entry.id);
  const g = new Game({ headless: true });
  assert.strictEqual(replay.simulate(g, back, 64), endHash);
});

// 2) Content addressing — the same run is one row, here and later on the server.
await test('storing the same run twice keeps one row', async () => {
  await RunStore.clear();
  const { token } = recordBotRun(42, 1800);
  const a = await RunStore.put({ token, run: {}, seed: 42 });
  const b = await RunStore.put({ token, run: {}, seed: 42 });
  assert.strictEqual(a.id, b.id);
  assert.strictEqual((await RunStore.list()).length, 1);
});

// 3) samples[] is 235 KB and the token that regenerates it is 13 KB. It must
//    never reach storage, and an allow-list is what guarantees that as
//    telemetry.js grows new fields.
await test('summarize() drops samples and events, keeps the stats', () => {
  const s = RunStore.summarize({
    mastery: 71, rank: 'Sage', outcome: 'victory', durationSec: 131.5,
    cleanPct: 0.83, accuracy: 0.51, purifiedTiles: 612,
    samples: new Array(1300).fill({ t: 1, hp: 1, enemies: 4 }),
    events: new Array(400).fill({ type: 'kill' }),
    botStats: { peakEAPM: 188 },
  });
  assert.strictEqual(s.samples, undefined, 'samples must not be stored');
  assert.strictEqual(s.events, undefined, 'events must not be stored');
  assert.strictEqual(s.mastery, 71);
  assert.strictEqual(s.peakEAPM, 188);
  assert.ok(JSON.stringify(s).length < 1024, 'summary should be ~1 KB, got ' + JSON.stringify(s).length);
});

// 4) Sorting and filtering, the gallery's whole query surface.
await test('list() sorts and filters', async () => {
  await RunStore.clear();
  const { token } = recordBotRun(7, 900);
  for (const [i, m] of [[0, 30], [1, 90], [2, 60]]) {
    // distinct tokens: same run, different meta -> different bytes -> different id
    const t = Object.assign({}, token, { meta: { n: i } });
    await RunStore.put({ token: t, seed: 100 + i, dailyKey: i === 1 ? '2026-08-27' : '',
                         run: { mastery: m, outcome: i === 1 ? 'victory' : 'gameover', durationSec: m } });
  }
  const byMastery = await RunStore.list({ sort: 'mastery' });
  assert.deepStrictEqual(byMastery.map((r) => r.mastery), [90, 60, 30]);
  const daily = await RunStore.list({ dailyKey: '2026-08-27' });
  assert.strictEqual(daily.length, 1);
  assert.strictEqual((await RunStore.list({ seed: 102 })).length, 1);
  assert.strictEqual((await RunStore.list({ limit: 2, sort: 'mastery' })).length, 2);
});

// 5) Eviction must never take the best run or a pinned one.
await test('prune() never evicts the personal best or a pinned run', async () => {
  await RunStore.clear();
  const { token } = recordBotRun(7, 600);
  const ids = [];
  for (let i = 0; i < RunStore.POSTER_KEEP + 5; i++) {
    const t = Object.assign({}, token, { meta: { n: i } });
    const e = await RunStore.put({ token: t, seed: i, poster: 'data:image/jpeg;base64,AAAA',
                                   run: { mastery: i === 0 ? 99 : 10, outcome: 'gameover' } });
    ids.push(e.id);
    // Pin at store time, not after the loop: put() kicks off a best-effort
    // prune, so by the end of the loop the oldest posters are already gone.
    if (i === 1) await RunStore.pin(e.id, true);
  }
  await RunStore.prune();
  const best = await RunStore.get(ids[0]);
  const pinned = await RunStore.get(ids[1]);
  assert.ok(best && best.poster, 'the best run kept its poster');
  assert.ok(pinned && pinned.poster, 'a pinned run kept its poster');
  // 205 stored, POSTER_KEEP = 200 -> the 5 oldest are candidates; ids[0] is the
  // best run and ids[1] is pinned, so ids[2] is the first ordinary casualty.
  const evicted = await RunStore.get(ids[2]);
  assert.strictEqual(evicted.poster, null, 'an ordinary old run lost its poster');
  assert.ok(await RunStore.token(ids[2]), 'but it is still watchable');
});

// 6) stats() is what the gallery shows when a player asks where the space went.
await test('stats() reports count, bytes and backend', async () => {
  const s = await RunStore.stats();
  assert.strictEqual(s.backend, 'memory');
  assert.ok(s.count > 0 && s.bytes > 0);
  assert.strictEqual(s.best, 99);
});

console.log('\n' + (failed ? '✗ ' : '✓ ') + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
})();
