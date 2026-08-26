# Tao Shooter — Platform plan: gallery, studio, publishing

*Audit date 2026-08-27 (repo at `6bce151`, SIM_VERSION 12). Every number below was
measured on this machine — node 22.22, Chrome 145, ffmpeg 6.1 — not estimated.
This document turns one deterministic sim into three products and states the
decisions, so implementation never has to re-litigate them.*

## 0. The thesis

The sim is already the hard part, and it is done. `seed + input keyframes ⇒
bit-identical end state`, asserted by a golden-token test across 4 seeds × 3 bot
skill levels. Everything a gallery and a content factory need is downstream of
that one property:

- **A run is 11 KB, not a video.** Store the token, re-render on demand, at any
  resolution, in any aspect, with any future camera.
- **A claimed score is checkable.** The server re-simulates the token and
  compares. A cheat-proof leaderboard is a side effect of the determinism
  contract, not a feature anyone has to build.
- **The bot is a performer, not a test fixture.** It already plays well enough
  to win; a batch of bot runs is an infinite supply of raw footage that costs
  CPU and nothing else.

So: three surfaces, one sim.

| Surface | What it is | Who it serves |
|---|---|---|
| **The game** (`index.html`) | Unchanged play, plus persistent run history and a gallery | Players |
| **The gallery** (PocketBase) | Every run uploadable, server-verified, browsable, watchable as a live replay | Players + visitors |
| **The studio** (`studio/`, headless) | Generates runs, scores them for watchability, renders broadcast-grade vertical video, captions, queues to platforms | Publishing |

---

## 1. What exists today (audit, condensed)

| Piece | Where | State |
|---|---|---|
| Deterministic replay token | `replay.js` | ✅ Golden test, 4 seeds × 3 skills |
| Token recorded every run | `share.js:182` | ⚠️ Recorded, then discarded at unload |
| Live replay playback through the real renderer | `share.js` `makeClip` | ✅ Seek headless, then draw at 60 fps with SFX + BGM |
| Share card / story card | `share.js` `buildCard` / `buildStoryCard` | ✅ 1200×630 and 1080×1920 |
| Highlight clip | `share.js` `makeClip` | ✅ Best-20 s window, H.264 MP4 → WebM fallback, seekable, with audio |
| Best-window scorer | `share.js` `pickWindow` | ✅ Pure, unit-tested |
| Challenge link | `share.js:480` | ⚠️ `?seed=N&m=MM` — a challenge, not a run |
| Cross-run persistence | `storage.js` | ❌ Aggregates only. No run list exists anywhere |
| Run telemetry persistence | `telemetry.js` | ❌ In-memory, gone on reload |
| Network layer | — | ❌ None. `fetch()` appears twice, both local assets |
| Deployment | `git remote` | ❌ Empty. Never pushed |

## 2. Measured foundations

**Replay token, seed 7, 131 s victory (7889 steps, 6987 input keyframes):**

| Encoding | Size |
|---|---|
| Current JSON | 301.6 KB |
| JSON + gzip | 112.1 KB |
| 4 px aim quantization, delta-step, int16, gzip | **10.8 KB** (14.5 KB base64url) |
| Same + 48 px close-range deadzone (§D2) | **10.9 KB** (14.5 KB base64url) |

The deadzone — full precision while the cursor is within 48 px of the player —
costs **0.1 KB**, because only **0.7 %** of keyframes are ever that close. It buys
back exactly the aim feel that a flat grid would damage in melee panic.

**Telemetry run object:** summary **2.2 KB**, `samples[]` (10 Hz) **235.8 KB**.
Never store samples. Store summary + token; re-derive samples by replay.

**Render host:** Chrome 145 (WebCodecs ✅), ffmpeg 6.1, node 22, Docker. No Go —
PocketBase ships as a single binary, so none is needed.

**Sim version churn:** 7 → 12 in five days of commits. This is the whole reason
for D3.

---

## 3. Decisions

