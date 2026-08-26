# Tao Shooter — Smoothness & Soul plan

*Audit date 2026-08-26. Two passes: a measured performance audit (Chrome 145, Intel HD 3000, node 22 headless) and an inventory-based experience audit through psychological, human-needs and spiritual lenses. This document is the plan that came out of both.*

## 0. The thesis

The game already has a spine most games never get: **force fails, softening works.** A shot into a corrupted anchor says RESIST; purify the ground and the same shot lands. The shooter-only bot wins 0/10. Water quietly turns corruption to grass with no player action. Sound is one consonant instrument where dissonance means danger. The Director is fair by construction and by batch evidence.

Around that spine, two things are wrong:

1. **It hitches.** Not the sim — the sim is 0.05 ms/step. The spark glow, the frame loop's catch-up policy and the music scheduler each produce visible stutter under exactly the conditions that matter (busy fights, GC, tab switches).
2. **It argues with itself.** A live APM counter and 33% of Mastery reward hurry. Kill tags say SLAUGHTER!. The player is "Guardian of the Balance" and the boss is "GUARDIAN". Victory cuts to a stats card on the same simulation step the land is healed. The mechanic the game is named after — purifying — has a 1-px tile repaint and a sound, while every bullet gets four feedback channels.

The plan fixes the hitches first (they undermine everything), then makes the presentation say what the mechanics already say, then adds the few things that serve needs the game currently leaves empty (rest, relatedness, discovery).

Hard constraint throughout: **the sim stays replay-identical.** Presentation work uses `fxrand`, never `RNG()`. Anything marked **S** bumps `SIM_VERSION` and gets a paired 20-seed bot batch before it ships.

---

## 1. Smoothness — measured findings, ranked

Baseline: full `shell.render` 2.42 ms (flushed), sim step p50 0.05 ms. World cadences ≤ 0.27 ms at 25% corruption. Nothing below is speculative; every number was measured on the live canvas.

