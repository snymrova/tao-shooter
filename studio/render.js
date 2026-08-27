#!/usr/bin/env node
/* ==========================================================================
 *  studio/render.js — turn a replay token into a video file.
 *
 *      node studio/render.js --seed 7 --out out/seed7.mp4
 *      node studio/render.js --token out/run.tok --seconds 20 --from best
 *
 *  The token is 11 KB. Everything else — 1200 frames of 1080x1920 and the whole
 *  soundtrack — is recomputed from it, here, on demand. That is the platform
 *  plan's thesis made executable: store the run, render it whenever, at any
 *  size, with whatever the renderer looks like that month.
 *
 *  Node's job is small and unglamorous: serve the game over HTTP, drive a
 *  headless Chrome that does the actual rendering (studio/page.js), collect
 *  the bytes, and hand them to ffmpeg. Nothing here knows how the game looks.
 *
 *  Determinism, which is the whole gate:
 *    - the sim is replayed from the token, one fixed dt per frame
 *    - fx randomness is seeded per pass (`seedFx`), never Math.random
 *    - the encoder is Chrome's SOFTWARE encoder (--disable-gpu), because a
 *      GPU encoder's output is a property of the GPU
 *    - frame timestamps are computed, never measured
 *  `--twice` renders the same token twice and compares digests, which is the
 *  gate itself rather than a claim about it.
 * ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const { serve } = require('./serve.js');
const { launch } = require('./chrome.js');
const { CDP } = require('./cdp.js');

const ROOT = path.resolve(__dirname, '..');

/* ---- args --------------------------------------------------------------- */

function parseArgs(argv) {
  const o = {
    seed: null, skill: 1.0, steps: 20000, token: null,
    seconds: 20, from: 'best', aspect: '9:16',
    codec: 'vp09.00.10.08', bitrate: 8e6, quantizer: 24, gop: 120, tail: 1, zoom: 1.5,
    url: 'https://snymrova.github.io/tao-shooter/',
    out: null, keep: false, twice: false, music: true, quiet: false, verbose: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i], next = () => argv[++i];
    switch (a) {
      case '--seed': o.seed = Number(next()); break;
      case '--skill': o.skill = Number(next()); break;
      case '--steps': o.steps = Number(next()); break;
      case '--token': o.token = next(); break;
      case '--seconds': o.seconds = Number(next()); break;
      case '--from': { const v = next(); o.from = (v === 'best' || v === 'start') ? v : Number(v); break; }
      case '--aspect': o.aspect = next(); break;
      case '--codec': o.codec = next(); break;
      case '--bitrate': o.bitrate = Number(next()); break;
      case '--quantizer': o.quantizer = Number(next()); break;
      case '--gop': o.gop = Number(next()); break;
      case '--tail': o.tail = Number(next()); break;
      case '--zoom': o.zoom = Number(next()); break;
      case '--url': o.url = next(); break;
      case '--out': o.out = next(); break;
      case '--keep': o.keep = true; break;
      case '--twice': o.twice = true; break;
      case '--no-music': o.music = false; break;
      case '--quiet': o.quiet = true; break;
      case '--verbose': o.verbose = true; break;
      case '-h': case '--help': o.help = true; break;
      default: throw new Error('studio: unknown argument ' + a);
    }
  }
  if (o.aspect !== '9:16') throw new Error('studio: only --aspect 9:16 is implemented (Phase 3)');
  return o;
}

const USAGE = `
studio render — a replay token becomes a video

  node studio/render.js --seed 7 [--skill 1.0] [--out out/seed7.mp4]
  node studio/render.js --token out/run.tok [--seconds 20] [--from best|start|<sec>]

  --seed N          generate a bot run on seed N (node-side, no browser)
  --skill S         bot skill for a generated run (default 1.0)
  --token FILE      render an existing token (base64url, as written by --keep)
  --seconds N       window length (default 20)
  --from best|start|<sec>   which window (default best, via share.js pickWindow)
  --codec C         WebCodecs codec string (default vp09.00.10.08 — see below)
  --quantizer N     constant quantizer for VP9/AV1 (default 24; lower = better)
  --bitrate N       video bitrate, H.264 only (default 8000000)
  --tail N          seconds the final frame is held so the ending rings (default 1)
  --zoom N          camera zoom, spent as device pixel ratio (default 1.5)
  --url U           the address printed on the HUD strip (default the Pages build)
  --out FILE        output .mp4 (default out/<seed>-<sv>.mp4)
  --keep            keep the intermediate .h264 / .wav / .tok
  --twice           render twice and compare digests (the Phase 3 gate)
  --no-music        sfx only

The master is VP9 at a constant quantizer, because that is the only encoder
here that is reproducible: OpenH264 (avc1...) adapts its rate control to how
fast frames arrive and emits a different byte count on every run of the same
frames. --codec avc1.4D0028 still works and looks fine; it just cannot pass
--twice, and it will say so.

An .mp4 output is transcoded from that master by libx264 (deterministic); a
.webm output copies the master through untouched.
`;

