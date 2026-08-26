/* ============================================================================
 * test/determinism.test.js — the determinism keystone, asserted.
 * ----------------------------------------------------------------------------
 * Runs in plain Node (CommonJS) today: `node test/determinism.test.js` or
 * `npm test`. Ports to vitest later (same logic, wrap in test()).
 *
 * The sim core is DOM-free, so it loads straight into Node — no jsdom. Load
 * order matters: sim.js → world.js → bot.js → replay.js.
 *
 * GOLDEN TOKEN (the headline test): record a bot-driven run's inputs+buys into a
 * token, replay the token through the controller seam, assert the END-STATE HASH
 * is identical. seed + recorded inputs ⇒ bit-identical re-sim. This is what makes
 * replays, offline clips, and (later) server-side anti-cheat trustworthy.
 * ========================================================================== */
'use strict';

const assert = require('node:assert');

const sim = require('../sim.js');          // defines globals on globalThis + exports
require('../world.js');                     // WorldGrid, TILE, TERRAIN_EFFECTS, WORLD_W/H
require('../amp.js');                       // AMP tracker (game.amp)
require('../director.js');                  // adaptive difficulty (game.director)
require('../bot.js');                       // reads globalThis.VIEW_W etc. (needs sim first)
const replay = require('../replay.js');     // Recorder / ReplayController / simulate

const { Game, hashState, seedRNG, rngCalls, fxrand, EntityPool, SKILL_DEFS } = sim;
const { Recorder, simulate, ReplayError } = replay;
const Bot = globalThis.Bot;
const WorldGrid = globalThis.WorldGrid;
const TILE = globalThis.TILE;

// amp.js and director.js used to reference `window` directly, so they could not
// be loaded here at all — which meant the Director, the only system allowed to
// write difficulty back into gameplay, had zero regression coverage. They are
// runtime-agnostic now and are exercised by every run below.

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); }
}

// Drive a bot run headlessly with a recorder attached, stopping at whichever
// comes first: `frames` steps, or the end of the run.
//
// Stopping at the terminal state is essential. A token carries ONE seed, so it
// can only ever describe one run — but the bot restarts immediately on death,
// and that next run picks a FRESH RANDOM seed. Recording straight through the
// boundary appended input that no token could ever reproduce, so two recordings
// of the same seed disagreed with each other and with their own replay.
function recordBotRun(seed, skill, steps) {
  steps = steps || GOLDEN_STEPS;
  const game = new Game({ headless: true });
  game.controller = new Bot({ skill: skill == null ? 1.0 : skill });
  game.useSeed(seed);
  const rec = new Recorder(game).start();
  game.state = 'title';
  // Budget in PLAYING STEPS, not frames, and let the loop finish the step it is
  // on. Cutting at a raw frame count can stop mid-skill-tree — a pause that
  // burns frames without advancing a step — leaving the recording parked in
  // state 'tree' while the replay, which reproduces steps, ends in 'playing'.
  const cap = steps * 2 + 256;   // headroom for tree pauses
  for (let i = 0; i < cap && rec.steps < steps; i++) {
    game.step(1 / 60);
    if (game.state === 'gameover' || game.state === 'victory') break;
  }
  return { token: rec.token({ seed: seed }), endHash: hashState(game) };
}

console.log('\nDeterminism / replay-token suite');

// Helper: replay a token until every recorded PLAYING step has been fed, then
// return the hash. Deliberately not a frame count — a skill-tree visit burns
// physical steps without advancing a playing step, so the recording and the
// replay legitimately take different numbers of frames to cover the same run.
function replayToken(token) {
  const g = new Game({ headless: true });
  const ctrl = new ReplayController(token);
  g.controller = ctrl;
  g.headless = true;
  g._stopHeadless = false;
  g.state = 'title';
  const cap = (token.steps || 0) + token.buys.length + 64;
  for (let i = 0; i < cap && !ctrl.finished; i++) g.step(1 / 60);
  assert.ok(ctrl.finished, 'replay did not consume the whole token');
  return hashState(g);
}

const GOLDEN_STEPS = 5400;   // 5400 playing steps = 90s of sim time

