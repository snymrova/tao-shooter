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

### ~~WebGL fallback for entity rendering~~ — RESOLVED 2026-08-24 (not needed)
- The bottleneck was never entities — it was terrain: ~1,400 per-frame tile
  fillRects. The 1px-per-tile cached layer (single nearest-neighbor blit,
  dirty-tile updates via `world.onTileChange`) took render from
  p50 16.5 / p95 21.7 ms (~10 enemies, 2400x1300) to **p50 1.8 / p95 3.3 ms**
  (1920x928). Synthetic 240-enemy stress: **p50 2.5 / p95 8.2 ms** — well
  inside the 15 ms budget with enemy shadowBlur still on. Canvas 2D holds;
  revisit only if Phase B sprite work changes the math
  (see docs/beautification-plan.md Phase D).
- **Re-measured 2026-08-25 after Phase B + C** (1920x872, 240 enemies in view,
  240 glowing particles, cached float labels; `shell.render(g)` x120 steady):
  procedural **p50 2.0 / p95 2.9 ms**, `?sprites=1` **p50 0.9 / p95 1.8 ms**.
  Phase D (WebGL) is closed — not needed.

### ~~Bot terrain-aware pathfinding~~ — RESOLVED 2026-08-23 (A* goal routing)
- **Fix:** `bot.js` `_astar` — A* on the tile grid (8-way, no corner cutting,
  matching the sim's axis-separated slide) feeding the calm-state goal pull via
  `_steerPoint`; the potential field keeps handling dynamic threats. Per-tile
  cost from TERRAIN_EFFECTS: 1/speedMul + hpDrain·pathDrainCost, with
  CORRUPTION exempt from the drain term (it is the objective terrain — anchors
  sit at the center of corruption discs; penalizing it made A* skirt the very
  fields the bot must push into). Lava ≈ 3.5x grass, never a wall. Stateless
  path follow (nearest node + 2-node lookahead — consume-based following
  pulled the bot backward whenever combat shoved it past a waypoint). Repath
  at 2Hz / goal change; failed paths fall back to the direct pull.
- **Result (balance-log.md 17:44):** skill=1 18/20 wins, 0 timeouts, median
  103.2s (was 18/20, median 106.1s, 1 timeout). Baseline's two failures both
  convert: seed 16's unreachable-anchor timeout → 103.2s win, seed 18's death
  → win. 11/20 seeds substantially faster (e.g. 157.9→69.6, 209.4→79.2).
- **War story:** the first two batches with A* were a massive regression
  (timeouts 1/20 → 7-9/20) traced to the heap's sift-down missing `i = m` —
  it swapped once and stopped, so hpop returned non-minimal entries and A*
  produced deterministic 300+-node walkabouts for 9-tile goals.

### ~~Version control~~ — RESOLVED 2026-08-23
- The project is a git repository since `84de262` (initial commit at shield v7).

### ~~Telemetry batch isolation~~ — RESOLVED 2026-08-23
- `harness.batch` now calls `Telemetry.reset()` before starting, so a live run
  in flight no longer inflates `batch(n)` to `n+1` runs.