/* ---- a token, from a seed, in node -------------------------------------- */

async function makeToken(seed, skill, maxSteps) {
  // The working copy IS the current SIM_VERSION; a generated run is always
  // on today's engine. Rendering an OLD token is what engine-loader is for,
  // and the page picks the bundle from the token's own sv.
  const sim = require(path.join(ROOT, 'sim.js'));
  require(path.join(ROOT, 'world.js'));
  require(path.join(ROOT, 'amp.js'));
  require(path.join(ROOT, 'director.js'));
  require(path.join(ROOT, 'bot.js'));
  const replay = require(path.join(ROOT, 'replay.js'));
  const { Game, hashState, SIM_VERSION } = sim;
  const Bot = globalThis.Bot;

  const game = new Game({ headless: true });
  game.controller = new Bot({ skill });
  game.useSeed(seed);
  const rec = new replay.Recorder(game).start();
  game.state = 'title';
  for (let i = 0; i < maxSteps; i++) {
    game.step(1 / 60);
    if (game.state === 'gameover' || game.state === 'victory') break;
  }
  const outcome = game.state;
  const token = rec.token({ seed, kind: outcome });
  return { b64: await replay.packToString(token), sv: SIM_VERSION, steps: token.steps, outcome, endHash: hashState(game) };
}

/* ---- ffmpeg ------------------------------------------------------------- */

function haveFfmpeg() {
  const r = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return r.status === 0;
}

function ffmpeg(args, verbose) {
  return new Promise((res, rej) => {
    const p = spawn('ffmpeg', args, { stdio: verbose ? 'inherit' : ['ignore', 'ignore', 'pipe'] });
    let err = '';
    if (p.stderr) p.stderr.on('data', (d) => { err += d; });
    p.on('error', rej);
    p.on('close', (c) => c === 0 ? res() : rej(new Error('ffmpeg exited ' + c + '\n' + err.split('\n').slice(-14).join('\n'))));
  });
}

/* ---- the render --------------------------------------------------------- */

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
const MB = (n) => (n / 1048576).toFixed(2) + ' MB';

async function renderOnce(opts, tok, work, say) {
  const server = await serve(ROOT);
  const url = `http://127.0.0.1:${server.port}/index.html`;
  let ch = null, cdp = null;
  try {
    ch = await launch({ url, width: 1200, height: 1800, verbose: opts.verbose });
    cdp = await CDP.attach(ch.port, '/index.html');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    if (opts.verbose) {
      cdp.on('Runtime.exceptionThrown', (p) => console.error('  page threw:', p.exceptionDetails && p.exceptionDetails.text));
      cdp.on('Runtime.consoleAPICalled', (p) => {
        if (p.type === 'error' || p.type === 'warning') console.error('  page ' + p.type + ':', p.args.map((a) => a.value || a.description).join(' '));
      });
    }

    // The page has to have finished booting: the studio borrows its Shell.
    const deadline = Date.now() + 30000;
    for (;;) {
      const ok = await cdp.eval(`!!(window.shell && window.Engines && window.Telemetry && window.Share && window.SFX && window.VideoEncoder)`);
      if (ok) break;
      if (Date.now() > deadline) throw new Error('studio: the page never finished booting');
      await new Promise((r) => setTimeout(r, 200));
    }

    say('injecting the renderer');
    const src = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');
    const ready = await cdp.eval(src);
    if (ready !== 'studio ready') throw new Error('studio: page.js did not install');

    say('analysing the run');
    const plan = await cdp.eval(`window.Studio.prep(${JSON.stringify({
      token: tok.b64, sv: tok.sv, seconds: opts.seconds, from: opts.from,
    })})`);
    say(`window ${plan.frames} frames (${plan.seconds}s)` +
        (plan.windowFallback ? ' [tail fallback]' : ' [best]') +
        ` · seed ${plan.seed} · ${plan.outcome || '?'} ${plan.durationS != null ? plan.durationS + 's' : ''}` +
        ` · mastery ${plan.mastery} ${plan.rank}`);

    // ---- video
    const video = path.join(work, 'video.bin');
    fs.writeFileSync(video, Buffer.alloc(0));
    const vres = await withProgress(cdp, say, 'video',
      `window.Studio.video(${JSON.stringify({ codec: opts.codec, bitrate: opts.bitrate, quantizer: opts.quantizer, gop: opts.gop, tail: opts.tail, zoom: opts.zoom, url: opts.url, digest: opts.twice })})`,
      () => drain(cdp, video));
    await drain(cdp, video);
    if (vres.container === 'ivf') prependIvfHeader(video, vres);
    const vBytes = fs.statSync(video).size;
    say(`video ${vres.frames} frames, ${MB(vBytes)}, ${vres.codec}` +
        (vres.quantizer != null ? ` q${vres.quantizer}` : '') +
        (vres.crop && vres.crop.outside ? ` · player off-frame in ${vres.crop.outside}/${vres.crop.frames}` : ''));

    // ---- audio
    const wav = path.join(work, 'audio.wav');
    fs.writeFileSync(wav, Buffer.alloc(0));
    const ares = await withProgress(cdp, say, 'audio',
      `window.Studio.audio(${JSON.stringify({ music: opts.music, tail: opts.tail })})`,
      () => {});
    await drain(cdp, wav);
    say(`audio ${ares.seconds}s @ ${ares.rate} Hz, ${MB(fs.statSync(wav).size)}${ares.music ? ' (with music)' : ' (sfx only)'}`);

    return { video, wav, plan, vres, ares };
  } finally {
    if (cdp) cdp.close();
    if (ch) ch.kill();
    await server.close();
  }
}

