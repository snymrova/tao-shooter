/* ============================================================================
 * share.js — the virality layer: share card, challenge link, run recording.
 * ----------------------------------------------------------------------------
 * STRICTLY presentation. Reads the event bus + public run stats, writes only to
 * the DOM / clipboard / a MediaRecorder. Never touches sim state or RNG.
 *
 *   Share card     — 1200x630 PNG: the frozen last frame of the run behind
 *                    rank / mastery / stats and a challenge URL. Web Share API
 *                    (files) where available, otherwise download + copy link.
 *   Challenge link — ?seed=N&m=MM. The sim is deterministic per seed, so a
 *                    friend gets the SAME world and the same anchor layout —
 *                    "beat my Mastery" is an honest comparison.
 *   Run recording  — opt-in (remembered): canvas.captureStream + the SFX master
 *                    bus → WebM/MP4 via MediaRecorder; download at run end.
 *                    Captures the canvas only (the skill-tree overlay is DOM).
 *   Highlight clip — the last 20 s of the run, rendered AFTER the fact from the
 *                    replay token (replay.js Recorder → ReplayController): the
 *                    sim is deterministic, so we re-simulate to T-20s headless,
 *                    then draw the tail through the live Shell at real time
 *                    while a MediaRecorder captures it. Costs nothing during
 *                    play — no chunks in RAM, no opt-in — and works for every
 *                    run. Audio comes from a second Sfx mixed off-screen into
 *                    the recorder (SFX.Sfx.forRecording) — the speakers stay
 *                    quiet while the end screen is up. Muted live ⇒ silent clip.
 *                    Default 9:16 (1080x1920, player-centred crop + HUD strip,
 *                    matches the story card); a remembered toggle gives 16:9.
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window : globalThis;
  const REC_KEY = 'taoshooter.record';
  const ASPECT_KEY = 'taoshooter.clipAspect';   // '9:16' (default) | '16:9'
  const HUD_FRAC = 0.12;                       // portrait clip: bottom strip for rank/mastery/seed
  const MAX_REC_MS = 12 * 60 * 1000;      // hard stop: a 12-min run is ~270 MB at 3 Mbps
  // Full-run recorder chunks stream to a file in the Origin Private File
  // System (Chrome/Firefox: FileSystemFileHandle.createWritable) so a long run
  // costs disk, not RAM — the final File is disk-backed and so is the object
  // URL made from it. Browsers without OPFS writables keep the in-RAM chunk
  // array. Never user-visible: OPFS is per-origin, sandboxed storage.
  const OPFS_NAME = 'taoshooter-run-recording';

  // Resolve {dir, handle, writer} or null. Any failure → RAM fallback.
  async function openOpfsWriter(ext) {
    try {
      if (!navigator.storage || !navigator.storage.getDirectory) return null;
      const dir = await navigator.storage.getDirectory();
      const handle = await dir.getFileHandle(OPFS_NAME + '.' + ext, { create: true });
      if (!handle.createWritable) return null;
      const writer = await handle.createWritable({ keepExistingData: false });
      return { dir, handle, writer, name: OPFS_NAME + '.' + ext };
    } catch (e) { return null; }
  }
  async function removeOpfsFile(name) {
    try {
      if (!navigator.storage || !navigator.storage.getDirectory) return;
      const dir = await navigator.storage.getDirectory();
      await dir.removeEntry(name);
    } catch (e) {}
  }
  // 3 Mbps is plenty for a flat-shaded 1080p canvas (VP9) and halves the
  // in-RAM chunk buffer: ~23 MB/min instead of ~46.
  const VIDEO_BPS = 3e6, AUDIO_BPS = 128e3;
  const HL_SECONDS = 20;                  // highlight clip length (best window of the run)
  const HL_COLD_OPEN = 1;                 // seconds of lead-in before the window
  const HL_KEEP_END_S = 5;                // window ending this close to the end keeps the end
  const CARD_W = 1200, CARD_H = 630;      // landscape: OG / X / Discord
  const STORY_W = 1080, STORY_H = 1920;   // portrait 9:16: Stories / Reels / TikTok / Status

  // H.264 MP4 first (Safari; Chrome ≥130 where an H.264 encoder exists): a
  // fragmented MP4 with a real duration that X / WhatsApp / Discord accept
  // as-is. Then WebM (Firefox, most Chrome builds) — its missing Duration is
  // patched in by share/webm-fix.js so the scrub bar works. Bare 'video/mp4'
  // is last: Chrome satisfies it with VP9-in-MP4, which uploaders reject.
  const MIME_PREFS = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.42E01E',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];

  function pickMime() {
    if (!root.MediaRecorder) return null;
    for (const m of MIME_PREFS) if (MediaRecorder.isTypeSupported(m)) return m;
    return null;
  }

  // Seekable WebM: write the measured duration into the EBML header (no-op for mp4).
  async function finishBlob(chunks, mime, ext, ms) {
    // chunks may be Blobs from the recorder or one disk-backed File (OPFS);
    // a Blob built from a File slice stays disk-backed — nothing is copied.
    const blob = new Blob(chunks, { type: mime.split(';')[0] });
    if (ext !== 'webm' || !root.WebmFix) return blob;
    return root.WebmFix.fixDuration(blob, ms);
  }

  // Pick the best `len` seconds of the run from its telemetry (10 Hz samples +
  // events) — pure, no sim access. Returns {start, end} in play steps, or the
  // tail of the run when there is no telemetry. Sample `t` is playing time,
  // so step ≈ t·60. Tie-break toward the later window: runs get harder.
  function pickWindow(run, total, len) {
    const L = Math.max(1, Math.round(len * 60));
    const tail = { start: Math.max(0, total - L), end: total, fallback: true };
    const samples = run && run.samples;
    if (!samples || samples.length < 2 || !(total > L)) return tail;
    const n = samples.length;
    const score = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const c = samples[i];
      score[i] = (c.combo || 0) + (c.eapm || 0) / 60 + (c.enemies || 0) / 10 * 0.5 + (c.intensity || 0) * 2;
    }
    // Event bonuses are "seconds of peak play" — samples are 10 Hz, so ×10.
    const RATE = 10, BONUS = { bossKilled: 12 * RATE, bossSpawn: 4 * RATE, chaos: 2 * RATE };
    const idxAt = (t) => {      // nearest sample index for a run time (samples are monotonic in t)
      let lo = 0, hi = n - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (samples[m].t < t) lo = m + 1; else hi = m; }
      return lo;
    };
    for (const e of (run.events || [])) {
      const b = e.type === 'anchorDestroyed' ? (e.tier || 1) * 3 * RATE : BONUS[e.type];
      if (b) score[idxAt(e.t)] += b;
    }
    // window = samples whose t lies in [t0, t0 + len)
    const secs = len;
    let best = -1, bestI = 0, sum = 0, j = 0;
    for (let i = 0; i < n; i++) {
      while (j < n && samples[j].t < samples[i].t + secs) { sum += score[j]; j++; }
      if (sum >= best) { best = sum; bestI = i; }
      sum -= score[i];
    }
    let start = Math.round(samples[bestI].t * 60);
    start = Math.max(0, Math.min(start, total - L));
    if (total - (start + L) <= HL_KEEP_END_S * 60) start = total - L;   // keep the death / victory
    return { start, end: Math.min(total, start + L), fallback: false };
  }

  function fmtClock(sec) {
    const m = Math.floor(sec / 60), s2 = Math.floor(sec % 60);
    return m + ':' + (s2 < 10 ? '0' : '') + s2;
  }

  function baseUrl() {
    // Normally the page's own origin, which is the right answer for a player
    // sharing from the deployed game. The studio (studio/render.js) renders on
    // http://127.0.0.1:<random port>, and a clip whose call to action is a
    // loopback address is a clip with no call to action — so it sets
    // PUBLISH_URL to where the game actually lives. The published origin is a
    // property of the deployment, never of the machine that drew the frames.
    if (root.PUBLISH_URL) return String(root.PUBLISH_URL);
    return location.origin + location.pathname;
  }

  class Share {
    constructor() {
      this.game = null; this.shell = null;
      this.snapshot = null;        // canvas copy of the last live frame
      this.endKind = null;         // 'victory' | 'fallen' | 'consumed'
      this.videoBlob = null; this.videoUrl = null; this.videoExt = 'webm';
      this.rec = null; this._chunks = []; this._recTimer = null; this._audioDest = null;
      this.recording = false;
      this.recorder = null; this.token = null;     // replay token of the last run (highlight source)
      this.clipAspect = '9:16';
      try { if (localStorage.getItem(ASPECT_KEY) === '16:9') this.clipAspect = '16:9'; } catch (e) {}
      this.clipStats = null;                       // {frames, outside}: portrait crop coverage of the player
      this.clipBlob = null; this.clipUrl = null; this.clipBusy = false;
      this.wantRecord = false;
      try { this.wantRecord = localStorage.getItem(REC_KEY) === '1'; } catch (e) {}
      this.canRecord = !!(root.MediaRecorder && HTMLCanvasElement.prototype.captureStream && pickMime());
      // A tab closed mid-run leaves its streamed recording behind in OPFS;
      // nothing references it once the page is gone, so clear both variants.
      this._videoFile = null;
      removeOpfsFile(OPFS_NAME + '.webm'); removeOpfsFile(OPFS_NAME + '.mp4');
      this.challengeSeed = null; this.challengeMastery = null;
      const qs = new URLSearchParams(location.search);
      if (qs.get('seed') != null && qs.get('bot') !== '1') {
        const s = parseInt(qs.get('seed'), 10);
        if (s >= 0) this.challengeSeed = s >>> 0;
        const m = parseInt(qs.get('m'), 10);
        if (m >= 0) this.challengeMastery = m;
      }
    }

    attach(game, shell) {
      this.game = game; this.shell = shell;
      game.on('gameStart', () => {
        this.snapshot = null; this.endKind = null; this._dropVideo(); this._dropClip();
        // Always record the input token: it is tens of KB and is what the
        // highlight clip (and, later, ?replay= links) are rendered from.
        // gameStart fires inside startRun() before the first update, so the
        // recorder sees every playing step.
        this.token = null;
        if (this.recorder) this.recorder.stop();
        this.recorder = root.Recorder ? new root.Recorder(game).start() : null;
        if (this.wantRecord) this._startRec();
      });
      game.on('victory',  () => this._end('victory'));
      game.on('gameOver', (d) => this._end(d && d.reason === 'consumed' ? 'consumed' : 'fallen'));
      return this;
    }

    setRecord(on) {
      this.wantRecord = !!on;
      try { localStorage.setItem(REC_KEY, on ? '1' : '0'); } catch (e) {}
    }

    // ---- run end: freeze the frame, stop the recorder --------------------------
    _end(kind) {
      this.endKind = kind;
      const src = this.shell && this.shell.canvas;
      if (src && src.width > 0) {
        const c = document.createElement('canvas');
        c.width = src.width; c.height = src.height;
        c.getContext('2d').drawImage(src, 0, 0);
        this.snapshot = c;
      }
      this._stopRec();
      if (this.recorder) { this.recorder.stop(); this.token = this.recorder.token({ kind }); }
    }

    // ---- highlight clip (replay-rendered tail) ----------------------------------------
    get canClip() {
      return !!(this.canRecord && this.token && this.token.steps > 0 && root.Game && root.ReplayController);
    }

    setClipAspect(a) {
      this.clipAspect = a === '16:9' ? '16:9' : '9:16';
      try { localStorage.setItem(ASPECT_KEY, this.clipAspect); } catch (e) {}
      this._dropClip();                           // a rendered clip is aspect-specific
    }

    // Portrait blit: full canvas height, width = h·9/16, centred on the player
    // and clamped to the frame (or full width + cropped height in a portrait
    // window). Drawn onto the 1080x1920 canvas the recorder captures, with the
    // HUD strip along the bottom. One drawImage per frame.
    _blitPortrait(off, shell, game, run) {
      const src = shell.canvas, sw = src.width, sh = src.height, dpr = shell.dpr || 1;
      const ctx = off.getContext('2d');
      const W = off.width, H = off.height, vidH = Math.round(H * (1 - HUD_FRAC));
      let cw, cx, cy, ch;
      const px = (game.player.x - shell.camX) * dpr, py = (game.player.y - shell.camY) * dpr;
      if (sh * W / vidH <= sw) {           // landscape frame: crop width
        ch = sh; cw = Math.round(sh * W / vidH); cy = 0;
        cx = Math.round(Math.max(0, Math.min(px - cw / 2, sw - cw)));
      } else {                             // portrait-ish frame: crop height
        cw = sw; ch = Math.round(sw * vidH / W); cx = 0;
        cy = Math.round(Math.max(0, Math.min(py - ch / 2, sh - ch)));
      }
      const st = this.clipStats;
      if (st) { st.frames++; if (px < cx || px > cx + cw || py < cy || py > cy + ch) st.outside++; }
      ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(src, cx, cy, cw, ch, 0, 0, W, vidH);
      this._clipHud(ctx, game, run, W, H, vidH);
    }

    _clipHud(ctx, game, run, W, H, top) {
      const ink = '#e0d5c1', dim = '#8a8273', yang = '#ffb454', yin = '#4fd6ff';
      const font = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      const g = ctx.createLinearGradient(0, top - 80, 0, top);
      g.addColorStop(0, 'rgba(10,10,15,0)'); g.addColorStop(1, 'rgba(10,10,15,1)');
      ctx.fillStyle = g; ctx.fillRect(0, top - 80, W, 80);
      ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, top, W, H - top);
      const mastery = run ? (run.mastery || 0) : 0;
      const rank = run && run.rank ? String(run.rank).toUpperCase() : '';
      const L = 64, base = top + 96;
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = yang; ctx.font = font('800', 92); ctx.letterSpacing = '0px';
      ctx.fillText(String(mastery), L, base);
      const mw = ctx.measureText(String(mastery)).width;
      ctx.fillStyle = dim; ctx.font = font('600', 28);
      ctx.fillText('/100', L + mw + 8, base);
      ctx.fillStyle = ink; ctx.font = font('700', 30); ctx.letterSpacing = '4px';
      ctx.fillText(rank, L, base + 44);
      const rw = ctx.measureText(rank).width;
      ctx.fillStyle = dim; ctx.font = font('600', 14); ctx.letterSpacing = '3px';
      ctx.fillText('MASTERY', L + rw + 18, base + 44);
      ctx.textAlign = 'right';
      ctx.fillStyle = dim; ctx.font = font('600', 22); ctx.letterSpacing = '5px';
      ctx.fillText('TAO SHOOTER', W - L, base - 40);
      ctx.fillStyle = yin; ctx.font = font('700', 28); ctx.letterSpacing = '1px';
      ctx.fillText('world #' + (game._seed >>> 0), W - L, base + 4);
      ctx.fillStyle = dim; ctx.font = font('500', 22); ctx.letterSpacing = '0px';
      ctx.fillText(baseUrl().replace(/^https?:\/\//, ''), W - L, base + 44);
      ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
    }

    // Re-simulates the recorded run to the start of its best HL_SECONDS window
    // (pickWindow over the run's telemetry; tail when there is none), then
    // plays that window through the Shell at real time under a MediaRecorder,
    // with a 1 s cold open before it. opts.aspect '9:16' (default, story
    // format via _blitPortrait) or '16:9' (the raw canvas). Pauses the live
    // rAF loop while it draws (the end screen is DOM, so the player keeps
    // seeing it), then hands the loop back. onProgress(text) drives the button.
    async makeClip(onProgress, opts) {
      if (!this.canClip || this.clipBusy) return null;
      const say = onProgress || (() => {});
      const shell = this.shell, tok = this.token;
      const aspect = (opts && opts.aspect) || this.clipAspect;
      const portrait = aspect !== '16:9';
      this.clipBusy = true;
      const yieldFrame = () => new Promise((r) => setTimeout(r, 0));
      let g2, ctrl, liveVfx, clipSfx = null, clipBgm = null, resumed = false;
      const resume = () => {
        if (resumed) return; resumed = true;
        shell.vfx = liveVfx;
        if (clipSfx) { try { clipSfx.master.disconnect(); } catch (e) {} clipSfx = null; }
        if (shell._run && !shell._looping) { shell.game.lastT = performance.now(); shell._looping = true; shell.loop(); }
      };
      try {
        const total = tok.steps | 0;
        const win = pickWindow(this.lastRun, total, HL_SECONDS);
        const startStep = Math.max(0, win.start - HL_COLD_OPEN * 60);
        const endStep = win.end;
        this.clipAtSec = win.start / 60;
        g2 = new root.Game({ headless: true });   // no view callbacks; Store/Telemetry are bound to the live game only
        ctrl = new root.ReplayController(tok);
        g2.controller = ctrl; g2.state = 'title';
        const cap = total + tok.buys.length + 64;
        let i = 0;
        // 1) seek: headless fixed-dt steps, yielding so the button text updates
        while (i < cap && !ctrl.finished && ctrl.playStep < startStep) {
          for (let k = 0; k < 900 && i < cap && !ctrl.finished && ctrl.playStep < startStep; k++, i++) g2.step(1 / 60);
          say('Seeking… ' + Math.round(100 * ctrl.playStep / Math.max(1, startStep)) + '%');
          await yieldFrame();
        }
        // 2) pause the live loop, swap in a VFX bound to the replay game
        if (shell._raf) cancelAnimationFrame(shell._raf);
        shell._raf = null; shell._looping = false;
        liveVfx = shell.vfx;
        shell.vfx = root.VFX ? root.VFX.create().attach(g2) : null;
        // Off-screen SFX bound to the replay game, routed into the recorder only.
        const liveSfx = shell.sfx;
        const SfxCls = root.SFX && root.SFX.Sfx;
        // Only when the context is actually running: a silent audio track never
        // delivers frames and stalls the MP4 muxer (clip comes out ~1 s long).
        if (SfxCls && SfxCls.forRecording && liveSfx && liveSfx.ctx && liveSfx.ctx.state === 'running' && !liveSfx.muted) {
          try { clipSfx = SfxCls.forRecording(liveSfx, g2); } catch (e) { clipSfx = null; }
          // music for the clip: a second Bgm reading the replay game, into the clip mixer
          if (clipSfx && root.BGM && shell.bgm && shell.bgm.enabled) {
            try { clipBgm = root.BGM.create().attach(g2, clipSfx, { headless: true }); clipBgm._anchorsTotal = shell.bgm._anchorsTotal; } catch (e) { clipBgm = null; }
          }
        }
        // 3) record the tail at real time
        const mime = pickMime();
        const ext = mime && mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
        let off = null;
        if (portrait) { off = document.createElement('canvas'); off.width = STORY_W; off.height = STORY_H; }
        this.clipStats = portrait ? { frames: 0, outside: 0 } : null;
        const stream = (off || shell.canvas).captureStream(60);
        if (clipSfx) for (const t of clipSfx.stream.getAudioTracks()) stream.addTrack(t);
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS });
        const chunks = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        const done = new Promise((res) => { rec.onstop = res; });
        rec.start(250);
        const recT0 = performance.now();
        const tailStart = ctrl.playStep;
        await new Promise((res) => {
          const DT = 1 / 60; let last = performance.now(), acc = 0, hold = 0;
          const frame = (now) => {
            // The recorder captures WALL time, so the sim must stay real-time even
            // on slow frames: allow up to 12 steps (~5 fps) per frame — a choppy
            // clip at the right speed beats slow-motion with drifting audio.
            let d = (now - last) / 1000; last = now; if (d > 0.25) d = 0.25;
            acc += d; let n = 0;
            const over = () => ctrl.finished || i >= cap || ctrl.playStep >= endStep;
            while (acc >= DT && n < 12 && !over()) { g2.step(DT); acc -= DT; n++; i++; }
            if (shell.vfx) shell.vfx.tick(d);
            if (clipBgm) clipBgm.tick(d);
            shell.render(g2);
            if (off) this._blitPortrait(off, shell, g2, this.lastRun);
            const span = (endStep - tailStart) / 60;
            say('Rendering… ' + Math.min(span, (ctrl.playStep - tailStart) / 60).toFixed(0) + '/' + span.toFixed(0) + ' s');
            if (over()) { hold += d; if (hold > (ctrl.finished ? 0.6 : 0.15)) return res(); }  // linger on the final frame
            requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        rec.stop(); await done;
        const recMs = performance.now() - recT0;
        const hadAudio = !!clipSfx;
        resume();
        this._dropClip();
        this.clipBlob = await finishBlob(chunks, mime, ext, recMs);
        this.clipUrl = URL.createObjectURL(this.clipBlob);
        this.clipExt = ext;
        this.clipHasAudio = hadAudio;
        this.clipAspectDone = aspect;
        if (this.clipStats && /[?&]debugclip/.test(location.search)) console.log('[share] clip crop', this.clipStats);
        return this.clipBlob;
      } catch (e) {
        console.warn('[share] highlight failed', e);
        return null;
      } finally {
        resume();
        this.clipBusy = false;
      }
    }

    _dropClip() {
      if (this.clipUrl) { try { URL.revokeObjectURL(this.clipUrl); } catch (e) {} }
      this.clipBlob = null; this.clipUrl = null;
    }

    // ---- recording -----------------------------------------------------------------
    _startRec() {
      if (!this.canRecord || this.rec) return;
      const canvas = this.shell.canvas;
      let stream;
      try { stream = canvas.captureStream(60); } catch (e) { console.warn('[share] captureStream failed', e); return; }
      // Game audio: tap the SFX master bus (exists once the first gesture created the context).
      const sfx = this.shell.sfx;
      if (sfx && sfx.ctx && sfx.master && !sfx.muted) {
        try {
          this._audioDest = sfx.ctx.createMediaStreamDestination();
          sfx.master.connect(this._audioDest);
          for (const t of this._audioDest.stream.getAudioTracks()) stream.addTrack(t);
        } catch (e) { this._audioDest = null; }
      }
      const mime = pickMime();
      this.videoExt = mime && mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
      try {
        this.rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS });
      } catch (e) { console.warn('[share] MediaRecorder failed', e); this.rec = null; return; }
      this._chunks = [];
      // Disk streaming (see OPFS_NAME). Chunks that arrive before the writer
      // is open, or after a write error, go to the RAM array; the two parts
      // are concatenated (in order) at stop.
      const rec = this.rec;
      let opfs = null, wq = Promise.resolve(), diskOk = true;
      const opfsReady = openOpfsWriter(this.videoExt).then((o) => { opfs = o; });
      rec.ondataavailable = (e) => {
        if (!e.data || !e.data.size) return;
        if (opfs && diskOk) {
          const data = e.data;
          wq = wq.then(() => opfs.writer.write(data)).catch((err) => {
            console.warn('[share] recording disk write failed, keeping the rest in RAM', err);
            diskOk = false; this._chunks.push(data);
          });
        } else this._chunks.push(e.data);
      };
      const recT0 = performance.now();
      rec.onstop = async () => {
        const ms = performance.now() - recT0;
        await opfsReady;
        let parts = [];
        if (opfs) {
          try { await wq; await opfs.writer.close(); const f = await opfs.handle.getFile(); if (f.size) parts.push(f); }
          catch (e) { console.warn('[share] recording file close failed', e); }
        }
        parts = parts.concat(this._chunks); this._chunks = [];
        this._videoFile = opfs ? opfs.name : null;
        const blob = await finishBlob(parts, mime, this.videoExt, ms);
        if (blob.size > 0) { this.videoBlob = blob; this.videoUrl = URL.createObjectURL(blob); }
        else if (this._videoFile) { removeOpfsFile(this._videoFile); this._videoFile = null; }
        this.recording = false;
        this._setRecDot(false);
        if (this._onVideoReady) this._onVideoReady();
      };
      rec.start(1000);
      this.recording = true;
      this._setRecDot(true);
      this._recTimer = setTimeout(() => this._stopRec(), MAX_REC_MS);
    }

    _stopRec() {
      if (this._recTimer) { clearTimeout(this._recTimer); this._recTimer = null; }
      const r = this.rec; this.rec = null;
      if (this._audioDest) { try { this.shell.sfx.master.disconnect(this._audioDest); } catch (e) {} this._audioDest = null; }
      if (r && r.state !== 'inactive') { try { r.stop(); } catch (e) {} }
      else { this.recording = false; this._setRecDot(false); }
    }

    _dropVideo() {
      if (this.videoUrl) { try { URL.revokeObjectURL(this.videoUrl); } catch (e) {} }
      this.videoBlob = null; this.videoUrl = null;
      if (this._videoFile) { removeOpfsFile(this._videoFile); this._videoFile = null; }
    }

    _setRecDot(on) {
      const el = document.getElementById('recDot');
      if (el) el.style.display = on ? 'block' : 'none';
    }

    // ---- challenge link ---------------------------------------------------------------
    challengeUrl(seed, mastery) {
      return baseUrl() + '?seed=' + (seed >>> 0) + (mastery != null ? '&m=' + mastery : '');
    }

    // ---- share card ---------------------------------------------------------------------
    // Portrait (9:16) variant for Stories / Reels / TikTok / WhatsApp status:
    // same content, stacked, with the frozen frame filling the top two thirds.
    buildStoryCard(game, run) { return this._card(game, run, STORY_W, STORY_H, true); }
    buildCard(game, run) { return this._card(game, run, CARD_W, CARD_H, false); }

    _card(game, run, W, H, portrait) {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');

      // background: frozen final frame, cover-fit, then a dark ember wash
      ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, W, H);
      const snap = this.snapshot;
      if (snap) {
        const s = Math.max(W / snap.width, H / snap.height);
        const w = snap.width * s, h = snap.height * s;
        ctx.drawImage(snap, (W - w) / 2, portrait ? 0 : (H - h) / 2, w, h);
      }
      let g;
      if (!portrait) {
        g = ctx.createLinearGradient(0, 0, W, 0);
        g.addColorStop(0, 'rgba(10,10,15,0.92)'); g.addColorStop(0.55, 'rgba(10,10,15,0.72)'); g.addColorStop(1, 'rgba(10,10,15,0.35)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      g = ctx.createLinearGradient(0, 0, 0, H);
      if (portrait) { g.addColorStop(0, 'rgba(10,10,15,0.15)'); g.addColorStop(0.45, 'rgba(10,10,15,0.55)'); g.addColorStop(1, 'rgba(10,10,15,0.96)'); }
      else { g.addColorStop(0, 'rgba(10,10,15,0.35)'); g.addColorStop(1, 'rgba(10,10,15,0.85)'); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(196,131,58,0.35)'; ctx.lineWidth = 3;
      ctx.strokeRect(14, 14, W - 28, H - 28);
      if (portrait) return this._cardTextPortrait(ctx, game, run, W, H), c;

      const ink = '#e0d5c1', dim = '#8a8273', yang = '#ffb454', yin = '#4fd6ff';
      const font = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      const kind = this.endKind || 'fallen';
      const headline = kind === 'victory' ? 'BALANCE RESTORED' : kind === 'consumed' ? 'CONSUMED' : 'FALLEN';
      const headColor = kind === 'victory' ? '#5fce7a' : '#e07a5f';

      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = dim; ctx.font = font('600', 22);
      ctx.letterSpacing = '6px';
      ctx.fillText('TAO SHOOTER', 64, 88);
      ctx.fillStyle = headColor; ctx.font = font('800', 54);
      ctx.letterSpacing = '4px';
      ctx.fillText(headline, 64, 150);
      ctx.letterSpacing = '0px';

      // mastery block: the number is the hero, the rank word is its label
      const mastery = run ? (run.mastery || 0) : 0;
      const rank = run && run.rank ? String(run.rank) : '';
      ctx.fillStyle = yang; ctx.font = font('800', 150);
      ctx.fillText(String(mastery), 58, 330);
      const mw = ctx.measureText(String(mastery)).width;
      ctx.fillStyle = dim; ctx.font = font('600', 34);
      ctx.fillText('/100', 58 + mw + 10, 330);
      ctx.fillStyle = ink; ctx.font = font('700', 40); ctx.letterSpacing = '5px';
      ctx.fillText(rank.toUpperCase(), 64, 382);
      const rw = ctx.measureText(rank.toUpperCase()).width;
      ctx.fillStyle = dim; ctx.font = font('600', 16); ctx.letterSpacing = '4px';
      ctx.fillText('MASTERY', 64 + rw + 22, 382);
      ctx.letterSpacing = '0px';

      // stat row
      const clean = Math.round((game.cleanPercent || 0) * 100);
      const acc = Math.round(((run && run.accuracy) || 0) * 100);
      const peak = Math.round((run && run.botStats && run.botStats.peakEAPM) || 0);
      const stats = [
        [clean + '%', 'TERRITORY'], [acc + '%', 'ACCURACY'],
        [String(game.bestCombo || 0), 'BEST COMBO'], [String((run && run.kills && run.kills.total) || 0), 'KILLS'],
        [String(peak), 'PEAK AMP'],
      ];
      let x = 64;
      for (const [v, l] of stats) {
        ctx.fillStyle = ink; ctx.font = font('700', 40); ctx.fillText(v, x, 462);
        const w = ctx.measureText(v).width;
        ctx.fillStyle = dim; ctx.font = font('600', 14); ctx.letterSpacing = '3px';
        ctx.fillText(l, x, 490); ctx.letterSpacing = '0px';
        x += Math.max(w, ctx.measureText(l).width + 30) + 56;
      }

      // challenge footer
      const url = this.challengeUrl(game._seed, mastery).replace(/^https?:\/\//, '');
      ctx.fillStyle = yin; ctx.font = font('700', 26);
      ctx.fillText('Same world, same seed — beat my Mastery.', 64, 556);
      ctx.fillStyle = dim; ctx.font = font('500', 22);
      ctx.fillText(url, 64, 590);
      return c;
    }

    _cardTextPortrait(ctx, game, run, W, H) {
      const ink = '#e0d5c1', dim = '#8a8273', yang = '#ffb454', yin = '#4fd6ff';
      const font = (w, px) => w + ' ' + px + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      const kind = this.endKind || 'fallen';
      const headline = kind === 'victory' ? 'BALANCE RESTORED' : kind === 'consumed' ? 'CONSUMED' : 'FALLEN';
      const headColor = kind === 'victory' ? '#5fce7a' : '#e07a5f';
      const L = 84;                          // left margin; content sits in the bottom ~45%
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = dim; ctx.font = font('600', 30); ctx.letterSpacing = '8px';
      ctx.fillText('TAO SHOOTER', L, 1080);
      ctx.fillStyle = headColor; ctx.font = font('800', 72); ctx.letterSpacing = '4px';
      ctx.fillText(headline, L, 1170);
      ctx.letterSpacing = '0px';

      const mastery = run ? (run.mastery || 0) : 0;
      const rank = run && run.rank ? String(run.rank) : '';
      ctx.fillStyle = yang; ctx.font = font('800', 260);
      ctx.fillText(String(mastery), L - 8, 1420);
      const mw = ctx.measureText(String(mastery)).width;
      ctx.fillStyle = dim; ctx.font = font('600', 52);
      ctx.fillText('/100', L + mw + 8, 1420);
      ctx.fillStyle = ink; ctx.font = font('700', 54); ctx.letterSpacing = '6px';
      ctx.fillText(rank.toUpperCase(), L, 1495);
      const rw = ctx.measureText(rank.toUpperCase()).width;
      ctx.fillStyle = dim; ctx.font = font('600', 22); ctx.letterSpacing = '5px';
      ctx.fillText('MASTERY', L + rw + 26, 1495);
      ctx.letterSpacing = '0px';

      // 2x2 stat grid
      const clean = Math.round((game.cleanPercent || 0) * 100);
      const acc = Math.round(((run && run.accuracy) || 0) * 100);
      const stats = [
        [clean + '%', 'TERRITORY'], [acc + '%', 'ACCURACY'],
        [String(game.bestCombo || 0), 'BEST COMBO'], [String((run && run.kills && run.kills.total) || 0), 'KILLS'],
      ];
      stats.forEach(([v, l], i) => {
        const x = L + (i % 2) * 480, y = 1610 + Math.floor(i / 2) * 120;
        ctx.fillStyle = ink; ctx.font = font('700', 56); ctx.fillText(v, x, y);
        ctx.fillStyle = dim; ctx.font = font('600', 20); ctx.letterSpacing = '4px';
        ctx.fillText(l, x, y + 34); ctx.letterSpacing = '0px';
      });

      const url = this.challengeUrl(game._seed, mastery).replace(/^https?:\/\//, '');
      ctx.fillStyle = yin; ctx.font = font('700', 34);
      ctx.fillText('Same world, same seed — beat my Mastery.', L, 1832);
      ctx.fillStyle = dim; ctx.font = font('500', 28);
      ctx.fillText(url, L, 1878);
    }

    // Web Share (files) → native sheet (WhatsApp / Telegram / IG / TikTok on
    // mobile); otherwise download + copy the challenge text.
    async _shareBlob(blob, name, text, url, say, savedMsg) {
      const file = blob && root.File ? new File([blob], name, { type: blob.type }) : null;
      if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Tao Shooter', text, url }); return; }
        catch (e) { if (e && e.name === 'AbortError') return; }
      }
      this._download(URL.createObjectURL(blob), name);
      const ok = await this._copy(text + ' ' + url);
      say(ok ? savedMsg + ' · challenge link copied' : savedMsg);
    }

    // ---- end-screen UI ------------------------------------------------------------------
    renderEnd(container, game, run) {
      this.lastRun = run || null;      // telemetry of the run just ended (highlight scorer input)
      if (!container) return;
      container.innerHTML = '';
      const card = this.buildCard(game, run);
      const mastery = run ? (run.mastery || 0) : 0;
      const url = this.challengeUrl(game._seed, mastery);
      // Today's world (item 18) is a different invitation from a challenge link:
      // the recipient already has this map, so name the day, not the seed.
      const day = (run && run.daily && run.dailyKey) ? run.dailyKey : null;
      const text = (day ? 'Tao Shooter — today’s world (' + day + ') — Mastery '
                        : 'Tao Shooter — Mastery ') +
                   mastery + '/100 (' + ((run && run.rank) || '—') + '). ' +
                   (day ? 'Same map for everyone today:' : 'Same seed, beat me:');

      const img = document.createElement('img');
      img.className = 'share-card'; img.alt = 'Share card';
      img.src = card.toDataURL('image/png');
      container.appendChild(img);

      const row = document.createElement('div'); row.className = 'share-row';
      container.appendChild(row);
      const btn = (label, cls, fn) => {
        const b = document.createElement('button'); b.className = 'btn small ' + (cls || '');
        b.textContent = label; b.onclick = fn; row.appendChild(b); return b;
      };
      const toast = document.createElement('div'); toast.className = 'share-toast';
      container.appendChild(toast);
      const say = (m) => { toast.textContent = m; toast.classList.add('on'); setTimeout(() => toast.classList.remove('on'), 2600); };

      btn('Share card', 'primary', async () => {
        const blob = await new Promise((res) => card.toBlob(res, 'image/png'));
        await this._shareBlob(blob, 'tao-shooter-' + game._seed + '.png', text, url, say, 'Card saved');
      });
      btn('Story card 9:16', '', async () => {
        const story = this.buildStoryCard(game, run);
        const blob = await new Promise((res) => story.toBlob(res, 'image/png'));
        await this._shareBlob(blob, 'tao-shooter-' + game._seed + '-story.png', text, url, say, 'Story card saved');
      });
      btn('Copy challenge link', '', () => {
        this._copy(url).then((ok) => say(ok ? 'Link copied — send it to a rival' : url));
      });
      const vid = btn('Download video', '', () => {
        if (this.videoUrl) this._download(this.videoUrl, 'tao-shooter-' + game._seed + '.' + this.videoExt);
      });
      // Highlight: best 20 s re-rendered from the replay token (see makeClip).
      const clipName = () => 'tao-shooter-' + game._seed + '-highlight' + (this.clipAspectDone === '16:9' ? '' : '-story') + '.' + (this.clipExt || 'webm');
      const clipLabel = () => 'Highlight clip (' + HL_SECONDS + ' s · ' + this.clipAspect + ')';
      const clipBtn = btn('', '', async () => {
        if (this.clipBlob) {
          await this._shareBlob(this.clipBlob, clipName(), text, url, say, 'Clip saved');
          return;
        }
        clipBtn.disabled = true;
        const blob = await this.makeClip((t) => { clipBtn.textContent = t; });
        clipBtn.disabled = false;
        if (blob) {
          clipBtn.textContent = 'Share highlight (' + (blob.size / 1048576).toFixed(1) + ' MB)';
          clipBtn.classList.add('primary');
          say('Best ' + HL_SECONDS + ' s @ ' + fmtClock(this.clipAtSec || 0) + ' · ' + this.clipAspectDone +
              (this.clipHasAudio ? ' with sound' : ', silent (sound was off)'));
        } else {
          clipBtn.textContent = 'Highlight unavailable';
          clipBtn.disabled = true;
        }
      });
      clipBtn.textContent = clipLabel();
      const aspectBtn = btn('', '', () => {
        this.setClipAspect(this.clipAspect === '9:16' ? '16:9' : '9:16');
        aspectBtn.textContent = this.clipAspect === '9:16' ? 'Story ▾' : 'Wide ▾';
        aspectBtn.title = 'Clip format: ' + (this.clipAspect === '9:16' ? 'portrait 9:16 (Reels / Shorts / Status)' : 'landscape 16:9 (X / Discord)');
        clipBtn.textContent = clipLabel(); clipBtn.classList.remove('primary'); clipBtn.disabled = false;
      });
      aspectBtn.textContent = this.clipAspect === '9:16' ? 'Story ▾' : 'Wide ▾';
      aspectBtn.title = 'Clip format: ' + (this.clipAspect === '9:16' ? 'portrait 9:16 (Reels / Shorts / Status)' : 'landscape 16:9 (X / Discord)');
      if (!this.canClip) { clipBtn.style.display = 'none'; aspectBtn.style.display = 'none'; }
      const syncVid = () => {
        if (this.videoUrl) { vid.style.display = ''; vid.textContent = 'Download video (' + (this.videoBlob.size / 1048576).toFixed(1) + ' MB)'; }
        else if (this.recording || this.rec) { vid.style.display = ''; vid.textContent = 'Finishing video…'; vid.disabled = true; }
        else { vid.style.display = 'none'; vid.textContent = 'Download video'; }
        vid.disabled = !this.videoUrl;
      };
      syncVid();
      this._onVideoReady = syncVid;
    }

    _download(href, name) {
      const a = document.createElement('a'); a.href = href; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
    }

    _copy(s) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(s).then(() => true, () => false);
      }
      return Promise.resolve(false);
    }
  }

  const api = { create: () => new Share(), Share, pickWindow };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Share = api;
})();
