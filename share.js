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
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window : globalThis;
  const REC_KEY = 'taoshooter.record';
  const MAX_REC_MS = 12 * 60 * 1000;      // hard stop: a 12-min run is ~500 MB at 6 Mbps
  const CARD_W = 1200, CARD_H = 630;

  const MIME_PREFS = [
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

  function baseUrl() {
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
      this.wantRecord = false;
      try { this.wantRecord = localStorage.getItem(REC_KEY) === '1'; } catch (e) {}
      this.canRecord = !!(root.MediaRecorder && HTMLCanvasElement.prototype.captureStream && pickMime());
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
        this.snapshot = null; this.endKind = null; this._dropVideo();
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
        this.rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128e3 });
      } catch (e) { console.warn('[share] MediaRecorder failed', e); this.rec = null; return; }
      this._chunks = [];
      this.rec.ondataavailable = (e) => { if (e.data && e.data.size) this._chunks.push(e.data); };
      this.rec.onstop = () => {
        const blob = new Blob(this._chunks, { type: mime });
        this._chunks = [];
        if (blob.size > 0) { this.videoBlob = blob; this.videoUrl = URL.createObjectURL(blob); }
        this.recording = false;
        this._setRecDot(false);
        if (this._onVideoReady) this._onVideoReady();
      };
      this.rec.start(1000);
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
    buildCard(game, run) {
      const c = document.createElement('canvas');
      c.width = CARD_W; c.height = CARD_H;
      const ctx = c.getContext('2d');

      // background: frozen final frame, cover-fit, then a dark ember wash
      ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, CARD_W, CARD_H);
      const snap = this.snapshot;
      if (snap) {
        const s = Math.max(CARD_W / snap.width, CARD_H / snap.height);
        const w = snap.width * s, h = snap.height * s;
        ctx.drawImage(snap, (CARD_W - w) / 2, (CARD_H - h) / 2, w, h);
      }
      let g = ctx.createLinearGradient(0, 0, CARD_W, 0);
      g.addColorStop(0, 'rgba(10,10,15,0.92)'); g.addColorStop(0.55, 'rgba(10,10,15,0.72)'); g.addColorStop(1, 'rgba(10,10,15,0.35)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, CARD_H);
      g = ctx.createLinearGradient(0, 0, 0, CARD_H);
      g.addColorStop(0, 'rgba(10,10,15,0.35)'); g.addColorStop(1, 'rgba(10,10,15,0.85)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, CARD_H);
      ctx.strokeStyle = 'rgba(196,131,58,0.35)'; ctx.lineWidth = 3;
      ctx.strokeRect(14, 14, CARD_W - 28, CARD_H - 28);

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

    // ---- end-screen UI ------------------------------------------------------------------
    renderEnd(container, game, run) {
      if (!container) return;
      container.innerHTML = '';
      const card = this.buildCard(game, run);
      const mastery = run ? (run.mastery || 0) : 0;
      const url = this.challengeUrl(game._seed, mastery);
      const text = 'Tao Shooter — Mastery ' + mastery + '/100 (' + ((run && run.rank) || '—') + '). Same seed, beat me:';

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
        const file = blob && root.File ? new File([blob], 'tao-shooter-' + game._seed + '.png', { type: 'image/png' }) : null;
        if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: 'Tao Shooter', text, url }); return; }
          catch (e) { if (e && e.name === 'AbortError') return; }
        }
        this._download(URL.createObjectURL(blob), 'tao-shooter-' + game._seed + '.png');
        this._copy(text + ' ' + url).then((ok) => say(ok ? 'Card saved · challenge link copied' : 'Card saved'));
      });
      btn('Copy challenge link', '', () => {
        this._copy(url).then((ok) => say(ok ? 'Link copied — send it to a rival' : url));
      });
      const vid = btn('Download video', '', () => {
        if (this.videoUrl) this._download(this.videoUrl, 'tao-shooter-' + game._seed + '.' + this.videoExt);
      });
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

  const api = { create: () => new Share(), Share };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Share = api;
})();
