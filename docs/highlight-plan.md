# Highlight clip — implementation plan

> **Status 2026-08-26: Steps 1–5 done** (commits after `1e9a9b7`). Real-browser
> pass findings: (a) a suspended AudioContext's silent track stalls the MP4
> muxer → audio is only attached when `ctx.state === 'running'`; (b) the
> recorder captures wall time, so the render loop now allows up to 12 sim
> steps/frame — a slow tab yields a choppy clip at the right speed instead
> of slow-motion with drifting audio. Not verifiable here: 60 fps encode on
> an unthrottled tab (the MCP tab idles at ~22 fps rAF; clip came out 21.8 s
> for 21 s of content regardless). `navigator.canShare({files})` is false on
> desktop Linux by design — the download + copy-link fallback is the path there.

Baseline: commit `1e9a9b7` (2026-08-25). `share.js#makeClip` re-simulates the
replay token to T‑20 s headless, then renders the tail through the Shell under a
MediaRecorder at 3 Mbps. Verified headless: 6033‑step token → 2.3 MB WebM, live
loop resumes, no cost during play.

Gaps, in the order they hurt sharing: the clip is **silent**, it may not be
**seekable** (WebM `duration = Infinity`), it always shows the **death** rather
than the best moment, and it is **landscape** while the story card is 9:16.

Every step is presentation‑only (`share.js`, `sfx.js`, `vfx.js`, Shell). None
touches `sim.js`, the RNG, `SIM_VERSION`, or the replay token format.

---

## Step 1 — Sound on the clip

**Goal:** the highlight carries the game's own SFX, mixed off‑screen (the
player should not hear the re‑render blasting from the speakers while the end
screen is up).

**Why it's not a one‑liner:** `Sfx.attach(game)` (sfx.js:76) also registers
global `pointerdown`/`keydown` unlock + `M` mute listeners, and `_ensureCtx`
builds its own `AudioContext` → compressor → `ctx.destination`. A second
`new Sfx().attach(g2)` would double the mute hotkey and play to speakers.

**Change (sfx.js):**
- `attach(game, opts)` — `opts.headless: true` skips the global listeners.
- `Sfx.forRecording(liveSfx, game)` — factory: shares `liveSfx.ctx` (already
  unlocked by the gesture that started the run), builds its own `master` +
  echo bus, and routes `master` → a `MediaStreamAudioDestinationNode`
  **instead of** `ctx.destination`. Exposes `.stream`. Refactor `_ensureCtx`
  so the graph build (`_buildGraph(ctx, sink)`) is separate from context
  creation so both paths share it.
- No `detach()` needed: the bus (sim.js:790) has `on`/`emit` only, but the
  replay `Game` (`g2`) is discarded after the clip, so its listeners die with
  it. Only the audio graph must be torn down: `master.disconnect()` in
  `resume()`.

**Change (share.js `makeClip`):**
- After step 2 (VFX swap): `const clipSfx = liveSfx && liveSfx.ctx && !liveSfx.muted ? Sfx.forRecording(liveSfx, g2) : null`.
- `for (t of clipSfx.stream.getAudioTracks()) stream.addTrack(t)`; pass
  `audioBitsPerSecond: AUDIO_BPS` to the recorder (mirrors `_startRec`).
- In `resume()` / `finally`: `clipSfx.master.disconnect()`; drop the reference.
- Note `mime` must be an audio‑capable profile — `pickMime()` already prefers
  `vp9,opus`; if the chosen mime has no audio codec (bare `video/webm`), still
  works: MediaRecorder picks a default.
- Update the header comment and the "silent" copy in the button `say(...)`.

**Verify:** real‑time headless run (`--headless=new --enable-logging=stderr`,
see memory `share-highlight-memory`): decode the blob with `ffprobe` — expect
an `opus` audio stream ≈ 20 s. Then `M`‑mute mid‑clip must *not* toggle
twice (the headless Sfx registered no key handler).

---

## Step 2 — Seekable, uploader‑safe container

**Goal:** a file that X/WhatsApp/Discord accept and whose scrub bar works.

**2a (one line):** move `'video/mp4'` variants to the *front* of `MIME_PREFS`
when supported: `'video/mp4;codecs=avc1.42E01E,mp4a.40.2'`, then `'video/mp4'`.
Chrome ≥ 130 records fragmented MP4 with a proper duration. Safari has always
been mp4‑only. Keep WebM as the fallback (Firefox).

**2b (fallback fix‑up, ~150 lines, no deps):** `share/webm-fix.js` — on
`rec.onstop`, if `ext === 'webm'`, patch the EBML `Segment → Info → Duration`
element and write it into the header: read the first chunk, find the `Info`
element (`0x1549A966`), replace/insert `Duration` (`0x4489`, float64,
milliseconds) with the measured wall duration, keep the rest of the blob
untouched. This is what ts‑ebml does; we don't need cues for a 20 s file,
only the duration. Wrap in try/catch — on failure return the original blob.

