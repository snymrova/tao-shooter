/* ============================================================================
 * test/engine-loader.test.js — two sim builds, one process, neither one lying.
 * ----------------------------------------------------------------------------
 * `engine/v<N>/` has existed since platform plan Phase 0 and until now nothing
 * loaded it, so the guarantee it makes — an old run still replays exactly — had
 * never been exercised at runtime. It could not be: every sim module exports by
 * assigning to the global object, so a second engine in the same realm silently
 * replaces the first. That is why `freeze-engine.js --check` shells out to a
 * child process per version.
 *
 * engine-loader.js evaluates each module inside a function whose parameters
 * shadow `window`/`self`/`globalThis`, so the module's `root` is a plain object
 * the loader owns. This file is the proof that the trick holds:
 *
 *   - two versions load side by side and stay distinct
 *   - neither touches the real globals
 *   - each one replays ITS OWN frozen fixtures to the recorded end hash
 *   - a bundle whose bytes have been edited is refused, not run
 *   - a build frozen before Watcher existed still scrubs, via the back-port
 *
 * The last two are the ones that matter. A frozen engine that is not the engine
 * that was frozen, or a scrubber that quietly runs on the wrong build, produces
 * a replay that is confidently wrong — the exact failure D3 exists to prevent.
 *
 *   node test/engine-loader.test.js   (or npm test)
 * ========================================================================== */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Engines = require('../engine-loader.js');

let passed = 0, failed = 0;
const queue = [];
function test(name, fn) { queue.push([name, fn]); }

async function run() {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log('  ✓ ' + name); }
    catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); }
  }
  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

const ROOT = path.join(__dirname, '..');
const manifestFor = (dir) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'engine', dir, 'manifest.json'), 'utf8'));

let INDEX = null;

// 1) The index is what the gallery reads to decide whether an old card is a
//    dead end or a playable run.
test('index lists every frozen bundle on disk', async () => {
  INDEX = await Engines.index();
  assert.ok(Array.isArray(INDEX.versions) && INDEX.versions.length >= 2,
    'expected at least two frozen versions, got ' + JSON.stringify(INDEX.versions));
  const dirs = fs.readdirSync(path.join(ROOT, 'engine')).filter((d) => /^v\d+$/.test(d));
  assert.strictEqual(INDEX.versions.length, dirs.length,
    'index.json and engine/ disagree about how many builds exist');
  for (const v of INDEX.versions) assert.ok(Engines.available(v.simVersion));
});

// 2) The whole point: two engines, one realm, no collision. Before the loader
//    this was impossible, which is why the freeze tool forks a child process.
test('two builds load side by side and stay distinct', async () => {
  const a = await Engines.load(13);
  const b = await Engines.load(14);
  assert.strictEqual(a.SIM_VERSION, 13);
  assert.strictEqual(b.SIM_VERSION, 14);
  assert.notStrictEqual(a.Game, b.Game, 'the two builds share a Game — they collided');
  assert.notStrictEqual(a.WorldGrid, b.WorldGrid);
  assert.notStrictEqual(a, b);
  assert.strictEqual(await Engines.load(13), a, 'a loaded bundle must be memoized');
});

// 3) A loaded engine that leaked into the globals would replace the LIVE game in
//    the browser: the player would finish their run on a build from last week.
test('loading a bundle does not touch the real globals', async () => {
  await Engines.load(13);
  for (const k of ['Game', 'WorldGrid', 'SIM_VERSION', 'hashState', 'Watcher', 'Bot', 'AMP', 'Director'])
    assert.strictEqual(globalThis[k], undefined,
      'engine-loader leaked ' + k + ' into the global object');
});

// 4) THE GUARANTEE. Each bundle re-simulates the runs it was frozen with, to the
//    hash it recorded then. This is what a gallery card's Watch button rests on.
test('each bundle replays its own frozen fixtures exactly', async () => {
  for (const v of INDEX.versions) {
    const ns = await Engines.load(v.simVersion);
    const man = manifestFor(v.dir);
    assert.ok(man.fixtures.runs.length, v.dir + ' has no fixtures');
    for (const f of man.fixtures.runs) {
      const token = ns.decode(new Uint8Array(Buffer.from(f.token, 'base64')));
      assert.strictEqual(token.sv, v.simVersion, v.dir + ': fixture token is not this build');
      const got = ns.simulate(new ns.Game({ headless: true }), token, 64);
      assert.strictEqual(got, f.endHash,
        v.dir + ' seed ' + f.seed + ': replayed to ' + got + ', frozen as ' + f.endHash);
    }
  }
});