/**
 * IVF is 32 bytes of file header and 12 bytes before each frame. The page emits
 * the per-frame headers (only it knows where a frame's bytes end); the file
 * header needs the total frame count, which is only known once the render is
 * over — so it goes on the front here.
 */
function prependIvfHeader(file, vres) {
  const h = Buffer.alloc(32);
  h.write('DKIF', 0, 'ascii');
  h.writeUInt16LE(0, 4);                 // version
  h.writeUInt16LE(32, 6);                // header length
  h.write(/^av01/.test(vres.codec) ? 'AV01' : 'VP90', 8, 'ascii');
  h.writeUInt16LE(1080, 12);
  h.writeUInt16LE(1920, 14);
  h.writeUInt32LE(60, 16);               // timebase denominator (frames per…)
  h.writeUInt32LE(1, 20);                // …numerator: one frame = 1/60 s
  h.writeUInt32LE(vres.frames, 24);
  h.writeUInt32LE(0, 28);
  const body = fs.readFileSync(file);
  fs.writeFileSync(file, Buffer.concat([h, body]));
}

/** Pull the page's byte queue into `file` until it is dry. */
async function drain(cdp, file) {
  for (;;) {
    const got = await cdp.eval(`(()=>{const r=window.Studio.pull(${4 << 20}); return r?JSON.stringify(r):null;})()`);
    if (!got) return;
    const r = JSON.parse(got);
    fs.appendFileSync(file, Buffer.from(r.b64, 'base64'));
    if (!r.left) return;
  }
}

/** Run a page promise while printing its progress and draining as it goes. */
async function withProgress(cdp, say, label, expr, onTick) {
  const done = cdp.eval(expr);
  let last = -1, stop = false;
  done.then(() => { stop = true; }, () => { stop = true; });
  (async () => {
    while (!stop) {
      await new Promise((r) => setTimeout(r, 400));
      if (stop) break;
      try {
        const p = JSON.parse(await cdp.eval('JSON.stringify(window.Studio.progress())'));
        const pct = p.total ? Math.round(100 * p.done / p.total) : 0;
        if (pct !== last) { last = pct; say(`  ${label}: ${p.phase} ${pct}%`, true); }
        if (onTick) await onTick();
      } catch (e) { /* the page is busy; try again */ }
    }
  })();
  return done;
}

/* ---- the gate ------------------------------------------------------------ */

/** 16-bit PCM WAV → Int16Array of interleaved samples. */
function wavSamples(file) {
  const b = fs.readFileSync(file);
  let o = 12;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === 'data') return new Int16Array(b.buffer, b.byteOffset + o + 8, Math.floor(n / 2));
    o += 8 + n + (n & 1);
  }
  throw new Error('studio: no data chunk in ' + file);
}

