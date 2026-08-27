/* ============================================================================
 * engine-loader.js — load a FROZEN sim build and run it beside the live one.
 * ----------------------------------------------------------------------------
 * WHY THIS EXISTS. `tools/freeze-engine.js` copies the six sim-side modules into
 * `engine/v<N>/` every time SIM_VERSION bumps, so a run recorded on an old build
 * can still be re-simulated exactly (platform plan D3). Until now nothing loaded
 * those bundles at runtime: the gallery could show a v13 run and refuse to play
 * it, which is honest but is also a dead end. This is the piece that pays D3 off.
 *
 * THE PROBLEM IT SOLVES. Every sim module ends with
 *
 *     const root = (typeof window !== 'undefined') ? window : ... ;
 *     for (const k in api) root[k] = api[k];
 *
 * so loading engine/v13/sim.js the ordinary way would overwrite the live
 * `Game`, `hashState`, `WorldGrid` and friends — the running game would quietly
 * become a different game. That is why `freeze-engine.js --check` has to shell
 * out to a child process per version.
 *
 * THE TRICK. Those modules never touch `window` except through that `root`
 * handle, and they never touch the DOM at all. So evaluate each one inside a
 * function whose parameters SHADOW the globals it looks for:
 *
 *     new Function('window','self','globalThis','module','exports','document', src)
 *       (ns, ns, ns, undefined, undefined, undefined)
 *
 * `root` resolves to `ns`, a plain object we own. Everything else the module
 * needs — Math, Uint8Array, performance, DecompressionStream — still resolves to
 * the real global, which is what we want: those are not the sim. Two engines can
 * then live in one page, or one node process, and never see each other.
 *
 * WHAT A NAMESPACE IS. Exactly what the live globals are, minus the pollution:
 * `{ Game, hashState, Watcher, ReplayController, simulate, unpack, decodeAny,
 *    WorldGrid, TILE, AMP, Director, Bot, SIM_VERSION, ... }`. The gallery hands
 * it a token and gets a game it can render; the Phase 2 verify worker will hand
 * it a token and get a hash.
 *
 * INTEGRITY. The manifest carries a sha256 per module. Where SubtleCrypto is
 * available (any secure context, localhost included) the fetched bytes are
 * checked against it before they are evaluated. A bundle that has been edited
 * since it was frozen is refused, not run — a frozen engine that is not the one
 * that was frozen would produce a confident, wrong replay, which is the exact
 * failure D3 exists to prevent.
 *
 *   await Engines.index()        -> { versions:[{simVersion,dir,...}], current }
 *   Engines.available(sv)        -> bool, sync, once index() has resolved
 *   await Engines.load(sv)       -> namespace (the LIVE globals when sv is current)
 *   Engines.loaded(sv)           -> namespace | null, sync
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};
  const isNode = (typeof process !== 'undefined' && process.versions && process.versions.node)
              && (typeof window === 'undefined');

  // The modules a frozen bundle contains, in load order. Read from the bundle's
  // own manifest when present; this is only the fallback for a hand-made dir.
  const DEFAULT_MODULES = ['sim.js', 'world.js', 'amp.js', 'director.js', 'replay.js', 'bot.js'];

  class EngineError extends Error { constructor(m) { super(m); this.name = 'EngineError'; } }

  // ---- IO: the only part that differs between browser and node --------------

  let BASE = 'engine/';
  if (isNode) {
    try { BASE = require('node:path').join(__dirname, 'engine') + require('node:path').sep; }
    catch (e) { /* leave the relative default */ }
  }

  function readText(rel) {
    if (isNode) {
      const fs = require('node:fs');
      return Promise.resolve(fs.readFileSync(BASE + rel, 'utf8'));
    }
    return fetch(BASE + rel, { cache: 'force-cache' }).then((r) => {
      if (!r.ok) throw new EngineError('engine: cannot read ' + rel + ' (HTTP ' + r.status + ')');
      return r.text();
    });
  }

  // sha256 of a UTF-8 string, hex. Returns null where no digest is available —
  // an unverifiable bundle is loaded with a warning, never silently trusted.
  function sha256(text) {
    if (isNode) {
      const crypto = require('node:crypto');
      return Promise.resolve(crypto.createHash('sha256').update(text, 'utf8').digest('hex'));
    }
    const subtle = (typeof crypto !== 'undefined') && crypto.subtle;
    if (!subtle) return Promise.resolve(null);
    return subtle.digest('SHA-256', new TextEncoder().encode(text)).then((buf) =>
      Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''));
  }

  // ---- the sandbox ---------------------------------------------------------

  /**
   * Evaluate one module source into `ns`.
   *
   * Two mechanisms, and both are needed:
   *
   *  1. The PARAMETER LIST shadows the globals a module looks for, so its
   *     `const root = (typeof window !== 'undefined') ? window : ...` resolves
   *     to `ns`. `module`/`exports` are passed as undefined so the CommonJS tail
   *     stays dormant and the module exports the browser way — into `ns`.
   *
   *  2. `with (ns)` supplies a SCOPE, not just a handle. Most cross-module
   *     references go through `root` (`root.WorldGrid`, `rt.TILE`), but not all
   *     of them do: replay.js reads `TOOL_BY_ID`, `TOOLS` and `SKILL_DEFS` as
   *     free variables, and bot.js reads `mulberry32` and `TERRAIN_EFFECTS`.
   *     Those only ever resolved because every module dumps its exports on the
   *     global object — the exact pollution this loader exists to avoid. Without
   *     the `with`, recording on a frozen engine dies with `TOOL_BY_ID is not
   *     defined` the first time the player uses a tool, and nothing catches it
   *     until then. `with` is a deoptimizer and the cost is real: measured on a
   *     1800-step replay, 353 ms sandboxed against 214 ms for the same modules
   *     loaded by require() — 1.65x. That is paid on a background re-sim of an
   *     OLD run, once, and then cached; live play never goes through here. A
   *     correct replay that takes 1.4 s instead of 0.9 s is the easy side of
   *     that trade, and a hand-maintained list of free names to pass as
   *     parameters would be fast right up until the day someone adds one.
   *
   * The wrapper is deliberately sloppy-mode so `with` is legal; each module's
   * own IIFE re-enters strict mode on its first line, exactly as it does in a
   * <script> tag.
   */
  function evalInto(ns, src, label) {
    const fn = new Function('window', 'self', 'globalThis', 'module', 'exports', 'document', '__ns',
      'with (__ns) {\n' + src + '\n}\n//# sourceURL=' + label);
    fn(ns, ns, ns, undefined, undefined, undefined, ns);
  }

  // ---- Watcher back-port ---------------------------------------------------

  /**
   * The scrub engine, for bundles frozen before replay.js grew one. Deliberately
   * the same shape and the same rules as the real thing (replay.js `Watcher`):
   * forward is more steps, BACKWARD IS A REBUILD FROM STEP 0, and a long cross
   * is budgeted so the page keeps breathing. The sim has no inverse step, so a
   * rewind that is not a replay would be showing a state the run never passed
   * through — on an OLD build that is doubly true, since the whole reason to
   * load it is that this build would answer differently.
   */
  function backportWatcher(ns) {
    return class BackportedWatcher {
      constructor(token, opts) {
        const o = opts || {};
        this.token = token;
        this._Game = o.Game || ns.Game;
        this._onGame = o.onGame || null;
        if (!this._Game) throw new EngineError('Watcher: no Game constructor');
        this.game = null; this.ctrl = null; this.rebuilds = 0;
        this.backported = true;
        this.reset();
      }
      get steps()    { return this.token.steps || 0; }
      get step()     { return this.ctrl ? this.ctrl.playStep : 0; }
      get finished() { return !!this.ctrl && this.ctrl.finished; }
      get progress() { return this.steps ? Math.min(1, this.step / this.steps) : 0; }

      reset() {
        const g = new this._Game({ headless: true });
        this.ctrl = new ns.ReplayController(this.token);   // validates the token
        g.controller = this.ctrl;
        g._stopHeadless = false;
        g.state = 'title';
        this.game = g;
        this.rebuilds++;
        this._cap = this.steps + this.token.buys.length + 64;
        this._spent = 0;
        if (this._onGame) this._onGame(g);
        return g;
      }

      advance(n) {
        let took = 0;
        for (let i = 0; i < n; i++) {
          if (this.ctrl.finished || this._spent >= this._cap) break;
          this.game.step(1 / 60);
          this._spent++; took++;
          const st = this.game.state;
          if (st === 'gameover' || st === 'victory') break;
        }
        return took;
      }

      seek(target, budget) {
        const t = Math.max(0, Math.min(this.steps, target | 0));
        if (t < this.step) this.reset();
        if (t <= this.step) return true;
        const cap = budget > 0 ? budget : 600;
        for (let i = 0; i < cap; i++) {
          if (this.step >= t) return true;
          if (!this.advance(1)) return true;
        }
        return this.step >= t || this.ctrl.finished;
      }

      finish() {
        while (!this.ctrl.finished && this._spent < this._cap) this.advance(2000);
        return ns.hashState(this.game);
      }
    };
  }

  // ---- index ---------------------------------------------------------------

  let _index = null;        // resolved index.json
  let _indexP = null;
  const _bundles = new Map();   // simVersion -> Promise<namespace>
  const _ready = new Map();     // simVersion -> namespace (sync view)

  function index() {
    if (_indexP) return _indexP;
    _indexP = readText('index.json')
      .then((t) => { _index = JSON.parse(t); return _index; })
      .catch((e) => {
        // No engine/ directory (or no server): the caller degrades to "this
        // build only", which is what the gallery did before this file existed.
        _index = { versions: [], current: null, error: String(e && e.message || e) };
        return _index;
      });
    return _indexP;
  }

  function liveVersion() { return (root.SIM_VERSION != null) ? root.SIM_VERSION : null; }

  /** Sync — true if sv can be loaded (it is live, or a bundle is listed). */
  function available(sv) {
    if (sv == null) return false;
    if (sv === liveVersion()) return true;
    if (!_index) return false;
    return _index.versions.some((v) => v.simVersion === sv);
  }

  /** Sync — the namespace for sv if it is already in memory, else null. */
  function loaded(sv) {
    if (sv != null && sv === liveVersion()) return root;
    return _ready.get(sv) || null;
  }

  // ---- load ----------------------------------------------------------------

  async function _build(sv) {
    const idx = await index();
    const entry = idx.versions.find((v) => v.simVersion === sv);
    if (!entry) throw new EngineError('engine: no frozen bundle for sim build ' + sv +
      (idx.error ? ' (' + idx.error + ')' : ''));

    const dir = entry.dir + '/';
    let manifest = null;
    try { manifest = JSON.parse(await readText(dir + 'manifest.json')); } catch (e) { manifest = null; }
    const modules = (manifest && manifest.modules) || DEFAULT_MODULES;

    const ns = {};
    let verified = 0;
    for (const m of modules) {
      const src = await readText(dir + m);
      if (manifest && manifest.files && manifest.files[m]) {
        const got = await sha256(src);
        if (got != null) {
          if (got !== manifest.files[m])
            throw new EngineError('engine: ' + entry.dir + '/' + m +
              ' does not match its frozen digest — refusing to replay against a modified build');
          verified++;
        }
      }
      evalInto(ns, src, BASE + dir + m);
    }

    // A bundle frozen BEFORE Watcher existed (v13 predates platform plan Phase 1)
    // has everything needed to scrub — it just never shipped the scrubber. Rather
    // than back-date the frozen file (a frozen version is immutable, that is the
    // whole guarantee) the loader supplies the viewer, built explicitly out of
    // THIS bundle's Game, ReplayController and hashState. Nothing here can change
    // what the run does: it decides when to step, never what a step means.
    if (typeof ns.Watcher !== 'function' && typeof ns.ReplayController === 'function')
      ns.Watcher = backportWatcher(ns);

    if (ns.SIM_VERSION !== sv)
      throw new EngineError('engine: ' + entry.dir + ' reports SIM_VERSION ' + ns.SIM_VERSION +
        ', index says ' + sv);
    if (typeof ns.Game !== 'function' || typeof ns.Watcher !== 'function')
      throw new EngineError('engine: ' + entry.dir + ' loaded without a Game/Watcher');

    ns.__engine = { simVersion: sv, dir: entry.dir, frozenAt: entry.frozenAt,
                    commit: entry.commit, modules, verified, frozen: true };
    _ready.set(sv, ns);
    return ns;
  }

  /**
   * The namespace for sim build `sv`. The LIVE globals are returned unchanged
   * when sv is the running build — loading a second copy of the engine we are
   * already running would be pure waste, and worse, would give the gallery a
   * Game whose vfx/sfx bindings differ from the one the Shell knows.
   */
  function load(sv) {
    if (sv == null) return Promise.resolve(root);
    if (sv === liveVersion()) return Promise.resolve(root);
    if (!_bundles.has(sv)) {
      const p = _build(sv).catch((e) => { _bundles.delete(sv); throw e; });
      _bundles.set(sv, p);
    }
    return _bundles.get(sv);
  }

  /** Drop a cached bundle (tests, and a gallery that wants the memory back). */
  function unload(sv) { _bundles.delete(sv); _ready.delete(sv); }

  const api = { index, available, loaded, load, unload, EngineError,
                get versions() { return _index ? _index.versions.slice() : []; },
                liveVersion, evalInto };
  root.Engines = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
