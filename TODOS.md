# TODOS.md — Tao Shooter: Top-Down Terra-Forming Chaos Game

## Deferred Items

### ~~Anchor balance: the game is rushable~~ — RESOLVED 2026-08-23 (shield v7)
- **Fix (see balance-log.md for the batch trail):**
  - Purify-first shield gating in `world.js` `CorruptionAnchor`: damage reduced
    up to 80% while local corruption (radius 3+tier) is high; sqrt curve;
    anchors spawn with a seeded corrupted field so the gate is up from t=0.
  - Siege enrage: damaged anchors spread 2x. HP tier*40 → tier*60. Anchor
    death-clear radius tier+2 → tier+4 (comeback path).
  - Background corruption spread gated by anchor influence (12 + tier*4 tiles)
    — killing an anchor makes its region dormant, so long games stopped
    tipping into unwinnable full-map corruption.
  - Spawner anchor pressure term halved (anchorCount*1) — anchors are
    long-lived objectives now.
- **Result:** skill=1 bot 8/10 wins, median 187s (was 10/10 in 28–102s);
  shooter-only bot (terraform off) 0/10 — objective play is mandatory.
  SIM_VERSION 6 → 7 (old replay tokens invalidated).

### ~~Bot last-anchor exploration~~ — RESOLVED 2026-08-23 (sector sweep)
- **Fix:** `bot.js` `_exploreScent` now tracks coarse 640px sectors swept by
  sight (visited ⇒ any anchor there was discovered). While living anchors
  remain (HUD-level count; positions stay sight-gated), exploration prefers
  corruption on unswept ground, falling back to the nearest unswept sector —
  the last anchor is necessarily in one. All anchors dead → plain
  nearest-corruption cleanup.
- **Result:** skill=1 10/10 wins, 0 timeouts (was 8/10 with ~20% timing out at
  300s), median 154s — inside the 150-200s band. See balance-log.md.

### Mouse aim quantization
- **What:** Quantize mouseX/mouseY at the source (Shell + bot) to reduce replay token size
- **Why:** Tokens store aim full-precision — every frame change adds a float pair. Quantizing
  to ~4px grid would RLE-compress aim data significantly for Phase 3 share-over-network
- **Context:** Already noted in replay.js. Not a correctness issue — bit-identical replay
  works fine with full precision. Pure size optimization.
- **Depends on:** Phase 3 (replay sharing)
- **Where to start:** Shell mouse handler + bot aim output — round to nearest 4px before
  writing to game.input

### WebGL fallback for entity rendering
- **What:** If Canvas 2D profiling fails at 200+ enemies (p95 > 16ms), render entity layer
  via WebGL (ortho matrix, 2D coords projected)
- **Why:** Canvas 2D drawImage calls become the bottleneck at high entity counts. WebGL
  batches draw calls. Terrain layer stays Canvas 2D (OffscreenCanvas).
- **Context:** Now that the camera fills the window, the visible tile count scales with the
  viewport. Grid lines are batched into one path and tiles are frustum-culled; measured
  p50 16.5ms / p95 21.7ms at 2400x1300 with ~10 enemies. Re-measure at 200 enemies before
  deciding.
- **Where to start:** A WebGLRenderer class taking pool.alive() entities, projecting x/y
  through the camera ortho matrix

### Bot terrain-aware pathfinding
- **What:** Bot navigates the tile grid avoiding water/lava, preferring clean terrain.
  Currently uses potential-field steering with wall + hazard repulsion.
- **Why:** Solid tiles are now real collision, so a purely reactive steerer can get pinned
  in a concave obsidian pocket. A* on the tile grid with per-terrain movement cost is the
  obvious upgrade.
- **Where to start:** `bot.js` `_control()` — a pathfinding layer that sets the steering
  target from an A* result, falling back to the potential field for dynamic obstacles

### Version control
- **What:** The project is not a git repository.
- **Why:** ~4.2k lines with no history. `git init` + a `.gitignore` covering
  `.playwright-mcp/`, `*.png` capture artifacts and `node_modules/`.

### ~~Telemetry batch isolation~~ — RESOLVED 2026-08-23
- `harness.batch` now calls `Telemetry.reset()` before starting, so a live run
  in flight no longer inflates `batch(n)` to `n+1` runs.