**D1 — Token codec v2 (binary).** The JSON token stays the in-memory shape (tests,
debugging). Wire and storage use `Replay.encode(token) → Uint8Array` /
`Replay.decode(bytes) → token`: header, delta-coded step ordinals, int16 payload,
gzip (`CompressionStream` in browser, `zlib` in node), base64url for URLs. v1 JSON
tokens still decode, so nothing already recorded is orphaned by the codec itself.

**D2 — Aim quantization at the sim boundary.** 4 px world grid, applied to
`input.mouseX/Y` at the top of `Game.update()` **before** the `_onStep` recorder
seam — so the recorder captures exactly what the sim consumes, one owner, no
desync. Full precision inside 48 px of the player. Producers (Shell, bot) are
untouched and cannot drift from each other. This changes the RNG-visible input
stream ⇒ **SIM_VERSION 13** and a paired 20-seed batch.

**D3 — Frozen engine bundles. This is the decision that makes a permanent gallery
possible.** `replay.js:242` hard-refuses a token whose `sv` differs from the
engine — correctly, since a re-sim on a different build is silently wrong. With
five sim bumps in five days, a gallery of stored runs would blank out on every
balance patch. So every `SIM_VERSION` bump freezes an immutable copy of the
sim-side modules into `engine/v<N>/` (`sim, world, amp, director, replay`; `bot`
too, for the studio). The gallery and the renderer load the bundle matching a
token's `sv`. Cost: ~200 KB of JS per version, forever. Value: runs never rot,
and old leaderboards stay honest instead of being quietly re-based.
*Only the sim is frozen. Renderer drift (vfx, sprites, camera) is allowed and
welcome — an old run re-rendered with better visuals is a feature.*

**D4 — PocketBase as the backend, a node worker as the muscle.** PocketBase gives
auth, SQLite, file storage, list rules, realtime and an admin UI in one binary
behind Caddy. Verification does **not** run in its Goja hooks: the verifier must
be the same code path as the golden test, in the same runtime, or it is not
evidence. So a node worker polls a `jobs` collection and does verify + render +
publish. One process, three job types, restartable, idempotent.

**D5 — Deterministic frame-by-frame video, never real-time capture.** The
existing `makeClip` records the live canvas through `MediaRecorder` at 1×, which
is right for a player pressing a button and wrong for a publishing pipeline —
one GC pause becomes a stutter in published content. The studio instead steps the
sim at fixed dt in headless Chrome, draws each frame, and encodes it through
**WebCodecs `VideoEncoder`** with exact frame timestamps; chunks stream out to
node and are muxed by ffmpeg. Frame-perfect 1080×1920 @ 60 fps regardless of how
fast or slow the machine renders.

**D6 — Audio rendered offline, not captured.** `sfx.js` already accepts an
injected context (`_buildGraph(ctx, sink)`, `Sfx.forRecording`), and `bgm.js`
takes the same bus. The studio renders the whole soundtrack in an
`OfflineAudioContext` over the replayed event timeline, exports WAV, and ffmpeg
muxes it against the video with `loudnorm` to −14 LUFS (the platform norm).
Deterministic, click-free, faster than real time.

**D7 — The factory is a quality gate, not a firehose.** `generate → score → cut →
render → caption → review → publish`. The scorer extends `pickWindow` with story
shape (comeback from < 15 % HP, boss kill, cascade ≥ 6, low-HP victory) and
**rejects boring runs** — most bot runs are boring, and posting them is worse
than posting nothing. Hook copy comes from a template bank keyed on what actually
happened in the run, so the feed does not read as machine output.

**D8 — Publishing is approval-gated by default, and "non-stop" has a ceiling.**
Verify current limits before building the adapters, but as of this writing:
YouTube Data API upload costs ~1600 quota units against a default 10 000/day
(**~6 uploads/day**); Instagram content publishing is ~**25 posts/24 h** and needs
a Business/Creator account plus app review; TikTok's Content Posting API requires
an audit, and unaudited apps can only create private/draft posts. All three need
an OAuth app and review. Beyond the APIs, near-identical gameplay posted at high
frequency is what spam classifiers are built to catch — so **variety is a product
requirement**: seed, palette, format, hook, length, and cadence jitter all vary
per post. Design target: **3–10 posts/day/platform**, human-approvable in one
screen, not a continuous stream.

