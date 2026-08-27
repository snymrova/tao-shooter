/* ==========================================================================
 *  studio/page.js — the in-page half of the studio renderer.
 *
 *  Evaluated inside a live `index.html`, which is the point: the studio draws
 *  through the SAME Shell.render the player watches, the same VFX, the same
 *  Sfx graph. A separate "render path" would drift from the game within a
 *  week, and then published video would be of a game nobody plays.
 *
 *  Three passes over one token, each a fresh deterministic replay:
 *
 *    1. analyse — replay the whole run with Telemetry attached, so the best
 *                 window (share.js `pickWindow`) is chosen from the run's own
 *                 shape, and the HUD strip knows its Mastery and rank.
 *    2. video   — seek to the window, then step ONE fixed dt per frame and
 *                 encode that frame with an exact timestamp. Nothing here is
 *                 real time: a slow machine makes a slow render, never a
 *                 stuttering video. (This is the difference from share.js
 *                 `makeClip`, which is right for a player pressing a button
 *                 and wrong for a pipeline.)
 *    3. audio   — the same window again into an OfflineAudioContext, with the
 *                 mixer scheduled on the SIM clock (`Sfx.forOffline`), then
 *                 rendered in one go and handed over as WAV.
 *
 *  `seedFx` is called at the top of every pass. Shake, sparks, casings and the
 *  noise voices all draw from the fx stream; unseeded they are `Math.random`
 *  and two renders of one token would differ. Seeded, the gate — byte-stable
 *  across two runs — is reachable at all.
 *
 *  Node drives this over CDP: prep() → video() / audio() → pull() until dry.
 * ========================================================================== */
