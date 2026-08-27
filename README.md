# Tao Shooter

**[Play it →](https://snymrova.github.io/tao-shooter/)**

A top-down terraforming arena shooter. You do not clear a level; you *tend* one.
Purify the corruption anchors, paint water and lava into the ground to turn the
fight in your favour, survive the Keeper — and get **70% of the land clean** to
prevail. Anchors keep re-seeding the blight while they stand, so shooting alone
will never be enough.

No build step, no framework, no dependencies. Seventeen plain `.js` files and one
`index.html`, served over HTTP.

```
W A S D  move   ·   Mouse  aim   ·   Click / hold  fire   ·   Space  dash
1-6  tools   ·   0  weapon   ·   T  skill tree   ·   M  sound   ·   B  music
```

## The one idea everything else hangs from

**The simulation is deterministic.** Same seed plus the same inputs gives the
same world, tick for tick, to the byte. That single property is what buys
everything downstream:

- **A run is 11 KB.** Not a video — the seed and the inputs. Replaying it *is*
  re-playing it, so a "recording" is exact rather than approximate, and it can be
  scrubbed, slowed and watched from anywhere in the run.
- **A challenge link is a world.** `?seed=N` hands someone the exact arena you
  fought in, not one like it.
- **A score can be checked.** Every archived run stores the state hash it ended
  on. Re-simulate the token and the two agree, or the record is not of the run
  that was played — and the gallery says so, in words, rather than replaying a
  lie confidently.
- **Today's World.** One seed a day, the same one for everybody.

Determinism is not free and it is not an aspiration; it is a test. `npm test`
replays golden tokens and fails on a single divergent tick.

## Old runs still play

Because determinism is only as good as the build that produced it, every
simulation change bumps `SIM_VERSION` and the sim is **frozen** into
`engine/v<N>/` with a sha256 per module. `engine-loader.js` loads any frozen
bundle into its own namespace at runtime — checked against those digests before a
byte of it is evaluated — so a run recorded months ago replays on *its* engine
while drawing through today's shell. A patch can change the game without silently
re-basing the leaderboard.

## Run it locally

```sh
npm run serve          # http://localhost:8000  — file:// will not work
npm test               # 74 tests, 8 suites, plus the frozen-engine check
npm run freeze         # snapshot the current sim into engine/v<SIM_VERSION>/
```

`npm test` needs nothing but node. There are no runtime dependencies at all.

## The studio

An 11 KB token renders to a 1080×1920 @60 video, sound and all:

```sh
npm run studio -- --seed 7 --out out/seed7.mp4    # generate a bot run and render it
npm run studio -- --token out/run.tok --from best # render the best 20 s of a saved run
npm run studio:gate                               # render the same token twice and compare
```

Node serves the game and drives a headless Chrome; the frames are drawn by the
game's own renderer inside a live `index.html`, encoded through WebCodecs with
computed timestamps, and muxed by ffmpeg against a soundtrack rendered in an
`OfflineAudioContext`. Nothing is captured in real time, so a slow machine makes
a slow render rather than a stuttering video.

Requires Chrome and ffmpeg. Still no npm dependencies — the DevTools client,
the WebSocket, the static server and the IVF container are all in `studio/`.

## Headless play

The game plays itself, which is how it is balanced. `test/balance-batch.js` runs
the bot across seeds with a skill knob (seeded aim jitter and reaction latency,
not weight scaling) and reports win rate and median arc. Every balance claim in
`balance-log.md` is a paired batch, not an opinion.

## Layout

| | |
|---|---|
| `sim.js`, `world.js`, `director.js` | the simulation: entities, terrain, pacing |
| `bot.js`, `harness.js` | headless play — A* goal routing, batch runner |
| `replay.js` | the binary token codec, and the watcher that replays it |
| `engine-loader.js` | loads a frozen `engine/v<N>/` build into its own namespace |
| `runstore.js`, `gallery.js` | IndexedDB archive; browse and watch your own runs |
| `share.js`, `telemetry.js`, `amp.js` | share cards, best-window scoring, Mastery |
| `studio/` | headless video rendering: Chrome + WebCodecs + ffmpeg, no deps |
| `vfx.js`, `sfx.js`, `bgm.js`, `sprites.js` | the presentation layer |

## Documents

The plans are kept in the repo because the reasoning is the interesting part.

- [`docs/platform-plan.md`](docs/platform-plan.md) — gallery, backend, video studio, publishing
- [`docs/experience-plan.md`](docs/experience-plan.md) — what the game says to the player
- [`docs/beautification-plan.md`](docs/beautification-plan.md) — the look and the sound
- [`docs/highlight-plan.md`](docs/highlight-plan.md) — turning a run into something watchable
- [`balance-log.md`](balance-log.md) — every tuning batch, including the ones that were rejected
- [`TODOS.md`](TODOS.md) — open items, and the post-mortems of the bugs that are closed
