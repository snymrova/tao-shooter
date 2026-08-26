# TODOS.md — Tao Shooter: Top-Down Terra-Forming Chaos Game

## Deferred Items

### ~~Corruption + lava explosion is unreachable~~ — RESOLVED 2026-08-26 (SIM_VERSION 12)
- **Found:** 2026-08-26, while instrumenting the `reaction` emit (experience plan
  item 13). A 3-seed headless probe and a live browser probe both reported
  `explosion: 0` no matter what was painted next to what.
- **Cause:** `world.js` `_react` canonicalises the pair as `lo = min(a,b)`,
  `hi = max(a,b)`, then tests `lo === TILE.CORRUPTION && hi === TILE.LAVA`.
  CORRUPTION is 3 and LAVA is 2, so that guard can never be true. Proven
  directly: `w._react(LAVA, CORRUPTION, …)` and `w._react(CORRUPTION, LAVA, …)`
  both return null, while water+lava → steam and water+corruption → purify work.
  The two neighbouring cases have the pair in ascending order by luck.
- **Blast radius:** everything downstream is dead code — the `explosion: true`
  branch in the apply loop (`_clearRadius` on both tiles) and, in `sim.js`, the
  screen shake, 25 damage to enemies within 80 px and 12 to the player. Lava has
  therefore never been an offensive answer to corruption, only a hazard.
- **Fix applied:** guard swapped to `lo === TILE.LAVA && hi === TILE.CORRUPTION`
  (`world.js` `_react`), with a comment pinning why the operand order matters.
  SIM_VERSION 11 → 12 — the single bump that will cover the rest of the Phase 4
  batch (spawn floor, corruption-born spawns, Keeper enrage, build identity).
- **Balance: neutral.** Pooled 40 seeds (1-20 + 21-40) vs the v11 baseline:
  skill 1 40/40 → 39/40, 0.6 34/40 → 33/40, 0.3 22/40 → 21/40, deaths at the
  floor unchanged (9 → 9). -1 at every level with medians moving the other way
  is noise; see the "Addendum 2026-08-26" entry in balance-log.md for why a
  single 20-seed batch could not resolve this (most seeds re-roll on any tile
  perturbation) and for the instrumentation that ruled out a difficulty tax.
- **What it does NOT do (measured, not assumed):** the 12-damage/80px player
  branch never fires in bot play — blasts happen where spreading corruption
  meets a natural lava pool, far from the player. `_clearRadius` overwrites only
  corruption and lava; it never ate the bot's water. So the intended "lava is
  now an offensive answer to corruption" only becomes real when a *human*
  deliberately paints lava onto corruption. Worth a human run before the batch
  ships, and the first-time Corrupt-tool hint can now truthfully say it again.
- **Already in place:** vfx draws an orange burst + ring and the plan's copy
  treats the reaction as real; both went live the moment the guard was fixed.
  The first-time corrupt-tool hint had been reworded away from "it burns where
  it meets lava" because that was false — it is true again now, so restoring
  that wording is a small open follow-up (`sim.js` hint copy).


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

### Enemy roster v11 — SHIPPED 2026-08-25 (SIM_VERSION 11)
- **What:** spitter (holds range, lobs corruption seeds — the only enemy that
  attacks the objective), splitter → 2 shards on kill, warden (front shield
  blocks 70% inside a 0.95 rad arc, facing turns at 1.7 rad/s so strafing
  flanks it), and the **Guardian** boss: wakes the first time the LAST living
  anchor is struck, HP budgeted to the player's current DPS (~22 s of fire,
  clamp 700–6000), windup→charge + 12-shot radial burst, +60 ☯ bounty.
  `Spawner.pickType` is a single-draw weighted roster keyed to pressure.
- **Balance (20 seeds, vs 09:38 v10 baseline):** skill=1 20/20 median
  95→107 s; 0.6 16/20 (0 deaths, median 150→197 s); 0.3 10→9/20. Isolation
  run showed spitter costs ~3 low-skill wins (corruption spiral → timeouts) and
  splitter+warden ~3 (deaths); the Guardian costs nothing at the floor.
  See balance-log.md "Roster v11 tune".
- **Follow-ups:**
  - ~~Bake sprites for the new archetypes~~ — DONE 2026-08-25. spitter →
    Rogue_Hooded (Throw pose), splitter → Halloween `coffin`, shard → `bone_A`,
    warden → Skeleton_Warrior in `Blocking` pose with a cyan tint (bake.html
    `tint`), guardian → Barbarian. `drawEnemy` now also draws the warden
    shield arc and the Guardian windup ring in sprite mode (they were
    procedural-only), and wardens face their sim facing so the baked shield
    lines up with the blocking arc.
  - Bot does not flank wardens deliberately (only discounts them as targets);
    a strafe-around behaviour would lift the 0.6/0.3 floors a little.
  - Guardian has no phase change; a sub-50% enrage (faster charge cadence) is
    the obvious next beat.

### Share layer follow-ups (2026-08-25, after highlight clip + story card)
- **Highlight clip** (`share.js` `makeClip`) re-renders the last 20 s from the
  replay token: seek headless, then draw through the Shell at real time under
  a MediaRecorder at 3 Mbps. Zero cost during play (the full-run recorder is
  still opt-in, now 3 Mbps ≈ 23 MB/min). Verified headless: 6033-step token →
  2.3 MB WebM, loop resumes, live render intact. Clip is SILENT (SFX is bound
  to the live game) — attach a second SFX to the replay game if that matters.
- WebM from MediaRecorder reports `duration = Infinity` (no cues header);
  players cope, but a scrub bar needs a fix-up (ts-ebml style) or the mp4 path.
- `og:url` / `og:image` in index.html are hard-coded to
  `https://snymrova.github.io/tao-shooter/` — change if the repo name differs.
  `assets/og.png` is a real seed-7 victory card baked with that URL.
- `?replay=<token>` share links: the token is already recorded every run
  (`share.token`), tens of KB — needs a compact encoding (see aim quantization).
- Telemetry now samples `performance.memory` once a second into
  `run.heap {peakMB,lastMB}` (Chrome only). Measured 2026-08-25: JS heap
  3–6 MB in play; atlases 14 MB decoded; canvases ~20 MB; tab ≈ 40–50 MB.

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

- Highlight clip roadmap: see docs/highlight-plan.md (sound → container → best-window → 9:16 → browser pass)
