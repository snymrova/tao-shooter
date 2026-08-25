# Beautification Plan — Tao Shooter

*Drafted 2026-08-24. Brainstorm + phased plan of action for visuals (weapon
animation, low-poly art direction) and render-side memory/perf efficiency.*

---

## 0. Ground rules (non-negotiable)

Everything in this plan lives on the **render side of the sim/render wall**:

1. **The sim is untouched.** No visual change may read from or write to the sim
   RNG, alter `SIM_VERSION`, or change any `game.step()` outcome. The
   determinism suite (`npm test`, 15 tests incl. the golden token and the
   fxrand render-leak guard) must stay green after every phase.
2. **All visual randomness comes from `fxrand`** (the render stream), exactly
   as `vfx.js` does today.
3. **The frame-time governor is the perf gate.** `vfx.js` already drives a
   quality ladder (1.0 / 0.6 / 0.3) off an EMA of rAF deltas, and telemetry
   records frame-time stats + `minQuality` per run. Every phase below must
   plug into that ladder, and "did the batch's frame stats regress?" is the
   acceptance test — not vibes.
4. **No hit-stop / freeze frames** in the naive form: pausing the sim clock is
   a sim change. If we want impact pause, it must be a *render-only* effect
   (e.g. 2–3 frames of camera zoom-punch + flash), never a dt manipulation.

## 1. Where the renderer is today

- **100% procedural Canvas 2D.** Player/enemies/shots are `arc()`/`fillRect()`
  primitives; anchors get `shadowBlur` glow (already quality-gated). There is
  not a single image asset in the game.
- **Terrain** redraws every visible tile as a `fillRect` each frame
  (frustum-culled, grid lines batched into one path). Measured p50 16.5 ms /
  p95 21.7 ms at 2400×1300 with only ~10 enemies — **terrain fill is the
  standing cost**, and it scales with viewport, not entity count.
- **vfx.js particles**: array of per-particle JS objects, hard cap 700,
  spawn-rate + glow gated by the governor.
- **Sim-side entity pools** already exist (256 enemies, 512 shots, 512 enemy
  shots, 128 floats) — GC pressure from entities is handled.
- TODOS.md already holds a **WebGL fallback** item, gated on a 200-enemy
  Canvas 2D measurement.

## 2. Art direction: how to get the low-poly look on the web

Three candidate directions were considered:

### Option A — Baked low-poly sprites (RECOMMENDED)

Take CC0 low-poly **glTF/GLB models**, render them **offline** from the
top-down camera into **sprite-sheet atlases** (8 or 16 rotation steps ×
animation frames), and draw them with `drawImage` from the existing Canvas 2D
renderer.

- **Why it wins here:** the game is top-down 2D with a deterministic sim —
  a live 3D scene buys nothing mechanically. Baking gives the low-poly
  *aesthetic* (faceted shading, chunky silhouettes) at the cost of one
  `drawImage` per entity, which is *cheaper* than today's multi-call
  procedural shapes. No new runtime dependency, no renderer rewrite, replays
  untouched.
- **Rotation quantization:** 16 directions (22.5°) reads smoothly for
  top-down; 8 is acceptable for small enemies. Player/weapon probably wants
  16 + a separately-drawn weapon layer (see §3).
- **Precedent:** this is the classic pre-rendered pipeline (Donkey Kong
  Country → Factorio): all the sophistication is offline, the runtime stays
  dumb and fast.

### Option B — Live three.js low-poly renderer

Real glTF models in a WebGL scene, orthographic top-down camera, Canvas 2D
kept for HUD.

- Genuine dynamic lighting, free smooth rotation, and it would subsume the
  WebGL-fallback TODO.
- **Cost:** a renderer rewrite (camera, culling, terrain as instanced quads or
  a texture), a ~600 KB dependency, a second scene graph to keep in sync with
  pooled entities, and a much bigger surface for perf and correctness bugs.
- **Verdict: deferred, not rejected.** If Phase D's 200-enemy profiling says
  Canvas 2D can't hold budget even after the terrain cache, the entity layer
  moves to WebGL — and at that point loading real GLBs instead of atlases is
  a small step. Design Phase B's renderer touch-points so sprites are drawn
  through one `drawEntity(ctx, e)` seam that a WebGL layer could replace.

### Option C — Better procedural vectors (no assets)

Keep shape-based rendering, add gradients/polygon silhouettes/procedural
animation. Zero pipeline cost, but it caps out well below "beautiful" and
most of its wins (recoil, muzzle flash, squash-stretch) are things we want
*anyway* as Phase A. So: do its cheap wins first, don't stop there.

## 3. Weapon & character animation

Split into **procedural (Phase A — no assets needed)** and **baked (Phase B)**.