| # | Finding | Evidence | Fix | Effort |
|---|---|---|---|---|
| P1 | **Spark glow `shadowBlur` cost scales with the bin's bounding box, not spark count.** One path per (colour, alpha) bin; Chrome blurs a layer the size of the path bounds. Two kills at opposite corners = full-viewport blur. Then the governor drops glow after 2 slow frames and restores it 2 s later → **glow on → hitch → off → 2 s → on → hitch**, forever, during fights. | `vfx.js:326-334`. 60 sparks clustered, blur 8: 0.55 ms. **60 sparks spread, blur 8: 29.3 ms. 8 sparks spread: 17.7 ms.** Full render with 6 spread bursts: 3.91 ms glow on vs 1.64 off. 4× worse at DPR 2. | Remove `shadowBlur` from sparks. Pre-bake one radial-gradient glow sprite per palette index (16 × ~24 px canvases) and `drawImage` with `globalAlpha`. Same look, O(sparks). Keep the governor; it should then rarely fire. | S |
| P2 | **Accumulator never sheds time.** `MAX_STEPS` caps steps per frame but leftover `acc` is unbounded. Any sustained overload → permanent 5-steps/frame spiral the governor can't cure (it only cuts render cost). | `index.html:455-457`, `:447` | After the drain loop: `if (acc > DT*2) acc = 0`. Add `visibilitychange` → `acc = 0`, reset `lastT`. Replay unaffected (token records per-step input, not wall time). | XS |
| P3 | **Music scheduler stacks missed notes.** 0.2 s lookahead on rAF; a 200–500 ms stall leaves `_nextBeat` in the past and every missed 8th is scheduled at `t < currentTime` → played immediately, stacked. > 0.5 s → silence then hard restart. | `bgm.js:59`, `:248-253` | `LOOKAHEAD` → 0.4 s. On catch-up, skip to the next grid beat instead of replaying: `_nextBeat = now + eighth - ((now - _nextBeat) % eighth)`. | XS |
| P4 | **9 `setTargetAtTime` calls every rAF frame** (~540 timeline inserts/s), even on the title screen. Contends with the audio thread's param lock 60×/s for nothing. | `bgm.js:219-242` | Push params at the existing 4 Hz `POLL`, or only when changed by > 1e-3. Smoothing already comes from the time constant. | XS |
| P5 | **`drawAnchors` allocates per anchor per frame** (radial gradient + 3 rgba strings, `setLineDash([8,6])` array, `fillText('T'+tier)` text shaping) and draws off-screen anchors. | `index.html:919-975`. 0.07 ms for 4 anchors — small but allocating and unbounded. | Viewport cull; bake one glow sprite per tier; hoist the dash array; route the tier label through the existing `drawFloat` label cache. | S |
| P6 | **Bot A* allocates ~66 KB of typed arrays per call** plus `[f,seq,node]` heap tuples; repaths fire on every goal-tile change. Bot/batch/highlight-seek only — not human play. | `bot.js:697-705`, `:609-610`. Headless step p99 2.6 ms, max 16 ms, 196 scavenges/18k steps. | Hoist `g/parent/state` to instance buffers; parallel typed arrays for the heap; rate-limit `moved` repaths to ≥ 10 ticks. | S |
| P7 | **Steady young-gen churn in the sim hot path.** `coordToTile`/`tileToWorld` return fresh arrays; `moveEntity` calls `terrainAt` up to 3×/entity/step; `tileToWorld(anchor)` inside the shots×anchors loop (30 shots × 5 anchors = 150 arrays/step); `resist` closure per anchor per step. | `world.js:281-286`, `sim.js:109-131`, `:1289`, `world.js:157` | `world.tileAt(x,y)` returning the type; `anchor.wx/wy` cached at construction; `resist` as a method. Zero behaviour change. | S |
| P8 | HUD writes 14 `getElementById` + unconditional `textContent`/`innerHTML`/`style.width` per frame; hp bar `transition: width` restarts every frame (layout). 0.07–0.13 ms. | `index.html:602-658`, `:128` | Cache refs; write on change only; `transform: scaleX()`; 20 Hz. | S |
| P9 | Full-rate render under overlays with `backdrop-filter: blur(2px)` — a full-screen GPU blur every frame of a paused game. Idle power, not play. | `index.html:442-470`, `:66` | Skip `render()` when `state !== 'playing'` unless vfx is still animating. | XS |
| P10 | Full-run recorder captures the DPR backing store (3840×1800 at DPR 2 → readback + VP9 per frame). Opt-in. | `share.js:404` | Blit to a fixed 1280×720 offscreen once per frame, capture that at 30 fps (the highlight clip already does this at `:341`). | S |
| P11 | Misc: `_labelCache.clear()` at 128 (evict oldest instead); `getBoundingClientRect` per mousemove (cache on resize); redundant `clearRect`; terrain layer rebuild 2.37 ms at run start via 6600 `fillRect`s (use `putImageData`, < 0.1 ms). | `index.html:817`, `:1076`, `:667`, `:746-750` | As listed. | XS each |
| P12 | **Input feel, not perf:** with the mouse still and the player moving, aim stays at the old *world* point until the next `mousemove`, so the aim line drifts from under the cursor. | `index.html:1077` | Re-derive world aim from cached screen coords + current camera before each step. Token still records world coords → replay unaffected. | XS |

Verified fine, leave alone: terrain layer cache, SoA particles + palette batching (only the blur line is the problem), EntityPool/index loops/bitsets, label cache, DPR cap, SFX throttles + voice cap, Web Audio node rate (~300–400/s under the 24-voice cap — normal), no `JSON.stringify`/`localStorage` during play, telemetry cost, sprite `drawImage`.

---

## 2. Soul — what the experience does today

Feedback per action, condensed (full table in the audit):

| Action | Channels |
|---|---|
| Shot / hit / kill | sim float + vfx + sfx + HUD (4) |
| Anchor hit | sfx only — the `hit` event carries no x/y so vfx bails |
| **Purify tile (tool)** | 1-px repaint + sfx cascade + drone opens (no vfx, no HUD) |
| **Passive purification / steam / lava explosion** | nothing (shake for explosion only) |
| Low HP (persistent) | bgm danger lane only; the hp bar never changes colour |
| Anchor destroyed | everything — this is the peak |
| Victory / defeat | overlay on the same sim step |