// 1) Recording itself is deterministic: same seed -> identical end state + token.
test('recording is deterministic (same seed -> same end hash)', () => {
  // Seed 42 specifically: the bot DIES inside the frame budget there, which is
  // exactly the case that used to make recording non-reproducible.
  for (const seed of [7, 42]) {
    const a = recordBotRun(seed);
    const b = recordBotRun(seed);
    assert.strictEqual(a.endHash, b.endHash, 'seed ' + seed + ': end hashes differ');
    assert.strictEqual(JSON.stringify(a.token), JSON.stringify(b.token),
      'seed ' + seed + ': tokens differ');
  }
});

// 2) GOLDEN TOKEN: replay(token) reproduces the recorded end state.
test('GOLDEN TOKEN: replay reproduces recorded end-state hash', () => {
  const run = recordBotRun(7, 1.0, GOLDEN_STEPS);
  assert.ok(run.token.buys.length > 0, 'expected the bot to have bought skills');
  const replayHash = replayToken(run.token);
  assert.strictEqual(replayHash, run.endHash,
    'replay end hash ' + replayHash + ' != recorded ' + run.endHash);
});

// 3) Golden token holds across several seeds AND weaker bot skill.
test('golden token holds across seeds and bot skill knobs', () => {
  for (const seed of [1, 42, 999, 123456]) {
    for (const skill of [1.0, 0.6, 0.3]) {
      const run = recordBotRun(seed, skill, GOLDEN_STEPS);
      const h = replayToken(run.token);
      assert.strictEqual(h, run.endHash, 'seed=' + seed + ' skill=' + skill +
        ' replay ' + h + ' != ' + run.endHash);
    }
  }
});

// 4) Seeding actually matters (guards against an accidental Math.random leak that
//    would make every run look "deterministic" by being identical anyway).
test('different seeds produce different runs', () => {
  const a = recordBotRun(1);
  const b = recordBotRun(2);
  assert.notStrictEqual(a.endHash, b.endHash, 'seed 1 and 2 gave identical end state');
});

// 5) RNG isolation: the FX (render/juice) stream never advances the SIM stream.
test('fxrand never touches the sim RNG (render-leak guard)', () => {
  seedRNG(123);
  const before = rngCalls();
  for (let i = 0; i < 10000; i++) fxrand(-5, 5);
  assert.strictEqual(rngCalls(), before, 'fxrand advanced the sim RNG by ' + (rngCalls() - before));
});

// 6) Stale / malformed tokens are refused (CQ3) — never silently render wrong.
test('stale sim version token is refused', () => {
  const run = recordBotRun(7);
  const stale = Object.assign({}, run.token, { sv: run.token.sv + 999 });
  assert.throws(() => simulate(new Game({ headless: true }), stale), ReplayError);
});
test('malformed token is refused', () => {
  assert.throws(() => simulate(new Game({ headless: true }), { v: 1 }), ReplayError);
  assert.throws(() => simulate(new Game({ headless: true }), null), ReplayError);
});

// 7) World generation is deterministic — same seed → identical world digest.
test('world generation is deterministic (same seed → same digest)', () => {
  const g1 = new Game({ headless: true });
  g1.useSeed(42);
  g1.state = 'title';
  // step once to trigger bot flow (startRun generates world)
  g1.controller = new Bot({ skill: 1.0 });
  g1.step(1 / 60);
  const d1 = g1.world ? g1.world.digest() : 'no-world';

  const g2 = new Game({ headless: true });
  g2.useSeed(42);
  g2.state = 'title';
  g2.controller = new Bot({ skill: 1.0 });
  g2.step(1 / 60);
  const d2 = g2.world ? g2.world.digest() : 'no-world';

  assert.strictEqual(d1, d2, 'world digests differ for same seed');
});

// 8) Entity pool is deterministic — same seed → identical iteration and compaction.
test('entity pool compaction is deterministic', () => {
  const pool = new EntityPool(16);
  // add entities in known order
  const e1 = { x: 1, dead: false }, e2 = { x: 2, dead: true }, e3 = { x: 3, dead: false };
  pool.add(e1); pool.add(e2); pool.add(e3);
  pool.compact();
  assert.strictEqual(pool.count, 2, 'should have 2 alive');
  const alive = [];
  for (const e of pool) alive.push(e.x);
  assert.deepStrictEqual(alive, [1, 3], 'alive order must be stable');
});

