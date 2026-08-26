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

  // ---- build focus: depth in one way, plus one step outside it ----
  // This used to measure the OPPOSITE of what the tree pays for. It returned
  // the fraction of skill categories a run touched, while sim.js pays a focus
  // dividend for DEPTH (+1%/level in the deepest category, capped) plus a flat
  // bonus for a single point spent elsewhere — so the arithmetically optimal
  // build scored badly on the one metric named after build shape, and the game
  // said two different things about what a good build is. It also barely
  // discriminated: over a 30-run probe (skills 1/0.6/0.3) the old value was
  // pinned at 1.000 in 23 of them.
  // Same shape and same ceiling as the dividend, and the split between the two
  // halves is the dividend's own 10:4, read off sim.js so a retune there moves
  // the score with it.
  function focus(finalSkills) {
    const defs = root.SKILL_DEFS;
    if (!defs || !finalSkills) return 0;
    const byCat = {};
    let total = 0;
    defs.forEach((d) => {
      const lvl = finalSkills[d.id] || 0;
      if (lvl > 0) {
        const c = d.cat || 'misc';
        byCat[c] = (byCat[c] || 0) + lvl;
        total += lvl;
      }
    });
    let deep = 0;
    for (const c in byCat) if (byCat[c] > deep) deep = byCat[c];
    const cap    = root.DIVIDEND_CAP   != null ? root.DIVIDEND_CAP   : 10;
    const depth  = (root.DIVIDEND_DEPTH  != null ? root.DIVIDEND_DEPTH  : 0.01) * cap;
    const splash =  root.DIVIDEND_SPLASH != null ? root.DIVIDEND_SPLASH : 0.04;
    const wOpen  = splash / (depth + splash);
    return (1 - wOpen) * clamp01(deep / cap) + wOpen * (total > deep ? 1 : 0);
  }

  // ---- Mastery score (0-100) from a run's aggregate metrics ----
  // Inputs are normalized against "good play" target bands; weights sum to 1.
  // Bands recalibrated 2026-08-23 for the shield-v7 arc (purify-first anchor
  // gating moved the median win from 28-102s to ~150-200s; 10-seed skill-sweep
  // probe on the new arc):
  //   - survival: objective play keeps everyone away from danger for long
  //     purify stretches — the 0.70->0.98 band saturated again (all bots
  //     0.93-1.00). The 0.85->0.98 band restores discrimination.
  //   - kills/min: long terraform phases dilute combat; batch averages fell
  //     36 -> ~23-28, so 36 under-credited good play. Full marks at 30.
  //   - accuracy: unchanged — observed 0.11-0.59 (avg 0.31) spreads well
  //     across the 0.45 band (multi-pellet fan still counts every pellet).
  //   - eAPM: unchanged, still a human-scale target (bot ~900 pins it at 1.0
  //     by design).
  //
  // Reweighted 2026-08-26 (experience plan Phase 2): the game's objective is
  // purify-first restraint, and the score should say so. Activity (apm) and
  // body count (kpm) drop from 0.33 of the score to 0.18; the freed 0.15 goes
  // to `grace` — how much ground the run healed per minute, and how little it
  // bled doing it. Bands from a 30-run headless probe (skills 1/0.6/0.3):
  // purified tiles/min 190-530 (300 = full), damageTaken 0-240 (200 = none).
  //
  // Renamed and redefined 2026-08-27: `div` (breadth of categories touched)
  // became `focus` (depth in one, plus a step outside), same 0.10 weight. The
  // weight was never the problem — the metric was measuring the opposite of
  // what the tree rewards. See focus() above.
  const W = { acc: 0.22, surv: 0.20, apm: 0.08, kpm: 0.10, grace: 0.15, focus: 0.10, territory: 0.15 };
  function grace(s) {
    const perMin = (s.durationSec || 0) > 0 ? (s.purifiedTiles || 0) / ((s.durationSec) / 60) : 0;
    const healed = clamp01(perMin / 300);
    const unbled = clamp01(1 - (s.damageTaken || 0) / 200);
    return 0.5 * healed + 0.5 * unbled;
  }
  function mastery(s) {
    const n = {
      acc:       clamp01((s.accuracy || 0) / 0.45),           // 45% connect rate = full marks
      surv:      clamp01(((s.survival || 0) - 0.85) / 0.13),  // 85%->98% danger-free
      apm:       clamp01((s.eAPMpeak || 0) / 180),            // 180 eAPM = full marks
      kpm:       clamp01((s.killsPerMin || 0) / 30),          // 30 kills/min = full marks
      grace:     s.grace != null ? clamp01(s.grace) : grace(s),
      focus:     clamp01(s.focus || 0),
      territory: clamp01(s.territoryFrac || 0),
    };
    const score = 100 * (n.acc*W.acc + n.surv*W.surv + n.apm*W.apm + n.kpm*W.kpm +
                         n.grace*W.grace + n.focus*W.focus + n.territory*W.territory);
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

  const api = { create: () => new Tracker(), Tracker, mastery, grace, rank, focus, RANKS, WINDOW_SEC, W };
  root.AMP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