Apply the same to the full‑run recording (`_startRec` → `onstop`).

**Verify:** `ffprobe -show_format` reports a finite `duration`; open the blob
in a `<video>` in the headless page and log `video.duration` (finite, ≈ 20).

---

## Step 3 — Pick the best 20 s, not the last 20 s

**Goal:** the clip shows the peak of the run; the death is optional.

**Source of truth:** the live run's telemetry, already there at run end —
`run.samples` (10 Hz: `enemies`, `eapm`, `combo`, `intensity`, `hp`, `dash`)
and `run.events` (`bossSpawn`, `bossKilled`, `anchorDestroyed`, `chaos`).
No second headless pass needed; the sample `t` maps to a play step as
`t * 60`.

**Scoring (share.js, pure function `pickWindow(run, total, len)`):**
- Per‑sample score `s = combo·1 + eapm/60·1 + enemies/10·0.5 + intensity·2`.
- Event bonuses added at their step: `bossKilled` +12, `anchorDestroyed`
  (`tier` × 3), `bossSpawn` +4, `chaos` +2.
- Slide a window of `len·60` steps; pick the max sum. Tie‑break toward the
  later window (the run gets harder over time).
- Ending policy: if the best window ends within 5 s of the run end, extend to
  the end (keep the death/victory). Otherwise the clip ends on the peak.
- Fallback: no telemetry → tail, as today.

**makeClip changes:** `startStep = pickWindow(...)`; stop the render loop when
`ctrl.playStep >= startStep + len·60` *or* `ctrl.finished`. Add a 1 s "cold
open" before the window (seek to `startStep - 60`) so the viewer isn't dropped
into a mid‑explosion frame.

**UI:** button label `Highlight clip (20 s)` → after render show what it
chose: `Best 20 s @ 1:47`. Keep a `Last 20 s` alternative under a long‑press
/ second button? — no; one button, ship the scorer, tune from feedback.

**Verify:** unit test in `test/` for `pickWindow` on a synthetic run (peak in
the middle, peak at end, empty telemetry). Headless clip should now start at
the scorer's step (log it).

---

## Step 4 — 9:16 story clip

**Goal:** the clip matches `buildStoryCard` (1080×1920) so Reels/Shorts/
Status need no cropping.

**Approach:** don't touch the Shell's render size. Render `shell.render(g2)`
into the live canvas as now, then blit a centred crop onto an offscreen
1080×1920 canvas each frame, and capture *that* canvas' stream. Crop rule:
full canvas height, width = `h·9/16`, centred on the player (`g2.player.x`),
clamped to the arena; letterbox never needed because the arena is wider than
9:16. Draw the HUD strip (rank/mastery/seed) along the bottom 12 % from the
same helpers the story card uses.

**API:** `makeClip({ aspect: '9:16' | '16:9' })`; two buttons on the end
screen, or one button + a remembered toggle (`taoshooter.clipAspect`). Go with
the toggle — fewer buttons.

**Cost:** one extra `drawImage` per frame; well inside the 2.9 ms p95 budget
from the beautification Phase D measurement.

**Verify:** headless run produces 1080×1920 (ffprobe `width/height`); player
stays inside the crop across the whole clip (assert in the render loop under a
`?debugclip` flag).

---

## Step 5 — Real‑browser pass

Everything above is verified with Swiftshader at ~1 fps encode. Before calling
it done, one pass in the Chrome extension on the live page:
- Encode keeps up at 60 fps on a real GPU (clip wall time ≈ 20 s, not 2 min).
- Audio is in sync (Opus track vs. video: check a `kill` sound lands on the
  flash).
- Download + Web Share API (`navigator.canShare({files})`) hands the file to
  the OS share sheet on Android/iOS.
- Memory: `run.heap.peakMB` doesn't jump during the clip (expect a few MB for
  the offscreen canvas + chunks).

---

## Loose ends

- ~~`og:url` / `og:image` in `index.html` are hard‑coded to
  `https://snymrova.github.io/tao-shooter/`~~ — Pages is up as of 2026-08-27 and
  the hard‑coded origin is now the real one. `assets/og.png` had to be
  force‑added; `*.png` is gitignored and only `assets/atlas/*.png` was excepted,
  so the card the head has pointed at all along would have 404'd on launch.
- The full‑run recorder stays opt‑in; Steps 1–2 make the highlight good enough
  that it could become the *only* video path later. Don't remove yet.

## Order & sizing

| Step | Files | Size | Ships alone? |
|------|-------|------|--------------|
| 1 Sound | sfx.js, share.js | ~80 lines | yes |
| 2 Container | share.js, share/webm-fix.js | ~170 lines | yes |
| 3 Best window | share.js, test/ | ~90 lines | yes |
| 4 9:16 | share.js | ~120 lines | yes |
| 5 Browser pass | share.js | 2 fixes (see status) | done |

Each step is its own commit; `SIM_VERSION` unchanged throughout.
