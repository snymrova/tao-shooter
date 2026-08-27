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
| Cross-run persistence | `storage.js` + `runstore.js` | ✅ Phase 1: every run archived, browsable, watchable |
| Frozen-engine loading at runtime | `engine-loader.js` | ✅ Any `engine/v<N>/` bundle loads into its own namespace; old runs verify and replay |
| Run telemetry persistence | `telemetry.js` | ❌ In-memory, gone on reload |
| Network layer | — | ❌ None. `fetch()` appears twice, both local assets |
| Deployment | GitHub Pages | ✅ Live at `snymrova.github.io/tao-shooter` (2026-08-27) |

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
| **0** | **Foundation** ✅ | Aim quantization + SIM_VERSION 13; binary token codec v2; `engine/v13/` freeze script; tests | `npm test` green incl. new codec round-trip; paired 20-seed batch shows no balance shift |
| **1** | **Local gallery** ✅ | `runstore.js` (IndexedDB: summary + token + poster); Gallery screen; watch a stored run as a live replay with scrub + speed | A run survives reload and replays to the same end hash |
| **2** | **Backend** | PocketBase schema + rules; upload from the end screen; node verify worker re-simulating with the frozen engine; global gallery + leaderboards (all-time / today's world / per-seed); moderation | A tampered token is rejected; a legitimate one verifies unattended |
| **3** | **Render core** ✅ | `studio/render.js`: headless Chrome + WebCodecs video + OfflineAudioContext audio + ffmpeg mux; CLI `npm run studio -- --seed N` / `--token FILE` | Frame-exact 1080×1920 @60 fps with sound, byte-stable across two runs of the same token — met for frames and video; audio restated and measured, see §7 |
| **4** | **Content factory** | `studio/generate|score|cut|caption`; story-shape scorer; hook template bank; reject gate | 50 generated runs → the scorer's top 5 are watchable to a human; the bottom 5 are correctly rejected |
| **5** | **Publishing** | Platform adapters (YouTube / TikTok / Instagram) behind one interface; approval queue UI; scheduler with jitter and dedupe; metrics ingest | One real post per platform, end to end, from approval to live URL |
| **6** | **Ops** | Backups, health checks, disk budget, runbook, cost sheet | Restore from backup verified once |

Phases 0–1 and 3 need no infrastructure and no deployment. Phase 2 is the first that
requires a host for the backend. The game itself is now published — GitHub
Pages, 2026-08-27 — which is the precondition for a shared gallery meaning
anything; a PocketBase host is still to be chosen.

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

### Phase 1 — Local gallery — data layer, 2026-08-27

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

### Phase 1 — Local gallery — **SHIPPED 2026-08-27**

*`npm test` 50/50 across six suites; both frozen engines re-replay their fixtures.
Verified end to end in Chrome 145 over HTTP, driven by CDP.*

- **`gallery.js`**: the shelf. Grid of poster cards (mastery, rank, outcome,
  duration, clean %, anchors, world, age), sort by recent/mastery/longest,
  filter by all/victories/daily/kept, keep (pin) and delete per run, storage
  footer with a two-press "clear all". Entry button on the title and both end
  screens, hidden until there is something behind it, plus `G`.
- **Watch** borrows the live rAF loop the way `share.js` `makeClip` does: the
  live game is not stepped and not written to, and on close it gets its loop,
  its vfx and its music back. Playback has play/pause, a scrub bar, 1×/2×/4×,
  and `Space` / `←` `→` / `Esc`. The replay draws through the SAME Shell as the
  live game, so an old run watched today gets today's sprites and camera.
- **`Replay.Watcher`** (replay.js) is the scrub engine, and it is DOM-free so
  node can test it. Forward is more steps; **backward is a rebuild from step 0**,
  because the sim has no inverse and a scrub must never show a state the run did
  not pass through. Crossing is budgeted (1500 steps/frame) so the page keeps
  breathing, and the renderer is detached while it crosses — a seek fires every
  event between here and there, and drawing or sounding a minute of them is
  noise. `Sfx.forReplay` is the audible sibling of `forRecording`, so a watched
  run has its own soundtrack without touching the live game's bindings.
- **Gate met, and it was not met before.** `test/watch.test.js` asserts that any
  order of scrubbing still ends on the recorded end hash; in the browser, all
  three stored runs replay to the outcome, duration and clean % their card
  advertises.

### The bug Phase 1 found: chained runs recorded tokens that were not true

Building Watch is what exposed it, because Watch is the first thing that ever
re-simulated a token the *browser* had recorded. It did not reproduce the run.

`world.generate()` reset the tiles and forgot the world's own update clocks
(`_chainTimer`, `_corruptionTimer`) and its round-robin scan cursors
(`_spreadCursor`, `_reactCursor`). Run 1 of a Game was fine — those start at
zero. But **every chained run** — Restart, Play Again, each run of a bot batch —
opened with its background corruption spread already part-way through its
interval and its scan pointed wherever the previous run had stopped. The run
played was real; its token, re-simulated on a fresh game where all of that
starts at zero, was a different run, diverging inside a fifth of a second. A
measured case: a card reading *victory, 68.8 s* replayed to a *gameover at 18 s*.

- **Fix** (`world.js` `generate`): the world resets its own tick state, not just
  its tiles. Six lines.
- **`SIM_VERSION` 13 → 14**, and `engine/v14/` frozen. Run 1 is byte-identical
  (the golden tokens are unchanged), so this costs no balance and orphans no
  *valid* token — but a broken token cannot be told from a good one without
  re-simulating it, so the whole of v13 is retired rather than left to render a
  confident, wrong replay. The gallery shows such runs, counts them and lets you
  delete them; the Watch button says `Build 13` and explains why it is disabled.
- **Balance: unaffected, by construction.** `test/balance-batch.js` already
  builds a fresh `Game` per run, so every number in `balance-log.md` was measured
  without the carry-over. No re-batch is owed.
- **Three regression tests** in `test/determinism.test.js` (16, 16b, 17), each
  confirmed to fail with the fix reverted: a used Game must replay a token
  identically to a fresh one; a chained run's own token must replay to the run
  that was played; and `generate()` must leave every one of those fields at zero
  — asserted on the fields themselves, so a field added to the constructor and
  forgotten in `generate()` fails here rather than three months later as an
  unreproducible replay.

### Gallery follow-ups — frozen engines load at runtime — **SHIPPED 2026-08-27**

*`npm test` 59/59 across seven suites (19 determinism + 8 codec + 7 watch + 9
engine-loader + 6 run store + 4 webm-fix + 6 pick-window), plus the frozen-engine
check. Verified in Chrome 145 over HTTP, driven by CDP: a v13 run recorded in
node was archived to IndexedDB, checked, and watched on the v13 bundle inside a
page running v14 — 6/6 module digests verified, bundle loaded in 77 ms, live
globals untouched. Two deliberately dishonest v13 records (a wrong `endHash`,
and a no-hash card claiming a victory) were both refused and labelled, neither
played. A real bot run played in the page to a natural victory (seed 7, 235 s,
14081 steps) archived `endHash: ca09d4f2` and re-simulates to `ca09d4f2`.*

The bundles in `engine/v<N>/` had been frozen since Phase 0 and nothing loaded
them, so D3's promise — an old run still replays exactly — had never once been
kept. A card from an older build could only be looked at and deleted. This is
the piece that pays it off, and it is the same machinery Phase 2's verify worker
needs, so it is built here where it can be watched with a human eye.

- **`engine-loader.js`.** `await Engines.load(sv)` returns a namespace holding
  that build's `Game`, `WorldGrid`, `Watcher`, `hashState` — the whole sim,
  isolated. Every sim module exports by assigning to the global object, so a
  second engine loaded the ordinary way would silently *replace* the live one
  mid-run. Instead each module is evaluated inside a function whose parameters
  shadow `window`/`self`/`globalThis`, wrapped in `with (ns)`. The parameter
  shadowing handles the `root` handle; the `with` handles what the shadowing
  missed, and it took a real failure to find it: `replay.js` reads `TOOL_BY_ID`,
  `TOOLS` and `SKILL_DEFS` as *free variables*, and `bot.js` reads `mulberry32`
  and `TERRAIN_EFFECTS` — references that only ever resolved because of the
  global pollution the loader exists to avoid. Without a scope, recording on a
  frozen engine dies with `TOOL_BY_ID is not defined` the first time a tool is
  used: never at load, always mid-run. `with` costs 1.65× on a re-sim (353 ms vs
  214 ms for 1800 steps) and it is paid on a cached background check of an old
  run; live play never enters the loader.
- **`load(sv)` for the running build returns the live globals** and fetches
  nothing. Two engines are only ever in memory when there is a reason.
- **A bundle is checked before it is evaluated.** The manifest carries a sha256
  per module; where SubtleCrypto exists (any secure context, localhost included)
  the fetched bytes are compared and a mismatch is refused. A frozen engine that
  is not the one that was frozen replays confidently and wrongly, which is the
  precise failure D3 exists to prevent.
- **A token is a claim until it is checked.** Runs now store `endHash`, the
  state they actually ended on, and an old-build run is re-simulated to the end
  on its own engine before it is shown. Match → watchable, and the verdict is
  kept (`RunStore.markVerified`) so the second is free. Mismatch → the card says
  *Record broken*, in words, and stays deletable. An older build's card wears a
  `Build 13` badge on its poster beside `Daily` — in the actions row it pushed
  the delete button off the card. Runs archived before `endHash`
  existed fall back to outcome + length, which is coarse but catches the case
  that motivated all of this (*victory, 68.8 s* replaying to *gameover at 18 s*).
  Runs on the live build are not re-checked: the engine that recorded them is
  the engine about to replay them.
- **`test/engine-loader.test.js`** (9): two builds side by side and distinct,
  the globals untouched, each bundle replaying its own frozen fixtures, a
  tampered module refused (the test confirmed to FAIL with the digest check
  disabled, so it is a gate and not decoration), a
  pre-Watcher build still scrubbing, and a frozen engine *recording* a run with
  tool uses in it — the last is the regression test for the free-variable hole.
- **Two cosmetics from the same list.** An aged-out poster now says *thumbnail
  aged out · run intact* instead of looking like a broken image, and the Shell's
  per-run HUD state (the "held" moment, the tree pip) is swapped out for a watch
  and handed back on close, so a replay no longer inherits the live run's or
  leaves its own behind.

### Phase 3 — Render core — **SHIPPED 2026-08-27**

*`npm test` 74/74 across eight suites (19 determinism + 8 codec + 7 watch + 9
engine-loader + 6 run store + 4 webm-fix + 6 pick-window + 15 studio) plus the
frozen-engine check. `npm run studio:gate` passes on Chrome 145 / ffmpeg 6.1 /
node 22: two renders of seed 7, in two separate browsers, produce bit-identical
frames, a byte-identical VP9 master (`d205efe541bad29a` both times) and an
identical cue trace; the 16-bit audio differs in 16 samples of 768,000, each by
one LSB. A full default render is 1080×1920 @60, 22 s, 5.6 MB, 180 s of wall
clock.*

`studio/` turns an 11 KB token into a video. Node's part is small — serve the
game over HTTP, drive a headless Chrome, collect bytes, call ffmpeg. The render
happens **inside a live `index.html`**, through the same `Shell.render`, the
same VFX and the same Sfx graph the player gets. A separate "render path" would
drift from the game within a week and then published video would be of a game
nobody plays.

- **`studio/cdp.js`, `serve.js`, `chrome.js`** — a WebSocket + DevTools Protocol
  client, a static server and a Chrome launcher, hand-rolled, because the repo
  installs nothing and `npm test` runs on plain node. About 400 lines total.
  `npm run serve` no longer needs python either.
- **Three passes over one token, each a fresh deterministic replay.** *Analyse*
  replays the whole run with Telemetry attached, so `pickWindow` chooses the
  best 20 s from the run's own shape and the HUD strip knows its Mastery — 235 KB
  of samples, re-derived from 11 KB, never stored. *Video* seeks to the window
  and steps exactly one fixed dt per frame, encoding each with a computed
  timestamp; nothing is real time, so a slow machine makes a slow render rather
  than a stuttering video. *Audio* replays the window again into an
  `OfflineAudioContext`.
- **The audio seam (D6).** `sfx.js` and `bgm.js` scheduled every voice against
  `ctx.currentTime`, which in an offline context does not advance until
  `startRendering()` — the whole soundtrack would land on t=0. Both now read a
  `_now()` that returns the SIM clock while rendering offline, and
  `Sfx.forOffline` counts voices by their scheduled end because `onended`
  fires during rendering, not during scheduling. Nine call sites, one accessor,
  live playback untouched.
- **Framing.** The shell canvas is sized to 1080×1690 — exactly the story
  frame's video area — so `_blitPortrait` blits it 1:1 and no published pixel is
  resampled. `--zoom` (default 1.5) is spent as **device pixel ratio**, not as an
  upscale: the viewport becomes 720×1127 world pixels drawn into 1080×1690 real
  ones, the same path a retina phone takes. At zoom 1 the player is a 20-pixel
  speck on a phone screen; tighter must not mean blurrier.
- **`share.js` `baseUrl()` honours `PUBLISH_URL`.** The studio renders on
  `http://127.0.0.1:<random port>`, and a clip whose call to action is a
  loopback address is a clip with no call to action.

**What the gate found, which is the interesting part.** Three separate things
were breaking reproducibility, and only one of them was where anyone would look:

1. **The sprite atlases decode off-thread and `ready` flips ~3 s after boot.**
   One render started with sprites, the other with fallback shapes. It broke at
   frame 0 rather than gradually, which is exactly why it first read as an
   encoder problem. The studio now waits for `ready`.
2. **The HUD footer printed the render host's ephemeral port** — the first
   differing pixel in the whole 6.2 MB frame was at y=1814, inside the strip.
   Hence `PUBLISH_URL`.
3. **OpenH264's rate control is not reproducible.** With frames proven
   bit-identical, the encoder still emitted a different byte count on every run,
   in *both* VBR and CBR — it adapts to how fast frames arrive, so its output is
   a function of the machine's mood. Measured over three runs of one synthetic
   clip: avc VBR and CBR unstable, **VP9 stable in both bitrate and quantizer
   mode, AV1 stable in quantizer mode**. The master is therefore VP9 at a
   constant quantizer (IVF), and `--codec avc1…` still works but is documented
   as unable to pass `--twice`. An `.mp4` output is transcoded from that master
   by libx264, which *is* deterministic (verified byte-identical twice).

**And what the gate could not be given, stated plainly.** Chrome renders an
`OfflineAudioContext` graph across threads, so summation order — and with it the
last bits of every float — varies between runs. Measured directly on the real
Sfx graph: max difference **3×10⁻⁸**, about −150 dBFS, present with tones alone
and with noise alone, while the *scheduling* was provably identical (same fx
draw count, same 84 voices, same schedule hash). Bit-identical audio is not
available from Web Audio and no amount of seeding buys it. So the audio half of
the gate is restated as what can honestly be asserted and is now measured on
every `--twice`: the same cue trace, and every sample within one LSB at 16 bits
— which is the quantization floor of the format, the point below which no
difference can be written down at all.

**Left open:** `--aspect 16:9` is refused rather than half-implemented; the
factory (Phase 4) is what will want it. The bot's `skillPriority` still builds
shallow by construction, so bot footage is not a model of human play — fine for
supply, and the reason D7 mixes in real gallery runs.

**Next:** Phase 4 — the content factory (`generate|score|cut|caption`), which
needs nothing that does not now exist: `studio/render.js` renders, `pickWindow`
already cuts, and a batch of bot runs is an infinite supply. Or Phase 2 —
PocketBase schema and rules, upload from the end screen, the node verify worker,
the global gallery. Phase 2's verifier core exists and runs in both node and the
browser (`Engines.load` + `endHash`); what is missing is the transport, the
schema, the queue, and **a host**, which is the only thing on this plan that
cannot be built on this machine. The game itself is live on GitHub Pages as of
2026-08-27 (`https://snymrova.github.io/tao-shooter/`).
