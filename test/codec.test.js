/* ============================================================================
 * test/codec.test.js — the replay codec, asserted.
 * ----------------------------------------------------------------------------
 * A token that survives a round trip but re-sims to a different state is worse
 * than one that fails to decode, so the headline test here is not "the bytes
 * match" — it is "the DECODED token replays to the same end hash as the
 * original". Everything else (sizes, escapes, malformed input) supports that.
 *
 *   node test/codec.test.js   (or npm test)
 * ========================================================================== */
'use strict';

const assert = require('node:assert');
const zlib = require('node:zlib');

const sim = require('../sim.js');
require('../world.js');
require('../amp.js');
require('../director.js');
require('../bot.js');
const replay = require('../replay.js');

const { Game, hashState, AIM_QUANT } = sim;
const { Recorder, simulate, encode, decode, ReplayError } = replay;
const Bot = globalThis.Bot;

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') return r.then(
      () => { passed++; console.log('  ✓ ' + name); },
      (e) => { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); });
    passed++; console.log('  ✓ ' + name);
  } catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message)); }
  return Promise.resolve();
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

function replayEndHash(token) {
  const g = new Game({ headless: true });
  return simulate(g, token, 64);
}

console.log('\nReplay codec suite');

(async () => {

// 1) THE headline: decode(encode(t)) replays to the same end state.
await test('round trip: decoded token replays to the recorded end hash', () => {
  for (const seed of [7, 42, 999]) {
    const run = recordBotRun(seed, 3600);
    const back = decode(encode(run.token));
    const h = replayEndHash(back);
    assert.strictEqual(h, run.endHash,
      'seed ' + seed + ': decoded replay ' + h + ' != recorded ' + run.endHash);
  }
});

// 2) The decoded token is structurally identical, not merely equivalent.
await test('round trip is lossless (deep equal on every field)', () => {
  const { token } = recordBotRun(7, 2400);
  const back = decode(encode(token));
  assert.deepStrictEqual(back.inputs, token.inputs, 'inputs differ');
  assert.deepStrictEqual(back.buys, token.buys, 'buys differ');
  assert.deepStrictEqual(back.toolUses, token.toolUses, 'toolUses differ');
  assert.strictEqual(back.seed, token.seed >>> 0);
  assert.strictEqual(back.steps, token.steps);
  assert.strictEqual(back.sv, token.sv);
  assert.deepStrictEqual(back.meta, token.meta);
});

// 3) The close-range escape path (sim.js AIM_DEADZONE) survives verbatim. Aim
//    inside the deadzone is NOT on the quantization grid; if the codec rounded
//    it, the re-sim would draw a different RNG sequence and desync. Synthesised
//    rather than fished out of a bot run so the case is always covered.
await test('off-grid aim (deadzone) round-trips bit-exactly via the f32 escape', () => {
  const t = {
    v: 1, sv: sim.SIM_VERSION, seed: 1, steps: 4,
    inputs: [
      [0, 1, 100 * AIM_QUANT, 200 * AIM_QUANT, 0],      // on grid
      [1, 1, 613.3125, -409.75, 1],                      // off grid, exactly representable in f32
      [2, 3, -8 * AIM_QUANT, 8 * AIM_QUANT, 1],          // on grid, negative
      [3, 0, 0.5, 0.25, 0],                              // off grid, tiny
    ],
    buys: [], toolUses: [], meta: {},
  };
  const back = decode(encode(t));
  assert.deepStrictEqual(back.inputs, t.inputs);
});

// 4) Strings, not indices, for buy ids — a token outlives the build that wrote
//    it, and an index into a reordered SKILL_DEFS would re-point silently.
await test('buys and tool uses survive with ids and coordinates intact', () => {
  const run = recordBotRun(7, 4800);
  assert.ok(run.token.buys.length > 0, 'expected the bot to have bought skills');
  assert.ok(run.token.toolUses.length > 0, 'expected the bot to have used tools');
  const back = decode(encode(run.token));
  assert.deepStrictEqual(back.buys, run.token.buys);
  assert.deepStrictEqual(back.toolUses, run.token.toolUses);
  assert.ok(back.buys.every((b) => typeof b[1] === 'string'), 'buy ids should be strings');
});

// 5) Size — the reason this codec exists at all. Not a soft target: 11 KB is
//    what makes a run a database row and a URL; 139 KB is what does not.
await test('a full run packs under 20 KB gzipped', () => {
  const { token } = recordBotRun(7, 9000);
  const raw = encode(token);
  const gz = zlib.gzipSync(Buffer.from(raw)).length;
  const json = JSON.stringify(token).length;
  console.log('      ' + (token.steps / 60).toFixed(0) + 's run: json ' + (json / 1024).toFixed(1) +
    ' KB → encoded ' + (raw.length / 1024).toFixed(1) + ' KB → gzip ' + (gz / 1024).toFixed(1) +
    ' KB → b64url ' + (gz * 4 / 3 / 1024).toFixed(1) + ' KB');
  assert.ok(gz < 20 * 1024, 'gzipped token was ' + (gz / 1024).toFixed(1) + ' KB');
});

// 6) gzip + base64url path, the one storage and links actually use.
await test('pack/unpack through base64url reproduces the token', async () => {
  const { token, endHash } = recordBotRun(42, 3000);
  const s = await replay.packToString(token);
  assert.ok(!/[+/=]/.test(s), 'base64url should be URL-safe');
  const back = await replay.unpackFromString(s);
  assert.strictEqual(replayEndHash(back), endHash);
});

// 7) decodeAny accepts every shape a caller might be holding.
await test('decodeAny accepts object, JSON text, raw bytes and base64url', async () => {
  const { token, endHash } = recordBotRun(999, 2400);
  const shapes = [
    token,
    JSON.stringify(token),
    encode(token),
    await replay.pack(token),
    await replay.packToString(token),
  ];
  for (let i = 0; i < shapes.length; i++) {
    const back = await replay.decodeAny(shapes[i]);
    assert.strictEqual(replayEndHash(back), endHash, 'shape ' + i + ' replayed differently');
  }
});

// 8) Refuse garbage loudly. A decoder that returns a plausible-looking token
//    from noise is how a verifier ends up trusting a forged run.
await test('malformed input is rejected, not guessed at', () => {
  assert.throws(() => decode(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), ReplayError);
  assert.throws(() => encode({ seed: -1, inputs: [], buys: [] }), ReplayError);
  assert.throws(() => encode(null), ReplayError);
  const good = encode(recordBotRun(7, 600).token);
  good[4] = 99;                                   // codec version byte
  assert.throws(() => decode(good), /codec version/);
});

console.log('\n' + (failed ? '✗ ' : '✓ ') + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);

})();