### Phase A: procedural weapon juice (works on today's shapes)

| Effect | Mechanism | Cost |
|---|---|---|
| **Muzzle flash** | 2-frame additive triangle fan + point glow at barrel on `shot` event; fxrand jitter on size/angle | trivial |
| **Recoil kick** | render-only: weapon/player sprite offset −4 px along aim, spring back over ~80 ms | trivial |
| **Tracers** | replace shot dots with capsule streaks stretched along velocity; length ∝ speed | trivial |
| **Shell casings** | tiny spinning rects ejected sideways on `shot`, bounce once, fade — governor-gated like all particles | small |
| **Impact sparks** | directional burst on `kill`/hit events (already have kill particles; add normal-aligned cone) | small |
| **Dash afterimages** | 3 ghost silhouettes at decaying alpha along the dash vector on `dash` event | small |
| **Squash & stretch** | scale enemies 1.15×/0.85× along velocity on spawn + on hit (render transform only) | small |
| **Camera zoom-punch** | ±2% scale pulse on `anchorDestroyed`/big kills (render-only "hit-stop" substitute) | trivial |
| **Weapon orientation layer** | draw the weapon as its own rotated shape on top of the player, aimed at cursor — prerequisite for baked weapon sprites later | small |

New events needed from the sim event bus: `shot` (fired), possibly
`hit` with a normal. **Event emission is sim code but not sim *state*** — it
must be additive (emit-only) and covered by the golden-token test to prove
byte-identical behavior.

### Phase B: baked low-poly animation

- **Character/enemy sheets:** idle (2–4 fr), walk (6–8 fr), hit-flash
  (palette swap, not extra frames), death (one-shot 6 fr) × 8–16 directions.
- **Weapon sheets:** weapon drawn as a separate 16-direction layer pinned to
  the player, so one character bake serves every weapon; fire animation is
  2–3 frames + the Phase A muzzle flash on top.
- **Hit flash** via a pre-tinted copy of each sheet (memory §5 covers cost)
  or `globalCompositeOperation='source-atop'` tint on a scratch canvas —
  never per-frame `filter` (slow on Chrome, unimplemented consistently
  elsewhere).
- **Anchors:** the best bake candidates in the game — big, static, tiered.
  Three tier models with a 4-frame corruption pulse loop replace the current
  shadowBlur arcs (removing most remaining `shadowBlur` use).

## 4. Assets & bake pipeline

### Sources (all game-ready, most ship glTF/GLB)

| Source | License | Fit |
|---|---|---|
| **Kenney** (kenney.nl) | CC0 | huge consistent low-poly sets, incl. top-down + weapon packs |
| **Quaternius** (quaternius.com) | CC0 | stylized rigged characters/monsters, animation-ready GLB |
| **KayKit** (kaylousberg.itch.io) | CC0 | dungeon/character kits with baked animations |
| **Poly Pizza** | mostly **CC-BY** | broadest search; requires attribution — prefer the CC0 three above, use Poly Pizza only with a credits entry |
| itch.io CC0 low-poly tag | CC0 | long tail |

CC0 means no attribution requirement and no license file churn in the repo —
strongly preferred. Mixing Kenney + Quaternius styles is common and reads
fine at top-down distance.

### Bake tooling (pick one in Phase B)

1. **In-repo Node bake script (recommended):** `tools/bake-sprites.js` using
   three.js headless (or puppeteer + WebGL) — loads GLB, orthographic camera
   at the game's top-down angle, steps animation clips, writes
   `assets/atlas-*.png` + a JSON manifest (frame rects, anchor offsets,
   directions). Deterministic, re-runnable, versioned; art changes become a
   script run, not a manual export. three.js is a **devDependency only** —
   nothing ships to the client.
2. Off-the-shelf: *Sprite Alchemist* (itch.io) or *Sorceress 3D-to-2D* both do
   GLB → transparent sprite sheets with multi-angle capture — fine for a
   first manual experiment before committing to the script.
3. Blender batch render — most control, heaviest workflow. Fallback.

### Runtime format

- Atlases decoded once at boot via `createImageBitmap()` (decoded off-thread,
  GPU-uploadable, no HTMLImageElement re-decode risk).
- One manifest JSON: `{frames: {name: {x,y,w,h,ax,ay}}, anims: {...}}`.
- Loading is async but the game already has a title state to hide it behind;
  headless/batch mode never loads atlases at all (renderer absent).

## 5. Memory & perf efficiency

Budget targets (desktop-class, matching the existing governor thresholds):

- **< 64 MB decoded texture memory** (atlases): a 2048×2048 RGBA atlas is
  16 MB decoded. Budget: 1 entity atlas + 1 terrain/props atlas + 1 tinted
  hit-flash copy ≈ 48 MB worst case. Prefer 1024² sheets where sprite counts
  allow (4 MB each).