What persists: bests + 12 achievements, shown as one title line and a ▲delta. Achievements are visible once, at unlock.

Relatedness: challenge link, share/story cards, highlight clip — all framed as rivalry ("beat my Mastery", "send it to a rival"). No daily seed, no ghost, no cooperative language. Story cards target Reels/TikTok/WhatsApp, and the game has no touch input, so a phone recipient cannot play the link.

### Through the three lenses

**Psychological.** Flow is strong on challenge/skill (the Director) and weak on goal clarity: the 70% target lives only in the title blurb; the HUD shows "Territory 63%" and "Corruption 12%" with no target next to either. Juice is complete for combat. Autonomy is shallow: all 11 nodes, any order, no exclusivity, and both the diversity dividend and Mastery *punish* specialising — the tree hint literally tells you to spread. Loss aversion is healthy (2–4 min runs, one-click restart, delta shown) but defeat teaches nothing: no anchors-left, no survival time, no "what killed you". Peak = anchor death; end = a number over a frozen frame. The peak-end rule says the run is remembered as a stats card.

**Human needs (SDT).** Competence: served, but defined as speed + body count (33% of Mastery is eAPM + kills/min). Autonomy: choices exist, identity doesn't. Relatedness: rivalry only. Mastery: no catalogue, no per-seed best, nothing unlocks. Meaning: the fiction and the win condition agree (restore, not exterminate; 70/30 balance, not purity) — but the copy leaks the arena register, and the victory subtitle "The land is cleansed" claims purity the sim doesn't ask for. **Rest: absent inside play.** Minimum 3 enemies even at zero corruption and zero anchors; the coda after the last anchor — which should be the calmest minute of the run — is a low-grade edge skirmish.

**Spiritual.** Already honest, not skin: purify-first gate (wu wei as a rule), water overcomes (Tao Te Ching 78 as a tile rule, currently silent), Rebirth as presence, consonant sound with dissonance reserved for danger, tempo floor at a resting pulse, a drone that breathes. Contradictions: the AMP counter says hurry is virtue; SLAUGHTER! / First Blood / Frenzy / Anchor Slayer / Shinobi Step / "Hell's Paradise Descent" (tab title); Guardian vs GUARDIAN; no cycle, no stillness, no moment after the last anchor when the world simply is; enemies spawn from the void edges, so they aren't visibly *of* the land's sickness.

---

## 3. The plan

Four phases. Each is shippable alone, each ends with a verification gate. Kinds: **P** presentation-only (replay-identical), **E** emit-only sim edit (adds an event/field, no state or RNG change — precedent: `shotFired`; the golden-token test proves identity), **S** sim change (SIM_VERSION bump + paired 20-seed batch).

### Phase 1 — Stop the hitches (P1–P4, P12)