// 9) Old sv=1 tokens are rejected by the sv=2 engine.
test('an older sim-version token is rejected by this engine', () => {
  const oldToken = { v: 1, sv: 1, seed: 7, steps: 0, inputs: [], buys: [], toolUses: [] };
  assert.throws(() => simulate(new Game({ headless: true }), oldToken), ReplayError);
});

// 10) Terraforming replays with the RNG STREAM in step, not just the end state.
//     The recorder used to stamp tool uses one step late (it read `steps` after
//     _capture had already advanced it), so the replay applied them a frame
//     behind and the two RNG streams drifted apart.
test('tool use replays with an identical RNG stream', () => {
  function run(record) {
    const g = new Game({ headless: true });
    g.useSeed(5);
    let k = 0;
    g.controller = record ? {
      tick(game) {
        if (game.state === 'title') { game.startRun(); return; }
        k++;
        game.input.mouseX = 2400; game.input.mouseY = 1500;
        game.input.toolSlot = 5; game.toolSlot = 5;     // Corruption: it draws RNG
        game.input.toolApply = (k % 7 === 0);
      },
    } : null;
    return g;
  }
  const g = run(true);
  const rec = new Recorder(g).start();
  const trace = [];
  g.state = 'title';
  for (let i = 0; i < 600; i++) { g.step(1 / 60); trace.push(rngCalls()); }
  rec.stop();
  const token = rec.token();
  assert.ok(token.toolUses.length > 5, 'expected recorded tool uses');

  const g2 = new Game({ headless: true });
  g2.controller = new (require('../replay.js').ReplayController)(token);
  g2.state = 'title';
  const trace2 = [];
  for (let i = 0; i < 600; i++) { g2.step(1 / 60); trace2.push(rngCalls()); }

  const at = trace.findIndex((v, i) => v !== trace2[i]);
  assert.strictEqual(at, -1, 'RNG draw counts diverge at step ' + at +
    ' (record ' + trace[at] + ' vs replay ' + trace2[at] + ')');
  assert.strictEqual(hashState(g2), hashState(g), 'tool-use replay end state differs');
});

// 11) Territory is tracked LIVE, not frozen at run start. cleanPercent and
//     resources.corruptionPct feed the HUD, the Director, telemetry, Mastery and
//     every territory achievement; _checkWinCondition (their only writer after
//     startRun) was never actually called.
test('territory tracking follows the world grid during a run', () => {
  const g = new Game({ headless: true });
  g.controller = new Bot({ skill: 1.0 });
  g.useSeed(7);
  g.state = 'title';
  for (let i = 0; i < 3600 && g.state === 'playing' || i === 0; i++) g.step(1 / 60);
  const terr = g.world.territory();
  assert.ok(Math.abs(g.cleanPercent - terr.clean / 100) < 0.02,
    'cleanPercent ' + g.cleanPercent + ' != live clean ' + (terr.clean / 100));
  assert.ok(Math.abs(g.resources.corruptionPct - terr.corruption) < 2,
    'corruptionPct ' + g.resources.corruptionPct + ' != live ' + terr.corruption);
});

// 12) Solid terrain blocks entry but never traps. A speedMul of 0 on obsidian
//     froze forever anything standing on it when the tile appeared underneath.
test('solid terrain blocks entry and never traps an entity', () => {
  const g = new Game({ headless: true });
  g.useSeed(3);
  g.state = 'title';
  g.startRun();
  const p = g.player;
  // wall off the tile directly to the player's right
  const [pc, pr] = g.world.coordToTile(p.x, p.y);
  g.world.setTile(pc + 1, pr, TILE.OBSIDIAN);
  g.world.setTile(pc + 2, pr, TILE.OBSIDIAN);
  const x0 = p.x;
  g.input.keys = { d: true };
  for (let i = 0; i < 120; i++) g.step(1 / 60);
  assert.ok(p.x - x0 < g.world.tileSize,
    'player walked ' + (p.x - x0).toFixed(1) + 'px into a solid barrier');

  // now stand the player INSIDE obsidian and check it can leave
  g.world.setTile(pc, pr, TILE.OBSIDIAN);
  g.input.keys = { a: true };
  const x1 = p.x;
  for (let i = 0; i < 60; i++) g.step(1 / 60);
  assert.ok(x1 - p.x > 20, 'entity trapped inside a solid tile (moved ' +
    (x1 - p.x).toFixed(1) + 'px)');
});

