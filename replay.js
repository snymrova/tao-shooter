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
 *  NOTE: mouseX/mouseY are stored exactly as the sim consumed them. Since D2
 *  that is already a 4 px grid (sim.js quantizes at the top of Game.update(),
 *  before the recorder seam) with full precision inside 48 px of the player —
 *  so the codec's int16 path is lossless for the grid and escapes to f32 for
 *  the deadzone. Rounding anything HERE would desync; the source is the only
 *  place a quantizer may live.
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


  // -------------------------------------------------------------------------
  //  Watcher — a token you can scrub (platform plan Phase 1, "Watch").
  // -------------------------------------------------------------------------
  //  ReplayController plays a token forward, once, at whatever rate the caller
  //  steps it. A viewer needs three more things, and none of them belong in the
  //  controller: a game to play INTO, the ability to go BACKWARDS, and the
  //  ability to cross a long distance without freezing the page.
  //
  //  BACKWARDS IS A REWIND, NOT A REVERSE. The sim has no inverse step and
  //  never will — the only honest way to reach step N is to start at 0 and take
  //  N steps. That is cheap (a 143 s run re-sims in about a second of CPU) and
  //  it is exactly the same code path that produced the run, so a scrub can
  //  never show you a state the run did not actually pass through.
  //
  //  CROSSING IS BUDGETED. seek() spends at most `budget` physical steps per
  //  call and reports whether it arrived, so the caller drives it from a rAF or
  //  a timer and the page keeps breathing:
  //
  //      while (!w.seek(target, 900)) await yieldFrame();
  //
  //  PHYSICAL vs PLAYING steps: a token is indexed by PLAYING steps, and a
  //  replay spends extra physical steps on the title step and on nothing else
  //  (the tree is a sim pause the replay never enters). The budget is spent in
  //  physical steps; progress is measured in playing steps. They differ by a
  //  handful, which is why every loop here is also bounded by a hard cap.
  // -------------------------------------------------------------------------
  class Watcher {
    /**
     * @param token   a decoded token (JSON shape) — validated on first reset()
     * @param opts.Game     Game constructor (defaults to the global)
     * @param opts.onGame   called with each freshly built game — the place to
     *                      (re)bind vfx/sfx, which cannot survive a rewind
     */
    constructor(token, opts) {
      const o = opts || {};
      this.token = token;
      this._Game = o.Game || root.Game;
      this._onGame = o.onGame || null;
      if (!this._Game) throw new ReplayError('Watcher: no Game constructor');
      this.game = null;
      this.ctrl = null;
      this.rebuilds = 0;
      this.reset();
    }

    get steps()    { return this.token.steps || 0; }
    get step()     { return this.ctrl ? this.ctrl.playStep : 0; }
    get finished() { return !!this.ctrl && this.ctrl.finished; }
    /** 0..1 — what a scrub bar draws. */
    get progress() { return this.steps ? Math.min(1, this.step / this.steps) : 0; }

    /** Throw the game away and build a new one at step 0. */
    reset() {
      const g = new this._Game({ headless: true });
      this.ctrl = new ReplayController(this.token);   // validates the token
      g.controller = this.ctrl;
      g._stopHeadless = false;
      g.state = 'title';
      this.game = g;
      this.rebuilds++;
      // Physical-step budget for one full play-through, mirroring simulate():
      // every playing step, plus the buys, plus slack for the title step.
      this._cap = this.steps + this.token.buys.length + 64;
      this._spent = 0;
      if (this._onGame) this._onGame(g);
      return g;
    }

    /**
     * Take up to `n` physical steps forward. Stops early at the end of the
     * token or a terminal state. Returns the number of steps actually taken.
     */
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

    /**
     * Move toward playing-step `target`, spending at most `budget` physical
     * steps. Returns true once there (or once the token runs out). Seeking
     * backwards rebuilds first — see the note above.
     */
    seek(target, budget) {
      const t = Math.max(0, Math.min(this.steps, target | 0));
      if (t < this.step) this.reset();
      if (t <= this.step) return true;
      const cap = budget > 0 ? budget : 600;
      for (let i = 0; i < cap; i++) {
        if (this.step >= t) return true;
        if (!this.advance(1)) return true;            // finished or capped out
      }
      return this.step >= t || this.ctrl.finished;
    }

    /** Run to the end and return the final hashState — the Phase 1 gate. */
    finish() {
      while (!this.ctrl.finished && this._spent < this._cap) this.advance(2000);
      return root.hashState(this.game);
    }
  }


  // -------------------------------------------------------------------------
  //  CODEC v2 (platform plan D1) — the wire and storage format.
  // -------------------------------------------------------------------------
  //  The JSON token stays the in-memory shape: it is what the tests read, what
  //  the debugger prints, and what ReplayController consumes. It is a terrible
  //  thing to store — 301 KB for a 131 s run before aim quantization, 139 KB
  //  after. This codec is what makes a run a database row instead of a file:
  //
  //      JSON            139.0 KB
  //      JSON + gzip      26.2 KB
  //      encode + gzip    ~11   KB      <- this
  //      ...as base64url  ~15   KB      (fits a URL, fits a POST body)
  //
  //  LAYOUT (little-endian). Every offset is byte-aligned; nothing is bit-packed,
  //  because gzip already finds that structure and unaligned reads make the
  //  decoder a place bugs hide.
  //
  //    magic   'TSR2'        4 B
  //    ver     u8            = 2
  //    sv      u8            SIM_VERSION the run was recorded on
  //    flags   u16           reserved, 0
  //    seed    u32
  //    steps   u32
  //    nInputs u32
  //    nBuys   u16
  //    nTools  u16
  //    inputs[]   varint dStep | u16 mask (bit15 = firing) | aim
  //    buys[]     varint dStep | u8 idLen | utf8 id
  //    tools[]    varint dStep | u8 slot  | u16 col | u16 row
  //    metaLen varint | utf8 JSON
  //
  //  AIM is the only clever part. Quantized aim (the 99.3% case, see
  //  sim.js AIM_QUANT) is two i16 in GRID UNITS — one quarter the magnitude,
  //  and delta-friendly. Close-range aim inside the deadzone is not on the grid
  //  and must survive verbatim or the re-sim desyncs, so it is escaped: an i16
  //  of -32768 (a grid coordinate of -131072 px, which no world can produce)
  //  followed by two f32. Buy ids are written as strings rather than indices
  //  into SKILL_DEFS deliberately — an index would silently re-point if the
  //  table were ever reordered, and a token outlives the build that wrote it.

  const MAGIC = 0x32525354;          // 'TSR2' little-endian
  const CODEC_VER = 2;
  const AIM_ESCAPE = -32768;
  const Q = (root.AIM_QUANT != null ? root.AIM_QUANT : 4);

  class Writer {
    constructor() { this.buf = new Uint8Array(1024); this.n = 0; }
    _need(k) {
      if (this.n + k <= this.buf.length) return;
      let cap = this.buf.length * 2;
      while (cap < this.n + k) cap *= 2;
      const b = new Uint8Array(cap); b.set(this.buf.subarray(0, this.n)); this.buf = b;
    }
    u8(v)  { this._need(1); this.buf[this.n++] = v & 0xff; }
    u16(v) { this._need(2); this.buf[this.n++] = v & 0xff; this.buf[this.n++] = (v >>> 8) & 0xff; }
    i16(v) { this.u16(v < 0 ? v + 0x10000 : v); }
    u32(v) { this.u16(v & 0xffff); this.u16((v >>> 16) & 0xffff); }
    f32(v) { this._need(4); new DataView(this.buf.buffer).setFloat32(this.n, v, true); this.n += 4; }
    varint(v) {
      v = v >>> 0;
      do { let b = v & 0x7f; v >>>= 7; this.u8(v ? (b | 0x80) : b); } while (v);
    }
    str(s2) {
      const bytes = utf8Encode(s2);
      this.varint(bytes.length); this._need(bytes.length);
      this.buf.set(bytes, this.n); this.n += bytes.length;
    }
    done() { return this.buf.slice(0, this.n); }
  }

  class Reader {
    constructor(bytes) { this.b = bytes; this.n = 0; this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
    u8()  { return this.b[this.n++]; }
    u16() { const v = this.b[this.n] | (this.b[this.n + 1] << 8); this.n += 2; return v; }
    i16() { const v = this.u16(); return v >= 0x8000 ? v - 0x10000 : v; }
    u32() { const v = (this.u16() | (this.u16() << 16)) >>> 0; return v; }
    f32() { const v = this.dv.getFloat32(this.n, true); this.n += 4; return v; }
    varint() {
      let v = 0, shift = 0, b;
      do { b = this.u8(); v |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80);
      return v >>> 0;
    }
    str() { const len = this.varint(); const s2 = utf8Decode(this.b.subarray(this.n, this.n + len)); this.n += len; return s2; }
  }

  function utf8Encode(s2) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s2);
    return Uint8Array.from(Buffer.from(s2, 'utf8'));
  }
  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
    return Buffer.from(bytes).toString('utf8');
  }

  const FIRE_BIT = 0x8000;   // mask bits 0..14 are keys/tools/weapons; bit15 is free

  function encode(token) {
    validateShape(token);
    const w = new Writer();
    w.u32(MAGIC);
    w.u8(CODEC_VER);
    w.u8(token.sv == null ? 0 : (token.sv & 0xff));
    w.u16(0);
    w.u32(token.seed >>> 0);
    w.u32(token.steps >>> 0);
    w.u32(token.inputs.length);
    w.u16(token.buys.length);
    w.u16((token.toolUses || []).length);

    let prev = 0;
    for (const row of token.inputs) {
      const step = row[0] | 0, mask = row[1] | 0, mx = row[2], my = row[3], fire = row[4] ? 1 : 0;
      w.varint(step - prev); prev = step;
      w.u16((mask & 0x7fff) | (fire ? FIRE_BIT : 0));
      const gx = mx / Q, gy = my / Q;
      const onGrid = Number.isInteger(gx) && Number.isInteger(gy) &&
                     gx > AIM_ESCAPE && gx < 32768 && gy >= -32768 && gy < 32768;
      if (onGrid) { w.i16(gx); w.i16(gy); }
      else { w.i16(AIM_ESCAPE); w.f32(mx); w.f32(my); }
    }
    prev = 0;
    for (const b of token.buys) { w.varint((b[0] | 0) - prev); prev = b[0] | 0; w.str(String(b[1])); }
    prev = 0;
    for (const t of (token.toolUses || [])) {
      w.varint((t[0] | 0) - prev); prev = t[0] | 0;
      w.u8(t[1] & 0xff); w.u16(t[2] | 0); w.u16(t[3] | 0);
    }
    w.str(JSON.stringify(token.meta || {}));
    return w.done();
  }

  function decode(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const r = new Reader(bytes);
    if (r.u32() !== MAGIC) throw new ReplayError('codec: bad magic (not a TSR2 token)');
    const ver = r.u8();
    if (ver !== CODEC_VER) throw new ReplayError('codec: unsupported codec version ' + ver);
    const sv = r.u8();
    r.u16();                                   // flags, reserved
    const seed = r.u32(), steps = r.u32();
    const nInputs = r.u32(), nBuys = r.u16(), nTools = r.u16();

    const inputs = new Array(nInputs);
    let prev = 0;
    for (let i = 0; i < nInputs; i++) {
      const step = prev + r.varint(); prev = step;
      const packed = r.u16();
      const mask = packed & 0x7fff, fire = (packed & FIRE_BIT) ? 1 : 0;
      const gx = r.i16();
      let mx, my;
      if (gx === AIM_ESCAPE) { mx = r.f32(); my = r.f32(); }
      else { mx = gx * Q; my = r.i16() * Q; }
      inputs[i] = [step, mask, mx, my, fire];
    }
    const buys = new Array(nBuys);
    prev = 0;
    for (let i = 0; i < nBuys; i++) { const step = prev + r.varint(); prev = step; buys[i] = [step, r.str()]; }
    const toolUses = new Array(nTools);
    prev = 0;
    for (let i = 0; i < nTools; i++) {
      const step = prev + r.varint(); prev = step;
      toolUses[i] = [step, r.u8(), r.u16(), r.u16()];
    }
    let meta = {};
    try { meta = JSON.parse(r.str()) || {}; } catch (e) { meta = {}; }
    return { v: 1, sv: sv || null, seed, steps, inputs, buys, toolUses, meta };
  }

  // Shape check for the ENCODER — deliberately not validateToken(), which also
  // enforces sim-version freshness. Encoding an old token for archival is fine;
  // only replaying one is not.
  function validateShape(t) {
    if (!t || typeof t !== 'object') throw new ReplayError('codec: not a token');
    if (!Array.isArray(t.inputs) || !Array.isArray(t.buys)) throw new ReplayError('codec: inputs/buys missing');
    if (!(t.seed >= 0)) throw new ReplayError('codec: bad seed');
    if (t.inputs.length > 0xffffffff) throw new ReplayError('codec: too many inputs');
    if (t.buys.length > 0xffff || (t.toolUses || []).length > 0xffff)
      throw new ReplayError('codec: too many buys/tool uses');
  }

  // ---- gzip + base64url ------------------------------------------------------
  // CompressionStream in the browser, zlib in node. Async either way so one call
  // site works in both; the node path resolves immediately.
  function gzip(bytes) {
    if (typeof CompressionStream !== 'undefined') {
      return new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')))
        .arrayBuffer().then((b) => new Uint8Array(b));
    }
    const zlib = _nodeZlib();
    return Promise.resolve(new Uint8Array(zlib.gzipSync(Buffer.from(bytes))));
  }
  function gunzip(bytes) {
    if (typeof DecompressionStream !== 'undefined') {
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')))
        .arrayBuffer().then((b) => new Uint8Array(b));
    }
    const zlib = _nodeZlib();
    return Promise.resolve(new Uint8Array(zlib.gunzipSync(Buffer.from(bytes))));
  }
  function _nodeZlib() {
    if (typeof require !== 'function') throw new ReplayError('codec: no gzip available in this runtime');
    return require('zlib');
  }

  function toBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = (typeof btoa !== 'undefined') ? btoa(bin) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromBase64Url(s2) {
    const b64 = s2.replace(/-/g, '+').replace(/_/g, '/');
    if (typeof atob !== 'undefined') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  const pack   = (token) => gzip(encode(token));
  const unpack = (bytes) => gunzip(bytes).then(decode);
  const packToString   = (token) => pack(token).then(toBase64Url);
  const unpackFromString = (s2) => unpack(fromBase64Url(s2));

  // Accept whatever a caller has: a token object, JSON text, packed bytes, or a
  // base64url string. Storage and links change shape over time; callers should
  // not have to care which one they were handed.
  function decodeAny(input) {
    if (input && typeof input === 'object' && !(input instanceof Uint8Array) && !(input instanceof ArrayBuffer))
      return Promise.resolve(input);
    if (input instanceof ArrayBuffer) input = new Uint8Array(input);
    if (input instanceof Uint8Array) {
      // gzip magic 1f 8b, else raw TSR2
      if (input[0] === 0x1f && input[1] === 0x8b) return unpack(input);
      return Promise.resolve(decode(input));
    }
    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (trimmed[0] === '{') return Promise.resolve(JSON.parse(trimmed));
      return unpackFromString(trimmed);
    }
    return Promise.reject(new ReplayError('codec: unrecognised token input'));
  }

  const api = { Recorder, ReplayController, Watcher, validateToken, ReplayError, simulate,
    encode, decode, pack, unpack, packToString, unpackFromString, decodeAny,
    toBase64Url, fromBase64Url, CODEC_VER };
  for (const k in api) root[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
