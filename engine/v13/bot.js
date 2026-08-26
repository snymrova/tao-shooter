/* ============================================================================
 * bot.js — heuristic AI that plays Tao Shooter AS THE PLAYER
 * ----------------------------------------------------------------------------
 * A real-time controller (runs every frame at 60fps). It only ever writes to
 * game.input (keys / mouseX / mouseY / firing / toolSlot / toolApply) during
 * play — exactly like a human — and drives the run flow (start / buy skills /
 * descend / retry) in the menu states by calling the same methods the buttons
 * call.
 *
 * Attach with:  game.controller = new Bot(window.botConfig)
 * The game loop calls controller.tick(game, dt) before each simulation step.
 *
 * Movement is potential-field steering: dodge incoming enemy bullets
 * (perpendicular escape), repel from nearby enemies and walls, mild center
 * pull when safe. Aim uses lead prediction; dash is a panic button fired only
 * when a hit is imminent and the cooldown is ready.
 * ========================================================================== */
(function () {
  'use strict';

  // Resolve the global root the same way sim.js does, so the bot loads DOM-free
  // in a Worker (self) and in Node (globalThis) — needed for headless golden-token
  // tests and, later, server-side re-sim. sim.js must load first (it defines the
  // VIEW_W / SKILL_DEFS / nodeCost globals read below).
  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};
  const VIEW_W = root.VIEW_W || 960;
  const VIEW_H = root.VIEW_H || 640;
  const PLAYER_BULLET_SPEED = 560;

  const DEFAULTS = {
    leadAim: true,
    // Covers every category, including the zone-control nodes, so batch runs
    // actually exercise the whole tree. Note this is a greedy spread, NOT a
    // human's build: the bot buys the first affordable node in this order, so
    // it reads as "some depth in vital/offense plus a bit of everything". It is
    // the instrument, not a model player — see TODOS.md before reading a focus
    // score off a batch.
    // Capstones sit high, right behind survival: the greedy pass buys the first
    // AFFORDABLE node in this order, and a capstone costs ~4 cheap ranks, so
    // placing them lower meant the bot dribbled its purse away and never once
    // bought one across 5 probe seeds. High in the list they get taken the
    // first time a purse clears 58-64 ☯ — which in practice is only in the
    // longer runs, exactly where a human's build would also have a shape.
    skillPriority: ['vital', 'severance', 'wellspring', 'edge', 'rapid', 'crit',
                    'twin', 'tan', 'step',
                    'siphon', 'rebirth', 'purge', 'fortify'],
    // How often the bot is willing to duck into the skill tree, and how close a
    // threat has to be before it postpones the visit.
    shopInterval: 6.0,   // s between tree visits
    shopSafeDist: 220,   // px: nearest enemy must be at least this far away

    // skill knob (0..1): simulates weaker/stronger players for DDA regression
    // testing. Degrades ABILITY, not intent: aim error (seeded jitter),
    // reaction latency (decision hold), and below 0.4 the bot stops dashing.
    // It does NOT scale the threat-steering weights — that modeled cowardice,
    // not skill: a low-skill bot's shrunken threat field dropped under the
    // 0.15 goal-pull gate, so it beelined to anchors with perfect aim and won
    // FASTER than skill=1 (17:44 sweep: surv 0.97 and avgInt ~0.88 at every
    // skill). 1.0 = full ability (default), byte-identical to the old bot.
    // Jitter draws from a per-run seeded stream — safe for seeded batches.
    skill: 1.0,
    aimJitter: 0.35,      // rad: max angular aim error at skill=0, scaled by (1-skill)
    aimJitterTicks: 6,    // frames a drawn aim error is held (~100ms hand-correction cadence)
    reactionTicksMax: 12, // frames of decision hold at skill=0 (~200ms worst-case reaction)

    // weapon knob: null = situational auto-switching; 0-3 pins one weapon for
    // per-weapon balance batches. Deterministic — safe for seeded batches.
    weaponLock: null,

    // movement weights
    wBullet: 2.4,
    wEnemy: 1.5,
    // Warden flank: a warden blocks 70% of what hits its facing arc, and its
    // facing turns at 1.7 rad/s — so the answer is to keep circling faster than
    // it can turn, not to stand and out-damage the shield. The bot used to only
    // DISCOUNT a head-on warden when picking a target (see _pickTarget), which
    // made it walk away from wardens instead of beating them, and left the
    // archetype measured as a stat check in every batch.
    wFlank: 1.0,
    flankRange: 260,        // px: engagement range, not "anywhere on screen" (was
                            // 430, which had the bot circling wardens it was not
                            // even fighting)
    wWall: 1.1,
    wTerrain: 1.2,
    terrainRange: 80,   // px: sample tiles this far around the player
    wCenter: 0.12,

    // dodge tuning
    bulletLookahead: 0.6,   // seconds ahead to consider a bullet a threat
    bulletMargin: 36,       // px miss-distance that counts as a threat
    enemyRange: 155,        // px within which enemies repel
    wallMargin: 90,         // px from wall where repulsion ramps up
    moveThreshold: 0.30,    // |axis| above which a WASD key is pressed

    // dash trigger
    dashBulletTime: 0.16,   // s-to-impact under which we dash a bullet
    dashEnemyPad: 12,       // px padding on contact range for dash

    // terraforming + anchor siege (the half of the game that wins it)
    terraform: true,        // master switch for the tool-using pass
    tfReach: 4,             // tiles: max purify distance from the player
    tfWaterFloor: 12,       // water bank needed before expansion purifies
                            // (self-rescue under the feet ignores the floor)
    anchorHuntRange: 820,   // px: fire on a living anchor within this range
    anchorSightRange: 900,  // px: an anchor must come this close to be DISCOVERED
                            // (human-like: no map omniscience; once seen, remembered)
    anchorEnemyFree: 260,   // px: only siege when no enemy is closer than this.
                            // Was 420, tuned when enemies walked in from the rim
                            // and were rarely that close; with corruption-born
                            // spawns the gate was shut for 50-96% of the time the
                            // bot spent inside anchor range (instrumented on the
                            // 300 s timeouts), so it stood next to an anchor it
                            // never shot. 260 is "not in my face" instead of
                            // "not on my half of the screen".
    wAnchor: 0.30,          // pull toward the nearest anchor
    // The objective pull fades as threat steering stacks up, but never to zero
    // (see the `pull` term in _control). goalSoft is where it would reach zero
    // if it were linear; goalFloor is the share it keeps under any pressure.
    goalSoft: 0.6,
    goalFloor: 0.3,
    anchorHpFloor: 0.35,    // hp fraction below which the bot stops advancing

    // A* pathfinding for goal seeking (anchors / exploration targets). The
    // potential field stays in charge of dynamic threats; A* only decides the
    // direction of the calm-state goal pull, so the bot routes around obsidian
    // pockets and lava fields instead of pressing into them.
    pathfind: true,         // master switch (false = straight-line pull, old behavior)
    repathTicks: 30,        // frames between repaths (~0.5s; terrain mutates under chain reactions)
    pathDrainCost: 0.12,    // route cost per hp/s of tile drain (lava ≈ 3.5x grass)
    pathMaxExpand: 8000,    // A* node budget (grid is 100x66 = 6600 tiles)
    waypointReach: 30,      // px: within this of the path's end -> steer at the true goal
    waypointLost: 200,      // px off the whole path that means we drifted — repath
    pathLookahead: 2,       // path nodes ahead of our closest node to steer at
  };

  function len(x, y) { return Math.sqrt(x * x + y * y); }   // Math.hypot is ~5x slower in V8
  function clamp11(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }

  class Bot {
    constructor(cfg) {
      this.cfg = Object.assign({}, DEFAULTS, cfg || {});
      // enemy instance -> { x, y, vx, vy, seen } — ONE reusable record per enemy
      // (velocity estimate). Records are mutated in place, never re-allocated,
      // and stale ones are swept by tick stamp instead of a per-tick Set.
      this._vel = new Map();
      this._velTick = 0;
      this._actedState = null;     // de-dupe menu-state actions
      this._shopTimer = 0;         // s since the last skill-tree visit
      this._knownAnchors = new Set(); // anchors discovered by sight this run
      this._exploreTarget = null;  // world pos of nearest corruption (cached scan)
      this._exploreTick = 0;       // frames until the next exploration scan
      this._visitedSectors = new Set(); // coarse map sectors fully swept by sight
      this._path = null;           // cached A* waypoints [[wx,wy],...] (player -> goal)
      this._pathGoal = null;       // goal tile [col,row] the cached path targets
      this._pathTick = 0;          // frames until the next allowed repath
      this._jrng = null;           // seeded PRNG for aim jitter (own stream, never the sim's)
      this._jrngSeed = null;       // run seed _jrng was built from (reseed on change)
      this._aimErr = 0;            // current held aim error (rad)
      this._aimErrTick = 0;        // frames until a new aim error is drawn
      this._reactTick = 0;         // frames until the next decision recompute
      this.onFrame = null;         // optional hook (harness sets it for telemetry)
    }

    setConfig(cfg) { Object.assign(this.cfg, cfg || {}); return this; }

    tick(game, dt) {
      const st = game.state;

      if (st === 'playing' && this._wantsTree(game, dt)) {
        // Open the tree the same way a human does — the core method the T key
        // binds to. Nothing else re-opens it now that runs are a single endless
        // map, so without this the bot never spent a single point of Essence.
        game.toggleTree();
        return;
      }

      if (game.state !== 'playing') {
        this._handleMenu(game, st);
        // release controls so a stale key/fire doesn't leak into next frame
        game.input.firing = false;
        game.input.keys.space = false;
        return;
      }
      this._actedState = null;
      this._shopTimer = (this._shopTimer || 0) + dt;
      this._estimateVelocities(game, dt);
      // Reaction latency: a weaker player holds their last decision (keys /
      // aim / firing persist on game.input) for a few frames before reacting
      // to what changed. skill=1 -> hold 0 -> _control every frame, unchanged.
      const sk = this.cfg.skill == null ? 1 : this.cfg.skill;
      const hold = Math.round((1 - sk) * this.cfg.reactionTicksMax);
      if (hold > 0 && --this._reactTick > 0) {
        // stale-input frame: late reaction to new bullets/contacts by design
      } else {
        this._reactTick = hold;
        this._control(game, dt);
      }
      this._terraform(game);
      if (this.onFrame) this.onFrame(game, dt);
    }

    // True when it is both worth and safe to duck into the skill tree.
    _wantsTree(game, dt) {
      const defs = root.SKILL_DEFS, nodeCost = root.nodeCost;
      const locked = root.nodeLocked || (() => false);
      if (!defs || !nodeCost) return false;
      if ((this._shopTimer || 0) < this.cfg.shopInterval) return false;
      // affordable, non-maxed node?
      let affordable = false;
      for (const d of defs) {
        const lvl = game.skills[d.id] || 0;
        if (lvl < d.max && !locked(d, game.skills) && game.player.tao >= nodeCost(d, lvl)) { affordable = true; break; }
      }
      if (!affordable) return false;
      // don't stop to shop with something breathing down our neck
      const safe2 = this.cfg.shopSafeDist * this.cfg.shopSafeDist;
      for (const e of game.enemies) {
        const dx = e.x - game.player.x, dy = e.y - game.player.y;
        if (dx * dx + dy * dy < safe2) return false;
      }
      this._shopTimer = 0;
      return true;
    }

    // -------- menu-state flow (title / tree / gameover / victory) --------
    _handleMenu(game, st) {
      if (this._actedState === st) return; // act once per entry
      this._actedState = st;
      if (st === 'title' || st === 'gameover' || st === 'victory') {
        // fresh run -> fresh map: forget discovered anchors + exploration cache
        this._knownAnchors.clear();
        this._exploreTarget = null;
        this._exploreTick = 0;
        this._visitedSectors.clear();
        this._path = null;
        this._pathGoal = null;
        this._pathTick = 0;
        this._jrng = null;        // reseed from the new run's seed on first use
        this._jrngSeed = null;
        this._aimErr = 0;
        this._aimErrTick = 0;
        this._reactTick = 0;
        game.startRun();
      } else if (st === 'tree') {
        this._buySkills(game);
        game.closeTree(); // close tree and return to play
      }
    }

    _buySkills(game) {
      const defs = root.SKILL_DEFS;
      const nodeCost = root.nodeCost;
      const locked = root.nodeLocked || (() => false);
      if (!defs || !nodeCost) return;
      const stub = { classList: { add() {}, remove() {} }, offsetWidth: 0 };
      const byId = {};
      defs.forEach((d) => (byId[d.id] = d));
      let bought = true;
      // greedily buy the highest-priority affordable, non-maxed node until stuck
      while (bought) {
        bought = false;
        for (const id of this.cfg.skillPriority) {
          const def = byId[id];
          if (!def) continue;
          const lvl = game.skills[def.id] || 0;
          if (lvl >= def.max) continue;
          if (locked(def, game.skills)) continue;   // capstone: category not committed yet
          const cost = nodeCost(def, lvl);
          if (game.player.tao < cost) continue;
          game.buyNode(def, stub); // pre-checked affordable → deny branch never runs
          bought = true;
          break; // re-evaluate priority from the top after each purchase
        }
      }
    }

    // -------- per-enemy velocity estimate (object identity persists) --------
    _estimateVelocities(game, dt) {
      const tick = ++this._velTick;
      const vel = this._vel;
      let n = 0;
      for (const e of game.enemies) {
        n++;
        const r = vel.get(e);
        if (r && dt > 0) {
          r.vx = (e.x - r.x) / dt; r.vy = (e.y - r.y) / dt;
          r.x = e.x; r.y = e.y;
        } else if (r) {
          r.x = e.x; r.y = e.y; r.vx = 0; r.vy = 0;
        } else {
          vel.set(e, { x: e.x, y: e.y, vx: 0, vy: 0, seen: tick });
          continue;
        }
        r.seen = tick;
      }
      // drop dead enemies (records not touched this tick)
      if (vel.size > n) {
        for (const [e, r] of vel) if (r.seen !== tick) vel.delete(e);
      }
    }

    // -------- seeded jitter stream (aim error) --------
    // Own mulberry32 stream derived from the run seed (xor'd so it never
    // mirrors the sim's sequence). Deterministic per seed+skill, and drawing
    // from it cannot desync replays: the sim RNG call counter never moves.
    _jitterRand(game) {
      const seed = ((game._seed == null ? 1 : game._seed) ^ 0x9e3779b9) >>> 0;
      if (!this._jrng || this._jrngSeed !== seed) {
        this._jrngSeed = seed;
        this._jrng = root.mulberry32 ? root.mulberry32(seed) : Math.random;
      }
      return this._jrng();
    }

    // -------- the actual playing-state control --------
    _control(game, dt) {
      const p = game.player;
      const input = game.input;
      const cfg = this.cfg;

      const sk = cfg.skill == null ? 1 : cfg.skill;  // ability knob: aim jitter + dash gate here (latency lives in tick)
      const anchor = this._nearestAnchor(game, p);   // siege objective (may be null)
      let ax = 0, ay = 0;           // accumulated steering (desired velocity dir)
      let fkx = 0, fky = 0;         // warden flank, applied AFTER the goal gate
      let imminent = false;         // a hit is about to land → consider dash
      let dodgeX = 0, dodgeY = 0;   // direction we want to dash if imminent

      // 1) dodge enemy bullets (perpendicular escape from collision course)
      for (const s of game.enemyShots) {
        const rx = p.x - s.x, ry = p.y - s.y;          // bullet -> player
        const sp = len(s.vx, s.vy) || 1;
        const vnx = s.vx / sp, vny = s.vy / sp;
        const along = rx * vnx + ry * vny;             // distance ahead along path
        if (along <= 0) continue;                       // bullet moving away
        const tHit = along / sp;
        if (tHit > cfg.bulletLookahead) continue;
        // perpendicular offset of player from the bullet's line
        let perpx = rx - along * vnx, perpy = ry - along * vny;
        const perpD = len(perpx, perpy);
        const margin = p.r + s.r + cfg.bulletMargin;
        if (perpD >= margin) continue;                  // will miss comfortably
        if (perpD < 0.001) { perpx = -vny; perpy = vnx; } // dead-on: pick a side
        const pn = len(perpx, perpy) || 1;
        const w = (1 - perpD / margin) * (1 - tHit / cfg.bulletLookahead);
        ax += (perpx / pn) * w * cfg.wBullet;
        ay += (perpy / pn) * w * cfg.wBullet;
        if (tHit < cfg.dashBulletTime && perpD < p.r + s.r + 6) {
          imminent = true; dodgeX += perpx / pn; dodgeY += perpy / pn;
        }
      }

      // 2) repel from nearby enemies (chasers weigh more — contact damage)
      for (const e of game.enemies) {
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = len(dx, dy) || 1;
        if (d > cfg.enemyRange) continue;
        const ranged = e.ai === 'ranged' || e.ai === 'spitter';
        const w = (1 - d / cfg.enemyRange) * (ranged ? 0.6 : 1.0) * (e.boss ? 1.6 : 1.0);
        ax += (dx / d) * w * cfg.wEnemy;
        ay += (dy / d) * w * cfg.wEnemy;
        // 2b) warden strafe-flank: inside the shield arc, add a tangential push
        // around it, turning the same way the player already sits off its nose
        // so the arc is left by the SHORT way round. Falls to zero the moment
        // the flank succeeds, which leaves the plain repulsion in charge.
        if (cfg.wFlank > 0 && e.frontShield && e.faceX != null && d < cfg.flankRange) {
          const sx = dx / d, sy = dy / d;               // warden -> player (dx = p.x - e.x)
          const dot = sx * e.faceX + sy * e.faceY;       // 1 = dead in front of it
          const cosArc = Math.cos(e.shieldArc);
          if (dot > cosArc) {
            const cross = e.faceX * sy - e.faceY * sx;   // which side of the nose
            const tx = cross > 0 ? -sy : sy;
            const ty = cross > 0 ?  sx : -sx;
            const depth = (dot - cosArc) / (1 - cosArc); // 0 at the rim, 1 dead-on
            const near = 1 - d / cfg.flankRange;
            fkx += tx * depth * near * cfg.wFlank;
            fky += ty * depth * near * cfg.wFlank;
          }
        }

        const contact = e.r + p.r + cfg.dashEnemyPad;
        if (d < contact && !ranged) {
          imminent = true; dodgeX += dx / d; dodgeY += dy / d;
        }
      }

      // 3) soft wall repulsion (avoid getting cornered — world bounds)
      const ww = root.WORLD_W || VIEW_W;
      const wh = root.WORLD_H || VIEW_H;
      const wm = cfg.wallMargin;
      if (p.x < wm)            ax += (1 - p.x / wm) * cfg.wWall;
      if (p.x > ww - wm)       ax -= (1 - (ww - p.x) / wm) * cfg.wWall;
      if (p.y < wm)            ay += (1 - p.y / wm) * cfg.wWall;
      if (p.y > wh - wm)       ay -= (1 - (wh - p.y) / wm) * cfg.wWall;

      // 3b) terrain repulsion — avoid hazardous tiles
      if (cfg.wTerrain > 0 && game.world && game.world.getTile) {
        const tr = cfg.terrainRange;
        const ts = root.TILE_SIZE || 48;
        const fx = root.TERRAIN_EFFECTS || {};
        const samples = 8;  // sample points in a circle around the player
        for (let si = 0; si < samples; si++) {
          const angle = (si / samples) * Math.PI * 2;
          const sx = p.x + Math.cos(angle) * tr;
          const sy = p.y + Math.sin(angle) * tr;
          const [tc, tr2] = game.world.coordToTile(sx, sy);
          if (game.world.inBounds(tc, tr2)) {
            const tile = game.world.getTile(tc, tr2);
            const effect = fx[tile];
            if (effect && (effect.hpDrain > 0 || effect.solid || effect.speedMul < 0.8)) {
              // push away from the hazard
              const dist = Math.hypot(sx - p.x, sy - p.y) || 1;
              const danger = effect.solid ? 2 : (effect.hpDrain > 10 ? 1.5 : 0.8);
              ax -= (Math.cos(angle)) * danger * cfg.wTerrain;
              ay -= (Math.sin(angle)) * danger * cfg.wTerrain;
            }
          }
        }
      }

      // 4) objective pull — a discovered anchor, the corruption scent, or a
      //    gentle drift toward the middle of the WORLD as the last resort. (The
      //    drift used to aim at VIEW_W/2, VIEW_H/2 — the middle of the *camera*,
      //    i.e. (480, 320) inside a 4800x3200 map — and normalising by VIEW_W
      //    made the term ~2.2 at the far edge. The bot spent every run pinned in
      //    the top-left corner, which quietly skewed all the balance telemetry.)
      //
      // The pull used to be gated HARD on `mag < 0.15` — "only when
      // nothing is urgent". That was safe while enemies walked in from the map
      // rim and were seldom close. Corruption-born spawns put them wherever the
      // blight is, which is exactly where the bot is working, so the gate was
      // shut nearly always: instrumented over three 300 s timeouts at skill 0.6,
      // the bot was inside anchor hunt range for 9 / 14 / 24% of the run and
      // finished with 76-88% clean ground and an anchor still standing. It now
      // FADES with pressure instead of switching off, and never below goalFloor
      // — walking toward the objective while fighting is what a human does, and
      // it is the only way the last anchor ever gets closed out under fire.
      const mag = len(ax, ay);
      const pull = Math.max(cfg.goalFloor, 1 - mag / cfg.goalSoft);
      {
        // Objective play when healthy: advance on a discovered anchor, or
        // follow the corruption gradient to find one. Below the hp floor (or
        // with nothing left to hunt) fall back to the gentle center drift.
        const healthy = p.hp / p.maxHp >= cfg.anchorHpFloor;
        const goal = healthy ? (anchor || null) : null;
        const scent = (!goal && healthy) ? this._exploreScent(game, p) : null;
        const gx = goal ? goal.wx : scent ? scent[0] : null;
        const gy = goal ? goal.wy : scent ? scent[1] : null;
        if (gx != null) {
          // Route the goal pull through A* so obsidian pockets and lava fields
          // are walked around, not pressed into (the reactive field slides
          // along walls but can pin in concave pockets).
          const [sx, sy] = this._steerPoint(game, p, gx, gy);
          const d = len(sx - p.x, sy - p.y) || 1;
          ax += ((sx - p.x) / d) * cfg.wAnchor * pull;
          ay += ((sy - p.y) / d) * cfg.wAnchor * pull;
        } else {
          ax += clamp11((ww / 2 - p.x) / (ww / 2)) * cfg.wCenter * pull;
          ay += clamp11((wh / 2 - p.y) / (wh / 2)) * cfg.wCenter * pull;
        }
      }

      // Flank LAST, deliberately outside the `mag < 0.15` gate above. Folded in
      // with the other steering terms it counted as "something urgent is
      // happening", so a warden anywhere in range switched the anchor pull off
      // and the bot orbited it for the rest of the run. Measured: with
      // corruption-born spawns keeping enemies near the player, skill 0.6 fell
      // 17/20 -> 10/20 on seeds 1-20, almost all of it timeouts with anchors
      // still standing. Circling a warden is how the bot FIGHTS one; it is
      // never a reason to stop walking to the objective.
      ax += fkx; ay += fky;

      // -> 8-direction WASD
      const m = len(ax, ay) || 1;
      const dxn = ax / m, dyn = ay / m;
      const th = cfg.moveThreshold;
      input.keys.d = dxn > th;
      input.keys.a = dxn < -th;
      input.keys.s = dyn > th;
      input.keys.w = dyn < -th;

      // -------- aim + fire --------
      // Siege: with no enemy pressing, turn the guns on the nearest anchor —
      // shots are the only thing that damages anchors, runs are unwinnable
      // while one lives, and the old bot never fired at one on purpose.
      const target = this._pickTarget(game, p);
      const enemyD = target ? len(target.x - p.x, target.y - p.y) : Infinity;
      if (anchor && anchor.d < cfg.anchorHuntRange && enemyD > cfg.anchorEnemyFree) {
        input.mouseX = anchor.wx;
        input.mouseY = anchor.wy;
        input.firing = true;
      } else if (target) {
        let tx = target.x, ty = target.y;
        if (cfg.leadAim) {
          const v = this._vel.get(target);
          if (v) {
            const t = len(target.x - p.x, target.y - p.y) / PLAYER_BULLET_SPEED;
            tx += v.vx * t; ty += v.vy * t;
          }
        }
        input.mouseX = tx;
        input.mouseY = ty;
        input.firing = true;
      } else {
        input.firing = false;
      }

      // Aim error: a weaker player tracks imperfectly. Rotate the aim point
      // around the player by a held angular error, redrawn on a hand-correction
      // cadence (per-frame white noise would average out at fire-rate sampling).
      // Draws come from the bot's own seeded stream — the sim RNG is never
      // touched, so recorded inputs stay the replay source of truth. skill=1
      // -> errMax 0 -> no draw, no rotation: byte-identical to the old bot.
      const errMax = (1 - sk) * cfg.aimJitter;
      if (input.firing && errMax > 0) {
        if (--this._aimErrTick <= 0) {
          this._aimErrTick = cfg.aimJitterTicks;
          this._aimErr = (this._jitterRand(game) * 2 - 1) * errMax;
        }
        const jdx = input.mouseX - p.x, jdy = input.mouseY - p.y;
        const jd = len(jdx, jdy) || 1;
        const ja = Math.atan2(jdy, jdx) + this._aimErr;
        input.mouseX = p.x + Math.cos(ja) * jd;
        input.mouseY = p.y + Math.sin(ja) * jd;
      }

      // -------- weapon choice (deterministic, situational) --------
      // close crowd -> fan, dodging under imminent threat -> seeker
      // (fire-and-forget), 2+ enemies lined up toward the target -> lance
      // (its pierce niche; a plain distance gate made it the default in a
      // 4800x3200 world and telemetry showed 0.74 damage share), else bolt.
      if (cfg.weaponLock != null) {
        input.weaponSlot = cfg.weaponLock;
      } else {
        let near = 0, lined = 0;
        const ta = target ? Math.atan2(target.y - p.y, target.x - p.x) : 0;
        for (const e of game.enemies) {
          if (e.dead) continue;
          const d = len(e.x - p.x, e.y - p.y);
          if (d < 240) near++;
          if (target && d < 620) {
            let da = Math.atan2(e.y - p.y, e.x - p.x) - ta;
            while (da >  Math.PI) da -= Math.PI * 2;
            while (da < -Math.PI) da += Math.PI * 2;
            if (Math.abs(da) < 0.18) lined++;
          }
        }
        if (near >= 4) input.weaponSlot = 1;
        else if (imminent) input.weaponSlot = 3;
        else if (lined >= 2) input.weaponSlot = 2;
        else input.weaponSlot = 0;
      }

      // -------- dash (panic button) --------
      // weaker simulated players (skill < 0.4) don't reliably dash to safety
      const dashReady = p.dashTimer <= 0 && sk >= 0.4;
      if (dashReady && imminent) {
        // steer the dash along the escape vector if we have one
        if (dodgeX || dodgeY) {
          const dn = len(dodgeX, dodgeY) || 1;
          input.keys.d = dodgeX / dn > th * 0.6;
          input.keys.a = dodgeX / dn < -th * 0.6;
          input.keys.s = dodgeY / dn > th * 0.6;
          input.keys.w = dodgeY / dn < -th * 0.6;
        }
        input.keys.space = true;
      } else {
        input.keys.space = false;
      }
    }

    // Nearest KNOWN living anchor. The bot has no map omniscience: an anchor
    // is discovered only when it comes within anchorSightRange (≈ what a human
    // sees on screen), and stays remembered for the rest of the run.
    _nearestAnchor(game, p) {
      const w = game.world;
      if (!w || !w.anchors || !w.tileToWorld) return null;
      const sight = this.cfg.anchorSightRange;
      let best = null, bd = Infinity;
      for (const a of w.anchors) {
        if (a.dead) { this._knownAnchors.delete(a); continue; }
        const [wx, wy] = w.tileToWorld(a.col, a.row);
        const d = len(wx - p.x, wy - p.y);
        if (d < sight) this._knownAnchors.add(a);
        if (this._knownAnchors.has(a) && d < bd) { bd = d; best = { a, wx, wy, d }; }
      }
      return best;
    }

    // Exploration scent: the world position of the corruption tile nearest the
    // player, rescanned every ~half second. Corruption radiates from anchors,
    // so walking the gradient uphill is how a human finds the sources. O(tiles)
    // — cheap enough at 2Hz, and cached between scans.
    //
    // Late-game refinement: plain nearest-corruption grinds dormant leftover
    // fields while the last sight-gated anchor sits in never-visited territory
    // (~20% of shield-v7 batch runs timed out at 300s this way). So the map is
    // divided into coarse sectors; a sector counts as swept once the player has
    // stood close enough to its center that anchorSightRange covered ALL of it
    // (swept => any anchor there would be discovered). While living anchors
    // remain (count is HUD-level info, positions stay sight-gated), exploration
    // prefers corruption in unswept sectors, or the nearest unswept sector when
    // no such corruption exists. With every anchor dead it reverts to plain
    // nearest-corruption cleanup for the clean% half of the win condition.
    _exploreScent(game, p) {
      if (--this._exploreTick > 0) return this._exploreTarget;
      this._exploreTick = 30;
      const w = game.world;
      const T = root.TILE || { CORRUPTION: 3 };
      this._exploreTarget = null;
      if (!w || !w.getTile) return null;

      const ts = root.TILE_SIZE || 48;
      const ww = w.cols * ts, wh = w.rows * ts;
      const SEC = 640; // px; half-diagonal 453 + 440 center threshold < sight 900
      const scols = Math.ceil(ww / SEC), srows = Math.ceil(wh / SEC);
      const secIdx = (wx, wy) => {
        const sc = Math.min(scols - 1, (wx / SEC) | 0);
        const sr = Math.min(srows - 1, (wy / SEC) | 0);
        return sr * scols + sc;
      };

      // mark the current sector swept once its whole area is within sight
      const psc = Math.min(scols - 1, (p.x / SEC) | 0);
      const psr = Math.min(srows - 1, (p.y / SEC) | 0);
      if (len((psc + 0.5) * SEC - p.x, (psr + 0.5) * SEC - p.y) < 440) {
        this._visitedSectors.add(psr * scols + psc);
      }

      const hunting = w.livingAnchors ? w.livingAnchors() > 0 : true;
      const [pc, pr] = w.coordToTile(p.x, p.y);
      let bd = Infinity, anyBd = Infinity, anyTarget = null;
      for (let r = 0; r < w.rows; r++) {
        for (let c = 0; c < w.cols; c++) {
          if (w.getTile(c, r) !== T.CORRUPTION) continue;
          const dc = c - pc, dr = r - pr, d = dc * dc + dr * dr;
          if (d < anyBd) { anyBd = d; anyTarget = w.tileToWorld(c, r); }
          if (hunting && d < bd) {
            const [wx, wy] = w.tileToWorld(c, r);
            if (!this._visitedSectors.has(secIdx(wx, wy))) {
              bd = d;
              this._exploreTarget = [wx, wy];
            }
          }
        }
      }

      if (hunting && !this._exploreTarget) {
        // no corruption on unswept ground — sweep the nearest unseen sector;
        // the remaining sight-gated anchors are necessarily in one
        let sbd = Infinity;
        for (let sr = 0; sr < srows; sr++) {
          for (let sc = 0; sc < scols; sc++) {
            if (this._visitedSectors.has(sr * scols + sc)) continue;
            const x = Math.min((sc + 0.5) * SEC, ww - ts);
            const y = Math.min((sr + 0.5) * SEC, wh - ts);
            const d = len(x - p.x, y - p.y);
            if (d < sbd) { sbd = d; this._exploreTarget = [x, y]; }
          }
        }
      }

      if (!this._exploreTarget) this._exploreTarget = anyTarget;
      return this._exploreTarget;
    }

    // -------- A* goal routing --------
    // World point to steer toward for the goal (gx,gy): the next waypoint of a
    // cached A* path over the tile grid, or the goal itself when pathing is
    // off, unnecessary, or fails. Deterministic — pure function of the grid
    // with fixed scan order and tie-breaking, safe for seeded batches. The
    // cache repaths on a fixed cadence (terrain mutates under chain reactions
    // and purification) and immediately when the goal moves to another tile.
    _steerPoint(game, p, gx, gy) {
      const cfg = this.cfg;
      const w = game.world;
      if (!cfg.pathfind || !w || !w.getTile) return [gx, gy];

      const goal = this._passableNear(w, w.coordToTile(gx, gy));
      if (!goal) return [gx, gy];

      // Repath on cadence or goal change only — NOT on a null (failed) path,
      // or an unreachable goal would re-flood the whole grid every calm frame.
      // Failure falls through to the direct pull until the next cadence tick.
      const stale = --this._pathTick <= 0;
      const moved = !this._pathGoal || this._pathGoal[0] !== goal[0] || this._pathGoal[1] !== goal[1];
      if (stale || moved) {
        this._pathTick = cfg.repathTicks;
        this._pathGoal = goal;
        const [pc, pr] = w.coordToTile(p.x, p.y);
        this._path = this._astar(w, pc, pr, goal[0], goal[1]);
      }

      const path = this._path;
      if (!path || path.length === 0) return [gx, gy];
      // Steer at a node a couple of tiles AHEAD of wherever we are along the
      // path. Stateless follow: combat constantly shoves the bot off-line, and
      // a consume-when-reached scheme left missed waypoints pulling it
      // backward (first batch with it: timeouts 1/20 -> 7/20 at skill=1).
      let ni = 0, nd = Infinity;
      for (let i = 0; i < path.length; i++) {
        const d = len(path[i][0] - p.x, path[i][1] - p.y);
        if (d < nd) { nd = d; ni = i; }
      }
      if (nd > cfg.waypointLost) this._pathTick = 0; // drifted off the path — repath
      const j = Math.min(ni + cfg.pathLookahead, path.length - 1);
      if (j === ni && nd < cfg.waypointReach) return [gx, gy]; // path end reached
      return path[j];
    }

    // The goal tile itself, or the nearest passable tile within a small ring
    // when it is blocked (e.g. an explore point on freshly reacted obsidian).
    // null = no passable tile nearby; caller falls back to the direct pull.
    _passableNear(w, ct) {
      const fx = root.TERRAIN_EFFECTS || {};
      const open = (c, r) => {
        if (!w.inBounds(c, r)) return false;
        const e = fx[w.getTile(c, r)];
        return !e || (!e.solid && e.hpDrain < 999);
      };
      const cl = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
      const c0 = cl(ct[0], w.cols - 1), r0 = cl(ct[1], w.rows - 1);
      if (open(c0, r0)) return [c0, r0];
      for (let R = 1; R <= 3; R++) {
        for (let dr = -R; dr <= R; dr++) {
          for (let dc = -R; dc <= R; dc++) {
            if (Math.max(Math.abs(dc), Math.abs(dr)) !== R) continue; // ring only
            if (open(c0 + dc, r0 + dr)) return [c0 + dc, r0 + dr];
          }
        }
      }
      return null;
    }

    // A* over the tile grid. 8-way movement without corner cutting (a diagonal
    // needs both orthogonal neighbours passable — matches the axis-separated
    // slide in sim.moveEntity, which cannot squeeze through a solid corner).
    // Per-tile step cost is derived from TERRAIN_EFFECTS: slow tiles cost more
    // to cross and draining tiles add pathDrainCost per hp/s, so lava is a
    // last resort (~3.5x grass) without ever being a wall — the goal itself
    // usually sits on corruption. Solid tiles and VOID are impassable; a start
    // tile that is itself solid (reaction fired underfoot) may still be left.
    // Returns waypoints as world-space tile centers, start tile excluded, or
    // null when no route exists within the node budget.
    _astar(w, sc, sr, gc, gr) {
      const cfg = this.cfg;
      const fx = root.TERRAIN_EFFECTS || {};
      const cols = w.cols, rows = w.rows, n = cols * rows;
      if (sc < 0 || sc >= cols || sr < 0 || sr >= rows) return null;
      const blockedAt = (c, r) => {
        const e = fx[w.getTile(c, r)];
        return !!e && (e.solid || e.hpDrain >= 999);
      };
      const T = root.TILE || { CORRUPTION: 3 };
      const costAt = (c, r) => {
        const t = w.getTile(c, r);
        const e = fx[t];
        if (!e) return 1;
        // Corruption is exempt from the drain penalty: it is the OBJECTIVE
        // terrain (anchors sit at the center of corruption discs, and the bot
        // purifies as it walks). Penalizing it made A* skirt the very fields
        // the bot exists to push into. Lava keeps the full penalty — pure
        // hazard, ~3.5x grass — without ever being a wall.
        const drain = t === T.CORRUPTION ? 0 : e.hpDrain;
        return 1 / (e.speedMul || 1) + drain * cfg.pathDrainCost;
      };
      const SQRT2 = Math.SQRT2;
      // octile distance with unit step cost (grass) — admissible
      const oct = (c, r) => {
        const dc = Math.abs(c - gc), dr = Math.abs(r - gr);
        return dc > dr ? dc - dr + SQRT2 * dr : dr - dc + SQRT2 * dc;
      };

      const g = new Float64Array(n).fill(Infinity);
      const parent = new Int32Array(n).fill(-1);
      const state = new Uint8Array(n); // 0 unseen, 1 open, 2 closed
      // binary min-heap of [f, seq, node]; seq breaks f-ties by insertion
      // order so the expansion order (and thus the path) is deterministic
      const heap = [];
      let seq = 0;
      const lt = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
      const hpush = (f, node) => {
        heap.push([f, seq++, node]);
        let i = heap.length - 1;
        while (i > 0) {
          const par = (i - 1) >> 1;
          if (!lt(heap[i], heap[par])) break;
          const t = heap[i]; heap[i] = heap[par]; heap[par] = t; i = par;
        }
      };
      const hpop = () => {
        const top = heap[0], last = heap.pop();
        if (heap.length) {
          heap[0] = last;
          let i = 0;
          for (;;) {
            const l = i * 2 + 1, r = l + 1;
            let m = i;
            if (l < heap.length && lt(heap[l], heap[m])) m = l;
            if (r < heap.length && lt(heap[r], heap[m])) m = r;
            if (m === i) break;
            const t = heap[i]; heap[i] = heap[m]; heap[m] = t;
            i = m;
          }
        }
        return top;
      };

      const OFF = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      const start = sc + sr * cols, target = gc + gr * cols;
      g[start] = 0;
      hpush(oct(sc, sr), start);
      let expanded = 0;
      while (heap.length) {
        const node = hpop()[2];
        if (state[node] === 2) continue; // stale duplicate entry
        state[node] = 2;
        if (node === target) break;
        if (++expanded > cfg.pathMaxExpand) return null;
        const c = node % cols, r = (node / cols) | 0;
        for (let k = 0; k < 8; k++) {
          const dc = OFF[k][0], dr = OFF[k][1];
          const nc = c + dc, nr = r + dr;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          if (blockedAt(nc, nr)) continue;
          if (dc !== 0 && dr !== 0 && (blockedAt(nc, r) || blockedAt(c, nr))) continue;
          const ni = nc + nr * cols;
          if (state[ni] === 2) continue;
          const ng = g[node] + costAt(nc, nr) * (dc !== 0 && dr !== 0 ? SQRT2 : 1);
          if (ng < g[ni]) {
            g[ni] = ng;
            parent[ni] = node;
            state[ni] = 1;
            hpush(ng + oct(nc, nr), ni);
          }
        }
      }
      if (state[target] !== 2) return null;
      const out = [];
      for (let node = target; node !== -1; node = parent[node]) {
        out.push(w.tileToWorld(node % cols, (node / cols) | 0));
      }
      out.pop();     // the start tile — we are standing on it
      out.reverse();
      return out;
    }

    // -------- terraforming pass (runs after _control, may claim the frame) --------
    // Deterministic tool use through the same input path a human clicks: pick a
    // tile, set toolSlot + mouse + toolApply for ONE step, release the slot
    // otherwise. The recorder captures the slot in the keymask and the apply in
    // toolUses, so golden-token replays reproduce every use bit-identically.
    // Priorities: (1) self-rescue — purify a draining tile under or beside the
    // player (terrain drain is the top killer in batch telemetry); (2) expansion
    // — purify the nearest corruption in reach, gated on a water buffer so the
    // economy never starves mid-fight.
    _terraform(game) {
      const input = game.input;
      // release the tool slot by default; it is set only on an apply frame
      input.toolSlot = -1;
      game.toolSlot = -1;
      const cfg = this.cfg;
      if (!cfg.terraform || !game.world || game.toolCd > 0) return;
      const world = game.world, p = game.player;
      const T = root.TILE || { GRASS: 0, WATER: 1, LAVA: 2, CORRUPTION: 3 };
      const water = game.resources ? game.resources.water : 0;
      if (water < 4) return;                       // purify costs 4 water
      const [pc, pr] = world.coordToTile(p.x, p.y);
      const drains = (t) => t === T.LAVA || t === T.CORRUPTION;
      let tc = -1, trw = -1;
      // (1) self-rescue: the tile underfoot, then its 4 neighbours
      for (const [c, r] of [[pc, pr], [pc + 1, pr], [pc - 1, pr], [pc, pr + 1], [pc, pr - 1]]) {
        if (world.inBounds(c, r) && drains(world.getTile(c, r))) { tc = c; trw = r; break; }
      }
      // (2) expansion: nearest corruption within tfReach (fixed scan order,
      // squared-distance tie-break — deterministic for seeded batches)
      if (tc < 0 && water >= cfg.tfWaterFloor) {
        const R = cfg.tfReach;
        let bd = Infinity;
        for (let dr = -R; dr <= R; dr++) {
          for (let dc = -R; dc <= R; dc++) {
            const c = pc + dc, r = pr + dr;
            if (!world.inBounds(c, r) || world.getTile(c, r) !== T.CORRUPTION) continue;
            const d = dc * dc + dr * dr;
            if (d < bd) { bd = d; tc = c; trw = r; }
          }
        }
      }
      if (tc < 0) return;
      const [wx, wy] = world.tileToWorld(tc, trw);
      input.toolSlot = 2;          // purify
      game.toolSlot = 2;
      input.mouseX = wx;
      input.mouseY = wy;
      input.toolApply = true;
      input.firing = false;        // this frame's click is the tool, not the trigger
    }

    _pickTarget(game, p) {
      let best = null, bestScore = -Infinity;
      for (const e of game.enemies) {
        const d = len(e.x - p.x, e.y - p.y) || 1;
        let s = 320 / d;                                   // closeness
        s += (1 - e.hp / e.maxHp) * 40;                    // finish wounded foes
        s += e.dmg * 0.5;                                  // prioritize dangerous
        if (e.ai === 'ranged') s += 45;                    // shooters are persistent
        if (e.ai === 'spitter') s += 70;                   // it attacks the objective
        if (e.boss) s += 90;                               // the guardian gates the win
        if (e.frontShield && e.faceX != null) {            // warden: discount head-on shots
          const sx = (e.x - p.x) / d, sy = (e.y - p.y) / d;
          const dot = -sx * e.faceX - sy * e.faceY;
          if (dot > Math.cos(e.shieldArc)) s -= 30;
        }
        if (s > bestScore) { bestScore = s; best = e; }
      }
      return best;
    }
  }

  root.Bot = Bot;
  root.botConfig = root.botConfig || {};
  if (typeof module !== 'undefined' && module.exports) module.exports = { Bot };
})();