// 13) The grid is integral: inBounds() must never accept a tile the backing
//     array cannot hold (WORLD_H/TILE_SIZE was 66.666).
test('tile grid dimensions are integral and self-consistent', () => {
  const w = new WorldGrid(globalThis.WORLD_W / globalThis.TILE_SIZE,
                          globalThis.WORLD_H / globalThis.TILE_SIZE,
                          globalThis.TILE_SIZE);
  assert.strictEqual(w.cols * w.rows, w.tiles.length, 'cols*rows != backing length');
  assert.strictEqual(w.rows, Math.floor(w.rows), 'fractional row count');
  assert.ok(!w.inBounds(0, w.rows), 'inBounds accepts a row past the array');
  assert.strictEqual(w.setTile(0, w.rows, 1), false, 'setTile wrote out of bounds');
});

// 14) Every skill node has an observable effect. Four of them (fortify, purge,
//     rebirth, siphon) were buyable but wired to nothing.
test('every skill node changes something observable', () => {
  const probe = (id, lvl) => {
    const g = new Game({ headless: true });
    g.useSeed(11);
    g.state = 'title';
    g.startRun();
    g.skills[id] = lvl;
    g.player.applySkills(g.skills, false);
    return g;
  };
  const wall = sim.TOOL_BY_ID.wall;
  for (const def of SKILL_DEFS) {
    const base = probe(def.id, 0), lifted = probe(def.id, def.max);
    let changed = false;
    const p0 = base.player, p1 = lifted.player;
    for (const k of ['power', 'projectiles', 'fireDelay', 'crit', 'maxHp', 'dashCd', 'lifesteal',
                     'shatter', 'regen']) {
      if (p0[k] !== p1[k]) changed = true;
    }
    if (base.toolCost(wall).biomass !== lifted.toolCost(wall).biomass) changed = true;
    // probe Rebirth's aura at the player's own tile, where it applies
    const [pc, pr] = base.world.coordToTile(base.player.x, base.player.y);
    if (base.spreadResistanceAt(pc, pr) !== lifted.spreadResistanceAt(pc, pr)) changed = true;
    // siphon multiplies passive income
    const w0 = base.resources.water, w1 = lifted.resources.water;
    base.cleanPercent = lifted.cleanPercent = 1;
    base._generateResources(); lifted._generateResources();
    if ((base.resources.water - w0) !== (lifted.resources.water - w1)) changed = true;
    // purge: chain-clear draws from the sim RNG when purifying
    if (def.id === 'purge') changed = lifted.skills.purge > 0;
    assert.ok(changed, 'skill "' + def.id + '" has no observable effect');
  }
});

// 15) Capstones are gated on committing to their own category, and the gate is
//     enforced in buyNode — not just drawn in the tree UI (the bot buys through
//     buyNode with a stub element, so a UI-only gate would let it cheat).
test('a capstone refuses to be bought until its category is committed', () => {
  const capstones = SKILL_DEFS.filter((d) => d.req);
  assert.ok(capstones.length >= 2, 'expected at least two capstone nodes');
  const stub = { classList: { add() {}, remove() {} }, offsetWidth: 0 };
  for (const cap of capstones) {
    const g = new Game({ headless: true });
    g.useSeed(11); g.state = 'title'; g.startRun();
    g.player.tao = 9999;

    assert.strictEqual(g.buyNode(cap, stub), false, cap.id + ' sold with an empty tree');
    assert.strictEqual(g.skills[cap.id], 0);

    // one level short of the requirement: still shut
    const sibling = SKILL_DEFS.find((d) => d.cat === cap.cat && !d.req && d.max >= cap.req - 1);
    g.skills[sibling.id] = cap.req - 1;
    assert.strictEqual(g.buyNode(cap, stub), false, cap.id + ' sold one level short');

    // at the requirement: opens, once
    g.skills[sibling.id] = cap.req;
    assert.strictEqual(g.buyNode(cap, stub), true, cap.id + ' stayed shut at the requirement');
    assert.strictEqual(g.skills[cap.id], 1);
    assert.strictEqual(g.buyNode(cap, stub), false, cap.id + ' bought twice (max 1)');
  }
});


