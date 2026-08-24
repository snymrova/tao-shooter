/* ============================================================================
 * director.js — Adaptive Match Pacing (the flow Director) for Tao Shooter
 * ----------------------------------------------------------------------------
 * The ONE system allowed to write difficulty back into gameplay (telemetry and
 * amp stay read-only observers). It keeps each player in the "flow channel" —
 * challenge matched to current ability — instead of a fixed per-layer ramp.
 *
 * Each frame it reads how the player is doing (HP, nearby threat, combo, how
 * recently they were hit) and steers a smoothed `intensity` in [0,1]. That maps
 * to a bounded difficulty vector the game reads when spawning:
 *
 *     difficulty = { spawnMin, spawnMax, maxConcurrent, hpScale, speedScale }
 *
 * Fairness rules (non-negotiable):
 *   - hard min/max clamps: DDA can neither trivialize nor brick a run
 *   - GRACE: when HP is low or the player was just hit, intensity is pulled down
 *     — never spike difficulty right after a near-death
 *   - changes are smoothed (rate-limited), never jerky
 *   - intensity is logged to telemetry samples for audit / replay
 *
 * Deterministic: reads only game state (no RNG), so seeded headless runs stay
 * reproducible. Tune & regression-test via harness.batch() across bot skills.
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

  const BASE_CONCURRENT = 8;  // baseline concurrent-enemy budget (one owner, not two)
  const SMOOTH_TAU   = 3.0;   // s: how fast intensity eases toward its target
  const GRACE_HP     = 0.30;  // below this HP fraction → ease off (anti-frustration)
  const RECENT_HIT   = 2.5;   // s: window after taking damage where we ease off
  const THREAT_NEAR  = 170;   // px: enemy this close counts toward threat
  const SHOT_NEAR    = 90;    // px: enemy bullet this close counts toward threat
  // --- chaos events (step 3 of the pacing roadmap) ---
  // Residual saturation after the actuator widening is structural: a healthy
  // player rides near max intensity. Chaos events SPEND that pressure as
  // discrete bursts instead of letting it pin the KPI. The Director only
  // DECIDES (deterministic: state + timers, no RNG); sim.js executes the
  // spawns because those draw RNG.
  const CHAOS_INTENSITY  = 0.80;  // intensity above this accumulates heat
  const CHAOS_ARM        = 5.0;   // s of sustained heat to arm an event
  const CHAOS_CD         = 22.0;  // s minimum between events
  const CHAOS_INITIAL_CD = 25.0;  // calm opening: no chaos in the first ~25s
  // --- momentum: kill-conversion evidence gates the push side ---
  // hpFrac alone can't tell a dominating player from a struggling one who
  // merely kites well: at low bot skill the Director pinned intensity at 1.0
  // against full-HP players with 0.15 accuracy (and fed them chaos surges)
  // because "healthy" read as "coasting". Combo is the competence signal that
  // is already plain game state: it only runs while kills convert (3.5s
  // refresh). An EMA of it says whether the player has been converting lately;
  // low momentum caps how hard the Director may push, high momentum is the
  // status quo. Grace/fairness rules still apply after the cap.
  //
  // Asymmetric + opportunity-scaled: a dead combo is only evidence of weakness
  // while there are enemies to kill. A flat EMA of combo (first cut) also
  // decayed during anchor-purify phases where the skill=1 bot had cleared the
  // field, and the cap fed back (softer spawns -> fewer kills -> softer still):
  // the reference arc collapsed (avgInt 0.85 -> 0.69, chaos 3.4 -> 0.8/run,
  // median win 103 -> 94s) — the same failure that sank the hpFrac*0.75
  // variant. So momentum recovers fast on kills and decays slowly, scaled by
  // how many enemies are actually present.
  const MOMENTUM_UP_TAU   = 3.0;   // s: recovery when kills convert
  const MOMENTUM_DOWN_TAU = 15.0;  // s: decay at full opportunity
  const MOMENTUM_OPP_ENEMIES = 8;  // enemy count that means "full opportunity"
  const MOMENTUM_CAP_LO = 0.55;  // target ceiling at zero momentum (no chaos: < 0.80)
  // --- income floor: easing must cost pressure, not progression ---
  // Tao has exactly two sources: kills (scaled by combo) and anchor kills.
  // Kill income is throughput-limited by the field size, and the field size is
  // an actuator: maxConcurrent falls to 3 at full easing vs a BASE_CONCURRENT
  // baseline. So easing a struggling player also starved the Tao that buys the
  // skills they need — the Director punished exactly who it was helping, and
  // the seed-4 trace showed 180s at maximum easing still shield-gated. Paying
  // out per kill in inverse proportion to the field cap keeps progression pace
  // roughly flat while pressure drops. Only ever a bonus (>= 1), and only
  // below the neutral cap, so intensity >= 0.5 arcs are untouched.
  const TAO_RELIEF_MAX = 2.5;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => clamp(v, 0, 1);

  class Director {
    constructor() {
      this.intensity = 0.5;
      this.target = 0.5;
      this._recentHit = 0;
      this._prevHp = 1;
      this._gameClock = 0;
      this._escalationBaseline = 0;
      this._momentum = 0.5;
      this._baseConcurrent = BASE_CONCURRENT;
      this._chaosHeat = 0;
      this._chaosCd = CHAOS_INITIAL_CD;
      this._chaosCount = 0;
      this.pendingChaos = null;
      this.difficulty = {
        spawnMin: 0.25, spawnMax: 0.6, maxConcurrent: 7, hpScale: 1, speedScale: 1,
        taoScale: 1,
      };
    }

    // Call on each new run. Baseline is fixed for single-map zone control.
    reset() {
      this.intensity = 0.5;
      this.target = 0.5;
      this._recentHit = 0;
      this._baseConcurrent = BASE_CONCURRENT;   // fixed baseline for zone control
      this._prevHp = 1;
      this._gameClock = 0;           // track run duration for escalation
      this._escalationBaseline = 0;  // slowly increases over time
      this._momentum = 0.5;          // neutral start, like intensity
      this._chaosHeat = 0;
      this._chaosCd = CHAOS_INITIAL_CD;
      this._chaosCount = 0;
      this.pendingChaos = null;
      this._apply();
    }

    update(game, dt) {
      const p = game.player;
      const hpFrac = p.maxHp ? p.hp / p.maxHp : 1;

      // time-based escalation. Ramp sized to the run arc: shield v7 moved the
      // median win to ~150-200s, so the old 600s ramp never got past ~0.3 —
      // 300s means a typical run traverses most of it and a stalled run tops out.
      this._gameClock += dt;
      this._escalationBaseline = clamp01(this._gameClock / 300);

      // detect "just got hit" (deterministic; no event needed)
      if (hpFrac < this._prevHp - 0.0001) this._recentHit = RECENT_HIT;
      else if (this._recentHit > 0) this._recentHit -= dt;
      this._prevHp = hpFrac;

      // --- threat in the immediate vicinity ---
      let near = 0;
      for (const e of game.enemies) {
        const dx = e.x - p.x, dy = e.y - p.y;
        if (dx * dx + dy * dy < THREAT_NEAR * THREAT_NEAR) near += 1;
      }
      for (const s of game.enemyShots) {
        const dx = s.x - p.x, dy = s.y - p.y;
        if (dx * dx + dy * dy < SHOT_NEAR * SHOT_NEAR) near += 1.5;
      }
      const threatNorm = clamp01(near / 6);
      const comboNorm = clamp01((game.combo || 0) / 12);

      // The pre-shield "corruption pressure" term was retired 2026-08-23.
      // It read (1 - clean) as ambient challenge, which fit full-map spread;
      // under the shield-v7 anchor-gated spread the map sits 70-95% clean and
      // the term was a ~0.01-0.05 no-op. Recalibrating it against the win
      // threshold failed in BOTH directions on 20-seed A/B batches: as added
      // pressure it hit players exactly when they were behind on territory
      // (and intensity also drives corruptionSpeed), turning deficits into
      // death spirals; as relief it subsidized rushes (median win 144s→112s,
      // min 43s). Objective standing is not a fair intensity input here.

      // comfort: high HP + low threat + running combo = coasting → push harder.
      // (A hpFrac*0.75 "headroom" variant was tried and rejected 2026-08-23:
      // it dropped the skill=1 median win to 99s, far under the 150-200s band.
      // An unhurt player riding max intensity is by design — chaos events
      // spend that pressure; humans, unlike the bot, take hits and get grace.)
      let target = clamp01(hpFrac - threatNorm * 0.5 + comboNorm * 0.2
                         + this._escalationBaseline * 0.25);

      // --- momentum cap: coasting requires converting, not just surviving ---
      const converting = clamp01((game.combo || 0) / 4);
      if (converting >= this._momentum) {
        this._momentum += (converting - this._momentum) * clamp01(dt / MOMENTUM_UP_TAU);
      } else {
        const opportunity = clamp01(game.enemies.length / MOMENTUM_OPP_ENEMIES);
        this._momentum += (converting - this._momentum) * clamp01(dt / MOMENTUM_DOWN_TAU) * opportunity;
      }
      target = Math.min(target, MOMENTUM_CAP_LO + (1 - MOMENTUM_CAP_LO) * this._momentum);

      // --- fairness / grace ---
      if (hpFrac < GRACE_HP) target = Math.min(target, 0.30);
      if (this._recentHit > 0) target *= 0.7;
      this.target = target;

      // smooth (rate-limited) toward target
      const k = clamp01(dt / SMOOTH_TAU);
      this.intensity += (target - this.intensity) * k;

      // --- chaos events: sustained high intensity arms a burst ---
      // Heat only builds OUTSIDE grace (same fairness rules as everything
      // else): a low-HP or just-hit player never eats a surge. Heat bleeds
      // off twice as fast as it builds so a brief spike can't arm one.
      if (this._chaosCd > 0) this._chaosCd -= dt;
      if (this.intensity > CHAOS_INTENSITY && hpFrac >= GRACE_HP && this._recentHit <= 0) {
        this._chaosHeat += dt;
      } else {
        this._chaosHeat = Math.max(0, this._chaosHeat - dt * 2);
      }
      if (!this.pendingChaos && this._chaosCd <= 0 && this._chaosHeat >= CHAOS_ARM) {
        // deterministic cycle: surge, surge, elite
        const kind = (this._chaosCount % 3 === 2) ? 'elite' : 'surge';
        this.pendingChaos = { kind };
        this._chaosCount++;
        this._chaosHeat = 0;
        this._chaosCd = CHAOS_CD;
      }
      this._apply();
    }

    // Sim calls this once per step in its spawn section: returns the pending
    // chaos event (and clears it) or null. Keeping the handoff explicit means
    // the Director stays the only difficulty decider while never touching RNG.
    consumeChaos() {
      const c = this.pendingChaos;
      this.pendingChaos = null;
      return c;
    }

    _apply() {
      const f = (this.intensity - 0.5) * 2;   // [-1, 1]
      const d = this.difficulty;
      // Actuator ranges widened after batch telemetry showed the Director
      // pinned at max intensity ~70% of every run (saturation KPI) while peak
      // enemies sat at exactly the old cap of 12 — it wanted more difficulty
      // than these ranges could express. Pace comes from count + speed, not HP
      // sponginess, so hpScale keeps its narrow band.
      d.spawnMin = clamp(0.25 - f * 0.20, 0.05, 0.50);
      d.spawnMax = clamp(0.60 - f * 0.45, 0.12, 1.10);
      if (d.spawnMax < d.spawnMin + 0.05) d.spawnMax = d.spawnMin + 0.05;
      d.maxConcurrent = Math.round(clamp(this._baseConcurrent + f * 20, 3, this._baseConcurrent + 24));
      d.taoScale = clamp(this._baseConcurrent / d.maxConcurrent, 1, TAO_RELIEF_MAX);
      d.hpScale = clamp(1 + f * 0.12, 0.90, 1.15);
      d.speedScale = clamp(1 + f * 0.22, 0.92, 1.25);
      d.corruptionSpeed = clamp(0.3 + f * 0.4, 0.2, 1.3);
      d.escalationLevel = this._escalationBaseline || 0;
    }
  }

  const api = { create: () => new Director(), Director };
  root.Director = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
