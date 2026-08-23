/* ============================================================================
 * replay.js — deterministic replay: record a run into a tiny token, re-sim it
 *             bit-identically (live re-render, offline clip render, or server
 *             verify). Built on the determinism contract in sim.js.
 * ----------------------------------------------------------------------------
 *  TOKEN  (JSON, ~tens of KB):
 *    { v:1, sv:<SIM_VERSION>, seed:<uint32>, steps:<int>,
 *      inputs:   [ [playStep, keymask, mouseX, mouseY, fire], ... ], // CHANGE keyframes
 *      buys:     [ [playStep, skillId], ... ],                       // in purchase order
 *      toolUses: [ [playStep, toolSlot, col, row], ... ],            // one-shot actions
 *      meta:     {...} }
 *
 *  A token describes exactly ONE run: recording stops at the first terminal
 *  state, because a chained run would need a second seed the token cannot hold.
 *
 *  inputs are CHANGE KEYFRAMES indexed by the PLAYING-step ordinal (each held
 *  until the next keyframe). This is naturally run-length-encoded: a player's
 *  keys + aim are constant between input events, so idle/steady stretches cost
 *  one entry. keymask bits: w=1 a=2 s=4 d=8 space=16, tool0..5=32..1024,
 *  wep0..3=2048..16384 (current weapon slot, one-hot).
 *
 *      RECORD                                   REPLAY (a controller — A2)
 *      ──────                                   ─────────────────────────
 *      game._onStep ─▶ capture input/step       game.controller = ReplayController
 *      game.on('buy') ─▶ record buy             tick(): feed input/step + buys + flow
 *      Recorder.token() ─▶ {seed,inputs,buys}   reuses step()/runHeadless untouched
 *
 *  DETERMINISM: seed + per-step inputs + per-layer buys ⇒ identical RNG draw
 *  sequence ⇒ identical hashState. The golden-token test asserts exactly this.
 *
 *  NOTE: mouseX/mouseY are stored full-precision (aim must be bit-identical, so
 *  rounding here would desync). Quantizing aim AT THE SOURCE (Shell + bot) to
 *  shrink share tokens is a deferred size optimization, not a correctness issue.
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const KEY = { w: 1, a: 2, s: 4, d: 8, space: 16,
    tool0: 32, tool1: 64, tool2: 128, tool3: 256, tool4: 512, tool5: 1024,
    wep0: 2048, wep1: 4096, wep2: 8192, wep3: 16384,
  };
  const TOOL_MASK = KEY.tool0 | KEY.tool1 | KEY.tool2 | KEY.tool3 | KEY.tool4 | KEY.tool5;
  const WEP_MASK  = KEY.wep0 | KEY.wep1 | KEY.wep2 | KEY.wep3;

  // -------------------------------------------------------------------------
  //  Recorder — attach BEFORE startRun; produces a token after the run ends.
  // -------------------------------------------------------------------------
  class Recorder {
    constructor(game) {
      this.game = game;
      this.inputs = [];
      this.buys = [];
      this.toolUses = [];              // [playStep, toolSlot, col, row] — one-shot actions
      this.steps = 0;                 // playing-step ordinal
      this._pk = -1; this._pmx = NaN; this._pmy = NaN; this._pf = -1; this._pt = -2;
      this._active = false;
      this._curStep = 0;              // ordinal of the step currently executing
      // Buys happen between steps (in the tree overlay), so they are stamped
      // with `steps` — the ordinal of the NEXT playing step, which is exactly
      // what ReplayController.playStep reads while the tree is open.
      this._onBuy = (d) => { if (this._active) this.buys.push([this.steps, d.id]); };
      this._onTerraform = (d) => {
        if (!this._active) return;
        const tool = TOOL_BY_ID[d.tool];
        if (!tool) return;            // 'purgeChain' is a consequence, not an action
        // Stamp with _curStep, NOT `steps`: _capture has already advanced
        // `steps` past this one by the time update() emits the event, and a
        // one-step-late replay shifts the RNG stream out of alignment.
        this.toolUses.push([this._curStep, TOOLS.indexOf(tool), d.col, d.row]);
      };
      // A token carries ONE seed, so it can only describe ONE run. The bot
      // chains straight into a fresh (randomly seeded) run on death, which used
      // to keep appending unreproducible input to the same token.
      this._onEnd = () => this.stop();
    }

    start() {
      this._active = true;
      this.game.on('buy', this._onBuy);
      this.game.on('terraform', this._onTerraform);
      this.game.on('gameOver', this._onEnd);
      this.game.on('victory', this._onEnd);
      this.game._onStep = (g) => this._capture(g);
      return this;
    }

    stop() { this._active = false; if (this.game._onStep) this.game._onStep = null; return this; }

    _capture(g) {
      this._curStep = this.steps;
      const i = g.input, k = i.keys || {};
      const ts = i.toolSlot != null ? i.toolSlot : -1;
      const tMask = ts >= 0 && ts < 6 ? (KEY.tool0 << ts) : 0;
      const wsIn = i.weaponSlot != null ? i.weaponSlot : 0;
      const wMask = wsIn >= 0 && wsIn < 4 ? (KEY.wep0 << wsIn) : KEY.wep0;
      const mask = (k.w ? KEY.w : 0) | (k.a ? KEY.a : 0) | (k.s ? KEY.s : 0)
                 | (k.d ? KEY.d : 0) | (k.space ? KEY.space : 0) | tMask | wMask;
      const mx = i.mouseX, my = i.mouseY, f = i.firing ? 1 : 0;
      if (mask !== this._pk || mx !== this._pmx || my !== this._pmy || f !== this._pf) {
        this.inputs.push([this.steps, mask, mx, my, f]);
        this._pk = mask; this._pmx = mx; this._pmy = my; this._pf = f;
      }
      this.steps++;
    }

    token(meta) {
      return {
        v: 1,
        sv: (root.SIM_VERSION != null ? root.SIM_VERSION : null),
        seed: (this.game._seed >>> 0),
        steps: this.steps,
        inputs: this.inputs,
        buys: this.buys,
        toolUses: this.toolUses,
        meta: meta || {},
      };
    }
  }

  // -------------------------------------------------------------------------
  //  ReplayController — drop into game.controller and run headless/live. Drives
  //  flow (start → buys+descend → stop) and feeds recorded input each step.
  // -------------------------------------------------------------------------
  class ReplayController {
    constructor(token) {
      validateToken(token);
      this.token = token;
      this.ptr = 0;                   // index into token.inputs
      this.buyPtr = 0;                // index into token.buys (monotonic)
      this.playStep = 0;              // current playing-step ordinal
      this.cur = [0, 0, 0, 0, 0];     // last applied keyframe
      this.started = false;
      this.done = false;
    }

    // True once every recorded playing step has been fed. Callers drive the
    // loop off this rather than a frame count: the recording may have spent
    // extra physical steps paused in the skill tree (which advance no playing
    // step at all), so "same number of frames" and "same number of steps" are
    // different things and only the second one reproduces the run.
    get finished() {
      return this.done || this.playStep >= (this.token.steps || 0);
    }

    tick(game) {
      if (this.done) return;
      const st = game.state;
      if (st === 'gameover' || st === 'victory') { this.done = true; return; }

      if (st === 'title') {
        if (this.started) { this.done = true; return; }
        game.useSeed(this.token.seed);   // inject recorded seed; core seeds at startRun
        game.startRun();
        this.started = true;
        // state is now 'playing' — fall through to feed this step's input
      }

      // Buys are applied straight from the token at the step they were
      // recorded. The tree is a sim pause, so we never need to enter the 'tree'
      // state to reproduce a run — replaying the purchases is enough.
      this._applyBuys(game);

      if (game.state === 'playing') {
        this._applyInput(game);
        this.playStep++;
      }
    }

    _applyInput(game) {
      const ins = this.token.inputs;
      while (this.ptr < ins.length && ins[this.ptr][0] <= this.playStep) {
        this.cur = ins[this.ptr]; this.ptr++;
      }
      const mask = this.cur[1];
      const k = game.input.keys;
      k.w = !!(mask & KEY.w); k.a = !!(mask & KEY.a); k.s = !!(mask & KEY.s);
      k.d = !!(mask & KEY.d); k.space = !!(mask & KEY.space);
      game.input.mouseX = this.cur[2];
      game.input.mouseY = this.cur[3];
      game.input.firing = !!this.cur[4];
      // decode tool slot from keymask
      const tm = mask & TOOL_MASK;
      if (tm) {
        for (let t = 0; t < 6; t++) {
          if (tm & (KEY.tool0 << t)) { game.input.toolSlot = t; game.toolSlot = t; break; }
        }
      } else {
        game.input.toolSlot = -1;
        game.toolSlot = -1;
      }
      // decode weapon slot from keymask (no bits set -> default weapon 0)
      let wep = 0;
      const wm = mask & WEP_MASK;
      if (wm) for (let t = 0; t < 4; t++) {
        if (wm & (KEY.wep0 << t)) { wep = t; break; }
      }
      game.input.weaponSlot = wep;
      // apply recorded tool uses for this step
      const uses = this.token.toolUses;
      if (uses) {
        for (let i = 0; i < uses.length; i++) {
          if (uses[i][0] === this.playStep) {
            game.input.toolApply = true;
            break;
          }
        }
      }
    }

    // Apply every buy stamped at or before the current step, once each. (The
    // old version re-ran the WHOLE list on every tree entry, over-levelling the
    // build on the second visit.)
    _applyBuys(game) {
      const defs = root.SKILL_DEFS;
      if (!defs) return;
      const byId = {};
      defs.forEach((d) => (byId[d.id] = d));
      const stub = { classList: { add() {}, remove() {} }, offsetWidth: 0 };
      const buys = this.token.buys;
      while (this.buyPtr < buys.length && buys[this.buyPtr][0] <= this.playStep) {
        const id = buys[this.buyPtr][1];
        if (byId[id]) game.buyNode(byId[id], stub);
        this.buyPtr++;
      }
    }
  }

  // -------------------------------------------------------------------------
  //  Token validation (CQ3) — refuse a malformed or stale token rather than
  //  silently rendering a wrong clip.
  // -------------------------------------------------------------------------
  function validateToken(t) {
    if (!t || typeof t !== 'object') throw new ReplayError('token: not an object');
    if (t.v !== 1) throw new ReplayError('token: unsupported version v=' + t.v);
    if (!Array.isArray(t.inputs) || !Array.isArray(t.buys))
      throw new ReplayError('token: inputs/buys missing');
    if (!(t.seed >= 0)) throw new ReplayError('token: bad seed');
    const sv = root.SIM_VERSION;
    if (sv != null && t.sv != null && t.sv !== sv)
      throw new ReplayError('token: stale sim version (token sv=' + t.sv + ', engine=' + sv +
        ') — recorded on a different game build, would re-sim wrong');
    return true;
  }

  class ReplayError extends Error { constructor(m) { super(m); this.name = 'ReplayError'; } }

  // Convenience: replay a token headlessly to its terminal state and return the
  // final hashState. Used by the golden-token test and (later) server verify.
  function simulate(game, token, slackSteps) {
    const ctrl = new ReplayController(token);
    game.controller = ctrl;
    game.headless = true;
    game._stopHeadless = false;
    game.state = 'title';
    // +slack covers the title step and any tree pauses the replay itself takes.
    const cap = (token.steps || 0) + (token.buys.length) + (slackSteps || 64);
    for (let i = 0; i < cap && !ctrl.finished; i++) game.step(1 / 60);
    return root.hashState(game);
  }

  const api = { Recorder, ReplayController, validateToken, ReplayError, simulate };
  for (const k in api) root[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
