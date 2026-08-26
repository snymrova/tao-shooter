#!/usr/bin/env node
/* ============================================================================
 * tools/freeze-engine.js — freeze the sim-side modules for one SIM_VERSION.
 * ----------------------------------------------------------------------------
 * WHY (platform plan D3): replay.js refuses a token whose `sv` differs from the
 * running engine, and it is right to — re-simulating a run on a different build
 * produces a confidently wrong answer. But SIM_VERSION went 7 → 13 in a week, so
 * a gallery of stored runs would blank out on every balance patch, and every
 * leaderboard would be silently re-based.
 *
 * So each version gets an immutable copy of the modules that can change a run's
 * outcome. The gallery, the verifier and the renderer load the bundle matching
 * the token's `sv`. Old runs keep verifying and keep replaying, forever.
 *
 * ONLY THE SIM IS FROZEN. vfx / sprites / camera / HUD are deliberately absent:
 * an old run re-rendered with newer visuals is a feature, not a regression.
 *
 *   node tools/freeze-engine.js              freeze the current SIM_VERSION
 *   node tools/freeze-engine.js --check      verify frozen bundles, change nothing
 *   node tools/freeze-engine.js --force      re-freeze (only for an unshipped bump)
 *
 * A frozen version is never silently overwritten: that is the entire guarantee.
 * ========================================================================== */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const ENGINE_DIR = path.join(ROOT, 'engine');

// The modules that can change what a run does. bot.js cannot affect a REPLAY
// (its decisions are already baked into the token as input) but the studio needs
// it to generate runs on an old engine, so it is frozen too.
const MODULES = ['sim.js', 'world.js', 'amp.js', 'director.js', 'replay.js', 'bot.js'];

// Golden fixture: a handful of seeds recorded on this engine. Re-checked on
// every --check, so a frozen bundle proves it still reproduces its own runs.
const FIXTURE_SEEDS = [7, 42, 999];
const FIXTURE_STEPS = 1800;      // 30 s — enough to draw thousands of RNG values

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

function gitCommit() {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim(); }
  catch (e) { return null; }
}

// Record fixtures by driving the bot inside a CHILD process, so the engine under
// test owns globalThis alone. Two engine versions in one process would collide
// on the globals every module here installs.
function fixturesFor(dir) {
  const script = `
    'use strict';
    const path = require('node:path');
    const dir = ${JSON.stringify(dir)};
    const sim = require(path.join(dir, 'sim.js'));
    require(path.join(dir, 'world.js'));
    require(path.join(dir, 'amp.js'));
    require(path.join(dir, 'director.js'));
    require(path.join(dir, 'bot.js'));
    const replay = require(path.join(dir, 'replay.js'));
    const { Game, hashState } = sim;
    const out = { simVersion: sim.SIM_VERSION, runs: [] };
    for (const seed of ${JSON.stringify(FIXTURE_SEEDS)}) {
      const g = new Game({ headless: true });
      g.controller = new globalThis.Bot({ skill: 1.0 });
      g.useSeed(seed);
      const rec = new replay.Recorder(g).start();
      g.state = 'title';
      const cap = ${FIXTURE_STEPS} * 2 + 256;
      for (let i = 0; i < cap && rec.steps < ${FIXTURE_STEPS}; i++) {
        g.step(1 / 60);
        if (g.state === 'gameover' || g.state === 'victory') break;
      }
      const token = rec.token({ seed });
      const endHash = hashState(g);
      // Replay it back immediately: a fixture that cannot reproduce itself on
      // the engine that produced it is not worth freezing.
      const g2 = new Game({ headless: true });
      const replayHash = replay.simulate(g2, token, 64);
      out.runs.push({ seed, steps: token.steps, endHash, replayHash,
                      token: Buffer.from(replay.encode(token)).toString('base64') });
    }
    process.stdout.write(JSON.stringify(out));
  `;
  const raw = execFileSync(process.execPath, ['-e', script], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(raw.toString());
}

// Replay a stored fixture token against a frozen bundle — the actual guarantee
// D3 makes: a run recorded long ago still re-simulates to the same state.
function verifyFixtures(dir, manifest) {
  const script = `
    'use strict';
    const path = require('node:path');
    const dir = ${JSON.stringify(dir)};
    const sim = require(path.join(dir, 'sim.js'));
    require(path.join(dir, 'world.js'));
    require(path.join(dir, 'amp.js'));
    require(path.join(dir, 'director.js'));
    require(path.join(dir, 'bot.js'));
    const replay = require(path.join(dir, 'replay.js'));
    const fixtures = ${JSON.stringify(manifest.fixtures.runs)};
    const out = [];
    for (const f of fixtures) {
      const token = replay.decode(new Uint8Array(Buffer.from(f.token, 'base64')));
      const g = new sim.Game({ headless: true });
      out.push({ seed: f.seed, expected: f.endHash, got: replay.simulate(g, token, 64) });
    }
    process.stdout.write(JSON.stringify(out));
  `;
  const raw = execFileSync(process.execPath, ['-e', script], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(raw.toString());
}

function currentSimVersion() {
  const src = fs.readFileSync(path.join(ROOT, 'sim.js'), 'utf8');
  const m = src.match(/const SIM_VERSION\s*=\s*(\d+)/);
  if (!m) throw new Error('could not read SIM_VERSION from sim.js');
  return parseInt(m[1], 10);
}

function writeIndex() {
  const versions = fs.readdirSync(ENGINE_DIR)
    .filter((d) => /^v\d+$/.test(d) && fs.existsSync(path.join(ENGINE_DIR, d, 'manifest.json')))
    .map((d) => {
      const man = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, d, 'manifest.json'), 'utf8'));
      return { simVersion: man.simVersion, dir: d, frozenAt: man.frozenAt, commit: man.commit };
    })
    .sort((a, b) => a.simVersion - b.simVersion);
  const idx = { versions, current: Math.max(...versions.map((v) => v.simVersion)) };
  fs.writeFileSync(path.join(ENGINE_DIR, 'index.json'), JSON.stringify(idx, null, 2) + '\n');
  return idx;
}

