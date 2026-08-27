# TODOS.md — Tao Shooter: Top-Down Terra-Forming Chaos Game

## Deferred Items

### Bit-identical audio is not available from Web Audio (2026-08-27)

Found building Phase 3's determinism gate. Chrome renders an
`OfflineAudioContext` graph across threads, so the order in which voices are
summed — and with it the last bits of every float — varies between renders of
an identical schedule.

- **Measured, not assumed:** on the real `sfx.js` graph, two renders of one
  fixed voice list differ by at most **3×10⁻⁸** (≈ −150 dBFS), with tones alone
  and with filtered noise alone. Instrumented, the *scheduling* was provably
  identical across renders — same fx draw count (48053), same voice count (84),
  same hash of every `start(t)` and frequency. Individual node types
  (oscillator, gain envelope, compressor, delay+feedback, looping buffer
  source) are each stable in isolation; the whole graph is not.
- **Consequence:** a 16-bit WAV of the same run differs in ~16 samples of
  768,000, each by one LSB, because the float error only reaches the file when
  a sample sits on a rounding boundary. The muxed AAC therefore differs too, so
  the final `.mp4` is not byte-identical across renders even though its video
  track is.
- **What the gate asserts instead** (`studio/render.js` `compare`): identical
  cue trace, and every sample within one LSB at 16 bits — the quantization
  floor of the format, below which no difference can be written down. Printed
  with the real numbers on every `--twice`, never hand-waved.
- **What would fix it, if it ever matters:** rendering the soundtrack outside
  Web Audio — a small offline synth reading the same event timeline. That is a
  rewrite of `sfx.js`'s voice layer and buys nothing audible, so it is not
  planned. Recorded here so the next person does not spend a day re-deriving
  that seeding cannot help.

### `--aspect 16:9` is refused, not implemented (2026-08-27)

`studio/render.js` throws on any aspect but 9:16 rather than quietly rendering
the wrong thing. The framing path exists (`share.js` `_blitPortrait` already
takes a `'16:9'` branch); what is missing is the HUD strip's landscape layout.
Phase 4 is what will want it.

### ~~Chained runs recorded tokens that were not true~~ — RESOLVED 2026-08-27 (SIM_VERSION 14)

- **Found:** building the Gallery's Watch (platform plan Phase 1) — the first
  thing that ever re-simulated a token the *browser* had recorded. It did not
  reproduce the run. A card reading *victory, 68.8 s* replayed to a *gameover at
  18 s*.
- **Cause:** `world.js` `generate()` reset the tiles and forgot the world's own
  update clocks (`_chainTimer`, `_corruptionTimer`) and its round-robin scan
  cursors (`_spreadCursor`, `_reactCursor`). Run 1 of a Game was fine — those
  start at zero. Every **chained** run (Restart, Play Again, each run of a bot
  batch) opened with its background corruption spread part-way through its
  interval and its scan pointed wherever the previous run stopped. Re-simulated
  on a fresh game, where all of that is zero, it was a different run — diverging
  inside a fifth of a second.
- **Blast radius:** every archived run after the first on a page. The game was
  never wrong; only its *record* of itself was. `test/balance-batch.js` builds a
  fresh `Game` per run, so **no balance number in `balance-log.md` was measured
  with the carry-over** and none is owed a re-batch.
- **Fix:** six lines in `generate()` — the world resets its own tick state, not
  just its tiles. **SIM_VERSION 13 → 14**, `engine/v14/` frozen. Run 1 is
  byte-identical (golden tokens unchanged); v13 is retired anyway, because a
  broken token cannot be told from a good one without re-simulating it, and a
  confident wrong replay is worse than a refusal.
- **Tests:** determinism 16, 16b and 17, each confirmed to fail with the fix
  reverted. 17 asserts the reset on the fields themselves, so a field added to
  the constructor and forgotten in `generate()` fails loudly rather than three
  months later as an unreproducible replay.

### ~~Gallery follow-ups~~ — RESOLVED 2026-08-27 (`engine-loader.js`)

Three of the four are done; the fourth is Phase 2 by definition.