(function () {
  'use strict';

  const DT = 1 / 60;
  const STORY_W = 1080, STORY_H = 1920, HUD_FRAC = 0.12;  // must match share.js
  const VID_H = Math.round(STORY_H * (1 - HUD_FRAC));      // 1690
  const SEEK_CHUNK = 600;                                  // steps between yields while seeking

  const S = {};
  let plan = null;
  let queue = [];        // encoded byte runs waiting for node
  let queued = 0;
  let encErr = null;
  let prog = { phase: 'idle', done: 0, total: 0 };

  const yield_ = () => new Promise((r) => setTimeout(r, 0));

  /** FNV-1a over every 97th byte of the frame: cheap, and plenty to localise a
   *  divergence to a single frame. Prime stride so it never lines up with a row. */
  function hashCanvas(c) {
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
    let h = 0x811c9dc5;
    for (let i = 0; i < d.length; i += 97) { h ^= d[i]; h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }

  function b64(u8) {
    let s = ''; const C = 0x8000;
    for (let i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + C, u8.length)));
    return btoa(s);
  }

  /** Take the page away from the live game: the studio owns the canvas now. */
  function quiet() {
    const sh = window.shell;
    if (!sh) throw new Error('studio: no shell on the page');
    sh._run = false;
    if (sh._raf) cancelAnimationFrame(sh._raf);
    sh._raf = null; sh._looping = false;
    sh.resize = function () {};        // a stray resize event must not re-size a render
    return sh;
  }

  /**
   * A 1080x1690 backing store — exactly the video area of the story frame, so
   * `_blitPortrait` blits it 1:1 and no published pixel is ever resampled.
   *
   * `zoom` is spent as DEVICE PIXEL RATIO, not as an upscale: the viewport
   * becomes 1080/zoom world pixels wide and every one of them is still drawn
   * into 1080 real pixels. This is the same path a retina phone takes, which
   * is the point — at zoom 1 a vertical video shows 1080x1690 of world and the
   * player is a 20-pixel speck on a phone screen. The framing has to be
   * tighter than a desktop window, and tighter must not mean blurrier.
   */
  function sizeCanvas(sh, zoom) {
    const z = zoom > 0 ? zoom : 1;
    sh.dpr = z;
    sh.viewW = Math.round(STORY_W / z);
    sh.viewH = Math.round(VID_H / z);
    sh.canvas.width = STORY_W; sh.canvas.height = VID_H;
    sh.canvas.style.width = sh.viewW + 'px';
    sh.canvas.style.height = sh.viewH + 'px';
    if (sh._labelCache) sh._labelCache.clear();     // labels are baked at DPR
  }

  /**
   * The atlases decode off-thread and `draw()` returns false until they land,
   * so the renderer silently falls back to shapes for the first seconds of a
   * page's life. Two renders that started on either side of that moment are
   * two different-looking videos of one run — this was the first thing to break
   * the byte-stability gate, and it broke it at frame 0 rather than gradually,
   * which is why it read as an encoder problem at first.
   */
  function spritesReady(timeoutMs) {
    const sp = window.shell && window.shell.sprites;
    if (!sp) return Promise.resolve(false);          // ?sprites=0 — shapes on purpose
    const t0 = Date.now();
    return new Promise((res) => {
      (function poll() {
        if (sp.ready) return res(true);
        if (Date.now() - t0 > timeoutMs) return res(false);
        setTimeout(poll, 50);
      })();
    });
  }

  function freshGame(eng, token) {
    const g = new eng.Game({ headless: true });
    g.controller = new eng.ReplayController(token);
    g.state = 'title';
    return g;
  }

  async function seek(g, toStep) {
    const ctrl = g.controller;
    const cap = (plan ? plan.total : 1e6) * 2 + 512;
    let i = 0;
    while (i < cap && !ctrl.finished && ctrl.playStep < toStep) {
      for (let k = 0; k < SEEK_CHUNK && i < cap && !ctrl.finished && ctrl.playStep < toStep; k++, i++) g.step(DT);
      prog.done = ctrl.playStep; prog.total = toStep;
      await yield_();
    }
  }

  /* ---- 1. analyse ------------------------------------------------------- */

  /**
   * opts: { token: base64url, sv, seconds, from ('best'|'start'|number) }
   * Returns the plan node needs to size its work, and keeps the rest here.
   */
  S.prep = async function (opts) {
    quiet();
    prog = { phase: 'prep', done: 0, total: 1 };
    await spritesReady(opts.spriteTimeout || 20000);
    encErr = null; queue = []; queued = 0;

    const sv = opts.sv | 0;
    const eng = await window.Engines.load(sv);
    // The loader's namespace is flat — every sim module exports by assigning
    // onto it — but the live build also carries the grouped `Replay` api, so
    // resolve either shape rather than assuming which engine we were handed.
    const rp = (typeof eng.unpackFromString === 'function') ? eng : eng.Replay;
    if (!rp || typeof rp.unpackFromString !== 'function') throw new Error('studio: engine v' + sv + ' has no token codec');
    const token = await rp.unpackFromString(opts.token);
    if ((token.sv | 0) !== sv) throw new Error(`studio: token sv ${token.sv} != engine ${sv}`);

    const total = token.steps | 0;
    const seconds = Math.max(1, opts.seconds || 20);

    // Telemetry over a full replay: the run's own shape, re-derived. Samples
    // are 235 KB and are never stored anywhere — this is why they can be had
    // for free from an 11 KB token whenever they are wanted.
    const T = window.Telemetry;
    T.configure({ recordSamples: true, recordEvents: true });
    const ga = freshGame(eng, token);
    T.attach(ga);
    const cap = total * 2 + 512;
    let i = 0;
    while (i < cap && !ga.controller.finished) {
      for (let k = 0; k < SEEK_CHUNK && i < cap && !ga.controller.finished; k++, i++) { ga.step(DT); T.frame(ga, DT); }
      prog.done = ga.controller.playStep; prog.total = total;
      await yield_();
    }
    const run = T.runs[T.runs.length - 1] || null;

    let win;
    if (opts.from === 'start') win = { start: 0, end: Math.min(total, Math.round(seconds * 60)), fallback: true };
    else if (typeof opts.from === 'number') {
      const st = Math.max(0, Math.min(Math.round(opts.from * 60), total - 1));
      win = { start: st, end: Math.min(total, st + Math.round(seconds * 60)), fallback: true };
    } else win = window.Share.pickWindow(run, total, seconds);

    const startStep = Math.max(0, win.start - 60);   // one second of cold open
    const frames = Math.max(1, win.end - startStep);

    plan = {
      eng, token, sv, total, run, startStep, frames,
      seed: (token.seed >>> 0) || 0,
      hud: run ? { mastery: run.mastery || 0, rank: run.rank || '' } : { mastery: 0, rank: '' },
    };
    prog = { phase: 'ready', done: 0, total: frames };
    return {
      sv, seed: plan.seed, total, startStep, frames,
      seconds: +(frames / 60).toFixed(3),
      windowFallback: !!win.fallback,
      outcome: run ? run.outcome : null,
      durationS: run ? +(run.durationSec || 0).toFixed(2) : null,
      mastery: plan.hud.mastery, rank: plan.hud.rank,
      width: STORY_W, height: STORY_H,
    };
  };

  /* ---- 2. video --------------------------------------------------------- */

  S.video = async function (opts) {
    if (!plan) throw new Error('studio: video() before prep()');
    const sh = quiet(); sizeCanvas(sh, opts.zoom || 1.5);
    if (opts.url) window.PUBLISH_URL = opts.url;
    prog = { phase: 'seek', done: 0, total: plan.startStep };

    window.seedFx(plan.seed);
    const g = freshGame(plan.eng, plan.token);
    await seek(g, plan.startStep);

    sh.vfx = window.VFX ? window.VFX.create().attach(g) : null;
    const off = document.createElement('canvas');
    off.width = STORY_W; off.height = STORY_H;

    // _blitPortrait is a Share method and uses only `this.clipStats` and
    // `this._clipHud` — borrow the live Share rather than copy the framing.
    const share = (window.shell && window.shell.share) || window.Share.create();
    const statsWas = share.clipStats;
    share.clipStats = { frames: 0, outside: 0 };

    // Container framing, decided by codec family:
    //   VP9/AV1 → IVF. Node writes the 32-byte file header; each chunk is
    //             prefixed here with its 12-byte frame header, because this is
    //             the only place that knows where one frame's bytes end.
    //   H.264   → Annex-B, which ffmpeg reads as a raw elementary stream.
    const codec = opts.codec || 'vp09.00.10.08';
    const ivf = /^(vp0?9|av01)/.test(codec);
    let frameIdx = 0;
    const enc = new VideoEncoder({
      output: (chunk) => {
        const b = new Uint8Array(chunk.byteLength);
        chunk.copyTo(b);
        if (ivf) {
          const head = new Uint8Array(12);
          const dv = new DataView(head.buffer);
          dv.setUint32(0, b.length, true);
          dv.setUint32(4, frameIdx++, true);   // pts, in the 1/60 s timebase
          dv.setUint32(8, 0, true);
          queue.push(head); queued += 12;
        }
        queue.push(b); queued += b.length;
      },
      error: (e) => { encErr = e; },
    });
    const cfg = {
      codec, width: STORY_W, height: STORY_H,
      framerate: 60,
      latencyMode: 'quality',
    };
    // Constant quantizer, not a bitrate target. A rate controller adapts to how
    // fast frames arrive, which makes the encoder's output a function of the
    // machine's mood — measured: OpenH264 produces a different byte count on
    // every run of the SAME frames, in both VBR and CBR. Fixing the quantizer
    // removes the feedback loop, and VP9/AV1 then encode identical frames to
    // identical bytes. That is what makes the Phase 3 gate reachable at all.
    const q = opts.quantizer != null ? opts.quantizer : 24;
    let perFrame = null;
    if (/^vp0?9/.test(codec)) { cfg.bitrateMode = 'quantizer'; perFrame = { vp9: { quantizer: q } }; }
    else if (/^av01/.test(codec)) { cfg.bitrateMode = 'quantizer'; perFrame = { av1: { quantizer: q } }; }
    else { cfg.bitrate = opts.bitrate || 8e6; cfg.avc = { format: 'annexb' }; }
    enc.configure(cfg);

    // The last frame is held for `tail` seconds so the victory gong / the death
    // is allowed to ring instead of being cut off mid-decay. Static frames cost
    // almost nothing to encode, and holding them here (rather than trimming the
    // audio in ffmpeg) means video and audio come out the SAME length — which
    // is what lets the mux drop `-shortest`, and `-shortest` silently drops the
    // audio track when the video is a raw stream with no timestamps.
    const tailFrames = Math.round((opts.tail != null ? opts.tail : 1) * 60);
    const totalFrames = plan.frames + tailFrames;
    prog = { phase: 'video', done: 0, total: totalFrames };
    const gop = Math.max(1, opts.gop || 120);
    // --digest: a per-frame checksum of the pixels handed to the encoder. When
    // two renders of one token disagree this says WHICH FRAME first differed,
    // which is the difference between fixing a bug and arguing about encoders.
    const digest = opts.digest ? [] : null;
    // A still of one composed story frame — the clip's poster, and the only
    // honest way to look at what the encoder was actually handed.
    const posterAt = opts.poster != null ? (opts.poster | 0) : -1;
    let poster = null;
    for (let f = 0; f < plan.frames; f++) {
      g.step(DT);
      if (sh.vfx) sh.vfx.tick(DT);
      sh.render(g);
      share._blitPortrait(off, sh, g, plan.run);
      if (digest) digest.push(hashCanvas(off));
      if (f === posterAt) poster = off.toDataURL('image/png');
      const vf = new VideoFrame(off, {
        timestamp: Math.round(f * 1e6 / 60),
        duration: Math.round(1e6 / 60),
      });
      enc.encode(vf, Object.assign({ keyFrame: f % gop === 0 }, perFrame));
      vf.close();
      prog.done = f + 1;
      // Backpressure, and the only place this loop yields: the encoder runs on
      // its own thread and the queue is where a 1200-frame render would
      // otherwise buy its memory back at the end, all at once.
      if (enc.encodeQueueSize > 6 || (f & 15) === 0) await yield_();
      if (encErr) break;
    }
    for (let f = plan.frames; f < totalFrames && !encErr; f++) {
      const vf = new VideoFrame(off, {
        timestamp: Math.round(f * 1e6 / 60),
        duration: Math.round(1e6 / 60),
      });
      enc.encode(vf, Object.assign({ keyFrame: false }, perFrame));
      vf.close();
      prog.done = f + 1;
      if (enc.encodeQueueSize > 6 || (f & 15) === 0) await yield_();
    }
    await enc.flush();
    enc.close();
    share.clipStats = statsWas;
    if (encErr) throw new Error('studio: encoder: ' + (encErr.message || encErr));
    prog.phase = 'video-done';
    return { frames: totalFrames, window: plan.frames, tail: tailFrames,
             seconds: +(totalFrames / 60).toFixed(3), bytes: queued,
             codec: cfg.codec, container: ivf ? 'ivf' : 'annexb', quantizer: perFrame ? q : null,
             crop: share.clipStats, digest, poster };
  };

  /* ---- 3. audio --------------------------------------------------------- */

  function wav(buffer) {
    const ch = Math.min(2, buffer.numberOfChannels), n = buffer.length, rate = buffer.sampleRate;
    const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true);
    data.setUint16(22, ch, true); data.setUint32(24, rate, true);
    data.setUint32(28, rate * ch * 2, true); data.setUint16(32, ch * 2, true);
    data.setUint16(34, 16, true); str(36, 'data'); data.setUint32(40, n * ch * 2, true);
    const src = [];
    for (let c = 0; c < ch; c++) src.push(buffer.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < ch; c++) {
        let v = src[c][i];
        v = v < -1 ? -1 : v > 1 ? 1 : v;
        data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
        o += 2;
      }
    }
    return new Uint8Array(data.buffer);
  }

  S.audio = async function (opts) {
    if (!plan) throw new Error('studio: audio() before prep()');
    const rate = opts.rate || 48000;
    // Exactly the video's held tail, so the two tracks are the same length.
    const tailFrames = Math.round((opts.tail != null ? opts.tail : 1) * 60);
    const secs = (plan.frames + tailFrames) / 60;

    window.seedFx(plan.seed);
    const g = freshGame(plan.eng, plan.token);
    prog = { phase: 'audio-seek', done: 0, total: plan.startStep };
    await seek(g, plan.startStep);

    const ctx = new OfflineAudioContext(2, Math.ceil(rate * secs), rate);
    const sfx = window.SFX.Sfx.forOffline(ctx, g);
    let bgm = null;
    if (opts.music !== false && window.BGM) {
      bgm = window.BGM.create().attach(g, sfx, { headless: true });
      const live = window.shell && window.shell.bgm;
      if (live && live._anchorsTotal) bgm._anchorsTotal = live._anchorsTotal;
    }

    prog = { phase: 'audio', done: 0, total: plan.frames };
    // The cue trace: how many voices were live at each step. Chrome's offline
    // renderer sums a graph across threads, so two renders of one schedule
    // differ in the last bits of a float — measured at 3e-8, about -150 dBFS,
    // and the WAV is therefore not byte-identical however deterministic the
    // scheduling was. This hash is the part that CAN be asserted: same run,
    // same cues, at the same instants. It is cheap and it fails loudly if the
    // mixer ever starts listening to the wall clock again.
    let cue = 0x811c9dc5;
    for (let f = 0; f < plan.frames; f++) {
      sfx._simT = f * DT;              // every voice this step schedules lands here
      g.step(DT);
      if (bgm) bgm.tick(DT);
      cue ^= (sfx.voices & 255); cue = Math.imul(cue, 0x01000193);
      prog.done = f + 1;
      if ((f & 63) === 0) await yield_();
    }
    const buf = await ctx.startRendering();
    const bytes = wav(buf);
    queue.push(bytes); queued += bytes.length;
    prog.phase = 'audio-done';
    return { bytes: bytes.length, seconds: +secs.toFixed(3), rate, music: !!bgm,
             cue: (cue >>> 0).toString(16) };
  };

  /* ---- transport -------------------------------------------------------- */

  /** Hand node up to `max` bytes, base64'd. Returns null when the queue is dry. */
  S.pull = function (max) {
    if (!queue.length) return null;
    const lim = max || 4 << 20;
    const take = [];
    let n = 0;
    while (queue.length && n + queue[0].length <= lim) { const b = queue.shift(); take.push(b); n += b.length; }
    if (!take.length) {                       // one chunk bigger than the limit
      const b = queue.shift(); take.push(b); n = b.length;
    }
    queued -= n;
    const all = take.length === 1 ? take[0] : (() => {
      const u = new Uint8Array(n); let o = 0;
      for (const b of take) { u.set(b, o); o += b.length; }
      return u;
    })();
    return { b64: b64(all), bytes: n, left: queued };
  };

  S.progress = function () { return { phase: prog.phase, done: prog.done, total: prog.total, queued }; };

  window.Studio = S;
  return 'studio ready';
})();
