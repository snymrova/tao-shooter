/* ============================================================================
 * storage.js — tiny localStorage persistence for Tao Shooter
 * ----------------------------------------------------------------------------
 * Cross-run memory: personal bests, Mastery rank, and unlocked achievements.
 * This is what turns one-off runs into a progression with reasons to return.
 * Fails silently if storage is unavailable (e.g. privacy mode / file://).
 *
 *   Store.load()            -> save object (merged over defaults)
 *   Store.save(obj)         -> persist
 *   Store.recordRun(run)    -> merge a finished telemetry run, return
 *                              { save, bests:{mastery,clean,tao,apm,combo},
 *                                newAchievements:[{id,name,desc}] }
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

  const KEY = 'taoshooter.save.v1';
  const DEFAULTS = {
    bestMastery: 0, bestTao: 0, peakAPM: 0, bestCombo: 0,
    bestCleanPct: 0, bestDurationSec: 0, runs: 0, wins: 0, lastMastery: 0,
    achievements: {},   // id -> earnedAt (ms)
    hints: {},          // id -> shownAt (ms) — first-time teaching lines
    daily: { key: '', bestMastery: 0, runs: 0, wins: 0 },   // today's world only
  };
  const DAILY0 = { key: '', bestMastery: 0, runs: 0, wins: 0 };

  // Achievement catalogue — each tests a finished telemetry run object.
  const ACHIEVEMENTS = [
    { id: 'first_blood', name: 'First Step', desc: 'Finish your first run',
      test: () => true },
    { id: 'ascended',    name: 'Ascended', desc: 'Earn the Sage rank or better',
      test: (r) => (r.mastery || 0) >= 78 },
    { id: 'marksman',    name: 'Marksman', desc: 'Finish with ≥55% accuracy',
      test: (r) => (r.accuracy || 0) >= 0.55 && r.shotsFired >= 40 },
    { id: 'frenzy',      name: 'Quickening', desc: 'Peak ≥150 effective APM',
      test: (r) => (r.botStats && r.botStats.peakEAPM || 0) >= 150 },
    { id: 'untouched',   name: 'Untouched', desc: 'Survive 2 minutes taking ≤10 damage',
      test: (r) => (r.durationSec || 0) >= 120 && (r.damageTaken || 0) <= 10 },
    // Replaced 'Polymath' (invest in every category) 2026-08-27: the tree pays
    // for depth now, so an achievement paying for breadth was the game arguing
    // with itself. A capstone is the end of one commitment — 3 levels in its
    // own category before it opens — which is exactly the shape being asked for.
    { id: 'capstone',    name: 'Singular', desc: 'Buy a capstone — the end of one way',
      test: (r) => !!(r.finalSkills && (r.finalSkills.severance || r.finalSkills.wellspring)) },
    { id: 'master',      name: 'True Mastery', desc: 'Earn a Mastery score ≥75',
      test: (r) => (r.mastery || 0) >= 75 },
    // Zone control achievements
    { id: 'restorer',    name: 'Restorer', desc: 'Destroy every anchor and hold 70% territory',
      test: (r) => r.outcome === 'victory' },
    { id: 'holdfast',    name: 'Holdfast', desc: 'Hold 60%+ clean territory for a full run',
      test: (r) => (r.cleanPct || 0) >= 0.60 && (r.durationSec || 0) >= 120 },
    { id: 'purifier',    name: 'Purifier', desc: 'Purify 500 corruption tiles in one run',
      test: (r) => (r.purifiedTiles || 0) >= 500 },
    { id: 'slayer',      name: 'Uprooter', desc: 'Destroy 3 corruption anchors in one run',
      test: (r) => (r.anchorsDestroyed || 0) >= 3 },
    { id: 'survivor',    name: 'Last Stand', desc: 'Win with ≤10% HP remaining',
      test: (r) => r.outcome === 'victory' && (r.minHpFrac || 1) <= 0.10 },
  ];

  function load() {
    try {
      // localStorage is absent in Node / Workers — the catch below covers it.
      const raw = JSON.parse(root.localStorage.getItem(KEY));
      const s = Object.assign({}, DEFAULTS, raw || {});
      s.achievements = Object.assign({}, raw && raw.achievements);
      s.hints = Object.assign({}, raw && raw.hints);
      s.daily = Object.assign({}, DAILY0, raw && raw.daily);
      return s;
    } catch (e) {
      return Object.assign({}, DEFAULTS,
        { achievements: {}, hints: {}, daily: Object.assign({}, DAILY0) });
    }
  }

  function save(s) {
    try { root.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
    return s;
  }

  // ---- today's world (experience plan item 18) --------------------------------
  // One map for everyone, every day, with no server: the seed is a hash of the
  // local calendar date. Local, not UTC, deliberately — "today" should mean the
  // player's today; two people in different zones simply roll over at different
  // moments, which is the same bargain every daily puzzle makes.
  function dayKey(d) {
    const t = d || new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
  }
  // FNV-1a over the key. Any stable string->uint32 would do; this one is four
  // lines and has no collisions worth worrying about across a few thousand days.
  function dailySeed(key) {
    const k = key || dayKey();
    let h = 2166136261 >>> 0;
    for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  function recordRun(run) {
    const s = load();
    const peakAPM = (run.botStats && run.botStats.peakEAPM) || 0;
    const bests = {
      mastery: run.mastery > s.bestMastery,
      clean:   Math.round((run.cleanPct || 0) * 100) > s.bestCleanPct,
      tao:     run.tao > s.bestTao,
      apm:     peakAPM > s.peakAPM,
      combo:   (run.bestCombo || 0) > s.bestCombo,
    };
    s.runs += 1;
    if (run.outcome === 'victory') s.wins += 1;
    s.lastMastery  = s.bestMastery;            // remember prior best for delta display
    s.bestMastery  = Math.max(s.bestMastery, run.mastery || 0);
    s.bestTao      = Math.max(s.bestTao, run.tao || 0);
    s.peakAPM      = Math.max(s.peakAPM, peakAPM);
    s.bestCombo    = Math.max(s.bestCombo, run.bestCombo || 0);
    s.bestDurationSec = Math.max(s.bestDurationSec, run.durationSec || 0);
    s.bestCleanPct = Math.max(s.bestCleanPct, Math.round((run.cleanPct || 0) * 100));

    // Today's world keeps its own tiny ledger, and rolls over on date change
    // rather than being cleared on load — a save opened tomorrow still shows
    // yesterday's number until tomorrow's first run replaces it.
    if (run.daily) {
      const key = run.dailyKey || dayKey();
      if (!s.daily || s.daily.key !== key) s.daily = Object.assign({}, DAILY0, { key });
      s.daily.runs += 1;
      if (run.outcome === 'victory') s.daily.wins += 1;
      s.daily.bestMastery = Math.max(s.daily.bestMastery || 0, run.mastery || 0);
    }

    const now = Date.now();
    const newAchievements = [];
    for (const a of ACHIEVEMENTS) {
      if (!s.achievements[a.id] && a.test(run)) {
        s.achievements[a.id] = now;
        newAchievements.push({ id: a.id, name: a.name, desc: a.desc });
      }
    }
    save(s);
    return { save: s, bests, newAchievements };
  }

  // First-time hints (experience plan item 16). Returns true exactly once per
  // save per id and records it, so the caller can just write:
  //     if (Store.firstTime('resist')) banner(...)
  // A save that cannot be written (privacy mode) simply teaches every run.
  function firstTime(id) {
    const s = load();
    if (s.hints && s.hints[id]) return false;
    s.hints = s.hints || {};
    s.hints[id] = Date.now();
    save(s);
    return true;
  }

  const api = { load, save, recordRun, firstTime, dayKey, dailySeed,
                KEY, DEFAULTS, ACHIEVEMENTS };
  root.Store = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