/**
 * What "the same twice" can honestly mean here, measured rather than asserted:
 *
 *  - The FRAMES are bit-identical: the sim is a replay, fx randomness is seeded,
 *    and every frame is hashed on the way to the encoder.
 *  - The ENCODED VIDEO is byte-identical, given a reproducible encoder. VP9 and
 *    AV1 at a constant quantizer are; OpenH264 is not, at any bitrate mode, and
 *    a run with --codec avc1... will fail here and say why.
 *  - The AUDIO is NOT byte-identical and cannot be made so: Chrome renders an
 *    OfflineAudioContext across threads, so the sum order — and with it the
 *    last bits of every float — varies. What is asserted instead is the part
 *    that is a property of the game: the same cue trace, and samples agreeing
 *    to within a threshold far below hearing. The measured figure is printed,
 *    not hand-waved.
 */
// One LSB at 16 bits (-90.3 dBFS) is the quantization floor of the format: no
// smaller difference can be written down, so "agrees to within 1 LSB" is the
// strongest claim a 16-bit file can carry. In floats the gap measured 3e-8
// (~-150 dBFS) — it only ever reaches the file at all when a sample happens to
// sit on a rounding boundary, which is why it shows up in ~20 samples of
// 768,000 rather than everywhere.
const AUDIO_EPS_LSB = 1;
const AUDIO_EPS_FRAC = 0.001;      // and in at most 0.1% of samples

function compare(runs, say, opts) {
  const [a, b] = runs;
  const vA = sha(fs.readFileSync(a.video)), vB = sha(fs.readFileSync(b.video));
  const videoSame = vA === vB;
  const frameSame = !a.vres.digest || !b.vres.digest ||
                    a.vres.digest.join('') === b.vres.digest.join('');
  const cueSame = a.ares.cue === b.ares.cue;

  const sa = wavSamples(a.wav), sb = wavSamples(b.wav);
  let diffs = 0, maxAbs = 0;
  const n = Math.min(sa.length, sb.length);
  for (let i = 0; i < n; i++) {
    const d = Math.abs(sa[i] - sb[i]);
    if (d) { diffs++; if (d > maxAbs) maxAbs = d; }
  }
  const maxDb = maxAbs ? 20 * Math.log10(maxAbs / 32768) : -Infinity;
  const audioOk = sa.length === sb.length && cueSame &&
                  maxAbs <= AUDIO_EPS_LSB && diffs <= n * AUDIO_EPS_FRAC;

  say('');
  say('── the same token, rendered twice ──');
  say(`  frames    ${frameSame ? '✓ bit-identical' : '✗ DIFFER'}`);
  say(`  video     ${videoSame ? '✓ byte-identical' : '✗ DIFFER'}  ${vA}${videoSame ? '' : ' vs ' + vB}`);
  say(`  audio cue ${cueSame ? '✓ identical' : '✗ DIFFER'}  ${a.ares.cue}${cueSame ? '' : ' vs ' + b.ares.cue}`);
  say(`  audio pcm ${audioOk ? '✓' : '✗'} ${diffs}/${n} samples differ (` +
      (100 * diffs / n).toFixed(4) + '%), worst ' +
      (maxAbs ? `${maxAbs} LSB (${maxDb.toFixed(1)} dBFS)` : 'none') +
      `  [bound: ≤${AUDIO_EPS_LSB} LSB in ≤${(100 * AUDIO_EPS_FRAC).toFixed(1)}% — the 16-bit floor]`);

  const pass = frameSame && videoSame && audioOk;
  if (pass) say('  ✓ GATE PASSED — same token, same frames, same video bytes, same cues');
  else {
    say('  ✗ GATE FAILED');
    if (!videoSame && /^avc/.test(opts.codec)) say("    (OpenH264's rate control is not reproducible — this is expected with --codec avc1…; the default VP9 master is)");
    process.exitCode = 1;
  }
}

/* ---- main --------------------------------------------------------------- */

