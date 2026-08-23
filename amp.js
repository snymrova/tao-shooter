/* ============================================================================
 * amp.js — Actions Per Minute (AMP) + Mastery model for Tao Shooter
 * ----------------------------------------------------------------------------
 * AMP is the headline player-skill signal: a StarCraft-style activity rate.
 * This module is PURE OBSERVATION — it never mutates game state. It is used in
 * two ways:
 *
 *   1) A live rolling tracker (window.AMP.create()) the game samples each frame
 *      while playing. It exposes .rawAPM and .eAPM (effective, de-jittered) for
 *      the HUD and the Director, and remembers .peakEAPM for the run summary.
 *
 *   2) Stateless scoring helpers (window.AMP.mastery / .rank) that turn a run's
 *      aggregate metrics into a 0-100 Mastery score and a tier name. Telemetry
 *      calls these at run-finish.
 *
 * An "action" is a deliberate input EDGE (not a held frame):
 *   - move    : the WASD direction signature changed
 *   - fire    : firing went idle -> active (the intent to shoot; auto-volleys
 *               while held are NOT counted, so fire-rate skills can't inflate AMP)
 *   - dash    : a dash was activated
 *   - aim     : the aim vector swung past a threshold (flick / re-target)
 *
 * eAPM applies a short per-channel debounce so mashing / jitter can't inflate
 * the number — mirroring StarCraft's EPM vs APM. eAPM is the honest headline.
 * ========================================================================== */
