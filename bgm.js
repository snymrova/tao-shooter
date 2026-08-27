/* ============================================================================
 * bgm.js — adaptive generative music for Tao Shooter
 * ----------------------------------------------------------------------------
 * STRICTLY presentation, the companion of sfx.js:
 *   - only ever READS the sim (state, director intensity, corruption count,
 *     player HP, boss, living anchors) and listens to the event bus
 *   - all randomness comes from fxrand (the render stream) — never RNG(), so
 *     seeded runs and replay tokens are untouched
 *   - shares the Sfx AudioContext + master bus, so it obeys the same autoplay
 *     unlock, the M mute key, the safety compressor, and every recorder that
 *     already taps sfx.master. B toggles music alone.
 *   - loaded by the Shell only; headless/batch runs never construct it
 *
 * The music is not a track — it is a small instrument that the game plays.
 * Same three numbers as sfx.js (108 Hz root, just pentatonic, PHI), so any
 * note here is consonant with any game sound by construction.
 *
 *   LAYERS (each a gain lane into a shared bus)
 *     breath   root drone (108 + fifth) through a lowpass. Always present.
 *              cutoff = how CLEAN the map is: corruption darkens the drone.
 *     pulse    8th-note pentatonic ostinato. Volume = Director intensity.
 *              register rises one scale degree per anchor destroyed — the
 *              world literally brightens as it is purified.
 *     melody   sparse random walk on the ladder, density = intensity;
 *              chaos events (surge/etc.) spike density for ~6 s.
 *     danger   the golden interval (ROOT*PHI — deliberately OFF the ladder),
 *              rising with low HP and while the Guardian lives. Dissonance
 *              carries information, exactly as in sfx.js.
 *     drum     low noise thump on the beat while the Guardian lives.
 *
 *   TEMPO      72 -> 72*PHI = 116.5 BPM as intensity goes 0 -> 1.
 *
 *   PHASES     title: breath only, quiet    tree (upgrades): breath + melody
 *              playing: everything          victory: pulse/melody swell then
 *              fade, drone opens up         gameover: everything falls to a
 *              sub-octave drone and fades
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const fxr = (a, b) => (root.fxrand ? root.fxrand(a, b) : a + Math.random() * (b - a));
  const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;

  const PHI  = (1 + Math.sqrt(5)) / 2;
  const IPHI = 1 / PHI;
  const ROOT = 108;
  const PENT = [1, 9/8, 5/4, 3/2, 5/3];
  const degHz = (deg) => {
    const d = ((deg % 5) + 5) % 5;
    return ROOT * Math.pow(2, Math.floor(deg / 5)) * PENT[d];
  };

  const BPM_LO = 72;                  // calm
  const BPM_HI = 72 * PHI;            // 116.5 — max intensity
  const LOOKAHEAD = 0.40;             // s of notes scheduled ahead of currentTime (rides out a ~400 ms stall)
  const POLL = 0.25;                  // s between sim reads
  const BUS_GAIN = 0.36;              // music under the SFX (sfx.master is 0.5)
  const KEY = 'taoshooter.bgm';

  // 8-step ostinato on scale degrees (relative to the register). The shape is
  // the Fibonacci shadow again: steps of 1,1,2,3 up and back.
  const OSTINATO = [0, 1, 2, 4, 7, 4, 2, 1];

  class Bgm {
    constructor() {
      this.sfx = null; this.game = null;
      this.ctx = null; this.bus = null;
      this.lanes = null;                // {breath,pulse,melody,danger,drum}
      this.enabled = true;
      try { this.enabled = localStorage.getItem(KEY) !== '0'; } catch (e) {}
      // smoothed musical parameters
      this.p = { intensity: 0.5, clean: 1, hp: 1, boss: 0, rage: 0, register: 0, surge: 0,
                 rest: 0, phase: 'title' };
      this._pollT = 0;
      this._nextBeat = 0; this._step = 0;
      this._melDeg = 12;                // melody walk position (near 432 Hz)
      this._anchorsTotal = 0;
      this._endT = -1;                  // ctx time the run ended, for fades
    }

    attach(game, sfx, opts) {
      if (!game || !game.on) return this;
      this.game = game; this.sfx = sfx || null;
      if (!(opts && opts.headless)) {
        root.addEventListener('keydown', (e) => {
          if ((e.key === 'b' || e.key === 'B') && !e.repeat) this.toggle();
        });
      }
      game.on('gameStart', () => {
        this._anchorsTotal = game.world && game.world.livingAnchors ? game.world.livingAnchors() : 0;
        this._endT = -1; this._step = 0; this._melDeg = 12; this.p.surge = 0;
      });
      game.on('chaos',    (d) => { this.p.surge = Math.min(1, this.p.surge + 0.6 + 0.4 * (d && d.intensity || 0)); });
      game.on('victory',  () => { this._end('victory'); });
      game.on('gameOver', () => { this._end('gameover'); });
      return this;
    }

    toggle() {
      this.enabled = !this.enabled;
      try { localStorage.setItem(KEY, this.enabled ? '1' : '0'); } catch (e) {}
      const vfx = root.shell && root.shell.vfx;
      if (vfx) vfx.banner = { text: this.enabled ? 'MUSIC ON' : 'MUSIC OFF',
                              sub: 'B toggles', color: '#9ad6b0', life: 1.2, maxLife: 1.2 };
    }

    // ---- graph ---------------------------------------------------------------
    _build(ctx, dest) {
      this.ctx = ctx;
      this.bus = ctx.createGain(); this.bus.gain.value = 0; this.bus.connect(dest);
      const lane = (g) => { const n = ctx.createGain(); n.gain.value = g; n.connect(this.bus); return n; };
      this.lanes = { breath: lane(1), pulse: lane(0), melody: lane(0), danger: lane(0), drum: lane(0) };

      // breath: root + fifth, slow detune wobble, shared lowpass
      this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.7;
      this.lp.frequency.value = degHz(10);
      this.lp.connect(this.lanes.breath);
      this.droneRoot = this._osc('sine', ROOT, 0.10, this.lp);
      this.droneFifth = this._osc('triangle', ROOT * 1.5, 0.035, this.lp);
      const lfo = ctx.createOscillator(); lfo.frequency.value = IPHI / 4;   // one breath ≈ 6.5 s
      const lfoG = ctx.createGain(); lfoG.gain.value = 1.2;                 // ±1.2 Hz on the fifth
      lfo.connect(lfoG); lfoG.connect(this.droneFifth.osc.frequency); lfo.start();

      // danger: golden interval, off the ladder
      this.droneGold = this._osc('sine', ROOT * PHI, 0.08, this.lanes.danger);

      this._nextBeat = this._now() + 0.1;
    }

    _osc(type, f, gain, dest) {
      const osc = this.ctx.createOscillator(); osc.type = type; osc.frequency.value = f;
      const g = this.ctx.createGain(); g.gain.value = gain;
      osc.connect(g); g.connect(dest); osc.start();
      return { osc, g };
    }

    // one-shot pluck, scheduled at absolute ctx time t0 (own voice — does not
    // spend the Sfx voice budget)
    _pluck(t0, f, peak, decay, dest, type) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator(); osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.006 + decay);
      osc.connect(g); g.connect(dest);
      osc.start(t0); osc.stop(t0 + decay + 0.03);
    }

    _thump(t0, dest) {
      const ctx = this.ctx, dur = 0.16;
      const src = ctx.createBufferSource(); src.buffer = this.sfx._noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(degHz(5), t0);
      f.frequency.exponentialRampToValueAtTime(degHz(0), t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.5, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t0); src.stop(t0 + dur + 0.02);
    }

    // ---- state -----------------------------------------------------------------
    _end(kind) {
      this.p.phase = kind;
      if (this.ctx) this._endT = this._now();
    }

    _poll() {
      const g = this.game, p = this.p;
      if (g.state === 'playing' || g.state === 'tree') p.phase = g.state;
      else if (g.state === 'title') p.phase = 'title';
      const dir = g.director;
      p.intensityT = dir ? clamp01(dir.intensity) : 0.5;
      // territory clean % (the HUD number): ~97% at start, typically 80-95%
      // mid-run. Fully open at 100% clean, fully muffled at 70% clean.
      if (g.cleanPercent != null) p.cleanT = clamp01((g.cleanPercent - 0.7) / 0.3);
      const w = g.world;
      if (w && w.livingAnchors) p.register = Math.max(0, this._anchorsTotal - w.livingAnchors());
      p.hpT = g.player ? clamp01(g.player.hp / Math.max(1, g.player.maxHp)) : 1;
      p.bossT = g.boss ? 1 : 0;
      // The Keeper's sub-50% enrage doubles the drum lane (quarters -> eighths)
      // and leans on it a little harder. Same threshold the sim emits on, read
      // off the boss itself so the music cannot drift out of step with it.
      p.rageT = (g.boss && g.boss.enraged) ? 1 : 0;
      // Rest (experience plan item 17): every anchor is down, so the run's
      // last stretch is tending, not fighting. The ostinato steps back and the
      // breath opens — the calmest minute of the run gets to sound like one.
      p.restT = (p.phase === 'playing' && w && w.livingAnchors && this._anchorsTotal > 0
                 && w.livingAnchors() === 0) ? 1 : 0;
    }

    _smooth(dt) {
      const p = this.p, k = 1 - Math.exp(-dt / 1.5);      // ~1.5 s ease
      p.intensity += ((p.intensityT != null ? p.intensityT : 0.5) - p.intensity) * k;
      p.clean     += ((p.cleanT != null ? p.cleanT : 1) - p.clean) * k;
      p.hp        += ((p.hpT != null ? p.hpT : 1) - p.hp) * k;
      p.boss      += ((p.bossT || 0) - p.boss) * k;
      p.rage      += ((p.rageT || 0) - p.rage) * k;
      p.rest      += ((p.restT || 0) - p.rest) * k;
      p.surge      = Math.max(0, p.surge - dt / 6);
    }

    // ---- per-frame -------------------------------------------------------------
    /**
     * The score's clock. Offline (studio/render.js) the mixer carries the sim's
     * elapsed time and the sequencer schedules against that, so the music lands
     * on the same beats on every machine; live, it is the audio context's.
     * Read through the Sfx because the two must never disagree — the drum and
     * the kill that cues it are on one timeline or the piece is not in time.
     */
    _now() {
      const s = this.sfx;
      if (s && s._simT != null) return s._simT;
      return this.ctx ? this.ctx.currentTime : 0;
    }

    tick(dt) {
      const sfx = this.sfx;
      if (!sfx || !sfx.ctx) return;
      if (!sfx.offline && sfx.ctx.state !== 'running') return;
      if (!this.ctx) this._build(sfx.ctx, sfx.master);
      const ctx = this.ctx, now = this._now(), p = this.p;

      this._pollT -= dt;
      if (this._pollT <= 0) { this._pollT = POLL; this._poll(); }
      this._smooth(dt);

      // ---- continuous controls (setTargetAtTime: click-free) ----
      const tc = 0.12;
      const on = this.enabled && !sfx.muted;
      let fade = 1;
      if (this._endT >= 0) {
        const e = now - this._endT;
        fade = p.phase === 'victory' ? clamp01(1 - (e - 3) / 4)           // swell 3 s, then fade over 4
                                     : clamp01(1 - e / 5);               // fall away over 5 s
      }
      const phaseGain = p.phase === 'title' ? 0.45 : 1;
      this.bus.gain.setTargetAtTime(on ? BUS_GAIN * phaseGain * fade : 0, now, tc);

      const playing = p.phase === 'playing';
      const surge = p.surge;
      const dark = 1 - p.clean;
      // breath cutoff: clean map ≈ 864 Hz open, fully corrupted ≈ 243 Hz muffled
      // rest opens the breath the rest of the way, on top of whatever the map
      // has earned: with the sources gone the drone stops being muffled
      const cut = degHz(6) * Math.pow(degHz(15) / degHz(6), clamp01(p.clean + 0.35 * p.rest));
      this.lp.frequency.setTargetAtTime(cut, now, 0.3);
      // gameover: drone falls a sub-octave; victory: it opens up
      const rootF = p.phase === 'gameover' ? ROOT / 2 : ROOT;
      this.droneRoot.osc.frequency.setTargetAtTime(rootF, now, 0.6);
      this.droneFifth.osc.frequency.setTargetAtTime(rootF * 1.5, now, 0.6);
      this.droneFifth.g.gain.setTargetAtTime(p.phase === 'victory' ? 0.07 : 0.035, now, 0.5);

      const L = this.lanes;
      const pulseG = playing ? (0.15 + 0.85 * p.intensity) * (1 - 0.35 * dark) * (1 - 0.8 * p.rest)
                             : (p.phase === 'victory' ? 1 : 0);
      L.pulse.gain.setTargetAtTime(pulseG, now, tc);
      L.melody.gain.setTargetAtTime((playing || p.phase === 'tree' || p.phase === 'victory') ? 1 : 0, now, tc);
      const dangerG = playing ? clamp01((0.4 - p.hp) / 0.4) * 0.8 + p.boss * 0.6 + dark * dark * 0.3
                              : (p.phase === 'gameover' ? 0.9 : 0);
      L.danger.gain.setTargetAtTime(Math.min(1.2, dangerG), now, 0.4);
      L.drum.gain.setTargetAtTime(playing ? p.boss * (1 + 0.3 * p.rage) : 0, now, tc);
      // detune the golden drone as HP drops: the wound sharpens
      this.droneGold.osc.detune.setTargetAtTime((1 - p.hp) * 30, now, 0.5);

      // ---- sequencer ----
      if (!on) { this._nextBeat = Math.max(this._nextBeat, now); return; }
      const bpm = BPM_LO * Math.pow(BPM_HI / BPM_LO, clamp01(p.intensity + 0.15 * surge));
      const eighth = 30 / bpm;
      // Stall / hidden tab: skip the steps we missed instead of replaying them
      // as a burst. Advance in whole eighths so the 8-step grid keeps phase.
      // (Web Audio clamps a past start time to "now", so anything behind
      // currentTime would otherwise fire all at once on the next tick.)
      if (this._nextBeat < now) {
        const missed = Math.ceil((now - this._nextBeat) / eighth);
        this._nextBeat += missed * eighth;
        this._step = (this._step + missed) & 7;
      }
      while (this._nextBeat < now + LOOKAHEAD) {
        this._scheduleStep(this._nextBeat, eighth);
        this._nextBeat += eighth;
        this._step = (this._step + 1) & 7;
      }
    }

    _scheduleStep(t0, eighth) {
      const p = this.p, L = this.lanes, s = this._step;
      const active = p.phase === 'playing' || p.phase === 'victory';
      const reg = 5 + Math.min(p.register, 5);         // ostinato register rises per anchor killed

      // pulse: every 8th, accent on 1 and 5
      if (active) {
        const accent = (s === 0 || s === 4) ? 1 : 0.7;
        this._pluck(t0, degHz(reg + OSTINATO[s]), 0.07 * accent, eighth * PHI, L.pulse);
      }
      // drum: quarter notes under the Guardian, every 8th once it enrages;
      // extra 8th at high intensity before that
      if (p.boss > 0.05 && (p.rage > 0.5 || s % 2 === 0 || (p.intensity > 0.8 && s === 7)))
        this._thump(t0, L.drum);

      // melody: random walk, density = intensity (tree screen: sparse & slow)
      const tree = p.phase === 'tree';
      const density = tree ? 0.12 : clamp01(0.08 + 0.55 * p.intensity + 0.5 * p.surge);
      if ((active || tree) && fxr(0, 1) < density) {
        const r = fxr(0, 1);
        const stepDeg = r < 0.45 ? 1 : r < 0.8 ? -1 : r < 0.9 ? 2 : -2;
        this._melDeg += stepDeg;
        if (this._melDeg < 10) this._melDeg = 10 + (10 - this._melDeg);
        if (this._melDeg > 18) this._melDeg = 18 - (this._melDeg - 18);
        const reg2 = Math.min(p.register, 3);
        const dest = p.phase === 'victory' && this.sfx.echoSend ? this.sfx.echoSend : L.melody;
        const len = (tree ? 4 : 2) * eighth * PHI;
        this._pluck(t0, degHz(this._melDeg + reg2), tree ? 0.045 : 0.055, len, dest, 'sine');
      }
    }
  }

  const BGM = { create: () => new Bgm(), Bgm, BPM_LO, BPM_HI };
  if (typeof module !== 'undefined' && module.exports) module.exports = BGM;
  root.BGM = BGM;
})();