- **Zero per-frame allocations in the render loop** (steady-state).
- **p95 frame ≤ 15 ms** at 2400×1300 with 200 enemies (the governor's DROP_MS
  threshold — i.e. quality stays at 1.0 on a healthy desktop).

### 5.1 Terrain layer cache (the single biggest win — do this first)

Today every visible tile is a `fillRect` every frame (~1,400 tiles at
2400×1300/48 px) and it's already at p95 21.7 ms with 10 enemies. Replace
with a **persistent OffscreenCanvas terrain layer**:

- Draw the full grid (or camera-chunk pages, 512² px each) once; each frame
  becomes **one `drawImage` blit** with the camera transform.
- The sim already knows when tiles change (terraform tools, corruption
  spread) — re-render *only dirty tiles* into the layer on change. Corruption
  spread touches a handful of tiles per tick; terraforming one.
- Grid lines bake into the layer; the per-frame line path disappears.
- Expected effect: terrain cost drops from ~thousands of fill calls to ~4
  blits, and the WebGL-fallback question likely dies here — re-measure the
  TODO's 200-enemy scenario after this before any WebGL work.

### 5.2 Particle system → SoA typed arrays

`vfx.js` parts are JS objects in a growing array. Convert to a
**structure-of-arrays Float32Array pool** (x, y, vx, vy, life, maxLife, size,
kind, colorIdx — 9 floats × 700 = ~25 KB, allocated once):

- Zero GC churn, cache-friendly iteration, and the existing cap/governor
  logic carries over unchanged.
- Colors as palette indices into a small lookup, not strings — string
  `fillStyle` churn forces canvas state changes; sort draws by palette index
  and batch same-color particles into one path.

### 5.3 Allocation hygiene in the render path

- `getVisibleTiles()` returns fresh arrays/objects per frame — after 5.1 it's
  only needed for dirty-rect logic, but the same pattern elsewhere (anchor
  lists, float text) should reuse scratch arrays.
- No string building in the loop: today's float labels (`'+' + gained + ' ☯ ×' + ...`)
  are built in the *sim* on kill (fine, event-driven), but any per-frame
  `fillText` label should be cached to a small offscreen canvas per unique
  string (score popups repeat the same dozen strings).
- Cap `devicePixelRatio` at 2 for the main canvas — 3× DPR laptops quietly
  4×–9× the pixel work for invisible gains at game motion speeds.
- Keep `shadowBlur` on the endangered list: after Phase B replaces anchor
  glow with baked pulse frames, remaining uses should be ≤ vignette-level.

### 5.4 Atlas memory discipline

- One shared entity atlas, sprites packed by the bake script (shelf packing
  is fine at these counts); no per-enemy-type images.
- Tint variants (hit flash, elite recolor) generated **once at load** onto a
  second canvas, not per frame.
- If atlas count grows: `ImageBitmap.close()` any source bitmaps after
  packing; never retain both the sheet PNG blob and the decoded bitmap.
- Batch/headless mode (`test/balance-batch.js`, `?bot=1`) must never touch
  the asset path — assets load lazily from the Shell, which headless runs
  don't construct. Memory cost in CI: zero.

## 6. Phased plan of action

Each phase ends with: `npm test` green (15/15), a 20-seed batch showing **no
telemetry frame-stat regression and unchanged sim results** (per-seed
times byte-identical — visuals must never move the sim), and a commit.

### Phase A — Procedural juice (no assets) · ~1 session
1. Add emit-only `shot` event to the sim event bus; golden-token test proves
   byte-identical.
2. Muzzle flash, tracers, recoil offset, dash afterimages, squash-stretch,
   camera zoom-punch, shell casings + impact sparks (governor-gated).
3. Weapon-as-layer drawing (prerequisite for B).
   *Exit criteria: reads dramatically better with zero assets; frame p95
   unchanged or better at quality 1.0.*

### Phase S — Procedural sound (no assets) · ~1 session — DONE 2026-08-24
Sound was absent from the original draft — a gap, since it is the highest
juice-per-effort item after Phase A. `sfx.js` mirrors `vfx.js` exactly:
event-bus consumer, fxrand-only randomness, Shell-only (headless never loads
audio), AudioContext unlocked on first gesture, M key mutes (persisted).

The palette is derived entirely from natural/spiritual mathematics — no
arbitrary frequency or duration anywhere:
- **Root 108 Hz** (sacred count: 108 beads, tai chi long form; ×4 = 432 Hz
  "natural tuning"). Every pitch is a ratio from 108.
- **Just Chinese pentatonic** (gong-shang-jue-zhi-yu: 1, 9/8, 5/4, 3/2, 5/3)
  — all melodic movement walks this ladder, so overlapping sounds are
  consonant by construction. Combo kills climb the ladder; purify chains
  cascade up it.