- ~~**A stale run is a dead end.**~~ `engine-loader.js` loads any
  `engine/v<N>/` bundle into its own namespace at runtime, so a run recorded on
  an older build replays on *that* build while drawing through today's Shell.
  Verified in Chrome: a v13 run watched inside a page running v14.
- ~~**Watch inherits the live game's HUD state.**~~ `Shell._hudSwap()` swaps the
  per-run HUD fields (`_heldArm/_heldAt/_heldDone`, `_affordPrev/_pipUntil/
  _pipOn`) out for a watch and hands them back on close. The list lives next to
  the code that owns those fields, not in gallery.js, so adding one does not
  silently break the swap.
- ~~**Poster eviction is invisible.**~~ An aged-out card now reads *thumbnail
  aged out · run intact* under the glyph.
- **No upload path yet.** `RunStore.markUploaded` exists and nothing calls it;
  that is Phase 2's end-screen upload. `markVerified` now *is* called — the
  gallery checks an old-build run before showing it.

### The hole the sandbox found: free cross-module references (2026-08-27)

Loading a frozen engine means loading a second `sim.js` in a page that already
has one, and every sim module exports by assigning to the global object. The
loader's first mechanism — evaluate each module inside a function whose
parameters shadow `window`/`self`/`globalThis`, so its `root` is a plain object
we own — handles everything that goes through `root`. It is not everything:

- `replay.js` reads **`TOOL_BY_ID`**, `TOOLS` and `SKILL_DEFS` as free variables
- `bot.js` reads **`mulberry32`**, `SKILL_DEFS` and `TERRAIN_EFFECTS`

Those resolve only because sim.js dumped them on the global object — the exact
pollution the loader exists to avoid. Shadowed, they throw `TOOL_BY_ID is not
defined`, and never at load: **the first time the player uses a tool, mid-run.**

Fixed by wrapping each module in `with (ns)` so the sandbox supplies a *scope*,
not just a handle. Costs 1.65× on a re-sim (353 ms vs 214 ms for 1800 steps),
paid once per old run on a cached background check; live play never enters the
loader. `test/engine-loader.test.js` records a run with tool uses on the frozen
engine and replays it, which is the regression test — it fails with the `with`
removed. The underlying style issue (a module reaching for another module's
export as a bare global) is left alone deliberately: those files are frozen in
`engine/v13/` and `engine/v14/` and cannot be edited, and the working copies
must stay byte-identical to v14 or `npm run freeze` is right to complain.

### Phase 4 sim batch — SHIPPED 2026-08-26 (SIM_VERSION 12)

The last open item in `docs/experience-plan.md` (item 22). Five sim changes under
one version bump, plus the bot work the batch turned out to require.

- **Spawn floor → 0 with no anchors left** (`sim.js`): the coda after the last
  anchor is tending the ground back to 70% clean, and a floor kept feeding it
  enemies out of a map with almost nothing left to birth them. Pressure still
  spawns while real corruption remains, so the quiet is earned, never free.
- **Corruption-born spawns** (`sim.js` `Spawner.spawnFromCorruption`,
  `world.js` `sampleCorruption`): the drip picks a living corruption tile at
  least 400 px from the player, else the map edge. Rejection sampling against
  the corruption bitset with a 10-draw budget, so the cost never scales with the
  map and the draw count stays replay-stable. Chaos surges still spawn at the
  rim on purpose — a surge arriving from outside reads as an invasion, a bloom
  does not.
- **Keeper sub-50% enrage**: charge cd ×0.62, burst cd ×0.68, stalk speed ×1.18,
  radial burst 12 → 15 shots, one `bossEnrage` emit. The drum lane doubles
  (quarters → eighths, +30% gain), vfx banner + ring, sfx wakes the drone a
  fifth up. One threshold, one emit, everything turns at the same instant.
- **Build identity**: two capstones — **Severance** (offense, kills shock
  everything within 90 px for 26) and **Wellspring** (sustain, clean ground
  restores 2 HP/s) — each `max:1`, ~60 ☯, gated on 3 levels already spent in
  their own category (`nodeLocked`, enforced in `buyNode`, not just drawn).
  The dividend now pays for **depth** (+1%/level in the deepest category, cap
  10) plus a flat +4% for a single point outside it, replacing "+6% per extra
  category touched" — which made the arithmetic optimum a shallow 1/1/1 spread
  in every run. Calibrated power-neutral against the old rule on the bot's real
  builds (1.12/1.12/1.06/1.06 → 1.10/1.13/1.10/1.09).