// ---------------------------------------------------------------------------

function freeze(force) {
  const sv = currentSimVersion();
  const dir = path.join(ENGINE_DIR, 'v' + sv);
  if (fs.existsSync(dir) && !force) {
    const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    const drifted = MODULES.filter((m) =>
      sha256(fs.readFileSync(path.join(ROOT, m))) !== man.files[m]);
    if (!drifted.length) { console.log('v' + sv + ' already frozen and identical — nothing to do.'); return 0; }
    console.error('✗ v' + sv + ' is already frozen, but these differ from the working tree:\n    ' +
      drifted.join('\n    ') +
      '\n\n  A frozen version is immutable — that is the whole point of D3.\n' +
      '  Bump SIM_VERSION in sim.js and freeze the new one, or pass --force if\n' +
      '  this version was never shipped and no stored run references it.');
    return 1;
  }

  fs.mkdirSync(dir, { recursive: true });
  const files = {};
  for (const m of MODULES) {
    const buf = fs.readFileSync(path.join(ROOT, m));
    fs.writeFileSync(path.join(dir, m), buf);
    files[m] = sha256(buf);
  }

  console.log('recording fixtures on v' + sv + '…');
  const fixtures = fixturesFor(dir);
  if (fixtures.simVersion !== sv) throw new Error('frozen bundle reports SIM_VERSION ' + fixtures.simVersion);
  for (const r of fixtures.runs) {
    if (r.endHash !== r.replayHash)
      throw new Error('seed ' + r.seed + ': fixture does not replay to its own end state — refusing to freeze');
  }

  const manifest = {
    simVersion: sv,
    codecVersion: 2,
    frozenAt: new Date().toISOString(),
    commit: gitCommit(),
    modules: MODULES,
    files,
    fixtures,
    note: 'Immutable. Tokens with sv=' + sv + ' must be replayed against this bundle. See docs/platform-plan.md D3.',
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const idx = writeIndex();
  console.log('✓ froze engine v' + sv + ' → engine/v' + sv + '/ (' + MODULES.length + ' modules, ' +
    fixtures.runs.length + ' fixtures)');
  console.log('  versions now available: ' + idx.versions.map((v) => 'v' + v.simVersion).join(', '));
  return 0;
}

function check() {
  if (!fs.existsSync(ENGINE_DIR)) { console.error('✗ no engine/ directory — run without --check to freeze.'); return 1; }
  const versions = fs.readdirSync(ENGINE_DIR).filter((d) => /^v\d+$/.test(d)).sort();
  if (!versions.length) { console.error('✗ engine/ has no frozen versions.'); return 1; }
  let bad = 0;
  for (const v of versions) {
    const dir = path.join(ENGINE_DIR, v);
    const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    for (const m of man.modules) {
      const got = sha256(fs.readFileSync(path.join(dir, m)));
      if (got !== man.files[m]) { console.error('  ✗ ' + v + '/' + m + ' has been modified since it was frozen'); bad++; }
    }
    const results = verifyFixtures(dir, man);
    for (const r of results) {
      if (r.expected !== r.got) { console.error('  ✗ ' + v + ' seed ' + r.seed + ': replay ' + r.got + ' != frozen ' + r.expected); bad++; }
    }
    if (!bad) console.log('  ✓ ' + v + ' — ' + man.modules.length + ' modules intact, ' +
      results.length + ' fixtures replay exactly (frozen ' + man.frozenAt.slice(0, 10) + ')');
  }
  const sv = currentSimVersion();
  if (!fs.existsSync(path.join(ENGINE_DIR, 'v' + sv))) {
    console.error('  ! working tree is SIM_VERSION ' + sv + ' with no frozen bundle — run: node tools/freeze-engine.js');
    bad++;
  }
  return bad ? 1 : 0;
}

const arg = process.argv[2];
process.exit(arg === '--check' ? check() : freeze(arg === '--force'));