**D9 — Anti-abuse.** Every uploaded run is re-simulated before it is visible;
claimed stats must match computed stats or the row is `rejected`. Step-count cap,
per-user rate limit, no user HTML anywhere, report + hide flow, display names
moderated. Tokens are content-addressed (hash) so the same run cannot be
submitted twice.

**D10 — Local-first gallery.** Runs persist to IndexedDB the moment they end,
with no account and no network. Upload is opt-in, per run. The global gallery is
the same component reading a different source, so the game stays fully playable
and fully useful offline — which is also what keeps it deployable to GitHub Pages
while the backend lives elsewhere.

**D11 — Poster frames, not stored video.** A gallery card shows a poster
rendered from the run (the existing `buildCard` path, ~40 KB JPEG). Video is
rendered on demand by the studio for publishing, not stored per run.

**D12 — The studio runs anywhere the game runs.** No node-canvas, no native
deps: headless Chrome loads the same `engine/v<N>/` bundle the browser does. One
renderer, one truth.

---

## 4. Data model (PocketBase)

```
users        (PB auth)                    display_name, avatar, banned
runs         user?, sv, seed, daily_key, steps, duration_s, outcome,
             mastery, rank, clean_pct, accuracy, kills, purified_tiles,
             token (file, gz), poster (file, jpg), token_hash (unique),
             status: pending|verified|rejected, verify_note,
             verified_stats (json), featured (bool), hidden (bool)
jobs         type: verify|render|publish, payload (json), state, attempts,
             locked_by, locked_at, error
posts        run, platform, asset (file), caption, hook_id, status:
             draft|approved|scheduled|posted|failed, scheduled_for,
             remote_id, posted_at, metrics (json), error
reports      run, reporter, reason, resolved
```

List rules: `runs` readable when `status = "verified" && hidden = false`; writes
only through the API with a rate limit; `jobs` and `posts` admin-only.

---

## 5. Phases