(function () {
  'use strict';

  // Resolve the global root the way sim.js does so this module loads DOM-free in
  // a Worker (self) and in Node (globalThis) — the headless test suite could not
  // load it while it referenced `window` directly, which left the one system
  // allowed to write difficulty back into gameplay with zero test coverage.
  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const WINDOW_SEC   = 10;     // rolling window for live APM
  const WARMUP_SEC   = 3;      // s: floor the rate divisor so early bursts don't explode
  const MOVE_DEBOUNCE = 0.12;  // s: ignore move re-flips faster than this (eAPM)
  const AIM_DEBOUNCE  = 0.12;  // s: ignore aim micro-corrections (eAPM)
  const AIM_SWING     = 0.45;  // rad: aim delta that counts as a re-target

  function moveSig(keys) {
    // 4-bit signature of the current WASD intent
    return (keys.w ? 1 : 0) | (keys.a ? 2 : 0) | (keys.s ? 4 : 0) | (keys.d ? 8 : 0);
  }
  function angDelta(a, b) {
    let d = Math.abs(a - b) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  }
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  class Tracker {
    constructor() { this.reset(); }
    reset() {
      this._t = 0;                 // run clock (s)
      this._raw = [];              // timestamps of every action edge
      this._eff = [];              // timestamps of de-jittered actions
      this._prevMove = 0;
      this._prevFiring = false;
      this._prevDash = 0;
      this._prevAim = 0;
      this._lastEff = { move: -1, fire: -1, dash: -1, aim: -1 };
      this.rawAPM = 0;
      this.eAPM = 0;
      this.peakEAPM = 0;
    }

    // Called every frame while state === 'playing'. Pure read of game.input/player.
    sample(game, dt) {
      this._t += dt;
      const t = this._t;
      const keys = game.input.keys || {};
      const p = game.player;

      // --- detect action edges ---
      const sig = moveSig(keys);
      if (sig !== this._prevMove) { this._edge('move', t); this._prevMove = sig; }

      const firing = !!game.input.firing;
      if (firing && !this._prevFiring) this._edge('fire', t);
      this._prevFiring = firing;

      if (p.dashActive > 0 && this._prevDash <= 0) this._edge('dash', t);
      this._prevDash = p.dashActive;

      const aim = Math.atan2(p.aimy, p.aimx);
      if (angDelta(aim, this._prevAim) >= AIM_SWING) { this._edge('aim', t); this._prevAim = aim; }

      // --- prune window & recompute rates ---
      const cutoff = t - WINDOW_SEC;
      while (this._raw.length && this._raw[0] < cutoff) this._raw.shift();
      while (this._eff.length && this._eff[0] < cutoff) this._eff.shift();
      // divisor = elapsed window, but floored at WARMUP_SEC so the first couple
      // of seconds (tiny denominator) can't blow the rate up to nonsense values.
      const span = Math.max(Math.min(t, WINDOW_SEC), WARMUP_SEC);
      this.rawAPM = (this._raw.length / span) * 60;
      this.eAPM   = (this._eff.length / span) * 60;
      if (t >= WARMUP_SEC && this.eAPM > this.peakEAPM) this.peakEAPM = this.eAPM;
    }

    _edge(type, t) {
      this._raw.push(t);
      const deb = (type === 'move') ? MOVE_DEBOUNCE : (type === 'aim') ? AIM_DEBOUNCE : 0;
      if (deb === 0 || t - this._lastEff[type] >= deb) {
        this._eff.push(t);
        this._lastEff[type] = t;
      }
    }
  }

  // ---- distinct skill categories invested in (build diversity) ----
  function diversity(finalSkills) {
    const defs = root.SKILL_DEFS;
    if (!defs) return 0;
    const cats = new Set(), invested = new Set();
    defs.forEach((d) => {
      const c = d.cat || 'misc';
      cats.add(c);
      if (finalSkills && finalSkills[d.id] > 0) invested.add(c);
    });
    return cats.size ? invested.size / cats.size : 0;
  }

  // ---- Mastery score (0-100) from a run's aggregate metrics ----
  // Inputs are normalized against "good play" target bands; weights sum to 1.
  // Bands recalibrated 2026-08-22 after roadmap steps 1-3 (wider Director
  // range, weapon archetypes, chaos events) shifted the distributions
  // (6-seed skill-sweep batches):
  //   - accuracy: multi-pellet weapons count every pellet as a shot, so the
  //     blended connect rate is structurally lower (fan ~0.13 even when used
  //     well); the old 0.60 target became unreachable.
  //   - kills/min: skill-1.0 bot best is ~36 post-chaos (was ~16 pre-step-1);
  //     the old 60 target under-credited even excellent play.
  //   - survival: 30-40-enemy hordes mean everyone spends more time near
  //     threats; the 0.5-floor band saturated (all bots scored 0.92+). The
  //     narrow 0.70->0.98 band restores discrimination.
  //   - eAPM: raised slightly for the faster pace; still a human-scale target
  //     (the bot's ~520 is inhuman and pins this at 1.0 by design).
  const W = { acc: 0.22, surv: 0.20, apm: 0.18, kpm: 0.15, div: 0.10, territory: 0.15 };
  function mastery(s) {
    const n = {
      acc:       clamp01((s.accuracy || 0) / 0.45),           // 45% connect rate = full marks
      surv:      clamp01(((s.survival || 0) - 0.70) / 0.28),  // 70%->98% danger-free
      apm:       clamp01((s.eAPMpeak || 0) / 180),            // 180 eAPM = full marks
      kpm:       clamp01((s.killsPerMin || 0) / 36),          // 36 kills/min = full marks
      div:       clamp01(s.diversity || 0),
      territory: clamp01(s.territoryFrac || 0),
    };
    const score = 100 * (n.acc*W.acc + n.surv*W.surv + n.apm*W.apm +
                         n.kpm*W.kpm + n.div*W.div + n.territory*W.territory);
    return Math.round(score);
  }

  const RANKS = [
    { min: 0,  name: 'Initiate'  },
    { min: 25, name: 'Adept'     },
    { min: 45, name: 'Disciple'  },
    { min: 62, name: 'Master'    },
    { min: 78, name: 'Sage'      },
    { min: 90, name: 'Ascendant' },
  ];
  function rank(score) {
    let r = RANKS[0].name;
    for (const tier of RANKS) if (score >= tier.min) r = tier.name;
    return r;
  }

  const api = { create: () => new Tracker(), Tracker, mastery, rank, diversity, RANKS, WINDOW_SEC };
  root.AMP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
