/* ============================================================================
 * test/watch.test.js — scrubbing a stored run (platform plan Phase 1, Watch).
 * ----------------------------------------------------------------------------
 * The gallery's one non-negotiable promise is that watching a run shows you the
 * run. A scrub bar is where that promise is easiest to break: seek forward and
 * you might skip a step, seek backward and you might resume from a game that
 * only *looks* like step 0. Either way the viewer sees a run that never
 * happened, and nothing in the UI would tell anyone.
 *
 * So the headline assertion is the Phase 1 gate itself: however you scrub, the
 * end hash is the end hash.
 *
 *   node test/watch.test.js   (or npm test)
 * ========================================================================== */
'use strict';

const assert = require('node:assert');

const sim = require('../sim.js');
require('../world.js');
require('../amp.js');
require('../director.js');
require('../bot.js');
const replay = require('../replay.js');

const { Game, hashState } = sim;
const { Recorder, Watcher, simulate } = replay;
const Bot = globalThis.Bot;

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); }
}

function recordBotRun(seed, steps) {
  const game = new Game({ headless: true });
  game.controller = new Bot({ skill: 1.0 });
  game.useSeed(seed);
  const rec = new Recorder(game).start();
  game.state = 'title';
  const cap = steps * 2 + 256;
  for (let i = 0; i < cap && rec.steps < steps; i++) {
    game.step(1 / 60);
    if (game.state === 'gameover' || game.state === 'victory') break;
  }
  return { token: rec.token({ seed }), endHash: hashState(game) };
}

const watcher = (token) => new Watcher(token, { Game });

console.log('\nWatch / scrub suite');

// 1) THE gate. A run watched straight through ends where it was recorded.
test('a watched run reaches the recorded end hash', () => {
  for (const seed of [7, 42]) {
    const run = recordBotRun(seed, 3600);
    assert.strictEqual(watcher(run.token).finish(), run.endHash, 'seed ' + seed);
  }
});

// 2) Seeking forward is not skipping. Landing on step N by budgeted crossing
//    must leave the same state as taking N steps in one go — if seek() ever
//    dropped a step to save time, this is what would catch it.
test('a budgeted forward seek lands on the same state as a straight run', () => {
  const { token } = recordBotRun(7, 2400);
  const target = 1500;

  const chunked = watcher(token);
  let guard = 0;
  while (!chunked.seek(target, 137) && guard++ < 1000) { /* small odd budget on purpose */ }
  assert.strictEqual(chunked.step, target, 'chunked seek did not arrive');

  const straight = watcher(token);
  while (straight.step < target) straight.advance(1);

  assert.strictEqual(hashState(chunked.game), hashState(straight.game));
});

// 3) Rewind is a rebuild, and the rebuild is real. Scrub to the end, drag back
//    to the middle, then play out: still the recorded ending.
test('scrubbing backwards rebuilds and still ends at the recorded hash', () => {
  const run = recordBotRun(7, 3000);
  const w = watcher(run.token);
  const seekTo = (n) => { let g = 0; while (!w.seek(n, 500) && g++ < 5000); };

  seekTo(w.steps);                       // to the end
  const before = w.rebuilds;
  seekTo(1200);                          // drag back
  assert.strictEqual(w.step, 1200, 'did not land on the scrub target');
  assert.ok(w.rebuilds > before, 'a backward seek must rebuild, not reverse');
  assert.strictEqual(w.finish(), run.endHash, 'play-out after rewind diverged');
});

// 4) Any order of scrubbing converges on the same ending — the property a user
//    actually exercises when they drag the bar around.
test('a shuffled scrub ends where an untouched watch ends', () => {
  const run = recordBotRun(42, 2400);
  const w = watcher(run.token);
  const seekTo = (n) => { let g = 0; while (!w.seek(n, 400) && g++ < 5000); };
  for (const n of [900, 200, 1800, 60, 2100, 1000]) seekTo(n);
  assert.strictEqual(w.finish(), run.endHash);
});

// 5) A Watcher is a second, independent player of the same token: it must not
//    disturb the plain simulate() path the golden test and the server verifier
//    both rely on.
test('watching does not perturb a plain simulate() of the same token', () => {
  const run = recordBotRun(7, 1800);
  const w = watcher(run.token);
  let g = 0; while (!w.seek(900, 300) && g++ < 5000);
  assert.strictEqual(simulate(new Game({ headless: true }), run.token, 64), run.endHash);
});

// 6) Progress is what the scrub bar draws, so it may never lie about the ends.
test('progress spans 0 to 1 and clamps at both ends', () => {
  const { token } = recordBotRun(7, 1200);
  const w = watcher(token);
  assert.strictEqual(w.progress, 0);
  let g = 0; while (!w.seek(-50, 400) && g++ < 100);
  assert.strictEqual(w.step, 0, 'a negative seek must clamp to the start');
  g = 0; while (!w.seek(w.steps * 4, 800) && g++ < 5000);
  assert.strictEqual(w.progress, 1, 'seeking past the end must clamp to 1');
});

// 7) onGame fires on every build, including rewinds — the browser binds vfx and
//    sfx there, and a rewind that forgot to call it plays silent and unlit.
test('onGame fires for the first build and for every rebuild', () => {
  const { token } = recordBotRun(7, 900);
  const seen = [];
  const w = new Watcher(token, { Game, onGame: (g) => seen.push(g) });
  assert.strictEqual(seen.length, 1, 'construction should build one game');
  let g = 0; while (!w.seek(600, 400) && g++ < 5000);
  while (!w.seek(100, 400) && g++ < 5000);
  assert.strictEqual(seen.length, 2, 'the rewind should have built a second');
  assert.strictEqual(seen[1], w.game, 'onGame must hand over the live game');
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