| # | Phase | Deliverable | Gate |
|---|---|---|---|
| **0** | **Foundation** | Aim quantization + SIM_VERSION 13; binary token codec v2; `engine/v13/` freeze script; tests | `npm test` green incl. new codec round-trip; paired 20-seed batch shows no balance shift |
| **1** | **Local gallery** | `runstore.js` (IndexedDB: summary + token + poster); Gallery screen; watch a stored run as a live replay with scrub + speed | A run survives reload and replays to the same end hash |
| **2** | **Backend** | PocketBase schema + rules; upload from the end screen; node verify worker re-simulating with the frozen engine; global gallery + leaderboards (all-time / today's world / per-seed); moderation | A tampered token is rejected; a legitimate one verifies unattended |
| **3** | **Render core** | `studio/render.js`: headless Chrome + WebCodecs video + OfflineAudioContext audio + ffmpeg mux; CLI `studio render <token> --aspect 9:16 --window best` | Frame-exact 1080×1920 @60 fps with sound, byte-stable across two runs of the same token |
| **4** | **Content factory** | `studio/generate|score|cut|caption`; story-shape scorer; hook template bank; reject gate | 50 generated runs → the scorer's top 5 are watchable to a human; the bottom 5 are correctly rejected |
| **5** | **Publishing** | Platform adapters (YouTube / TikTok / Instagram) behind one interface; approval queue UI; scheduler with jitter and dedupe; metrics ingest | One real post per platform, end to end, from approval to live URL |
| **6** | **Ops** | Backups, health checks, disk budget, runbook, cost sheet | Restore from backup verified once |

Phases 0–1 need no infrastructure and no deployment. Phase 2 is the first that
requires a host — and note the repo still has **no git remote**, so the game
itself is not published yet; that has to happen before a shared gallery means
anything.

---

## 6. Risks, stated plainly

1. **Engine bundles are forever.** D3 trades disk (trivial) for a permanent
   compatibility obligation. Accepting it is the price of a gallery that does not
   lie; the alternative is a leaderboard silently re-based by every patch.
2. **Platform review is the long pole.** TikTok's audit and Instagram's app
   review are measured in weeks and are not something code can shorten. Phases
   3–4 must be built so they are useful without them: assets and metadata land in
   `out/` ready for manual upload from day one.
3. **Frequency risk.** See D8. The pipeline should be able to post more than it
   should post.
4. **Bot ceiling.** Bot runs at skill 1.0 are the footage supply. If the bot's
   play reads as mechanical on video, the factory's ceiling is low. Mitigation:
   score for story shape (D7), vary skill 0.3–1.0 for tension, and mix in real
   player runs from the gallery (with consent) — which is the point of building
   the gallery first.
5. **Verification cost.** Re-simulating a 2-minute run is ~1 s of CPU. At scale
   that is a queue, not a request handler — which is why verification is a job
   (D4), not an API endpoint.

---

## 7. Status log

### Phase 0 — Foundation — **SHIPPED 2026-08-27**

*`npm test` 40/40 across five suites (16 determinism + 8 codec + 6 run store + 4
webm-fix + 6 pick-window) plus the frozen-engine check. Balance gate passed at
n=100 paired seeds — see `balance-log.md` 2026-08-27.*

- **D2 aim quantization** (`sim.js`): 4 px world grid applied at the top of
  `Game.update()` before the `_onStep` seam, with full precision inside 48 px of
  the player. **SIM_VERSION 13.** Token for a 143 s run: 301.6 → 139.0 KB JSON.
- **D1 codec v2** (`replay.js`): `encode/decode/pack/unpack/packToString/
  decodeAny` + base64url. Same run → **12.9 KB gzipped, 17.2 KB base64url**.
  Off-grid deadzone aim escapes to f32 so it survives bit-exactly; buy ids are
  written as strings, never as indices into `SKILL_DEFS`.
- **D3 frozen engines** (`tools/freeze-engine.js`, `engine/v13/`): 6 modules,
  264 KB, 3 seeded fixtures. `npm run engine:check` re-replays every fixture on
  every frozen bundle, so the guarantee is tested rather than asserted. A frozen
  version refuses to be overwritten.

*Changed from the plan as written: the plan proposed a flat 4 px grid; measuring
it showed the grid is violent at melee range (11° of aim error at 10 px) and the
close-range exemption costs only 0.1 KB, so the deadzone became part of D2 rather
than a possible refinement. And the first balance read — 40 seeds, showing
39/40 → 37/40 wins — was wrong: at n=100 the effect vanished completely. Paired
per-seed comparison is meaningless across a version bump, because any sim change
reshuffles the RNG stream; only the distribution counts.*

### Phase 1 — Local gallery — **data layer shipped 2026-08-27, UI pending**

- **`runstore.js`**: IndexedDB (memory fallback for private windows), content
  addressed by SHA-256 of the packed token, allow-list summary so `samples[]`
  (235 KB) can never reach storage, poster/run eviction that refuses to evict a
  personal best or a pinned run.
- Wired at `index.html` `_recordRun` → `_archiveRun`, the end MOMENT — the same
  seam `Store.recordRun` uses, so a bot chaining into a new run cannot skip it.
  `sim.js` emits `victory`/`gameOver` **before** `view.presentVictory`, so
  `share.snapshot` and `share.token` are both ready when the archive fires.
- *Verified in headless Chrome 145 over HTTP, driven by CDP: a 179 s bot victory
  (10 753 steps, Mastery 73 / Master) archived automatically as **token 17.7 KB +
  poster 5.7 KB + summary 711 B = 25 KB**, `hasSamples: false`, decoded back to
  7 406 input keyframes and 23 buys, and survived a page reload. 0 console
  errors.*

**Next:** the Gallery screen itself — grid, filters, and Watch (feed a stored
token to `ReplayController` through the live Shell, which `share.js` `makeClip`
already proves works), then Phase 2's PocketBase schema and verify worker.
