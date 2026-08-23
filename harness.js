/* ============================================================================
 * harness.js — orchestration: toggle bot/human, normal/headless, batch runs
 * ----------------------------------------------------------------------------
 * Wires the Bot (bot.js) and Telemetry (telemetry.js) onto window.game and
 * exposes window.harness. Reads URL params on load so the page can self-drive.
 *
 * URL params (e.g.  index.html?bot=1&fast=1&runs=20&seed=1 ):
 *   bot=1       attach the AI controller
 *   fast=1      headless batch (no render, no rAF) — use with bot=1
 *   runs=N      number of runs in a batch (default 1)
 *   seed=123    seed RNG; per-run seed = seed + runIndex (reproducible headless)
 *   speed=K     watchable fast-forward: K sim steps per rendered frame
 *   sample=6    state-snapshot interval in frames
 *   samples=0   disable per-frame snapshots (aggregates only)
 *   events=1    record full timestamped event log
 *   export=0    in fast mode, skip the automatic JSON download
 *
 * Console API:
 *   harness.start({bot, fast, runs, seed})  attach + begin
 *   harness.stop()                          detach controller (back to human)
 *   harness.batch(N, {seed, samples})       run N headless runs → Promise<summary>
 *   harness.export(name)                    download the log
 *   harness.summary()                       console summary
 *   harness.setConfig({...})                live-tune the bot
 * ========================================================================== */
