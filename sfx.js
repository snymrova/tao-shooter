/* ============================================================================
 * sfx.js — procedural Web Audio for Tao Shooter (beautification Phase S)
 * ----------------------------------------------------------------------------
 * STRICTLY presentation, the audio mirror of vfx.js:
 *   - subscribes to the sim event bus and only ever READS the sim
 *   - all randomness comes from fxrand (the render stream) — never RNG(), so
 *     seeded runs and replay tokens are untouched (the determinism keystone)
 *   - loaded by the Shell only; headless/batch runs never construct it
 *   - the AudioContext is created on the first user gesture (autoplay policy);
 *     until then every play request is silently dropped
 *
 * NATURAL / SPIRITUAL MATHEMATICS — the entire palette derives from three
 * numbers; there is not one arbitrary frequency or duration in this file:
 *
 *   1. Root 108 Hz. 108 is the sacred count of Taoist and Buddhist tradition
 *      (108 prayer beads, 108 movements of the tai chi long form), and
 *      108 x 4 = 432 Hz, the "natural tuning" A. Every pitch is a small-ratio
 *      step away from 108.
 *
 *   2. The Chinese pentatonic (gong shang jue zhi yu) in just intonation:
 *      ratios 1, 9/8, 5/4, 3/2, 5/3 — small whole numbers, the scale of
 *      traditional Taoist music. All melodic movement walks this ladder
 *      (degHz), so any two overlapping game sounds are consonant by
 *      construction: harmony is structural, not tuned by hand.
 *
 *   3. The golden ratio PHI = (1+sqrt(5))/2 = 1.618...
 *        - envelopes: decay = attack x PHI^3; long tails release at 1/PHI
 *        - the echo bus: delay 1/PHI s (0.618 s), feedback 1/PHI^2 (0.382)
 *        - the "golden interval" f -> f*PHI (~833 cents) is deliberately NOT
 *          on the pentatonic ladder. It is reserved for danger — chaos
 *          surges, defeat — so dissonance itself carries information.
 *        - Fibonacci numbers 1 1 2 3 5 8 (the integer shadow of PHI) are the
 *          scale-degree sequences of the victory arpeggio and anchor shimmer.
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const fxr = (a, b) => (root.fxrand ? root.fxrand(a, b) : a + Math.random() * (b - a));

  const PHI  = (1 + Math.sqrt(5)) / 2;   // 1.618...
  const IPHI = 1 / PHI;                  // 0.618...
  const ROOT = 108;                      // Hz — see header
  const PENT = [1, 9/8, 5/4, 3/2, 5/3];  // just Chinese pentatonic

  // Scale degree -> frequency. deg 0 = 108 Hz; +5 degrees = +1 octave.
  const degHz = (deg) => {
    const d = ((deg % 5) + 5) % 5;
    return ROOT * Math.pow(2, Math.floor(deg / 5)) * PENT[d];
  };

  // Weapon index -> shot pitch degree (all high on the ladder, near 432 Hz).
  const WEAPON_DEG = [10, 12, 13, 11];   // tao, fan, lance, seeker

  const MAX_VOICES = 24;                 // hard cap on simultaneously live voices
  const MUTE_KEY = 'taoshooter.muted';

  class Sfx {
    constructor() {
      this.ctx = null;                   // created on first user gesture
      this.master = null;
      this.echoSend = null;              // golden echo bus for big events
      this.voices = 0;
      this.muted = false;
      try { this.muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}
      this._next = {};                   // per-kind throttle: earliest next start time
      this._noiseBuf = null;             // shared white-noise buffer
      this._purifyDeg = 0;               // purify-cascade ladder position
      this._purifyLast = 0;
      this._game = null;
      // Offline rendering (studio/render.js). An OfflineAudioContext's clock
      // does not advance until startRendering(), so a mixer driven by
      // ctx.currentTime would pile the entire soundtrack onto t=0. In offline
      // mode the caller sets _simT to the run's own elapsed time before each
      // step and every voice is scheduled against THAT. Same graph, same
      // numbers, deterministic timing instead of wall-clock timing.
      this.offline = false;
      this._simT = null;                 // sim clock (s) while rendering offline
      this._ends = null;                 // offline voice end times (onended never fires in time)
    }

    // opts.headless: skip the global unlock / mute-hotkey listeners (used by
    // forRecording, whose Sfx must never touch the page or the speakers).
    attach(game, opts) {
      if (!game || !game.on) return this;
      this._game = game;

      if (!(opts && opts.headless)) {
        // Autoplay policy: the context can only start from a user gesture.
        const unlock = () => this._ensureCtx();
        root.addEventListener('pointerdown', unlock, { capture: true });
        root.addEventListener('keydown', unlock, { capture: true });

        root.addEventListener('keydown', (e) => {
          if ((e.key === 'm' || e.key === 'M') && !e.repeat) this.toggleMute();
        });
      }

      game.on('shotFired',       (d) => this._shot(d));
      game.on('hit',             (d) => this._hit(d));
      game.on('kill',            (d) => this._kill(d));
      game.on('bossSpawn',       () => this._boss());
      game.on('bossWindup',      () => this._bossWindup());
      game.on('bossEnrage',      () => this._bossEnrage());
      game.on('seedLand',        () => this._seedLand());
      game.on('dash',            ()  => this._dash());
      game.on('contact',         (d) => this._hurt(d.dmg));
      game.on('playerHit',       (d) => this._hurt(d.dmg));
      game.on('terrainDamage',   ()  => this._sizzle());
      game.on('anchorDestroyed', (d) => this._anchorBoom(d));
      game.on('chaos',           ()  => this._chaosAlarm());
      game.on('terraform',       (d) => this._terraform(d));
      game.on('reaction',        (d) => this._reaction(d));
      game.on('buy',             ()  => this._buy());
      game.on('victory',         ()  => this._victory());
      game.on('gameOver',        ()  => this._defeat());
      game.on('gameStart',       ()  => { this._purifyDeg = 0; this._gong(); });
      game.on('treeClosed',      ()  => this._descend());
      return this;
    }

    toggleMute() {
      this.muted = !this.muted;
      try { localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0'); } catch (e) {}
      // Flash the vfx banner if present (render-side courtesy, no coupling).
      const vfx = root.shell && root.shell.vfx;
      if (vfx) vfx.banner = { text: this.muted ? 'SOUND OFF' : 'SOUND ON',
                              sub: 'M toggles', color: '#9ad6b0',
                              life: 1.2, maxLife: 1.2 };
      if (!this.muted) this._ensureCtx();
    }

    // ---- context / bus ------------------------------------------------------
    _ensureCtx() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this._buildGraph(ctx, ctx.destination);
      if (ctx.state === 'suspended') ctx.resume();
    }

    // Off-screen mixer for the highlight clip: shares the live context (already
    // unlocked by the gesture that started the run) but owns its own
    // master/echo bus routed into a MediaStreamAudioDestinationNode, so the
    // re-render is captured by the recorder and never reaches the speakers.
    // Exposes .stream (add its tracks to the recorder) and .master (disconnect
    // when done). Inherits the live mute state; the caller checks that first.
    static forRecording(liveSfx, game) {
      if (!liveSfx || !liveSfx.ctx) return null;
      const s = new Sfx();
      s.muted = false;                       // caller only asks when live is audible
      const sink = liveSfx.ctx.createMediaStreamDestination();
      s._buildGraph(liveSfx.ctx, sink);
      s.stream = sink.stream;
      s._sink = sink;
      return s.attach(game, { headless: true });
    }

    // The audible sibling of forRecording, for the gallery's Watch: a second
    // mixer on the SAME context (already unlocked by the gesture that started
    // the live run) bound to the REPLAY game and routed to the speakers.
    // Two mixers rather than re-pointing the live one, because a rewind throws
    // its game away — the watcher builds a new Sfx per game and disposes it,
    // and the live game's bindings are never touched. Returns null when the
    // page has no running context or the player has muted; the caller shows a
    // silent replay rather than forcing audio on.
    static forReplay(liveSfx, game) {
      if (!liveSfx || !liveSfx.ctx || liveSfx.ctx.state !== 'running' || liveSfx.muted) return null;
      const s = new Sfx();
      s.muted = false;
      s._buildGraph(liveSfx.ctx, liveSfx.ctx.destination);
      return s.attach(game, { headless: true });
    }

    /**
     * The studio's mixer: the same graph, built into an OfflineAudioContext,
     * scheduled on the SIM clock. The caller advances `_simT` one step at a
     * time while replaying the run, then calls ctx.startRendering() once — so
     * the whole soundtrack is computed faster than real time and comes out the
     * same on every machine, which real-time capture never can.
     *
     * Not muted, never attached to the page: an offline context has no
     * speakers to reach.
     */
    static forOffline(ctx, game) {
      const s = new Sfx();
      s.muted = false;
      s.offline = true;
      s._ends = [];
      s._simT = 0;
      s._buildGraph(ctx, ctx.destination);
      return s.attach(game, { headless: true });
    }

    // Unhook a forRecording/forReplay mixer from the shared context. The Sfx
    // itself is garbage after this; build a new one for the next game.
    dispose() {
      try { if (this.master) this.master.disconnect(); } catch (e) {}
      try { if (this._sink) this._sink.disconnect(); } catch (e) {}
      this.master = null; this._sink = null; this._game = null;
    }

    // Builds master → compressor → sink, the golden echo bus, and the shared
    // noise buffer on ctx. Shared by the live path (sink = ctx.destination) and
    // the recording path (sink = MediaStreamAudioDestinationNode).
    _buildGraph(ctx, sink) {
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();   // safety limiter
      comp.threshold.value = -18; comp.knee.value = 24;
      comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.25;
      comp.connect(sink);

      this.master = ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(comp);

      // Golden echo bus: delay 1/PHI s, feedback 1/PHI^2, darkened each pass.
      const delay = ctx.createDelay(1.0); delay.delayTime.value = IPHI;
      const fb = ctx.createGain(); fb.gain.value = IPHI * IPHI;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = degHz(10);
      delay.connect(lp); lp.connect(fb); fb.connect(delay);
      this.echoSend = ctx.createGain(); this.echoSend.gain.value = 1;
      this.echoSend.connect(delay); delay.connect(this.master);

      // Shared noise buffer (1 s), filled from the RENDER random stream.
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = fxr(-1, 1);
      this._noiseBuf = buf;
    }

    /**
     * The clock every voice is scheduled against: the sim's own elapsed time
     * when rendering offline, the audio context's otherwise. One accessor, so
     * a new voice cannot accidentally schedule on the wrong one.
     */
    _now() {
      if (this._simT != null) return this._simT;
      return this.ctx ? this.ctx.currentTime : 0;
    }

    _ok(kind, minGap) {
      if (!this.ctx || this.muted) return false;
      if (!this.offline && this.ctx.state !== 'running') return false;
      const t = this._now();
      // Offline, onended fires during rendering rather than during scheduling,
      // so voices are counted by their scheduled end instead.
      if (this.offline && this._ends) {
        let live = 0;
        for (let i = 0; i < this._ends.length; i++) if (this._ends[i] > t) this._ends[live++] = this._ends[i];
        this._ends.length = live;
        this.voices = live;
      }
      if (kind && minGap) {
        if ((this._next[kind] || 0) > t) return false;
        this._next[kind] = t + minGap;
      }
      return true;
    }

    _claim(node, endT) {                 // voice accounting via onended
      this.voices++;
      if (this.offline) { if (this._ends && endT != null) this._ends.push(endT); return; }
      node.onended = () => { this.voices = Math.max(0, this.voices - 1); };
    }

    // Oscillator voice with a PHI envelope: decay = attack * PHI^3 by default.
    // o: {type, f0, f1, peak, attack, decay, at, dest}
    _tone(o) {
      const ctx = this.ctx, t0 = this._now() + (o.at || 0);
      const attack = o.attack != null ? o.attack : 0.008;
      const decay  = o.decay  != null ? o.decay  : attack * PHI * PHI * PHI;
      const osc = ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f0, t0);
      if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t0 + attack + decay);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(o.peak, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
      osc.connect(g); g.connect(o.dest || this.master);
      osc.start(t0); osc.stop(t0 + attack + decay + 0.02);
      this._claim(osc, t0 + attack + decay + 0.02);
    }

    // Filtered noise voice. o: {dur, type, f0, f1, Q, peak, attack, at, dest}
    _noise(o) {
      const ctx = this.ctx, t0 = this._now() + (o.at || 0);
      const dur = o.dur, attack = o.attack != null ? o.attack : dur * (1 - IPHI);
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuf; src.loop = true;
      src.playbackRate.value = fxr(0.94, 1.06);
      const f = ctx.createBiquadFilter();
      f.type = o.type || 'bandpass'; f.Q.value = o.Q || 1;
      f.frequency.setValueAtTime(o.f0, t0);
      if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(o.peak, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(o.dest || this.master);
      src.start(t0); src.stop(t0 + dur + 0.02);
      this._claim(src, t0 + dur + 0.02);
    }

    // ---- event sounds -------------------------------------------------------

    _shot(d) {
      if (!this._ok('shot', 0.045)) return;
      const game = this._game;
      const deg = WEAPON_DEG[(game && game.weapon) || 0] || WEAPON_DEG[0];
      const f = degHz(deg) * fxr(0.97, 1.03);
      // Pluck that falls by the golden interval — bright attack, quick fade.
      this._tone({ type: 'triangle', f0: f, f1: f * IPHI, peak: 0.10, attack: 0.004 });
      this._noise({ dur: 0.035, type: 'highpass', f0: f * 4, peak: 0.025, attack: 0.002 });
    }

    _hit(d) {
      if (d.killed) return;              // the kill sound owns that moment
      if (d.target === 'anchor') {
        if (!this._ok('ahit', 0.06)) return;
        // Inharmonic clang: two partials a golden interval apart (gong metal).
        const f = degHz(5) * fxr(0.98, 1.02);
        this._tone({ type: 'sine', f0: f,       peak: 0.09, attack: 0.003, decay: 0.10 });
        this._tone({ type: 'sine', f0: f * PHI, peak: 0.05, attack: 0.003, decay: 0.07 });
        return;
      }
      if (!this._ok('hit', 0.05)) return;
      this._tone({ type: 'sine', f0: degHz(3), f1: degHz(3) * 0.4,
                   peak: 0.06, attack: 0.003, decay: 0.05 });
    }

    _kill(d) {
      if (!this._ok('kill', 0.04)) return;
      // Combo climbs the pentatonic ladder — each streak kill a step higher.
      const deg = 8 + Math.min(d.combo || 0, 12);
      const f = degHz(deg) * fxr(0.98, 1.02);
      this._tone({ type: 'triangle', f0: f, f1: f * 2, peak: 0.12, attack: 0.004, decay: 0.09 });
      this._noise({ dur: 0.07, type: 'bandpass', f0: f * 2, f1: f, Q: 1.2,
                    peak: 0.10, attack: 0.004 });
      if (d.elite) this._tone({ type: 'sine', f0: ROOT / 2, f1: ROOT / 4,
                                peak: 0.20, attack: 0.006, decay: 0.30 });
    }

    _boss() {
      if (!this._ok('boss', 0.5)) return;
      // Guardian wake: sub-root drone with an octave rise — the only voice
      // below the root in the whole palette, so it reads as "something bigger".
      this._tone({ type: 'sine', f0: ROOT / 4, f1: ROOT / 2, peak: 0.28, attack: 0.05, decay: 1.2 });
      this._tone({ type: 'triangle', f0: ROOT / 2, f1: ROOT, peak: 0.14, attack: 0.10, decay: 0.9 });
    }

    // Enrage: the wake drone again, a fifth up and half as long — the same
    // voice saying the same thing faster, which is exactly what changed.
    _bossEnrage() {
      if (!this._ok('bossEnrage', 0.5)) return;
      this._tone({ type: 'sine', f0: ROOT / 2, f1: ROOT * PHI, peak: 0.24, attack: 0.03, decay: 0.7 });
      this._tone({ type: 'triangle', f0: ROOT, f1: ROOT * 2, peak: 0.12, attack: 0.06, decay: 0.5 });
    }

    _bossWindup() {
      if (!this._ok('bossWindup', 0.2)) return;
      this._tone({ type: 'sawtooth', f0: ROOT, f1: ROOT * 2, peak: 0.10, attack: 0.02, decay: 0.40 });
    }
    _seedLand() {
      if (!this._ok('seedLand', 0.08)) return;
      this._noise({ dur: 0.12, type: 'lowpass', f0: 600, f1: 200, Q: 0.8, peak: 0.07, attack: 0.005 });
    }

    _dash() {
      if (!this._ok('dash', 0.10)) return;
      const dur = 0.22;
      this._noise({ dur, type: 'bandpass', f0: degHz(2), f1: degHz(9), Q: 1.4,
                    peak: 0.09, attack: dur * (1 - IPHI) });
    }

    _hurt(dmg) {
      if (!this._ok('hurt', 0.15)) return;
      const peak = Math.min(0.16, 0.07 + (dmg || 0) * 0.006);
      // Octave fall back to the root — grounded, not shrill.
      this._tone({ type: 'sawtooth', f0: degHz(5), f1: ROOT, peak,
                   attack: 0.006, decay: 0.16 });
      this._tone({ type: 'sine', f0: ROOT / 2, peak: peak * 0.8,
                   attack: 0.006, decay: 0.12 });
    }

    _sizzle() {
      if (!this._ok('sizzle', 0.30)) return;
      this._noise({ dur: 0.08, type: 'highpass', f0: degHz(15), peak: 0.03, attack: 0.01 });
    }

    _anchorBoom(d) {
      if (!this._ok('boom', 0.10)) return;
      const tier = (d && d.tier) || 1;
      const peak = 0.25 + tier * 0.06;
      // Deep two-octave fall into the echo bus...
      this._tone({ type: 'sine', f0: ROOT, f1: ROOT / 4, peak,
                   attack: 0.01, decay: 0.9, dest: this.echoSend });
      this._noise({ dur: 0.5, type: 'lowpass', f0: degHz(7), f1: degHz(0),
                    peak: peak * 0.7, attack: 0.01 });
      // ...then a Fibonacci shimmer rising out of the blast, accelerating
      // toward its end the way phi-spirals tighten (gap shrinks by 1/PHI).
      const fib = [1, 1, 2, 3, 5, 8];
      let at = 0.18, gap = 0.14;
      for (let i = 0; i < fib.length; i++) {
        this._tone({ type: 'triangle', f0: degHz(10 + fib[i]), peak: 0.07,
                     attack: 0.006, decay: 0.22, at, dest: this.echoSend });
        at += gap; gap *= IPHI;
      }
    }

    _chaosAlarm() {
      if (!this._ok('chaos', 0.50)) return;
      // The golden interval, off the pentatonic ladder on purpose: danger
      // is the one thing allowed to sound dissonant.
      const f = degHz(10);
      for (let i = 0; i < 2; i++) {
        this._tone({ type: 'square', f0: f,        peak: 0.06, attack: 0.008, decay: 0.10, at: i * 0.26 });
        this._tone({ type: 'square', f0: f * IPHI, peak: 0.06, attack: 0.008, decay: 0.14, at: i * 0.26 + 0.12 });
      }
    }

    _terraform(d) {
      const t = this._now();
      if (d.tool === 'purify' || d.tool === 'purgeChain') {
        if (!this._ok('purify', 0.05)) return;
        // Cascade: successive purifies within a breath climb the ladder.
        if (t - this._purifyLast > 0.4) this._purifyDeg = 0;
        this._purifyLast = t;
        const f = degHz(12 + Math.min(this._purifyDeg++, 8));
        this._tone({ type: 'sine', f0: f, peak: 0.06, attack: 0.004, decay: 0.14 });
      } else {
        if (!this._ok('tool', 0.08)) return;
        this._tone({ type: 'triangle', f0: degHz(6), f1: degHz(4),
                     peak: 0.05, attack: 0.005, decay: 0.08 });
      }
    }

    // Passive purification (item 13): water meeting corruption with no player
    // action. Deliberately NOT the tool's rising cascade — one fixed low degree,
    // quiet, so it reads as the land doing it rather than as your input.
    _reaction(d) {
      if (d.effect !== 'purify') return;
      if (!this._ok('reaction', 0.18)) return;
      this._tone({ type: 'sine', f0: degHz(8), peak: 0.035, attack: 0.02, decay: 0.30 });
    }

    // "held" (item 21): a hit left the player on a sliver and they lived through
    // the next five seconds. One warm tone and its just fifth, slow into the
    // echo — relief, not a fanfare. The fanfare belongs to victory.
    held() {
      if (!this._ok('held', 2.0)) return;
      this._tone({ type: 'sine',     f0: degHz(5),       peak: 0.13, attack: 0.09,
                   decay: 1.4, dest: this.echoSend });
      this._tone({ type: 'triangle', f0: degHz(5) * 1.5, peak: 0.05, attack: 0.16,
                   decay: 1.1, dest: this.echoSend });
    }

    _buy() {
      if (!this._ok('buy', 0.10)) return;
      // Rising just fifth (3/2) — the first pentatonic generator.
      this._tone({ type: 'triangle', f0: degHz(10), peak: 0.09, attack: 0.005, decay: 0.16 });
      this._tone({ type: 'triangle', f0: degHz(13), peak: 0.09, attack: 0.005, decay: 0.22, at: 0.09 });
    }

    _victory() {
      if (!this._ok('end', 0.50)) return;
      // Fibonacci degrees rising through the ladder, ringing into the echo.
      const fib = [1, 1, 2, 3, 5, 8];
      for (let i = 0; i < fib.length; i++) {
        this._tone({ type: 'triangle', f0: degHz(5 + fib[i]), peak: 0.12,
                     attack: 0.008, decay: 0.5, at: i * 0.145, dest: this.echoSend });
      }
      this._tone({ type: 'sine', f0: ROOT, peak: 0.15, attack: 0.02, decay: 1.6,
                   at: fib.length * 0.145, dest: this.echoSend });
    }

    _defeat() {
      if (!this._ok('end', 0.50)) return;
      // Falling by golden intervals — each step 1/PHI of the last, unresolved.
      const f = degHz(5);
      this._tone({ type: 'sine', f0: f,               peak: 0.12, attack: 0.02, decay: 0.5 });
      this._tone({ type: 'sine', f0: f * IPHI,        peak: 0.12, attack: 0.02, decay: 0.6, at: 0.38 });
      this._tone({ type: 'sine', f0: f * IPHI * IPHI, peak: 0.12, attack: 0.02, decay: 1.2,
                   at: 0.76, dest: this.echoSend });
    }

    _gong() {
      if (!this._ok('gong', 0.50)) return;
      // Run-start gong: root + golden-ratio partials (inharmonic, gong-like),
      // long PHI-shaped tail through the echo.
      this._tone({ type: 'sine', f0: ROOT,             peak: 0.16, attack: 0.01, decay: 1.4, dest: this.echoSend });
      this._tone({ type: 'sine', f0: ROOT * PHI,       peak: 0.08, attack: 0.01, decay: 1.0, dest: this.echoSend });
      this._tone({ type: 'sine', f0: ROOT * PHI * PHI, peak: 0.04, attack: 0.01, decay: 0.7, dest: this.echoSend });
    }

    _descend() {
      if (!this._ok('ui', 0.20)) return;
      this._noise({ dur: 0.3, type: 'bandpass', f0: degHz(10), f1: degHz(3), Q: 1.2,
                    peak: 0.07, attack: 0.04 });
    }
  }

  const SFX = { create: () => new Sfx(), Sfx, PHI, ROOT, PENT, degHz };
  if (typeof module !== 'undefined' && module.exports) module.exports = SFX;
  root.SFX = SFX;
})();
