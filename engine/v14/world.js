/* ============================================================================
 * world.js — Tile-grid world, terrain, and chain reactions for Tao Shooter
 * ----------------------------------------------------------------------------
 * Owns the 2D tile map that replaces the old fixed-viewport arena. The world is
 * larger than the screen; a camera offset (computed by the Shell) scrolls across
 * it. Tiles affect movement speed, deal damage-over-time, and react with each
 * other (water+lava=obsidian, etc.).
 *
 * The world grid is deterministic: generate() consumes N calls from the SIM RNG
 * stream, called at a fixed point in Game.startRun() (before the first wave) so
 * that seed + world RNG calls + wave RNG calls = reproducible.
 *
 * Exposes on window / globalThis:
 *   WorldGrid, TILE, TILE_COLORS, TERRAIN_EFFECTS,
 *   WORLD_W, WORLD_H, TILE_SIZE
 * ========================================================================== */
(function () {
  'use strict';

  // ---------- Tile types ----------
  const TILE = {
    GRASS:       0,
    WATER:       1,
    LAVA:        2,
    CORRUPTION:  3,
    OBSIDIAN:    4,
    VOID:        5,
    _NAMES: ['grass','water','lava','corruption','obsidian','void'],
  };

  // ---------- World dimensions ----------
  // Derive the pixel size FROM the grid, never the other way round. When
  // WORLD_H was 3200 the row count came out at 66.666: Uint8Array truncated to
  // 66 rows of storage while inBounds() still accepted row 66, so the bottom
  // strip of the map silently read and wrote past the end of the array.
  const TILE_SIZE = 48;
  const COLS      = 100;
  const ROWS      = 66;
  const WORLD_W   = COLS * TILE_SIZE;   // 4800
  const WORLD_H   = ROWS * TILE_SIZE;   // 3168

  // ---------- Terrain effect lookup (per-tile-type multipliers) ----------
  const TERRAIN_EFFECTS = {};
  TERRAIN_EFFECTS[TILE.GRASS]      = { speedMul: 1.0,  hpDrain: 0,   solid: false };
  TERRAIN_EFFECTS[TILE.WATER]      = { speedMul: 0.5,  hpDrain: 0,   solid: false };
  TERRAIN_EFFECTS[TILE.LAVA]       = { speedMul: 0.75, hpDrain: 18,  solid: false };  // hp/s
  TERRAIN_EFFECTS[TILE.CORRUPTION] = { speedMul: 0.85, hpDrain: 10,  solid: false };
  // speedMul stays 1: impassability is enforced by the sim's solid-tile
  // collision test. A speedMul of 0 froze forever any entity that ended up
  // standing on obsidian (e.g. when a water+lava reaction fired underneath it).
  TERRAIN_EFFECTS[TILE.OBSIDIAN]   = { speedMul: 1.0,  hpDrain: 0,   solid: true  };  // impassable
  TERRAIN_EFFECTS[TILE.VOID]       = { speedMul: 1.0,  hpDrain: 999, solid: false };  // insta-kill

  // ---------- Tile colours for rendering ----------
  const TILE_COLORS = {};
  TILE_COLORS[TILE.GRASS]      = '#1a2e1a';
  TILE_COLORS[TILE.WATER]      = '#1a4a6a';
  TILE_COLORS[TILE.LAVA]       = '#6a2a0a';
  TILE_COLORS[TILE.CORRUPTION] = '#3a1a3a';
  TILE_COLORS[TILE.OBSIDIAN]   = '#2a2a2e';
  TILE_COLORS[TILE.VOID]       = '#000000';

  // ---------- Chain reaction config ----------
  const CHAIN_INTERVAL = 0.5;    // seconds between reaction scans
  const MAX_REACTIONS  = 32;     // cap per tick to prevent cascade stall
  const MAX_SPREADS    = 20;     // cap per tick for corruption spread

  // ---------- Corruption spread config ----------
  const CORRUPTION_SPREAD_CHANCE = 0.15;  // per-tile chance to spread each interval
  const ANCHOR_SPREAD_INTERVAL   = 0.5;   // seconds between anchor spread ticks
  // ---- bitset scan helper -------------------------------------------------
  // First set bit index in [i, end) of a Uint32Array bitset, or -1. The two
  // round-robin sweeps in WorldGrid.update use this to hop over stretches of
  // tiles they would only have skipped, visiting the SAME tiles in the SAME
  // order as a linear scan (so RNG draw order is unchanged).
  function nextSet(bits, i, end) {
    let w = i >>> 5;
    const endW = (end + 31) >>> 5;
    let word = bits[w] & (0xFFFFFFFF << (i & 31));
    for (;;) {
      if (word) {
        const j = (w << 5) + (31 - Math.clz32(word & -word));
        return j < end ? j : -1;
      }
      if (++w >= endW) return -1;
      word = bits[w];
    }
  }
  const SPREAD_DX = [-1, 1, 0, 0], SPREAD_DY = [0, 0, -1, 1];   // was dirs[[-1,0],[1,0],[0,-1],[0,1]]
  function isReactive(t) { return t === TILE.WATER || t === TILE.LAVA || t === TILE.CORRUPTION; }

  const ANCHOR_INFLUENCE         = 12;    // tiles: base radius (+ tier*4) within which
                                          // corruption self-spreads around a living anchor

  // ---------- Anchor shield config (purify-first gating) ----------
  // An anchor is shielded while the land around it is corrupted: damage is
  // reduced by up to ANCHOR_SHIELD_DR, scaling with the local corruption
  // fraction between LO (fully vulnerable) and HI (fully shielded). This forces
  // the terraform loop — purify the field, then break the anchor — instead of
  // focus-firing anchors down through their own corruption.
  // DR is deliberately < 1: a fully shielded anchor still dies to ~20s of
  // sustained fire, so a lost-map state (no water -> no purify) degrades into a
  // slow grind instead of a mathematically unwinnable stalemate.
  const ANCHOR_SHIELD_LO     = 0.12;  // local corruption frac at/below which shield = 0
  const ANCHOR_SHIELD_HI     = 0.45;  // local corruption frac at/above which shield = 1
  const ANCHOR_SHIELD_DR     = 0.80;  // max damage reduction at full shield
  const ANCHOR_SHIELD_RECALC = 0.25;  // seconds between shield recomputes

  // ============================================================
  //  CorruptionAnchor — point source that spreads corruption
  //  autonomously. Has HP, can be destroyed, drops Essence.
  // ============================================================
  class CorruptionAnchor {
    constructor(col, row, tier) {
      this.col = col; this.row = row;
      this.tier = tier;                    // 1-3: spread rate + HP
      this.maxHp = tier * 60;
      this.hp = this.maxHp;
      this.spreadInterval = 2.5 / tier;    // seconds between spread pulses
      this.spreadRadius = 1 + tier;        // tiles per spread
      this._timer = 0;
      this.dead = false;
      this._pulseTimer = 0;
      this._spawnTimer = 0;
      this.shieldRadius = 3 + tier;        // tiles sampled for the shield field
      this.shield = 1;                     // 0..1 — anchors spawn on corruption, shielded
      this._shieldTimer = ANCHOR_SHIELD_RECALC; // recompute on first tick
    }

    // Local corruption fraction -> shield strength (0..1). Deterministic: pure
    // function of the tile grid, recomputed on a fixed cadence from tick().
    _computeShield(world) {
      const R = this.shieldRadius;
      let total = 0, corrupt = 0;
      for (let dr = -R; dr <= R; dr++) {
        for (let dc = -R; dc <= R; dc++) {
          const c = this.col + dc, r = this.row + dr;
          if (!world.inBounds(c, r)) continue;
          total++;
          if (world.getTile(c, r) === TILE.CORRUPTION) corrupt++;
        }
      }
      const frac = total > 0 ? corrupt / total : 0;
      const t = (frac - ANCHOR_SHIELD_LO) / (ANCHOR_SHIELD_HI - ANCHOR_SHIELD_LO);
      const c = t < 0 ? 0 : t > 1 ? 1 : t;
      // sqrt: concave curve — a half-corrupted field shields at ~70%, so full
      // dps genuinely requires purifying the field, not just chipping at it
      this.shield = Math.sqrt(c);
      return this.shield;
    }

    // Tick the anchor — spread corruption and run boss behaviour.
    // Returns array of {col, row} for tiles corrupted this tick.
    // Spread positions are appended to `out` (a caller-owned array, reset by
    // the caller) instead of a fresh array per anchor per step.
    tick(dt, world, rng, game, out) {
      const resist = (c, r) => (game && game.spreadResistanceAt) ? game.spreadResistanceAt(c, r) : 1;
      if (this.dead) return out;
      this._timer += dt;
      this._shieldTimer += dt;
      if (this._shieldTimer >= ANCHOR_SHIELD_RECALC) {
        this._shieldTimer = 0;
        this._computeShield(world);
      }
      const results = out;
      // siege enrage: a damaged anchor spreads twice as fast, actively
      // re-corrupting its shield field — a siege is purify-vs-spread attrition,
      // not a one-time toll
      const interval = this.hp < this.maxHp ? this.spreadInterval * 0.5 : this.spreadInterval;
      if (this._timer >= interval) {
        this._timer = 0;
        for (let i = 0; i < this.spreadRadius; i++) {
          const ox = Math.round(rng() * 2 - 1);
          const oy = Math.round(rng() * 2 - 1);
          const nc = this.col + ox, nr = this.row + oy;
          if (world.inBounds(nc, nr)) {
            const tile = world.getTile(nc, nr);
            if ((tile === TILE.GRASS || tile === TILE.WATER) && rng() < resist(nc, nr)) {
              world.setTile(nc, nr, TILE.CORRUPTION);
              results.push({ col: nc, row: nr });
            }
          }
        }
      }
      // Tier 2+: periodic area warp
      if (this.tier >= 2) {
        this._pulseTimer += dt;
        if (this._pulseTimer >= 4.0) {
          this._pulseTimer = 0;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const nc = this.col + dc, nr = this.row + dr;
              if (world.inBounds(nc, nr) && world.getTile(nc, nr) === TILE.GRASS) {
                if (rng() < 0.3 * resist(nc, nr)) world.setTile(nc, nr, TILE.CORRUPTION);
              }
            }
          }
        }
      }
      return results;
    }

    // Apply damage through the shield. Mitigation lives HERE so every damage
    // source pays it. Returns the damage actually dealt.
    hurt(amount) {
      const dealt = amount * (1 - ANCHOR_SHIELD_DR * this.shield);
      this.hp -= dealt;
      if (this.hp <= 0) { this.hp = 0; this.dead = true; }
      return dealt;
    }
  }

  // ============================================================
  //  WorldGrid
  // ============================================================
  class WorldGrid {
    constructor(cols, rows, tileSize) {
      // Floor defensively: a fractional row count desynchronises inBounds()
      // from the backing array (see the WORLD_H note above).
      this.cols = Math.max(1, Math.floor(cols));
      this.rows = Math.max(1, Math.floor(rows));
      this.tileSize = tileSize;
      this.tiles = new Uint8Array(this.cols * this.rows);   // all GRASS (0) initially
      // Per-type tile counts, kept in lockstep by setTile()/generate(). The
      // spawner asks for the corruption count EVERY step; scanning ~all tiles
      // 60x/s was ~7% of sim time. Same numbers, O(1).
      this._counts = new Uint32Array(TILE._NAMES.length);
      this._counts[TILE.GRASS] = this.cols * this.rows;
      // Bitsets for the two update() sweeps: corruption tiles, and "reactive"
      // tiles (water/lava/corruption — anything the chain-reaction scan looks
      // at). Kept in lockstep by setTile()/generate().
      const words = (this.cols * this.rows + 31) >>> 5;
      this._corrBits = new Uint32Array(words);
      this._reactBits = new Uint32Array(words);
      this.anchors = [];                          // CorruptionAnchor[]
      this._chainTimer = 0;
      this._corruptionTimer = 0;                  // accumulator for background spread
      this._reactions = [];                        // pending reaction effects
      this._spreadBuf = [];                        // scratch for anchor.tick() output
      // Round-robin scan cursors. The spread/reaction scans are capped per tick
      // (MAX_SPREADS / MAX_REACTIONS); restarting from tile 0 every time meant
      // the top-left of the map consumed the whole budget and the bottom half
      // effectively never spread or reacted. These resume where they left off.
      this._spreadCursor = 0;
      this._reactCursor = 0;
    }

    // ---------- tile access ----------
    _idx(col, row) { return col + row * this.cols; }

    getTile(col, row) {
      if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return TILE.VOID;
      return this.tiles[this._idx(col, row)];
    }

    setTile(col, row, type) {
      if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
      const i = this._idx(col, row);
      const prev = this.tiles[i];
      if (prev !== type) {
        this._counts[prev]--; this._counts[type]++;
        const w = i >>> 5, m = 1 << (i & 31);
        if (type === TILE.CORRUPTION) this._corrBits[w] |= m;
        else if (prev === TILE.CORRUPTION) this._corrBits[w] &= ~m;
        const wasR = isReactive(prev), isR = isReactive(type);
        if (isR && !wasR) this._reactBits[w] |= m;
        else if (wasR && !isR) this._reactBits[w] &= ~m;
      }
      this.tiles[i] = type;
      // Render-side dirty-tile hook (Shell's terrain layer cache). Purely
      // additive: null in headless/batch runs, never touches sim state or RNG.
      if (this.onTileChange) this.onTileChange(col, row, type);
      return true;
    }

    inBounds(col, row) {
      return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
    }

    // world-space pixel → tile coordinate
    coordToTile(wx, wy) {
      return [
        Math.floor(wx / this.tileSize),
        Math.floor(wy / this.tileSize),
      ];
    }

    // tile coordinate → world-space pixel center
    tileToWorld(col, row) {
      return [
        col * this.tileSize + this.tileSize / 2,
        row * this.tileSize + this.tileSize / 2,
      ];
    }

    // ---------- deterministic world generation ----------
    // Consumes N calls from the SIM RNG stream. Called exactly once per run,
    // before startLayer(1). The RNG function is passed in so the call count is
    // deterministic: generate(rng) + N*rng() = same total draws per seed.
    generate(rng) {
      // Reset to all grass
      this.tiles.fill(TILE.GRASS);
      this._counts.fill(0);
      this._counts[TILE.GRASS] = this.tiles.length;
      this._corrBits.fill(0);
      this._reactBits.fill(0);
      this.anchors = [];

      // Reset the update() machinery too, not just the tiles. These are the
      // PHASE of the world's own clocks and the position of its round-robin
      // scan cursors, and a second run on the same Game used to inherit them
      // from the first — so run 2 of a chain (every Restart, every bot run
      // after the first) began with its background spread already part-way
      // through its interval and its scan pointed at wherever run 1 stopped.
      // The run played fine; it simply was not the run its own replay token
      // described, because a token is re-simulated on a FRESH game where all
      // of this starts at zero. Bit-identical re-sim is the contract the whole
      // gallery, the leaderboard and the clip renderer stand on, so the world's
      // reset has to be complete, not nearly complete.
      this._chainTimer = 0;
      this._corruptionTimer = 0;
      this._reactions.length = 0;
      this._spreadBuf.length = 0;
      this._spreadCursor = 0;
      this._reactCursor = 0;

      // (1) Water bodies — 8-12 clusters of 3-6 tiles
      const nWater = 8 + Math.floor(rng() * 5);   // 8-12
      for (let i = 0; i < nWater; i++) {
        const cx = Math.floor(rng() * this.cols);
        const cy = Math.floor(rng() * this.rows);
        const size = 3 + Math.floor(rng() * 4);    // 3-6
        this._paintCluster(cx, cy, size, TILE.WATER, rng);
      }

      // (2) Lava pools — 4-8 clusters of 2-4 tiles
      const nLava = 4 + Math.floor(rng() * 5);     // 4-8
      for (let i = 0; i < nLava; i++) {
        const cx = Math.floor(rng() * this.cols);
        const cy = Math.floor(rng() * this.rows);
        const size = 2 + Math.floor(rng() * 3);     // 2-4
        this._paintCluster(cx, cy, size, TILE.LAVA, rng);
      }

      // (3) Corruption patches — 5-10 single tiles with spreading
      const nCorrupt = 5 + Math.floor(rng() * 6);   // 5-10
      for (let i = 0; i < nCorrupt; i++) {
        const cx = Math.floor(rng() * this.cols);
        const cy = Math.floor(rng() * this.rows);
        this.setTile(cx, cy, TILE.CORRUPTION);
        // 50% chance of 1-2 adjacent corrupt tiles
        if (rng() < 0.5) {
          const spread = 1 + Math.floor(rng() * 2);  // 1-2
          for (let s = 0; s < spread; s++) {
            const ox = Math.round(rng() * 2 - 1);
            const oy = Math.round(rng() * 2 - 1);
            if (this.inBounds(cx + ox, cy + oy) && this.getTile(cx + ox, cy + oy) === TILE.GRASS) {
              this.setTile(cx + ox, cy + oy, TILE.CORRUPTION);
            }
          }
        }
      }

      // (4) Obsidian walls — 2-4 multi-tile lines (ancient barriers)
      const nWalls = 2 + Math.floor(rng() * 3);     // 2-4
      for (let i = 0; i < nWalls; i++) {
        const cx = Math.floor(rng() * this.cols);
        const cy = Math.floor(rng() * this.rows);
        const len = 2 + Math.floor(rng() * 4);       // 2-5
        const dir = rng() < 0.5 ? 1 : 0;             // horizontal or vertical
        for (let s = 0; s < len; s++) {
          const col = dir ? cx + s : cx;
          const row = dir ? cy : cy + s;
          if (this.inBounds(col, row) && this.getTile(col, row) === TILE.GRASS) {
            this.setTile(col, row, TILE.OBSIDIAN);
          }
        }
      }

      // (5) Corruption anchors — 3-5 point sources placed on existing corruption
      const nAnchors = 3 + Math.floor(rng() * 3);   // 3-5
      // Collect corruption tile positions
      const corrPositions = [];
      for (let i = 0; i < this.tiles.length; i++) {
        if (this.tiles[i] === TILE.CORRUPTION) corrPositions.push(i);
      }
      // Shuffle and pick
      for (let i = corrPositions.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [corrPositions[i], corrPositions[j]] = [corrPositions[j], corrPositions[i]];
      }
      const placed = Math.min(nAnchors, corrPositions.length);
      for (let i = 0; i < placed; i++) {
        const idx = corrPositions[i];
        const col = idx % this.cols;
        const row = Math.floor(idx / this.cols);
        const tier = 1 + Math.floor(rng() * 3);  // 1-3
        const anchor = new CorruptionAnchor(col, row, tier);
        // Seed the anchor's shield field: corrupt a disc around it so the
        // purify-first gate is up from t=0. Without this, anchors spawn with a
        // patch smaller than the shield's sample radius — shield 0.00 — and the
        // opening rush (win in <30s) goes completely ungated.
        const R = anchor.shieldRadius - 1;
        for (let dr = -R; dr <= R; dr++) {
          for (let dc = -R; dc <= R; dc++) {
            if (dc * dc + dr * dr > R * R) continue;
            const nc = col + dc, nr = row + dr;
            if (!this.inBounds(nc, nr)) continue;
            const t = this.getTile(nc, nr);
            if ((t === TILE.GRASS || t === TILE.WATER) && rng() < 0.85) {
              this.setTile(nc, nr, TILE.CORRUPTION);
            }
          }
        }
        this.anchors.push(anchor);
      }
    }

    // Grow a cluster of `type` around (cx, cy) using random walk
    _paintCluster(cx, cy, size, type, rng) {
      let col = Math.max(0, Math.min(this.cols - 1, cx));
      let row = Math.max(0, Math.min(this.rows - 1, cy));
      for (let i = 0; i < size; i++) {
        if (this.inBounds(col, row)) {
          this.setTile(col, row, type);
        }
        // random walk to neighbour
        col += Math.round(rng() * 2 - 1);
        row += Math.round(rng() * 2 - 1);
        col = Math.max(0, Math.min(this.cols - 1, col));
        row = Math.max(0, Math.min(this.rows - 1, row));
      }
    }

    // ---------- frustum-culled tile iterator for rendering ----------
    // Returns an array of {col, row, type} for each visible tile.
    getVisibleTiles(camX, camY, viewW, viewH) {
      const ts = this.tileSize;
      const startCol = Math.max(0, Math.floor(camX / ts));
      const startRow = Math.max(0, Math.floor(camY / ts));
      const endCol   = Math.min(this.cols - 1, Math.ceil((camX + viewW) / ts));
      const endRow   = Math.min(this.rows - 1, Math.ceil((camY + viewH) / ts));

      const result = [];
      for (let row = startRow; row <= endRow; row++) {
        for (let col = startCol; col <= endCol; col++) {
          const type = this.getTile(col, row);
          if (type !== TILE.VOID) {
            result.push({
              col, row, type,
              x: col * ts,
              y: row * ts,
            });
          }
        }
      }
      return result;
    }

    // ---------- world tick: anchors + corruption spread + chain reactions ----------
    // Called each frame; accumulates dt, then scans for reaction pairs at a
    // fixed interval. Returns an array of effect descriptors for rendering.
    // rng is the SIM RNG function (deterministic); fxRng is the render RNG (optional).
    update(dt, game, rng) {
      this._chainTimer += dt;
      this._reactions.length = 0;

      // --- tick corruption anchors (autonomous spread) ---
      if (rng) {
        const spread = this._spreadBuf;
        for (let k = 0; k < this.anchors.length; k++) {
          const anchor = this.anchors[k];
          if (anchor.dead) continue;
          spread.length = 0;
          anchor.tick(dt, this, rng, game, spread);
          for (let j = 0; j < spread.length; j++) {
            const col = spread[j].col, row = spread[j].row;
            this._reactions.push({
              colA: col, rowA: row, colB: col, rowB: row,
              newA: TILE.CORRUPTION, newB: TILE.CORRUPTION,
              effect: 'corruptSpread', explosion: false,
            });
          }
        }
      }

      // --- background corruption spread (tile-to-tile) ---
      // Gated by ANCHOR INFLUENCE: corruption self-spreads only within
      // ANCHOR_INFLUENCE tiles of a LIVING anchor. Anchors are the sources —
      // kill one and its region goes dormant, so late-game reclaim is possible.
      // Ungated, the capped sweep (MAX_SPREADS per interval) beats any purify
      // rate once the border is long, and every long run tipped into a
      // fully-corrupted, unwinnable map (batch telemetry: deaths at clean≈4.5%,
      // some with zero anchors left).
      if (rng && this.anchors.length) {
        this._corruptionTimer += dt;
        if (this._corruptionTimer >= ANCHOR_SPREAD_INTERVAL) {
          this._corruptionTimer = 0;
          const living = [];
          for (const a of this.anchors) if (!a.dead) living.push(a);
          let spreads = 0;
          // Round-robin sweep: continue from where the previous tick stopped so
          // every part of the map gets its share of the MAX_SPREADS budget.
          const total = this.tiles.length;
          const bits = this._corrBits;
          let scanned = 0;
          let i = this._spreadCursor % total;
          // Equivalent to a linear scan from the cursor that `continue`s on
          // every non-corruption tile — the bitset just jumps those in bulk.
          while (living.length && scanned < total && spreads < MAX_SPREADS) {
            const end = Math.min(total, i + (total - scanned));
            const j = nextSet(bits, i, end);
            if (j < 0) { scanned += end - i; i = end % total; continue; }
            scanned += j - i; i = j;
            spread: {
              const c = i % this.cols, r = (i / this.cols) | 0;
              let near = false;
              for (let k = 0; k < living.length; k++) {
                const a = living[k];
                const R = ANCHOR_INFLUENCE + a.tier * 4;
                const dc = a.col - c, dr = a.row - r;
                if (dc * dc + dr * dr <= R * R) { near = true; break; }
              }
              if (!near) break spread;
              if (rng() >= CORRUPTION_SPREAD_CHANCE) break spread;
              const d = Math.floor(rng() * 4);
              const nc = c + SPREAD_DX[d], nr = r + SPREAD_DY[d];
              if (this.inBounds(nc, nr)) {
                const t = this.getTile(nc, nr);
                const resist = (game && game.spreadResistanceAt) ? game.spreadResistanceAt(nc, nr) : 1;
                if ((t === TILE.GRASS || t === TILE.WATER) && rng() < resist) {
                  this.setTile(nc, nr, TILE.CORRUPTION);
                  this._reactions.push({
                    colA: nc, rowA: nr, colB: nc, rowB: nr,
                    newA: TILE.CORRUPTION, newB: TILE.CORRUPTION,
                    effect: 'corruptSpread', explosion: false,
                  });
                  spreads++;
                }
              }
            }
            scanned++; i = (i + 1) % total;
          }
          this._spreadCursor = i;
        }
      }

      // --- chain reactions (existing) ---
      if (this._chainTimer < CHAIN_INTERVAL) return this._reactions;
      this._chainTimer = 0;

      let count = 0;

      // Scan tiles round-robin, checking neighbours for reaction pairs.
      // To avoid double-processing, we only check right + down neighbours.
      // Bitset-skipped linear scan (see nextSet): visits exactly the water /
      // lava / corruption tiles a full scan would, in the same order.
      const totalTiles = this.tiles.length;
      const rbits = this._reactBits;
      let ri = this._reactCursor % totalTiles;
      let rscanned = 0;
      while (rscanned < totalTiles && count < MAX_REACTIONS) {
        const end = Math.min(totalTiles, ri + (totalTiles - rscanned));
        const j = nextSet(rbits, ri, end);
        if (j < 0) { rscanned += end - ri; ri = end % totalTiles; continue; }
        rscanned += j - ri; ri = j;
        const a = this.tiles[ri];
        const col = ri % this.cols, row = (ri / this.cols) | 0;
        // right neighbour, then down (only these two: no double-processing)
        if (col + 1 < this.cols) {
          const reaction = this._react(a, this.tiles[ri + 1], col, row, col + 1, row);
          if (reaction) { this._reactions.push(reaction); count++; }
        }
        if (count < MAX_REACTIONS && row + 1 < this.rows) {
          const reaction = this._react(a, this.tiles[ri + this.cols], col, row, col, row + 1);
          if (reaction) { this._reactions.push(reaction); count++; }
        }
        rscanned++; ri = (ri + 1) % totalTiles;
      }
      this._reactCursor = ri;

      // Apply the queued reactions
      for (const r of this._reactions) {
        if (r.effect !== 'corruptSpread') {
          this.setTile(r.colA, r.rowA, r.newA);
          this.setTile(r.colB, r.rowB, r.newB);
        }
        if (r.explosion) {
          // area clear around explosion site
          this._clearRadius(r.colA, r.rowA, 1);
          this._clearRadius(r.colB, r.rowB, 1);
        }
      }

      return this._reactions;
    }

    // Check a pair of adjacent tiles for a reaction. Returns a reaction
    // descriptor or null.
    _react(a, b, colA, rowA, colB, rowB) {
      // Sort by tile type for canonical pair matching
      const lo = a < b ? a : b, hi = a < b ? b : a;

      // water + lava → obsidian (steam)
      if (lo === TILE.WATER && hi === TILE.LAVA) {
        return {
          colA, rowA, colB, rowB,
          newA: TILE.OBSIDIAN, newB: TILE.OBSIDIAN,
          effect: 'steam',
          explosion: false,
        };
      }

      // corruption + lava → explosion (clears both, area damage)
      // NOTE the operand order: the pair is canonicalised lo=min/hi=max above,
      // and LAVA is 2 while CORRUPTION is 3. Written the other way round (as it
      // was from the first commit until 2026-08-26) this guard can never hold,
      // and the whole explosion path below — _clearRadius on both tiles, the
      // screen shake, 25 damage in an 80px radius, 12 to the player — is dead.
      // The two neighbouring reactions only work by luck of alphabetical order.
      if (lo === TILE.LAVA && hi === TILE.CORRUPTION) {
        return {
          colA, rowA, colB, rowB,
          newA: TILE.GRASS, newB: TILE.GRASS,
          effect: 'explosion',
          explosion: true,
        };
      }

      // water + corruption → grass (purification)
      if (lo === TILE.WATER && hi === TILE.CORRUPTION) {
        return {
          colA, rowA, colB, rowB,
          newA: TILE.GRASS, newB: TILE.GRASS,
          effect: 'purify',
          explosion: false,
        };
      }

      return null;
    }

    // Clear tiles in a small radius (used by explosions)
    _clearRadius(col, row, radius) {
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          const nc = col + dc, nr = row + dr;
          if (this.inBounds(nc, nr) && this.getTile(nc, nr) !== TILE.OBSIDIAN) {
            this.setTile(nc, nr, TILE.GRASS);
          }
        }
      }
    }

    // ---------- tile digest for hashState ----------
    // Stable fingerprint of the world grid. FNV-1a straight over the tile bytes:
    // no intermediate string, so covering EVERY tile is cheaper than the old
    // "sample every 4th tile" version was. That stride was 4 against 100
    // columns, so it only ever sampled columns 0, 4, 8 … — three quarters of
    // all tile changes were invisible to the determinism hash guarding replays.
    digest() {
      const t = this.tiles;
      let h = 0x811c9dc5;
      for (let i = 0; i < t.length; i++) {
        h ^= t[i];
        h = Math.imul(h, 0x01000193);
      }
      return (h >>> 0).toString(16).padStart(8, '0');
    }

    // ---------- tile counting utilities ----------
    countType(type) {
      return (type >= 0 && type < this._counts.length) ? this._counts[type] : 0;
    }

    // ---------- territory breakdown ----------
    territory() {
      const c = this._counts;
      const grass = c[TILE.GRASS], water = c[TILE.WATER], lava = c[TILE.LAVA],
            corruption = c[TILE.CORRUPTION], obsidian = c[TILE.OBSIDIAN];
      const total = this.tiles.length;
      return {
        grass: grass / total * 100,
        water: water / total * 100,
        lava: lava / total * 100,
        corruption: corruption / total * 100,
        obsidian: obsidian / total * 100,
        clean: (grass + water) / total * 100,
      };
    }

    // Find anchor at a tile position (returns anchor or null)
    anchorAt(col, row) {
      for (const a of this.anchors) {
        if (!a.dead && a.col === col && a.row === row) return a;
      }
      return null;
    }

    // Sample a living corruption tile at least `minDist` px from (px, py).
    // Rejection sampling against the corruption bitset with a fixed try budget
    // — one rng draw per try — so the cost never scales with the map and the
    // draw count stays bounded (and therefore replay-stable). Returns the tile
    // centre [wx, wy], or null when the budget runs out: early on, and once the
    // map is nearly clean, there simply is not much blight to be born from, and
    // the caller falls back to an edge spawn.
    sampleCorruption(rng, px, py, minDist, tries) {
      const n = this.tiles.length, md2 = minDist * minDist;
      for (let k = 0; k < tries; k++) {
        const i = Math.floor(rng() * n);
        if (!(this._corrBits[i >>> 5] & (1 << (i & 31)))) continue;
        const col = i % this.cols, row = (i / this.cols) | 0;
        const wx = col * this.tileSize + this.tileSize / 2;
        const wy = row * this.tileSize + this.tileSize / 2;
        const dx = wx - px, dy = wy - py;
        if (dx * dx + dy * dy < md2) continue;
        return [wx, wy];
      }
      return null;
    }

    // Count living anchors
    livingAnchors() {
      let n = 0;
      for (const a of this.anchors) if (!a.dead) n++;
      return n;
    }
  }

  // ---------- exports ----------
  const api = { WorldGrid, CorruptionAnchor, TILE, TILE_COLORS, TERRAIN_EFFECTS, WORLD_W, WORLD_H, TILE_SIZE };
  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};
  for (const k in api) root[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