(function () {
  'use strict';

  const harness = {
    game: null,
    bot: null,
    _inited: false,
    _seedBase: null,
    _runIdx: 0,
    _batchTarget: 0,
    _batchCount: 0,

    init(game) {
      if (this._inited) return this;
      this._inited = true;
      this.game = game;

      // (1) Telemetry event wiring. (Seeding now lives in the core — game.startRun
      //     seeds from game._nextSeed — so there is no second RNG owner here. The
      //     core emits runStart AFTER seeding, so telemetry still reads a fresh seed.)
      window.Telemetry.attach(game);

      // (2) Batch completion counter + per-run reseed. A seeded batch walks
      //     seed = _seedBase + runIdx by ARMING the next run via game.useSeed();
      //     the core consumes it at the next startRun. Unseeded batches let the
      //     core pick a fresh (still recorded) seed per run.
      const onFinish = () => {
        this._batchCount++;
        this._runIdx++;
        if (this._seedBase != null) game.useSeed(this._seedBase + this._runIdx);
        if (this._batchTarget && this._batchCount >= this._batchTarget) {
          game._stopHeadless = true;
        }
      };
      game.on('gameOver', onFinish);
      game.on('victory', onFinish);

      // (4) Per-frame telemetry hook — wrap step() so it fires every simulation
      //     step in both normal (rAF) and headless modes, after update().
      const origStep = game.step.bind(game);
      game.step = (dt) => { origStep(dt); window.Telemetry.frame(game, dt); };

      return this;
    },

    _attachBot() {
      if (!this.bot) this.bot = new window.Bot(window.botConfig);
      this.game.controller = this.bot;
      this.bot._actedState = null;
      return this.bot;
    },

    start(opts) {
      opts = opts || {};
      const game = this.game;
      const wantBot = opts.bot !== false;
      if (opts.seed != null) { this._seedBase = opts.seed; this._runIdx = 0; }

      if (opts.fast) return this.batch(opts.runs || 1, { seed: opts.seed, samples: opts.samples });

      if (wantBot) this._attachBot();
      // (re)start a run from a clean menu so the armed seed takes effect this run
      if (opts.seed != null) {
        game.useSeed(opts.seed);          // core seeds at startRun
        game.state = 'title';
        if (this.bot) this.bot._actedState = null;
      }
      return this;
    },

    stop() {
      if (this.game) this.game.controller = null;
      return this;
    },

    batch(n, opts) {
      opts = opts || {};
      const game = this.game;
      const T = window.Telemetry;

      // batch defaults: aggregates only unless samples explicitly requested.
      // Reset first: a live run already in flight leaves a partial entry in
      // Telemetry.runs, which used to make batch(n) summarise n+1 runs.
      T.reset();
      T.configure({ recordSamples: !!opts.samples });
      if (opts.seed != null) { this._seedBase = opts.seed; }
      this._runIdx = 0;
      if (this._seedBase != null) game.useSeed(this._seedBase + this._runIdx); // arm run 0
      T.setMeta({
        headless: true,
        seed: this._seedBase,
        botConfig: this.bot ? this.bot.cfg : (window.botConfig || null),
      });

      this._attachBot();
      this._batchTarget = n;
      this._batchCount = 0;
      game._stopHeadless = false;
      game.state = 'title';            // force a fresh first run
      this.bot._actedState = null;

      const maxFrames = Math.min(n * 30000, 60000000); // safety ceiling
      const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      game.runHeadless(maxFrames);
      const elapsed = ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

      // resume the live loop so the page is interactive again after batch.
      // The fixed-timestep accumulator loop now lives in the Shell (index.html).
      game.headless = false;
      if (typeof window !== 'undefined' && window.shell) {
        window.shell.start();
      } else {
        game.lastT = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      }

      const summary = T.computeSummary();
      console.log('%c[harness] batch complete: ' + this._batchCount + ' run(s) in ' +
                  (elapsed / 1000).toFixed(2) + 's', 'color:#4fd6ff;font-weight:bold', summary);
      return Promise.resolve(summary);
    },

    export(name) { return window.Telemetry.exportJSON(name); },
    summary() { return window.Telemetry.summary(); },
    setConfig(cfg) {
      window.botConfig = Object.assign(window.botConfig || {}, cfg || {});
      if (this.bot) this.bot.setConfig(cfg);
      return this;
    },

    // ======================= determinism self-tests =======================
    // The keystone guarantees for the replay-token engine. Run harness.selfTest()
    // in the console (or wire into CI via a headless page load).

    // Step the bot-driven sim headlessly for a fixed number of frames from a
    // seed, then fingerprint observable state. Same seed -> identical hash.
    _hashRun(seed, frames) {
      const game = this.game;
      this._attachBot();
      game.controller = this.bot;
      this.bot._actedState = null;
      // arm run 0; onFinish re-arms _seedBase+(++runIdx) if the bot dies and
      // chains another run inside the frame budget — same per-run seed SEQUENCE
      // across calls, so checkDeterminism's two _hashRun calls match.
      this._seedBase = seed;
      this._runIdx = 0;
      game.useSeed(seed);
      if (window.resetFx) window.resetFx();
      game.headless = true;
      game._stopHeadless = false;
      game.state = 'title';            // bot will press Begin on first step
      for (let i = 0; i < frames; i++) game.step(1 / 60);
      return window.hashState(game);
    },

    // PASS iff two fixed-seed headless runs produce the same end-state hash.
    checkDeterminism(seed, frames) {
      seed = seed == null ? 7 : seed;
      frames = frames || 5400;          // ~90s of sim
      const h1 = this._hashRun(seed, frames);
      const h2 = this._hashRun(seed, frames);
      const ok = h1 === h2;
      console.log('%c[determinism] ' + (ok ? 'PASS' : 'FAIL'),
        'color:' + (ok ? '#5fce7a' : '#ff5a5a') + ';font-weight:bold',
        'seed=' + seed, 'frames=' + frames, h1, h2);
      return ok;
    },

    // PASS iff render/juice randomness (fxrand) advances ZERO sim-RNG draws.
    // This is the regression guard for the original screen-shake leak: render
    // pulling the sim stream desynced live vs headless and broke replays.
    checkRenderRngClean() {
      if (window.seedRNG) window.seedRNG(123);
      const before = window.rngCalls();
      let acc = 0;
      for (let i = 0; i < 10000; i++) acc += window.fxrand(-5, 5);  // simulate shake draws
      const after = window.rngCalls();
      const ok = (after === before) && (acc === acc); // acc===acc guards NaN
      console.log('%c[rng-clean] ' + (ok ? 'PASS' : 'FAIL'),
        'color:' + (ok ? '#5fce7a' : '#ff5a5a') + ';font-weight:bold',
        'sim-RNG draws during 10k fx draws:', after - before, '(must be 0)');
      return ok;
    },

    selfTest() {
      const a = this.checkRenderRngClean();
      const b = this.checkDeterminism();
      const ok = a && b;
      console.log('%c[selfTest] ' + (ok ? 'ALL PASS ✓' : 'FAILED ✗'),
        'color:' + (ok ? '#5fce7a' : '#ff5a5a') + ';font-weight:bold;font-size:14px');
      return ok;
    },
  };

  window.harness = harness;

  // ---- self-drive from URL params on load ----
  function num(q, k, d) { const v = q.get(k); return v == null ? d : +v; }

  function boot() {
    const game = window.game;
    if (!game || !window.Bot || !window.Telemetry) { setTimeout(boot, 30); return; }
    harness.init(game);

    const q = new URLSearchParams(location.search);
    if (q.get('sample') != null) window.Telemetry.configure({ sampleEvery: num(q, 'sample', 6) });
    if (q.get('samples') === '0') window.Telemetry.configure({ recordSamples: false });
    if (q.get('events') === '1') window.Telemetry.configure({ recordEvents: true });

    const seed = q.get('seed') != null ? num(q, 'seed', 0) : null;
    const runs = num(q, 'runs', 1);
    const speed = num(q, 'speed', 1);
    if (speed > 1) game.stepsPerFrame = speed;

    if (q.get('bot') === '1') {
      if (q.get('fast') === '1') {
        harness.start({ bot: true, fast: true, runs, seed }).then(() => {
          window.Telemetry.summary();
          if (q.get('export') !== '0') window.Telemetry.exportJSON();
        });
      } else {
        harness.start({ bot: true, fast: false, seed });
        console.log('%c[harness] bot watching — window.harness for control', 'color:#ffb454');
      }
    } else if (seed != null) {
      game.useSeed(seed);          // core seeds at startRun
      game.state = 'title';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0));
  } else {
    setTimeout(boot, 0);
  }
})();