async function main() {
  const opts = parseArgs(process.argv);
  if (opts.help) { console.log(USAGE); return; }
  if (!haveFfmpeg()) throw new Error('studio: ffmpeg not found on PATH');
  if (opts.seed == null && !opts.token) throw new Error('studio: give --seed N or --token FILE\n' + USAGE);

  const t0 = Date.now();
  let lastWasTick = false;
  const say = (s, tick) => {
    if (opts.quiet) return;
    if (lastWasTick && process.stdout.isTTY) process.stdout.write('\r\x1b[K');
    process.stdout.write(s + (tick && process.stdout.isTTY ? '' : '\n'));
    lastWasTick = !!(tick && process.stdout.isTTY);
  };

  // 1. a token
  let tok;
  if (opts.token) {
    const raw = fs.readFileSync(opts.token, 'utf8').trim();
    const sim = require(path.join(ROOT, 'sim.js'));
    require(path.join(ROOT, 'world.js')); require(path.join(ROOT, 'amp.js'));
    require(path.join(ROOT, 'director.js')); require(path.join(ROOT, 'replay.js'));
    const replay = require(path.join(ROOT, 'replay.js'));
    const t = await replay.decodeAny(raw);
    tok = { b64: raw, sv: t.sv | 0, steps: t.steps, outcome: t.kind || '?', endHash: null };
    say(`token ${path.basename(opts.token)} · sv ${tok.sv} · ${tok.steps} steps`);
  } else {
    say(`generating seed ${opts.seed} at skill ${opts.skill}…`);
    tok = await makeToken(opts.seed, opts.skill, opts.steps);
    say(`  ${tok.outcome} in ${(tok.steps / 60).toFixed(1)}s · sv ${tok.sv} · ${(tok.b64.length / 1024).toFixed(1)} KB token · endHash ${tok.endHash}`);
  }

  const outFile = path.resolve(opts.out || path.join(ROOT, 'out', `${opts.seed != null ? 'seed' + opts.seed : 'run'}-sv${tok.sv}.mp4`));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const work = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tao-render-'));

  const passes = opts.twice ? 2 : 1;
  const runs = [];
  let last = null;
  for (let pass = 1; pass <= passes; pass++) {
    if (passes > 1) say(`\n── pass ${pass} of ${passes} ──`);
    const sub = path.join(work, 'p' + pass);
    fs.mkdirSync(sub, { recursive: true });
    last = await renderOnce(opts, tok, sub, say);
    runs.push(last);
  }

  // 2. mux
  say('muxing');
  const ivf = last.vres.container === 'ivf';
  const webm = /\.webm$/i.test(outFile);
  // The master carries no timestamps of its own (Annex-B has none; IVF's are in
  // its own timebase), so the rate is declared BEFORE the input — otherwise the
  // file comes out claiming 120 fps and a fraction of its real duration. And no
  // `-shortest`: against an input with unset timestamps it drops the audio
  // track entirely, silently, leaving a video that looks right and plays
  // silent. The two tracks are the same length by construction anyway
  // (studio/page.js holds the final frame for the audio's ring-out).
  const vcodec = webm ? ['-c:v', 'copy']
    : ivf ? ['-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p']
          : ['-c:v', 'copy'];
  const acodec = webm ? ['-c:a', 'libopus', '-b:a', '160k'] : ['-c:a', 'aac', '-b:a', '192k'];
  await ffmpeg([
    '-y', '-hide_banner', '-loglevel', 'error',
    '-r', '60', '-f', ivf ? 'ivf' : 'h264', '-i', last.video,
    '-i', last.wav,
  ].concat(vcodec, acodec, [
    // loudnorm renders internally at 192 kHz and would leave the encoded track
    // at 96 kHz — legal, pointless, and not what any platform wants.
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000',
    '-ar', '48000',
  ], webm ? [] : ['-movflags', '+faststart'], [outFile]), opts.verbose);

  if (opts.keep) {
    const stem = outFile.replace(/\.(mp4|webm)$/i, '');
    fs.copyFileSync(last.video, stem + (last.vres.container === 'ivf' ? '.ivf' : '.h264'));
    fs.copyFileSync(last.wav, stem + '.wav');
    fs.writeFileSync(stem + '.tok', tok.b64);
  }

  const size = fs.statSync(outFile).size;
  say(`\n${outFile}`);
  say(`  ${last.plan.width}x${last.plan.height} @60 · ${last.vres.seconds}s · ${MB(size)} · ${((Date.now() - t0) / 1000).toFixed(1)}s wall`);
  say(`  master:  video ${sha(fs.readFileSync(last.video))} · audio cue ${last.ares.cue}`);

  if (opts.twice) compare(runs, say, opts);

  if (!opts.keep) fs.rmSync(work, { recursive: true, force: true });
}

module.exports = { parseArgs, prependIvfHeader, wavSamples, makeToken, renderOnce, compare, USAGE };

if (require.main === module) {
  main().catch((e) => { console.error('\n' + (e && e.stack || e)); process.exit(1); });
}