- **Corrupt-tool hint** says "corruption burns where it meets lava" again — it
  is true now that the `_react` guard is fixed.

**Result (40 seeds, cap 300 s), vs the committed v12 baseline 39/33/21:**
skill 1 **39/40** (med 76.5 s), 0.6 **35/40** (med 134.7 s), 0.3 **30/40**
(med 160.8 s). Gate passed at 1 and 0.6; +9 at 0.3, and that +9 is the *bot*,
not the game — see below.

**The batch also found a bug in the measuring instrument.** The bot's objective
logic assumed enemies arrive from the map rim: the goal pull was gated on
`mag < 0.15` ("only when nothing is urgent") and it would only fire on an anchor
with no enemy inside 420 px. With enemies born from the blight the bot was
working in, both gates were shut nearly always — instrumented over three 300 s
timeouts it was inside anchor range for 9-24% of the run and never shot the
anchor for 50-96% of even that. Fixed in the same batch: the goal pull now fades
with pressure instead of switching off (`goalSoft` / `goalFloor`), the siege gate
is 260 px, and the warden strafe-flank is applied *after* the goal gate (range
430 → 260) so circling a warden can never cancel the walk to the objective.

Holding the instrument constant (new bot on both sides), the sim batch is
**neutral at skill 1 and at the floor, -3 of 40 at 0.6** — the price of
corruption-born spawns. Two attempts to buy that back were rejected on
measurement: dropping the `+ anchorCount` spawn term (+1 in 40, noise) and
pushing the birth distance to 520 px (worse, 34/40, and off-screen births lose
the point of the change). The +9 at skill 0.3 against the committed baseline is
entirely the bot: the old sim with the new bot scores the same 30/40. **A large
part of what this log has called the low-skill floor was the bot's hard
objective gate, not the player's hands** — every low-skill number logged before
today was measured with a bot that stopped walking toward the objective whenever
anything came near it.

~~**Open follow-up (P, not S): the score still pays for breadth.**~~ —
**RESOLVED 2026-08-27.** `amp.js` `diversity()` → `focus()`: same 0.10 weight,
but the metric is now the dividend's own shape (depth in the deepest category
over `DIVIDEND_CAP`, plus its 10:4 weighting for a single point outside), read
off sim.js's `DIVIDEND_*` so a tree retune moves the score with it.
`storage.js` `polymath` ("invest in every category") → `capstone` / **Singular**
("buy a capstone"). `player.diversity` renamed `player.focus` — it has been the
focus dividend multiplier since Phase 4, not a diversity score. Golden token
byte-identical (`npm test` 16/16); Mastery medians unmoved at every skill level
while the metric went from pinned-at-1.0 in 41 of 60 runs to a 0.14–1.00 spread.
See balance-log.md "2026-08-27 — Score coherence".

**Left behind by that pass:** the bot's `skillPriority` is a greedy
first-affordable spread, so it builds shallow-ish by construction and is not a
model of a human build. Fine as an instrument — but changing it changes every
balance number in this log, so it is deliberately untouched.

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

### ~~Mouse aim quantization~~ — DONE 2026-08-27 (SIM_VERSION 13)
- Shipped as platform plan D2, but **in the sim, not in the Shell + bot**: two
  producers rounding independently is two producers that can drift, so
  `Game.update()` snaps `input.mouseX/Y` before the recorder seam. 4 px grid,
  full precision within 48 px of the player (that exemption costs 0.1 KB and
  saves the melee-range aim feel). Token for a 143 s run: 301.6 KB JSON →
  **12.9 KB** via the new codec. Balance-neutral at n=100 paired seeds.
- `?replay=<token>` links are unblocked by this: 17.2 KB of base64url. Still
  wants a short id rather than an inline token for anything a chat app will
  touch — see docs/platform-plan.md Phase 2.

### ~~Mouse aim quantization (original note)~~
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