// 5) The Watcher is what the gallery actually drives, and v13 predates it. The
//    back-port has to reach the same end state as the bundle's own `simulate`,
//    or "Watch" and "verify" would answer differently about the same run.
test('the back-ported Watcher agrees with the bundle it was built for', async () => {
  const ns = await Engines.load(13);
  assert.ok(ns.__engine.frozen);
  const man = manifestFor('v13');
  for (const f of man.fixtures.runs) {
    const token = ns.decode(new Uint8Array(Buffer.from(f.token, 'base64')));
    const w = new ns.Watcher(token);
    assert.ok(w.backported, 'v13 should be using the loader back-port');
    assert.strictEqual(w.finish(), f.endHash,
      'v13 seed ' + f.seed + ': the back-ported Watcher ended somewhere else');
  }
});

// 6) A scrub must still land on the same ending, on an old build too — the
//    Phase 1 gate, re-asserted where it is now easiest to break.
test('scrubbing an old build still ends where the run ended', async () => {
  const ns = await Engines.load(13);
  const f = manifestFor('v13').fixtures.runs[0];
  const token = ns.decode(new Uint8Array(Buffer.from(f.token, 'base64')));
  const w = new ns.Watcher(token);
  let guard = 0;
  while (!w.seek(Math.floor(w.steps * 0.8), 500) && guard++ < 20000);
  while (!w.seek(Math.floor(w.steps * 0.2), 500) && guard++ < 20000);   // rewind
  assert.ok(w.rebuilds > 1, 'seeking backwards must rebuild from step 0');
  assert.strictEqual(w.finish(), f.endHash, 'scrubbed replay ended elsewhere');
});

// 7) An edited bundle is not the bundle that was frozen. Replaying against it
//    would be a confident wrong answer, so it is refused before it is evaluated.
test('a modified frozen module is refused, not run', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-tamper-'));
  fs.mkdirSync(path.join(tmp, 'engine', 'v14'), { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'engine', 'v14')))
    fs.copyFileSync(path.join(ROOT, 'engine', 'v14', f), path.join(tmp, 'engine', 'v14', f));
  fs.copyFileSync(path.join(ROOT, 'engine', 'index.json'), path.join(tmp, 'engine', 'index.json'));
  // One character of balance: enough to change a run, invisible to a reader.
  const victim = path.join(tmp, 'engine', 'v14', 'director.js');
  fs.writeFileSync(victim, fs.readFileSync(victim, 'utf8')
    .replace('d.hpScale = clamp(1 + f * 0.12', 'd.hpScale = clamp(1 + f * 0.13'));

  // A second loader instance, pointed at the tampered copy. Loading it in this
  // process is safe precisely because of what the rest of this file asserts.
  const src = fs.readFileSync(path.join(ROOT, 'engine-loader.js'), 'utf8');
  const sandbox = { __dirname: tmp, require };
  new Function('module', 'exports', '__dirname', 'require', 'window', 'self', 'globalThis',
    src)(sandbox, sandbox, tmp, require, undefined, undefined, sandbox);
  const tampered = sandbox.Engines;

  await assert.rejects(() => tampered.load(14), (e) => /frozen digest/.test(e.message),
    'a bundle edited since it was frozen must be refused');
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 8) A build with no bundle on disk is a refusal with a reason, not a crash —
//    it is what the gallery prints on the card.
test('an unknown build fails with a message a card can show', async () => {
  assert.strictEqual(Engines.available(99), false);
  await assert.rejects(() => Engines.load(99), (e) => /no frozen bundle for sim build 99/.test(e.message));
});

// 9) A frozen engine must be able to RECORD, not only replay — the studio will
//    generate runs on old builds, and the browser records through this same
//    Recorder. This is the test that caught the sandbox's real hole: replay.js
//    reads `TOOL_BY_ID` (and `TOOLS`, `SKILL_DEFS`; bot.js reads `mulberry32`
//    and `TERRAIN_EFFECTS`) as FREE variables, which only ever resolved because
//    every module dumps its exports on the global object. Shadowing `window`
//    was not enough; the sandbox has to supply a scope. Without it this throws
//    `TOOL_BY_ID is not defined` the first time the bot uses a tool — never at
//    load, always mid-run.
test('a frozen engine can record a run, tools and all', async () => {
  const ns = await Engines.load(13);
  const g = new ns.Game({ headless: true });
  g.controller = new ns.Bot({ skill: 1.0 });
  g.useSeed(7);
  const rec = new ns.Recorder(g).start();
  g.state = 'title';
  for (let i = 0; i < 2000 && rec.steps < 900; i++) {
    g.step(1 / 60);
    if (g.state === 'gameover' || g.state === 'victory') break;
  }
  const token = rec.token({ seed: 7 });
  assert.ok(token.toolUses.length > 0, 'the bot never terraformed — this run proves nothing');
  assert.strictEqual(token.sv, 13, 'the recorder stamped the wrong build');
  assert.strictEqual(ns.simulate(new ns.Game({ headless: true }), token, 64), ns.hashState(g),
    'a run recorded on the frozen engine does not replay on it');
});

run();
