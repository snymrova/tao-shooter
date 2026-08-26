/* ============================================================================
 * telemetry.js — full-fidelity logging for Tao Shooter
 * ----------------------------------------------------------------------------
 * Subscribes to the game's event bus (game.on / game.emit, added as engine
 * seams in index.html) and accumulates a structured record per run. A per-frame
 * hook (frame(game, dt), driven by the harness) feeds aggregates + downsampled
 * state snapshots.
 *
 * Exposes window.Telemetry (a singleton instance) and window.TelemetryClass.
 *   Telemetry.attach(game)   – wire event listeners (call once, after game exists)
 *   Telemetry.frame(game,dt) – call every simulation step (harness does this)
 *   Telemetry.summary()      – console.table across all runs
 *   Telemetry.exportJSON()   – download {meta, runs, summary} as a .json file
 *   Telemetry.build()        – return the export object without downloading
 *   Telemetry.reset()        – clear all recorded runs
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const DEFAULTS = {
    sampleEvery: 6,        // store a state snapshot every N frames (~10Hz @60fps)
    recordSamples: true,   // keep per-frame snapshots (memory heavy at scale)
    recordEvents: false,   // keep full timestamped event log (very heavy)
    dangerStats: true,     // per-frame "in danger" scan (small cost)
    maxSamplesPerRun: 5000,
    maxEventsPerRun: 20000,
    dangerRadius: 55,      // px: a threat this close counts as "in danger"
  };

  const ENEMY_KINDS = ['triangle', 'square', 'hexagon', 'spitter', 'splitter', 'shard', 'warden', 'guardian'];

  class Telemetry {
    constructor(cfg) {
      this.cfg = Object.assign({}, DEFAULTS, cfg || {});
      this.meta = {
        schemaVersion: 3,
        startedAt: Date.now(),
        fps: 60,
        seed: null,
        botConfig: null,
        headless: false,
      };
      this.runs = [];
      this.current = null;
      this._game = null;
      this._runCounter = 0;
      this._frameInRun = 0;
      this._prevDashActive = 0;
      this._attached = false;
    }

    configure(cfg) { Object.assign(this.cfg, cfg || {}); return this; }
    setMeta(m) { Object.assign(this.meta, m || {}); return this; }
    reset() { this.runs = []; this.current = null; this._runCounter = 0; return this; }

    attach(game) {
      if (this._attached && this._game === game) return this;
      this._game = game;
      this._attached = true;
      game.on('runStart',     (d) => this._onRunStart(d));
      game.on('gameOver',     (d) => this._finishRun('gameover', d));
      game.on('victory',      (d) => this._finishRun('victory', d));
      game.on('anchorDestroyed', (d) => this._onAnchorDestroyed(d));
      game.on('kill',         (d) => this._onKill(d));
      game.on('hit',          (d) => this._onHit(d));
      game.on('shotFired',    (d) => this._onShotFired(d));
      game.on('contact',      (d) => this._onDamage(d));
      game.on('playerHit',    (d) => this._onDamage(d));
      game.on('buy',          (d) => this._onBuy(d));
      game.on('chaos',        (d) => this._onChaos(d));
      game.on('bossSpawn',    (d) => { const r = this.current; if (r) r.chaos.bossSpawns++; this._logEvent('bossSpawn', d); });
      game.on('bossKilled',   (d) => this._logEvent('bossKilled', d));
      game.on('terrainDamage', (d) => this._onTerrainDamage(d));
      return this;
    }

    // ---- run lifecycle ----
    _newRun(seed) {
      const kills = { total: 0 };
      ENEMY_KINDS.forEach((k) => (kills[k] = 0));
      return {
        runIndex: this._runCounter++,
        seed: seed != null ? seed : this.meta.seed,
        outcome: null,
        durationSec: 0,
        frames: 0,
        tao: 0,
        kills,
        damageTaken: 0,
        terrainDamage: 0,     // hazard-tile drain (lava/corruption), part of damageTaken
        damageDealt: 0,
        hits: 0,
        shotsFired: 0,
        bestCombo: 0,
        cleanPct: 0,
        purifiedTiles: 0,
        anchorsDestroyed: 0,
        chaos: { surges: 0, elites: 0, eliteKills: 0, bossSpawns: 0, bossKills: 0 },
        // render/vfx frame-time stats (browser live loop only; zeroed headless).
        // Fed by Shell via renderFrame(ms, quality) each rAF — the audit trail
        // for the step-4 juice pass: did the VFX blow the frame budget?
        render: { frames: 0, sumMs: 0, maxMs: 0, dropped: 0, minQuality: 1 },
        // JS heap, sampled once a second from performance.memory (Chrome only;
        // stays null elsewhere). Peak is what matters — a leak shows up as a
        // peak that climbs run over run, not as a big number.
        heap: { samples: 0, peakMB: null, lastMB: null },
        minHpFrac: 1,
        // derived skill metrics (filled at run-finish)
        accuracy: 0,
        survival: 0,
        diversity: 0,
        killsPerMin: 0,
        grace: 0,
        mastery: 0,
        rank: '',
        skillsBought: [],
        finalSkills: {},
        weapons: {},           // per-weapon { shots, hits, dmg, kills, accuracy, dmgShare }
        botStats: {
          dashesUsed: 0,
          dodges: 0,             // dashes performed while in danger (clutch escapes)
          framesInDanger: 0,
          framesFiring: 0,
          sumEnemies: 0,
          avgEnemies: 0,
          peakEnemies: 0,
          peakEAPM: 0,
          sumEAPM: 0,
          avgEAPM: 0,
          sumIntensity: 0,       // adaptive Director intensity (audit trail)
          avgIntensity: 0,
          framesIntensityHigh: 0, // frames with intensity > 0.9 (Director saturated)
          framesEngaged: 0,      // frames firing or in danger (inverse of dead air)
        },
        samples: [],
        events: [],
      };
    }

    _onRunStart(d) {
      // a previous unfinished run is abandoned (shouldn't normally happen).
      // Prefer the authoritative game._seed (the harness sets it during this
      // same runStart emit, before the wave is built) over the event payload.
      const seed = this._game && this._game._seed != null
        ? this._game._seed : (d && d.seed);
      this.current = this._newRun(seed);
      this._frameInRun = 0;
      this._prevDashActive = 0;
      this._logEvent('runStart', d);
    }

    _finishRun(outcome, d) {
      const r = this.current;
      if (!r) return;
      r.outcome = outcome;
      r.tao = d && d.tao != null ? d.tao : (this._game ? this._game.player.tao : r.tao);
      if (this._game) r.finalSkills = Object.assign({}, this._game.skills);
      const bs = r.botStats;
      bs.avgEnemies = r.frames ? +(bs.sumEnemies / r.frames).toFixed(2) : 0;
      bs.avgEAPM = r.frames ? +(bs.sumEAPM / r.frames).toFixed(1) : 0;
      bs.peakEAPM = +bs.peakEAPM.toFixed(1);
      bs.avgIntensity = r.frames ? +(bs.sumIntensity / r.frames).toFixed(3) : 0;
      r.durationSec = +r.durationSec.toFixed(2);
      r.terrainDamage = +r.terrainDamage.toFixed(1);
      r.damageTaken = +r.damageTaken.toFixed(1);
      if (r.render && r.render.frames) {
        r.render.avgMs = +(r.render.sumMs / r.render.frames).toFixed(2);
        r.render.droppedPct = +(r.render.dropped / r.render.frames).toFixed(3);
        r.render.maxMs = +r.render.maxMs.toFixed(1);
        delete r.render.sumMs;
      }

      // ---- derived skill metrics + Mastery score ----
      r.accuracy = r.shotsFired ? +(r.hits / r.shotsFired).toFixed(3) : 0;
      for (const id in r.weapons) {
        const w = r.weapons[id];
        w.accuracy = w.shots ? +(w.hits / w.shots).toFixed(3) : 0;
        w.dmgShare = r.damageDealt ? +(w.dmg / r.damageDealt).toFixed(3) : 0;
        w.dmg = +w.dmg.toFixed(1);
      }
      r.survival = r.frames ? +(1 - bs.framesInDanger / r.frames).toFixed(3) : 1;
      // saturation: share of the run the Director spent pinned at max — high
      // values mean it wants more difficulty than its actuators can deliver.
      r.saturation = r.frames ? +(bs.framesIntensityHigh / r.frames).toFixed(3) : 0;
      // engagement duty cycle: share of the run spent firing or threatened
      // (the inverse is dead air — walking with nothing to do).
      r.engagement = r.frames ? +(bs.framesEngaged / r.frames).toFixed(3) : 0;
      r.killsPerMin = r.durationSec ? +(r.kills.total / (r.durationSec / 60)).toFixed(1) : 0;
      r.cleanPct = this._game ? +(this._game.cleanPercent || 0).toFixed(3) : 0;
      r.purifiedTiles = this._game ? (this._game._purifiedTiles || 0) : 0;
      const territoryFrac = outcome === 'victory' ? 1 : Math.min(1, (r.cleanPct || 0) / 0.70);
      if (root.AMP) {
        r.diversity = +root.AMP.diversity(r.finalSkills).toFixed(3);
        r.grace = +root.AMP.grace({ purifiedTiles: r.purifiedTiles, durationSec: r.durationSec,
                                    damageTaken: r.damageTaken }).toFixed(3);
        r.mastery = root.AMP.mastery({
          accuracy: r.accuracy, survival: r.survival, eAPMpeak: bs.peakEAPM,
          killsPerMin: r.killsPerMin, diversity: r.diversity, territoryFrac, grace: r.grace,
        });
        r.rank = root.AMP.rank(r.mastery);
      }
      this._logEvent(outcome, d);
      this.runs.push(r);
      this.current = null;
    }

    // ---- per-frame hook (harness calls every step) ----
    frame(game, dt) {
      const r = this.current;
      if (!r) return;
      const p = game.player;
      if (game.state !== 'playing') { this._prevDashActive = p.dashActive; return; }

      r.frames++;
      this._frameInRun++;
      r.durationSec += dt;

      const bs = r.botStats;
      const nE = game.enemies.length;
      bs.sumEnemies += nE;
      if (nE > bs.peakEnemies) bs.peakEnemies = nE;
      if (game.input.firing) bs.framesFiring++;

      const inDanger = this.cfg.dangerStats ? this._inDanger(game, p) : false;
      if (inDanger) bs.framesInDanger++;

      // dash edge → count; if the dash happened under threat, it's a clutch dodge
      if (p.dashActive > 0 && this._prevDashActive <= 0) {
        bs.dashesUsed++;
        if (inDanger) bs.dodges++;
      }
      this._prevDashActive = p.dashActive;

      // AMP (Actions Per Minute): track peak + average effective rate
      if (game.amp) {
        const e = game.amp.eAPM || 0;
        bs.sumEAPM += e;
        if (game.amp.peakEAPM > bs.peakEAPM) bs.peakEAPM = game.amp.peakEAPM;
      }
      // Director intensity (adaptive pacing) — audit trail
      if (game.director) {
        bs.sumIntensity += game.director.intensity || 0;
        if ((game.director.intensity || 0) > 0.9) bs.framesIntensityHigh++;
      }
      // engagement: the player is acting or under threat this frame
      if (game.input.firing || inDanger) bs.framesEngaged++;

      // Track min HP fraction
      const hpFrac = p.maxHp ? p.hp / p.maxHp : 1;
      if (hpFrac < r.minHpFrac) r.minHpFrac = hpFrac;

      if (this.cfg.recordSamples &&
          this._frameInRun % this.cfg.sampleEvery === 0 &&
          r.samples.length < this.cfg.maxSamplesPerRun) {
        r.samples.push({
          t: +r.durationSec.toFixed(2),
          px: Math.round(p.x), py: Math.round(p.y),
          hp: Math.round(p.hp), tao: p.tao,
          enemies: nE, eShots: game.enemyShots.length, shots: game.shots.length,
          dash: p.dashActive > 0 ? 1 : 0,
          firing: game.input.firing ? 1 : 0,
          cleanPct: +(game.cleanPercent || 0).toFixed(3),
          corrPct: +(game.resources.corruptionPct || 0).toFixed(1),
          anchors: game.world ? game.world.livingAnchors() : 0,
          eapm: game.amp ? Math.round(game.amp.eAPM) : 0,
          combo: game.combo || 0,
          intensity: game.director ? +(game.director.intensity || 0).toFixed(2) : 0,
        });
      }
    }

    _inDanger(game, p) {
      const rad = this.cfg.dangerRadius;
      const r2 = rad * rad;
      for (const s of game.enemyShots) {
        const dx = s.x - p.x, dy = s.y - p.y;
        if (dx * dx + dy * dy < r2) return true;
      }
      for (const e of game.enemies) {
        const m = e.r + p.r + 18;
        const dx = e.x - p.x, dy = e.y - p.y;
        if (dx * dx + dy * dy < m * m) return true;
      }
      return false;
    }

    // ---- event reducers ----
    _onKill(d) {
      const r = this.current; if (!r) return;
      if (r.kills[d.etype] == null) r.kills[d.etype] = 0;
      r.kills[d.etype]++; r.kills.total++;
      if (d.elite) r.chaos.eliteKills++;
      if (d.boss) r.chaos.bossKills++;
      if (d.combo && d.combo > r.bestCombo) r.bestCombo = d.combo;
      this._logEvent('kill', d);
    }
    _onHit(d) {
      const r = this.current; if (!r) return;
      const first = d.first !== false;   // pierce follow-through hits don't count toward accuracy
      r.damageDealt += d.dmg;
      if (first) r.hits++;
      if (d.weapon) {
        const w = this._wep(r, d.weapon);
        if (first) w.hits++;
        w.dmg += d.dmg;
        if (d.killed && d.target !== 'anchor') w.kills++;
      }
      this._logEvent('hit', d);
    }
    _onShotFired(d) {
      const r = this.current; if (!r) return;
      const n = (d && d.count) || 1;
      r.shotsFired += n;
      if (d && d.weapon) this._wep(r, d.weapon).shots += n;
      this._logEvent('shotFired', d);
    }
    _wep(r, id) {
      return r.weapons[id] || (r.weapons[id] = { shots: 0, hits: 0, dmg: 0, kills: 0 });
    }
    _onDamage(d) {
      const r = this.current; if (!r) return;
      r.damageTaken += d.dmg;
      this._logEvent('damage', d);
    }
    _onTerrainDamage(d) {
      const r = this.current; if (!r) return;
      r.damageTaken += d.dmg;       // deaths on lava no longer report damageTaken=0
      r.terrainDamage += d.dmg;
      this._logEvent('terrainDamage', d);
    }
    _onChaos(d) {
      const r = this.current; if (!r) return;
      if (d.kind === 'elite') r.chaos.elites++;
      else r.chaos.surges++;
      this._logEvent('chaos', d);
    }
    _onAnchorDestroyed(d) {
      const r = this.current; if (!r) return;
      r.anchorsDestroyed = (r.anchorsDestroyed || 0) + 1;
      this._logEvent('anchorDestroyed', d);
    }
    _onBuy(d) {
      const r = this.current; if (!r) return;
      r.skillsBought.push({ t: +r.durationSec.toFixed(2), id: d.id, lvl: d.lvl, cost: d.cost });
      this._logEvent('buy', d);
    }

    // Shell calls this once per rAF frame with the real frame delta (ms) and
    // the vfx governor's current quality level. Not part of the sim step path.
    renderFrame(ms, quality) {
      const r = this.current; if (!r || !r.render) return;
      const v = r.render;
      v.frames++; v.sumMs += ms;
      if (ms > v.maxMs) v.maxMs = ms;
      if (ms > 20) v.dropped++;          // > 20ms ≈ missed a 60Hz deadline
      if (quality < v.minQuality) v.minQuality = quality;
      if ((v.frames % 60) === 1) this._sampleHeap(r);
    }

    _sampleHeap(r) {
      const pm = (typeof performance !== 'undefined') && performance.memory;
      if (!pm || !r.heap) return;
      const mb = +(pm.usedJSHeapSize / 1048576).toFixed(1);
      r.heap.samples++; r.heap.lastMB = mb;
      if (r.heap.peakMB == null || mb > r.heap.peakMB) r.heap.peakMB = mb;
    }

    _logEvent(type, d) {
      if (!this.cfg.recordEvents) return;
      const r = this.current; if (!r || r.events.length >= this.cfg.maxEventsPerRun) return;
      r.events.push(Object.assign({ t: +r.durationSec.toFixed(2), type }, d));
    }

    // ---- summary / export ----
    computeSummary() {
      const runs = this.runs;
      const n = runs.length;
      if (!n) return { n: 0 };
      let wins = 0, sumTao = 0, sumDur = 0, sumDmgTaken = 0, sumKills = 0;
      let sumMastery = 0, sumAcc = 0, sumPeakAPM = 0, sumIntensity = 0, sumClean = 0;
      let sumSaturation = 0, sumEngagement = 0;
      let sumSurges = 0, sumElites = 0, sumEliteKills = 0, sumTerrainDmg = 0;
      const byOutcome = {};
      // Territory held is the run-depth metric now that layers are gone. The
      // old avgLayerReached summed an r.layerReached nothing ever assigned, so
      // it reported NaN on every batch.
      const cleanPcts = [];
      for (const r of runs) {
        if (r.outcome === 'victory') wins++;
        byOutcome[r.outcome] = (byOutcome[r.outcome] || 0) + 1;
        sumTao += r.tao; sumDur += r.durationSec;
        sumDmgTaken += r.damageTaken; sumKills += r.kills.total;
        sumMastery += r.mastery || 0; sumAcc += r.accuracy || 0;
        sumPeakAPM += (r.botStats && r.botStats.peakEAPM) || 0;
        sumIntensity += (r.botStats && r.botStats.avgIntensity) || 0;
        sumClean += r.cleanPct || 0;
        sumSaturation += r.saturation || 0;
        sumEngagement += r.engagement || 0;
        if (r.chaos) {
          sumSurges += r.chaos.surges; sumElites += r.chaos.elites;
          sumEliteKills += r.chaos.eliteKills;
        }
        sumTerrainDmg += r.terrainDamage || 0;
        cleanPcts.push(r.cleanPct || 0);
      }
      // weapon balance roll-up: damage share + accuracy across all runs.
      // Balance rule of thumb: no weapon should exceed ~0.40 dmgShare.
      const wep = {};
      for (const r of runs) {
        for (const id in (r.weapons || {})) {
          const w = r.weapons[id];
          const a = wep[id] || (wep[id] = { shots: 0, hits: 0, dmg: 0, kills: 0 });
          a.shots += w.shots; a.hits += w.hits; a.dmg += w.dmg; a.kills += w.kills;
        }
      }
      let wepTotalDmg = 0;
      for (const id in wep) wepTotalDmg += wep[id].dmg;
      const weapons = {};
      for (const id in wep) {
        weapons[id] = {
          dmgShare: wepTotalDmg ? +(wep[id].dmg / wepTotalDmg).toFixed(3) : 0,
          accuracy: wep[id].shots ? +(wep[id].hits / wep[id].shots).toFixed(3) : 0,
          kills: wep[id].kills,
        };
      }
      cleanPcts.sort((a, b) => a - b);
      const p50Clean = cleanPcts[Math.floor((n - 1) * 0.5)];
      return {
        n,
        winRate: +(wins / n).toFixed(3),
        avgCleanPct: +(sumClean / n).toFixed(3),
        p50CleanPct: +p50Clean.toFixed(3),
        avgTao: +(sumTao / n).toFixed(1),
        avgDurationSec: +(sumDur / n).toFixed(1),
        avgDamageTaken: +(sumDmgTaken / n).toFixed(1),
        avgKills: +(sumKills / n).toFixed(1),
        avgMastery: +(sumMastery / n).toFixed(1),
        avgAccuracy: +(sumAcc / n).toFixed(3),
        avgPeakEAPM: +(sumPeakAPM / n).toFixed(1),
        avgIntensity: +(sumIntensity / n).toFixed(3),
        avgSaturation: +(sumSaturation / n).toFixed(3),
        avgEngagement: +(sumEngagement / n).toFixed(3),
        avgSurges: +(sumSurges / n).toFixed(1),
        avgElites: +(sumElites / n).toFixed(1),
        // elites killed / elites spawned — a low rate means elites outlive runs
        eliteKillRate: sumElites ? +(sumEliteKills / sumElites).toFixed(2) : 0,
        avgTerrainDmg: +(sumTerrainDmg / n).toFixed(1),
        weapons,
        byOutcome,
      };
    }

    build() {
      return {
        meta: Object.assign({}, this.meta, { exportedAt: Date.now(), runCount: this.runs.length }),
        runs: this.runs,
        summary: this.computeSummary(),
      };
    }

    summary() {
      const s = this.computeSummary();
      console.log('%c[Telemetry] summary', 'color:#ffb454;font-weight:bold', s);
      if (this.runs.length) {
        console.table(this.runs.map((r) => ({
          run: r.runIndex, outcome: r.outcome, clean: r.cleanPct,
          tao: r.tao, kills: r.kills.total, dmgTaken: r.damageTaken,
          dur: r.durationSec, mastery: r.mastery, rank: r.rank,
          acc: r.accuracy, peakAPM: r.botStats.peakEAPM, dodges: r.botStats.dodges,
          sat: r.saturation, engage: r.engagement,
          chaos: r.chaos ? r.chaos.surges + 's/' + r.chaos.elites + 'e' : '',
          // browser-only perf columns: a heap peak that climbs run over run is
          // the leak signal; dropped% is the render budget audit
          heapMB: r.heap && r.heap.peakMB != null ? r.heap.peakMB : '',
          frameMs: r.render && r.render.avgMs != null ? r.render.avgMs + '/' + r.render.maxMs : '',
          dropped: r.render && r.render.droppedPct != null ? r.render.droppedPct : '',
        })));
      }
      return s;
    }

    exportJSON(filename) {
      const data = this.build();
      root.__taolog = data;
      if (typeof document === 'undefined') {           // Node / Worker: no download
        console.log('[Telemetry] ' + this.runs.length + ' run(s) at __taolog');
        return data;
      }
      try {
        const blob = new Blob([JSON.stringify(data, null, this.runs.length > 50 ? 0 : 2)],
                              { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename ||
          `taolog-${this.meta.seed != null ? this.meta.seed : 'rand'}-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        console.log('%c[Telemetry] exported ' + this.runs.length + ' run(s)',
                    'color:#5fce7a', a.download);
      } catch (e) {
        console.warn('[Telemetry] download failed; data at window.__taolog', e);
      }
      return data;
    }
  }

  root.TelemetryClass = Telemetry;
  root.Telemetry = new Telemetry();
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Telemetry;
})();