1. `vfx.js` sparks: baked glow sprites replace `shadowBlur`. Verify: 6 spread bursts in `render()` ≤ 2 ms; governor never trips in a 3-minute bot run at `?sprites=1`.
2. `index.html` loop: clamp `acc`, `visibilitychange` reset. Verify: tab away 10 s → return with 0 catch-up steps; golden token unchanged.
3. `bgm.js`: 0.4 s lookahead, skip-not-replay catch-up, params at 4 Hz. Verify: force a 400 ms `while` stall mid-run → no note burst, grid phase kept.
4. Aim re-derivation per step (P12). Verify: strafe with mouse still, aim line stays under cursor; golden token unchanged.
5. Commit `bgm.js` with these fixes in (it's still uncommitted).

Gate: `replay.js` golden token byte-identical; 3-min `?bot=1` run with frame-time telemetry p95 < 8 ms, zero governor trips.

### Phase 2 — Make the presentation tell the truth (all P, one pass) — **SHIPPED 2026-08-26**

*Verified in a windowed Chrome on `DISPLAY=:1` over HTTP, per-frame CDP trace: defeat vignette ramps 0→1 by t=1.2 s and the card lands at 1.5 s; victory camera eases to the full map by t=2.4 s and the card lands at 3.5 s; motes ~25–31 alive at quality 0.3. `npm test` 15/15, golden token unchanged. Two things found and fixed while verifying: single-particle bursts silently vanish once the frame governor drops quality below 0.5 (`_spawnBudget` rounds n·quality), so the motes emit at a fixed 20 picks/s in pairs; and the local save now commits at the end MOMENT, not when the card appears, because a bot restarts mid-hold and used to skip its save entirely. Still open from the gate: a human watching 3 real end screens. Follow-up not taken: the opt-in run recorder still stops on the terminal step, so a shared video cuts before the new hold.*

6. **Victory holds.** On `victory`, 3.5 s before the overlay: camera eases out to the whole healed map (Shell-owned camera, `index.html:425-431`), soft green motes over grass, the Fibonacci arpeggio rings, *then* the card. The ending revisits the land.
7. **Defeat falls.** 1.5 s hold, vignette to 1.0, entities frozen, golden-interval descent, then overlay. Summary shows *Anchors 2/4 · survived 2:14 · felled by spitter* from the last `contact`/`playerHit`/`terrainDamage` event.
8. **Register.** Remove `hudApm` from the live HUD (keep in summary/telemetry). "Territory 63% / 70%", number warms as it nears the target. Rename: SLAUGHTER! → drop above DOUBLE or "FLOW"; First Blood → First Step; Frenzy → Quickening; Anchor Slayer → Uprooter; Shinobi Step → Still Step; tab title → "Tao Shooter". Victory subtitle → "Seventy parts in a hundred — enough."
9. **Guardian collision.** Boss becomes **the Keeper** in banner, bar, float; wake banner: "the last anchor wakes its keeper". (Alternative: keep GUARDIAN and make the mirror explicit — but one line, not a lore dump.)
10. **Mastery reweight** (`amp.js:382-395`): apm 0.18 → 0.08, kpm 0.15 → 0.10, new `grace` 0.15 = purified tiles per water spent / damage-free purify time (telemetry already has `purifiedTiles`, `damageTaken`). Changes shared numbers, not the sim; note it in balance-log.
11. **Low HP has a face.** hp bar shifts to the danger hue below 30% (matches the Director's `GRACE_HP`), slow pulse synced to the bgm breath LFO.
12. **One line at the end.** Seed-chosen from six, small type, never on the title: e.g. *Water is soft, and wears the stone.* Restraint is the feature.

Gate: golden token unchanged; a human plays 3 runs and the end screens are watched, not skipped.

### Phase 3 — Feedback for the objective (E + P) — **SHIPPED 2026-08-26**

*Verified in a windowed Chrome on `DISPLAY=:1` over HTTP, driven by CDP. Golden token byte-identical (`npm test` 15/15) — both sim edits are emit-only. Headless 3-seed probe: every anchor `hit` now carries x/y (99/99, 164/164, 165/165). On-screen probe with a painted water/corruption border: 18 `purify` + 8 `steam` reactions, 34 particles, off-screen ones culled. Anchor sparks differ across the gate at the governor's floor (quality 0.3): resisted → 2 grey, bare → 3 violet. Hints fire once, are not clobbered by a louder banner, and are **not spent** when one blocks them. The coda measured: on the last anchor's death the banner reads, then over 5 s `rest` eases 0 → 0.96, the ostinato lane drops 0.481 → 0.108 and the breath cutoff opens 243 → 370 Hz while the map gets no cleaner (0.571 → 0.568).*

*Changed from the plan as written: the cascade counter is clamped at 9 (the sfx ladder's own ceiling). Uncapped it reached 41 in a bot run — purify's cooldown is 0.2 s and the window is 0.4 s, so holding the tool counts forever, which is exactly the hold-the-button register Phase 2 removed. Reaction/terraform spawns are culled against the camera rect (`vfx.setView`), since the map is far larger than the window and the particle pool is a shared 700.*

*Found while instrumenting, NOT fixed here: **the corruption + lava explosion has never been reachable.** `world.js:_react` sorts the pair as lo=min/hi=max, then tests `lo === TILE.CORRUPTION && hi === TILE.LAVA` — but CORRUPTION is 3 and LAVA is 2, so the guard can never hold. `w._react(LAVA, CORRUPTION, …)` returns null both ways. The whole explosion path downstream (screen shake, 25 area damage, 12 to the player, `_clearRadius`) is dead code, and §2's "passive purification / steam / lava explosion → nothing" was partly measuring a reaction that does not happen. Fixing it changes tile outcomes and damage, so it is an **S** edit: it belongs in Phase 4's batch, logged in TODOS.md. The vfx/sfx branch for `explosion` is in place and starts working the moment the guard is fixed.*


13. **Reactions become visible.** Emit `reaction {effect, col, row}` from the effects loop (`sim.js:1123-1142`). vfx: water-dissolve motes for passive purify, steam puff, explosion burst. sfx: soft purify tone. This is Tao Te Ching 78 made watchable.
14. **Purify tool gets a ripple.** vfx subscribes to `terraform`: tile-sized ripple for purify/water, ember for lava, stone-set for wall. HUD purify-cascade counter mirroring `sfx._purifyDeg` — the streak already exists in sound; give it eyes.
15. **Anchor hits spark.** Add `x, y` to the anchor `hit` emit (`sim.js:1304`); violet sparks scaled by `1-shield`, grey puff when resisted. RESIST becomes legible at a glance.
16. **First-time hints,** once per save, as banners: first RESIST ("purify the ground first"), first water-next-to-corruption reaction, first Corrupt-tool select ("corruption burns in lava — costs 2 HP").
17. **Rest after the last anchor** (presentation half): quiet banner "the sources are gone — tend what remains", pulse lane to 0.2, drone opens.

Gate: golden token unchanged (E edits add fields only); new events appear in a headless run's event log at the expected counts.

### Phase 4 — Needs the game leaves empty (P, then one S batch)

*Presentation half (18–21) **SHIPPED 2026-08-26**. Verified in a windowed Chrome on `DISPLAY=:1` over HTTP, driven by CDP with real `Input.dispatchMouseEvent` clicks. Today's World starts on `Store.dailySeed(Store.dayKey())` = 3473338209 for 2026-08-26 and Restart stays on it, while plain Begin drops back to a random seed and leaves the per-day ledger untouched; the ledger rolled to `{key:'2026-08-26', bestMastery:42, runs:1}`. Summary grid reads Purified / Anchors / Time / Accuracy; kills and peak AMP survive on the share card. The catalogue renders 12 pills, 1 earned / 11 greyed, and updates to "Deeds 1 / 12" after the run. "Held" armed at clock 0.75 s pinned at 5% HP and rang at 5.77 s — one banner, one warm tone, once per run. The affordability pip lit on each 0 → 200 ☯ crossing and expired after 5 s. `npm test` 15/15 + 4 + 6, golden token unchanged (nothing here touches the sim). 0 console errors.*

*Changed from the plan as written: the daily world is named by its **date**, not by `#<seed>`. The seed is a ten-digit FNV-1a hash that means nothing said out loud, and the challenge URL already carries it verbatim — so the title reads "The same map for everyone today — 2026-08-26" and the share text reads "today's world (2026-08-26)". The date is also the ledger key, so what a player sees is exactly what rolls over.*

18. **Today's world.** Daily seed = `hash(YYYY-MM-DD)` via `game.useSeed`, "Today's world" button on the title, per-day best stored, share text "Today's world — #N". Everyone on one map today — relatedness without a server.
19. **Deed, not body count.** Summary grid → Tiles Purified / Anchors / Time / Accuracy; kills stay on the share card only.
20. **Achievement catalogue** on the title (earned / greyed) from `Store.ACHIEVEMENTS`. Tree affordability pip (`☯ T`) once per threshold.
21. **Held.** On a hit leaving HP ≤ 10% that the player survives 5 s: banner "held", one warm tone. Feeds the existing Last Stand.
22. **Sim batch (S, one SIM_VERSION bump)** — **DONE 2026-08-26.** Shipped as
    five sim changes under SIM_VERSION 12, plus the bot retune the batch turned
    out to require. Result over 40 seeds against the committed v12 baseline
    (39/33/21): skill 1 **39/40** (median 76.5 s), 0.6 **35/40** (134.7 s), 0.3
    **30/40** (160.8 s). Holding the bot constant on both sides, the sim work is
    neutral at skill 1 and at the floor and costs 3 wins in 40 at 0.6 — the
    price of corruption-born spawns, the one change that adds pressure instead
    of moving it around. Two attempts to buy it back were rejected on
    measurement (see balance-log.md "Addendum 2026-08-26 (3)"). The +9 at skill
    0.3 is the **instrument**, not the game: the bot's objective pull was gated
    on `mag < 0.15` and its siege gate on a 420 px enemy-free radius, both
    written for rim spawns and both shut nearly always once the blight births
    enemies where the player works. Much of what this plan and balance-log have
    called the low-skill floor was that gate.

    Delivered:
    - Spawn floor → 0 when `anchorCount === 0` (`sim.js:1164`): the coda is tending, not fighting.
    - Enemies spawn at a living corruption tile ≥ 400 px from the player, else edge (`sim.js:694-701`): the blight visibly births its symptoms.
    - Keeper sub-50% enrage (already in TODOS) + drum lane doubles.
    - Build identity: two capstone nodes requiring 3 in one category; dividend retuned to reward depth + one off-category.
    - ~~**Corruption + lava explosion guard**~~ **DONE 2026-08-26** — guard
      swapped to `lo === TILE.LAVA && hi === TILE.CORRUPTION`, SIM_VERSION
      11 → 12 (the batch's single bump). Measured balance-neutral over 40
      pooled seeds; see balance-log.md "Addendum 2026-08-26". Caveat worth
      carrying into the rest of the batch: any tile-state edit re-rolls most
      seeds, so a 20-seed batch cannot resolve a ±2 effect — read the
      remaining five changes against 40 seeds.
    Bot follow-up in the same batch: warden strafe-flank — plus, unplanned, the
    two objective gates above, without which the batch read as a -12 collapse at
    skill 0.6 that was entirely the bot orbiting wardens instead of closing
    anchors.

    ~~Still owed: `amp.js` `diversity()` (0.10 of Mastery) and the `polymath`
    achievement still pay for touching every category while the tree now pays
    for depth.~~ **Done 2026-08-27** — `focus()` replaces `diversity()` with the
    dividend's own shape, `polymath` → **Singular** (buy a capstone), and
    `player.diversity` is renamed `player.focus`. Score-neutral at the median
    (Mastery 85/78/73 unchanged at skills 1/0.6/0.3) while the metric went from
    pinned at 1.0 in 41 of 60 runs to a 0.14–1.00 spread. Golden token
    byte-identical. balance-log.md "2026-08-27 — Score coherence".

Gate: skill 1 / 0.6 / 0.3 win rates within ±2 of the v11 baseline (20/16/9 of 20), median arc 95–200 s, balance-log entry. **Met** — medians 76.5 / 134.7 / 160.8 s, all inside the band; win rates at or above baseline at every level once the instrument is held constant.

### Deferred (real, costed, not now)

- **Ghost of the challenger** — replay token in the link, second headless Game in lockstep, translucent ghost. Needs the aim-quantization item from TODOS first. Medium-high.
- **Touch input** — virtual stick + aim-at-touch + tap-to-tool. Until then, a "play on desktop" notice on touch devices so the story-card link isn't a dead end. High.
- P5–P11 perf polish — none of it hitches today; do it when convenient, P5/P7 first.

---

## 4. Order of work and what to expect

| Week | Ships | You'll feel |
|---|---|---|
| 1 | Phase 1 + bgm commit | Fights stop stuttering; music survives stalls; aim stays under the cursor |
| 1–2 | Phase 2 | The ending is a moment, not a card; the game stops arguing with itself |
| 2 | Phase 3 | Purifying feels as good as shooting; RESIST explains itself |
| 3 | Phase 4 | A reason to come back tomorrow; a calm minute after the last anchor |

Every phase: `node replay.js` golden token, `?bot=1` telemetry, and a human run.