- **Golden ratio φ**: envelope decay = attack·φ³; echo bus at 1/φ s delay,
  1/φ² feedback; the dissonant golden interval (f→f·φ, ~833¢) is *reserved
  for danger* (chaos alarm, defeat) — dissonance carries information.
  Fibonacci degrees 1-1-2-3-5-8 form the victory arpeggio and anchor
  shimmer (gaps shrinking by 1/φ, like a tightening spiral).
Voice cap 24 + per-kind throttles; DynamicsCompressor as limiter.
*Follow-up idea: a director-intensity-driven ambient drone (music proper).*

### Phase B — Asset pipeline + baked low-poly sprites · ~2 sessions — DONE 2026-08-25
Shipped behind `?sprites=1` (`?hero=knight` swaps the player model). Bake
tooling is `tools/bake.html` served by `tools/bake-server.js`; models come
from `tools/fetch-models.sh` (gitignored), atlases live in `assets/atlas/`.
Anchor glow is a radial-gradient disc now — no `shadowBlur` in the anchor path.
Open: §7 look-test questions (tint vs per-faction bake, 8 vs 16 dirs) are
still undecided; enemy sprites need an eyeball pass in a live wave.
1. Pick 1 player + 3 enemy + 3 anchor models from Kenney/Quaternius/KayKit
   (CC0 only). Manual bake via Sprite Alchemist for a look test **behind a
   `?sprites=1` flag** before building tooling.
2. `tools/bake-sprites.js` (three.js devDependency) → `assets/*.png` + manifest.
3. Atlas loader (ImageBitmap) + `drawEntity()` seam in the Shell; procedural
   shapes remain as the no-asset fallback (and the batch/CI path).
4. Anchors → baked tier models with pulse loop; delete anchor shadowBlur.

### Phase C — Memory/perf hardening · ~1 session — DONE 2026-08-25
C₁ shipped 08-24. C₂: vfx particle pool is SoA Float32/Uint8 typed arrays
with a palette-index color table; sparks are counting-sorted per
(color, alpha bucket) and drawn as one path+fill per bin. C₃: DPR already
capped at 2; float-text labels are rasterized once per unique (text,color)
into a small canvas cache (128, cleared on DPR change). Measurement in
TODOS.md: 240 enemies + 240 particles → p95 2.9 ms procedural, 1.8 ms sprites.
1. Terrain OffscreenCanvas layer with dirty-tile updates (§5.1).
2. vfx SoA particle pool + palette batching (§5.2).
3. DPR cap, scratch-array reuse, cached text popups (§5.3).
4. **Re-run the 200-enemy profiling from TODOS.md** — this decides Phase D.

### Phase D — WebGL entity layer (conditional) — CLOSED 2026-08-25, not needed
Only if C's measurement still misses p95 ≤ 15 ms at 200 enemies. The
`drawEntity()` seam from B becomes the WebGL boundary; at that point evaluate
drawing live GLBs (Option B) vs atlas quads in WebGL — the latter is the
smaller step and almost certainly sufficient.

**Ordering note:** A → C₁ (terrain cache) could swap — terrain cache is the
biggest measurable win and is independent. If the current p95 21.7 ms feels
bad *today*, do C₁ first; the plan above orders by visible-payoff-per-effort
instead.

## 7. Open questions — DECIDED 2026-08-25 (launch)

Sprites are the default look as of launch (`?sprites=0` = procedural fallback,
which also remains the batch/CI path). Decisions, in order:
1. **Tint layers over neutral bakes** — atlases stay faction-neutral (elite =
   colored ring, hit = white pulse); no per-faction bakes. Halves atlas memory
   and the look test read fine in a live wave.
2. **16 directions** everywhere — already baked; at 758 KB total atlas the
   memory argument for 8 never materialised.
3. Title/summary art pass: **no** static hero image. The end screens got a
   share card built from the run's own frozen final frame instead (share.js),
   which is both cheaper and a better launch asset.
4. **CC0-only** (Kenney / Quaternius / KayKit). No attribution plumbing.

Original questions, kept for the record:

1. **Silhouette language:** keep the current faction color-coding (enemies
   red-ish, player jade?) as tint layers over neutral bakes, or bake colored
   models per faction? Tinting halves atlas memory; baking looks richer.
2. 8 vs 16 directions for small enemies (memory vs smoothness) — decide off
   the Phase B look test, not in the abstract.
3. Does the title/summary screen get the art pass too? (Cheap: reuse baked
   sprites as static hero images.)
4. Poly Pizza CC-BY: allow with a credits screen, or CC0-only? (Plan assumes
   CC0-only until a specific model justifies attribution plumbing.)