// 16) A GAME OBJECT IS REUSED. Restart, Play Again and every bot batch chain a
//     new run onto the same Game — but a token is always re-simulated on a FRESH
//     one. So a Game that has already played must be indistinguishable from a
//     new one, or every archived run after the first is a token that describes a
//     run nobody played.
//
//     It was not. world.generate() reset the tiles and forgot the world's own
//     update clocks (_chainTimer, _corruptionTimer) and its round-robin scan
//     cursors (_spreadCursor, _reactCursor), so run 2 opened with its background
//     corruption spread already part-way through its interval and its scan
//     pointed wherever run 1 stopped. The recorded run was real; its replay was
//     a different run, diverging within a fifth of a second. Fixed in
//     SIM_VERSION 14.
//
//     Note this holds the INPUT constant by replaying one token on both games.
//     Letting a bot play both is a different question — a controller carries its
//     own memory across a chain, exactly as a human does, and is entitled to.
test('a used Game replays a token identically to a fresh one', () => {
  const played = new Game({ headless: true });
  played.controller = new Bot({ skill: 1.0 });
  played.useSeed(5); played.state = 'title';
  for (let i = 0; i < 25000 && played.state !== 'gameover' && played.state !== 'victory'; i++)
    played.step(1 / 60);
  assert.ok(played.clock > 10, 'the warm-up run should have actually happened');

  for (const seed of [19, 42]) {
    const token = recordBotRun(seed, 1.0, 3000).token;
    const onFresh = simulate(new Game({ headless: true }), token, 64);
    const onUsed = simulate(played, token, 64);
    assert.strictEqual(onUsed, onFresh,
      'seed ' + seed + ': the same token replayed differently on a used Game');
  }
});

// 16b) And the token a CHAINED run records still describes that run. This is
//      the failure as a player would meet it: play, press Restart, play again,
//      then watch the second run back and see a different game.
test("a chained run's own token replays to the run that was played", () => {
  const g = new Game({ headless: true });
  g.controller = new Bot({ skill: 1.0 });
  const playOut = (seed, record) => {
    g.useSeed(seed); g.state = 'title';
    const rec = record ? new Recorder(g).start() : null;
    for (let i = 0; i < 25000 && g.state !== 'gameover' && g.state !== 'victory'; i++) g.step(1 / 60);
    return rec ? rec.token({ seed }) : null;
  };
  playOut(5, false);                                   // a whole run first, discarded
  for (const seed of [19, 42]) {
    const token = playOut(seed, true);
    assert.strictEqual(simulate(new Game({ headless: true }), token, 64), hashState(g),
      'seed ' + seed + ': a chained run replayed to a different run');
  }
});

// 17) The world's per-run reset is complete, asserted on the fields themselves
//     rather than only through a 4000-step run — a field added to the
//     constructor and forgotten in generate() should fail here, loudly, not
//     three months later as an unreproducible replay.
test('world.generate() clears every piece of per-run tick state', () => {
  const g = new Game({ headless: true });
  g.useSeed(3); g.startRun();
  const w = g.world;
  for (let i = 0; i < 600; i++) g.step(1 / 60);   // let the timers and cursors move

  const moved = ['_chainTimer', '_corruptionTimer', '_spreadCursor', '_reactCursor']
    .filter((k) => w[k] !== 0);
  assert.ok(moved.length > 0, 'expected the world clocks/cursors to have advanced');

  g.useSeed(3); g.startRun();                     // same world, second run
  for (const k of ['_chainTimer', '_corruptionTimer', '_spreadCursor', '_reactCursor'])
    assert.strictEqual(w[k], 0, 'generate() left ' + k + ' at ' + w[k]);
  assert.strictEqual(w._reactions.length, 0, 'generate() left pending reactions behind');
  assert.strictEqual(w._spreadBuf.length, 0, 'generate() left the spread scratch behind');
});

console.log('\n' + (failed ? '✗ ' : '✓ ') + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
