/* ============================================================================
 * gallery.js — every run you have played, on a shelf, watchable.
 * ----------------------------------------------------------------------------
 * runstore.js gave a finished run somewhere to live (platform plan Phase 1,
 * data layer). This is the other half: the room you walk into to see them.
 *
 * WHAT A CARD IS. Not a video — a 13 KB token and a 6 KB poster. The poster is
 * the frozen last frame, so the grid is a wall of endings; pressing Watch
 * re-simulates the run from its seed and draws it through the SAME Shell the
 * live game uses. There is no second renderer and no stored footage, which is
 * why an old run watched today gets today's sprites and today's camera.
 *
 * WHAT WATCHING COSTS. One Game, one ReplayController, and the live rAF loop
 * borrowed for the duration (share.js `makeClip` proved this seam). The live
 * game is not stepped and not touched; on close it gets its loop, its vfx and
 * its music back exactly as they were.
 *
 * SCRUBBING IS REWINDING. replay.js `Watcher` owns that: forward is more steps,
 * backward is a rebuild from step 0. The sim has no inverse and the gallery
 * does not pretend otherwise — see test/watch.test.js, which asserts that any
 * order of scrubbing still ends on the recorded end hash.
 *
 * AN OLD RUN IS WATCHED ON ITS OWN BUILD. Re-simulating a run on a build that
 * is not the one that recorded it produces a confident, wrong answer, so the
 * gallery used to refuse. It no longer has to: `engine-loader.js` loads the
 * frozen `engine/v<N>/` bundle matching the token's `sv` into its own namespace
 * and the replay runs on THAT sim — old rules, old balance, old bugs — while
 * still drawing through today's Shell. Only the sim is frozen; the eyes are not.
 *
 * AND IT IS CHECKED FIRST. A token is a claim, and until it has been
 * re-simulated it is only a claim — the bug that forced SIM_VERSION 14 proved a
 * card can advertise a victory whose token replays to a death (see TODOS.md). A run
 * on an older build is verified before it is shown: played to the end
 * headlessly on its own engine, compared against the state it says it ended on,
 * and the verdict is kept (`RunStore.markVerified`) so it is paid once. A run
 * that does not reproduce is not hidden and not silently played — it is labelled
 * as a broken record and stays deletable. Phase 2 makes the same comparison
 * server-side; this is that worker, running in the page.
 *
 *   Gallery.create().attach(game, shell) -> gallery
 *   gallery.open() / .close() / .toggle() / .watch(id) / .stopWatch()
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window : globalThis;
  const $ = (id) => document.getElementById(id);

  const SORTS = [
    ['recent',  'Recent'],
    ['mastery', 'Mastery'],
    ['longest', 'Longest'],
  ];
  const FILTERS = [
    ['all',     'All',        () => true],
    ['victory', 'Victories',  (r) => r.outcome === 'victory'],
    ['daily',   'Daily',      (r) => !!r.dailyKey],
    ['pinned',  'Kept',       (r) => !!r.pinned],
  ];

  // Seek budget per frame, in sim steps. 1500 crosses a 3-minute run in about
  // seven frames on this machine while leaving the page responsive — a scrub
  // that locks the tab is worse than a scrub that takes a moment.
  const SEEK_BUDGET = 1500;
  const SPEEDS = [1, 2, 4];

  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

  function clock(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function ago(ms) {
    const d = Math.max(0, Date.now() - (ms || 0)) / 1000;
    if (d < 90) return 'just now';
    if (d < 3600) return Math.round(d / 60) + 'm ago';
    if (d < 86400) return Math.round(d / 3600) + 'h ago';
    if (d < 86400 * 7) return Math.round(d / 86400) + 'd ago';
    return new Date(ms).toLocaleDateString();
  }

  const mb = (b) => (b / 1048576).toFixed(b < 1048576 * 10 ? 2 : 1) + ' MB';

  class Gallery {
    constructor() {
      this.game = null;
      this.shell = null;
      this.isOpen = false;
      this.sort = 'recent';
      this.filter = 'all';
      this.rows = [];              // light view-models; tokens are NOT retained
      this._urls = [];             // poster object URLs, revoked on close
      this._w = null;              // the live watch session, or null
      this._armedClear = false;
    }

    attach(game, shell) {
      this.game = game;
      this.shell = shell;
      this._bind();
      this.refreshEntry();
      return this;
    }

    // ---- entry point ---------------------------------------------------------
    // The button appears only once there is something behind it. A Gallery link
    // on a fresh install leads to an empty room and teaches the player that the
    // room is empty; after one run it teaches the opposite.
    async refreshEntry() {
      const btns = document.querySelectorAll('.gallery-open');
      if (!btns.length) return;
      let n = 0;
      try { n = (await root.RunStore.stats()).count; } catch (e) { n = 0; }
      for (const b of btns) {
        b.style.display = n ? '' : 'none';
        b.textContent = 'Gallery · ' + n;
      }
    }

    // ---- open / close --------------------------------------------------------
    async open() {
      if (this._w) return;                       // watching: the bar owns the screen
      this.isOpen = true;
      this.shell.showScreen('galleryScreen');
      await this.render();
    }

    close() {
      if (!this.isOpen) return;
      this.isOpen = false;
      this._dropUrls();
      this._disarmClear();
      // Back to wherever the player was: the end card if a run just finished,
      // otherwise the title. `game.state` is the only honest source for that.
      const st = this.game.state;
      this.shell.showScreen(st === 'victory' ? 'victoryScreen'
                          : st === 'gameover' ? 'gameoverScreen' : 'titleScreen');
    }

    toggle() { this.isOpen ? this.close() : this.open(); }

    _dropUrls() {
      for (const u of this._urls) { try { URL.revokeObjectURL(u); } catch (e) {} }
      this._urls = [];
    }

    // ---- the grid ------------------------------------------------------------
    async render() {
      const grid = $('galGrid'), empty = $('galEmpty');
      if (!grid) return;
      this._dropUrls();
      grid.textContent = '';

      const f = (FILTERS.find((x) => x[0] === this.filter) || FILTERS[0])[2];
      let entries = [];
      try { entries = await root.RunStore.list({ sort: this.sort }); } catch (e) { entries = []; }
      // Which frozen builds are on disk decides what a card's button says, and
      // the answer must be in hand BEFORE the cards are drawn — a button that
      // changes its mind a moment later reads as a bug. One fetch, memoized.
      if (root.Engines) { try { await root.Engines.index(); } catch (e) { /* degrade */ } }

      // Keep only what a card draws. The rows carry a 13 KB token each and this
      // reference is the difference between a 10 MB gallery and a 300 KB one.
      this.rows = entries.map((e) => ({
        id: e.id, sv: e.sv, seed: e.seed, createdAt: e.createdAt,
        mastery: e.mastery || 0, rank: e.rank || '—',
        outcome: e.outcome, dailyKey: e.dailyKey, pinned: !!e.pinned,
        steps: e.steps || 0,
        dur: (e.summary && e.summary.durationSec) || 0,
        // telemetry's cleanPct is a FRACTION despite the name (0.71, not 71) —
        // the end screens all multiply by 100 for the same reason.
        clean: ((e.summary && e.summary.cleanPct) || 0) * 100,
        anchors: (e.summary && e.summary.anchorsDestroyed) || 0,
        poster: e.poster || null,
        endHash: e.endHash || null,
        verified: e.verified || null,
      })).filter(f);
      entries = null;

      for (const r of this.rows) grid.appendChild(this._card(r));

      const none = this.rows.length === 0;
      if (empty) {
        empty.style.display = none ? '' : 'none';
        empty.textContent = this.filter === 'all'
          ? 'No runs kept yet. Every run you finish lands here.'
          : 'No runs match that filter.';
      }
      this._paintTabs();
      await this._paintFoot();
    }

    _card(r) {
      const st = this._playability(r);
      const stale = st.stale;
      const won = r.outcome === 'victory';

      const el = document.createElement('div');
      el.className = 'run-card' + (won ? ' won' : '') + (stale ? ' stale' : '');

      const shot = document.createElement('div');
      shot.className = 'run-shot';
      if (r.poster) {
        const img = document.createElement('img');
        const src = (typeof r.poster === 'string') ? r.poster : URL.createObjectURL(r.poster);
        if (typeof r.poster !== 'string') this._urls.push(src);
        img.src = src; img.alt = '';
        shot.appendChild(img);
      } else {
        // Posters age out before runs do (runstore POSTER_KEEP), and a bare glyph
        // reads as a broken image rather than as a thumbnail that was dropped on
        // purpose. The run itself is untouched — say that, or the card looks like
        // damage.
        shot.classList.add('noshot');
        const glyph = document.createElement('span');
        glyph.className = 'noshot-glyph';
        glyph.textContent = '☯';
        const cap = document.createElement('span');
        cap.className = 'noshot-cap';
        cap.textContent = 'thumbnail aged out · run intact';
        shot.appendChild(glyph); shot.appendChild(cap);
      }
      const badge = document.createElement('span');
      badge.className = 'run-outcome ' + (won ? 'win' : 'loss');
      badge.textContent = won ? 'Balance restored' : 'Fallen';
      shot.appendChild(badge);
      if (r.dailyKey) {
        const d = document.createElement('span');
        d.className = 'run-daily'; d.textContent = 'Daily';
        shot.appendChild(d);
      }
      // Which sim recorded it. On the poster, not in the actions row: the row
      // has a delete button in it and nothing may push that off the card.
      if (stale) {
        const tag = document.createElement('span');
        tag.className = 'run-build';
        tag.textContent = 'Build ' + r.sv;
        tag.title = st.why;
        shot.appendChild(tag);
      }
      el.appendChild(shot);

      const body = document.createElement('div');
      body.className = 'run-body';

      const head = document.createElement('div');
      head.className = 'run-head';
      const score = document.createElement('b');
      score.textContent = r.mastery;
      const rank = document.createElement('span');
      rank.textContent = r.rank;
      head.appendChild(score); head.appendChild(rank);
      body.appendChild(head);

      const meta = document.createElement('div');
      meta.className = 'run-meta';
      meta.textContent = clock(r.dur) + ' · ' + Math.round(r.clean) + '% clean · '
                       + r.anchors + ' anchors';
      body.appendChild(meta);

      const sub = document.createElement('div');
      sub.className = 'run-meta dim';
      // A daily world is named by its DATE, never by its seed — the seed is a
      // ten-digit FNV hash of that same date and means nothing said out loud.
      // The rest keep the seed: it is the world's only handle, and it is exactly
      // what a challenge link carries.
      sub.textContent = (r.dailyKey ? 'Daily · ' + r.dailyKey : 'World #' + r.seed)
                      + ' · ' + ago(r.createdAt);
      body.appendChild(sub);

      const acts = document.createElement('div');
      acts.className = 'run-acts';

      const watch = document.createElement('button');
      watch.className = 'btn small primary';
      watch.textContent = st.label;
      watch.title = st.why;
      if (st.can) watch.onclick = () => this.watch(r.id, watch);
      else watch.disabled = true;
      acts.appendChild(watch);


      const pin = document.createElement('button');
      pin.className = 'btn small' + (r.pinned ? ' on' : '');
      pin.textContent = r.pinned ? '★ Kept' : '☆ Keep';
      pin.title = 'Kept runs are never evicted when storage fills up';
      pin.onclick = async () => { await root.RunStore.pin(r.id, !r.pinned); await this.render(); };
      acts.appendChild(pin);

      const del = document.createElement('button');
      del.className = 'btn small danger';
      del.textContent = '✕';
      del.title = 'Delete this run';
      del.onclick = async () => {
        // Two-press delete instead of confirm(): a modal dialog blocks the whole
        // page (and every automation driving it), and this is one row.
        if (del.dataset.armed !== '1') {
          del.dataset.armed = '1'; del.textContent = 'Delete?';
          setTimeout(() => { del.dataset.armed = '0'; del.textContent = '✕'; }, 3000);
          return;
        }
        await root.RunStore.del(r.id);
        await this.render();
        this.refreshEntry();
      };
      acts.appendChild(del);

      body.appendChild(acts);
      el.appendChild(body);
      return el;
    }

    _paintTabs() {
      for (const b of document.querySelectorAll('#galSort [data-sort]'))
        b.classList.toggle('on', b.dataset.sort === this.sort);
      for (const b of document.querySelectorAll('#galFilter [data-filter]'))
        b.classList.toggle('on', b.dataset.filter === this.filter);
    }

    async _paintFoot() {
      const el = $('galFoot');
      if (!el) return;
      let s = null;
      try { s = await root.RunStore.stats(); } catch (e) {}
      if (!s) { el.textContent = ''; return; }
      const parts = [s.count + (s.count === 1 ? ' run' : ' runs'), mb(s.bytes)];
      if (s.backend === 'memory') parts.push('this session only — no storage in this window');
      $('galFootText').textContent = parts.join(' · ');
    }

    // ---- can this card be played, and does it tell the truth? ----------------

    /**
     * One place decides what a Watch button says, because three states used to
     * be two and the third (a run whose own token disagrees with it) is the one
     * that matters most.
     *
     *   live build            -> play it
     *   older build, frozen    -> check it once, then play it
     *   older build, no bundle -> cannot be played honestly, and says why
     *   checked and wrong      -> named as a broken record, never played
     */
    _playability(r) {
      const live = root.SIM_VERSION;
      const stale = (live != null && r.sv != null && r.sv !== live);
      if (!stale) return { stale: false, can: true, label: '▶ Watch', why: 'Replay this run' };

      const bad = r.verified && r.verified.ok === false;
      if (bad) return { stale, can: false, label: 'Record broken',
        why: 'Re-simulated on build ' + r.sv + ' and it does not reproduce what this '
           + 'card claims' + (r.verified.why ? ' (' + r.verified.why + ')' : '')
           + '. The run was real; its recording is not. Nothing can replay it.' };

      const have = root.Engines && root.Engines.available(r.sv);
      if (!have) return { stale, can: false, label: 'Build ' + r.sv,
        why: 'Recorded on sim build ' + r.sv + ', this one is ' + live + ', and there is '
           + 'no frozen engine/v' + r.sv + '/ to run it on. Replaying it here would '
           + 'produce a different run, so the gallery will not pretend to show it.' };

      const ok = r.verified && r.verified.ok === true;
      return { stale, can: true,
        label: ok ? '▶ Watch' : '▶ Check & watch',
        why: 'Recorded on sim build ' + r.sv + '. It will be replayed on the frozen '
           + 'engine/v' + r.sv + '/ bundle — that build\'s rules, today\'s renderer'
           + (ok ? ', and it has already been checked against what it claims.'
                 : '. It is checked against what it claims first, which takes a moment.') };
    }

    /**
     * Play the token to the end on its own engine and see whether it arrives
     * where the card says it does. Exact when the run carries an `endHash`;
     * runs archived before that field existed fall back to outcome + length,
     * which is coarse but caught the real case that motivated all of this (a
     * card reading *victory, 68.8 s* whose token replayed to *gameover at 18 s*).
     *
     * Synchronous and blocking, ~1 s for a two-minute run. That is why the
     * verdict is stored, and why the caller puts the button in a working state
     * before calling it.
     */
    _verify(ns, token, r) {
      let w;
      try { w = new ns.Watcher(token); }
      catch (e) { return { ok: false, why: 'token rejected: ' + (e && e.message) }; }
      const hash = w.finish();
      const state = w.game.state;

      if (r.endHash) {
        return hash === r.endHash
          ? { ok: true, sv: r.sv }
          : { ok: false, sv: r.sv, why: 'end state ' + hash + ', recorded ' + r.endHash };
      }
      if (state !== r.outcome)
        return { ok: false, sv: r.sv, why: 'replays to ' + state + ', card says ' + r.outcome };
      // The controller stops at the token's last step; a diverged run dies before
      // it. Two steps of slack covers the title step the replay spends and nothing
      // wider — the failure this catches is measured in thousands of steps.
      if (r.steps && Math.abs(w.step - r.steps) > 2)
        return { ok: false, sv: r.sv,
                 why: 'ends at step ' + w.step + ', recorded ' + r.steps };
      return { ok: true, sv: r.sv, coarse: true };
    }

    // ---- watching ------------------------------------------------------------
    async watch(id, btn) {
      if (this._w) return;
      const shell = this.shell;
      let token = null, entry = null, ns = root;
      const label = btn ? btn.textContent : '';
      const busy = (t) => { if (btn) { btn.disabled = true; btn.textContent = t; } };
      // Put the button back the way it was found. Some exits from here do not
      // re-render the grid, and a button still reading "Loading build 13…" after
      // a failure is a worse lie than the one this whole path exists to prevent.
      const idle = () => { if (btn) { btn.disabled = false; btn.textContent = label; } };
      try {
        entry = await root.RunStore.get(id);
        if (!entry) return this._note('That run is no longer stored.');

        // The sim that recorded it, not the sim that is running. For a run on
        // this build these are the same object and nothing is loaded.
        if (root.Engines && entry.sv != null && entry.sv !== root.SIM_VERSION) {
          busy('Loading build ' + entry.sv + '…');
          ns = await root.Engines.load(entry.sv);
        }
        token = await root.RunStore.token(id, ns);
      } catch (e) {
        idle(); await this.render();
        return this._note('Could not read that run: ' + (e && e.message));
      }
      if (!token) { idle(); return this._note('That run is no longer stored.'); }

      // Verify an old-build run before showing it, once ever. A run on the live
      // build is not checked here: the engine that recorded it is the engine
      // about to replay it, and a second full re-sim would cost a second of
      // stutter to learn nothing.
      const row = this.rows.find((x) => x.id === id) || entry;
      if (ns !== root && !(entry.verified && entry.verified.ok === true)) {
        busy('Checking…');
        // Yield first: the check blocks, and a button that never repaints before
        // it does looks like a dead click.
        await new Promise((r) => setTimeout(r, 0));
        let v;
        try { v = this._verify(ns, token, Object.assign({}, row, { endHash: entry.endHash, steps: entry.steps })); }
        catch (e) { v = { ok: false, why: 'check failed: ' + (e && e.message) }; }
        try { await root.RunStore.markVerified(id, v); } catch (e) { /* verdict is still good for this session */ }
        if (!v.ok) {
          idle(); await this.render();
          return this._note('That run does not reproduce on build ' + entry.sv
            + ' — ' + v.why + '. The run happened; the recording of it is wrong.');
        }
        await this.render();
      }
      idle();

      let watcher;
      const w = {
        entry, playing: true, speed: 1, target: null, seeking: false,
        vfx: null, sfx: null, bgm: null, raf: null, dragging: false,
        savedVfx: shell.vfx, savedEnding: shell._ending, closed: false,
        // The Shell's per-run HUD state (the "held" moment, the tree pip) is
        // shared with the live game; a replay gets a blank one and gives the
        // live run's back untouched. See Shell._hudSwap.
        savedHud: shell._hudSwap ? shell._hudSwap(null) : null,
        engine: (ns !== root) ? ns.__engine : null,
      };
      // Every game the Watcher builds — the first, and one per rewind — gets its
      // own renderer and its own mixer. A rebuilt game with the old vfx bound to
      // it would draw nothing, which is exactly the bug this callback prevents.
      const bind = (g) => {
        if (w.bgm) w.bgm = null;
        if (w.sfx) { w.sfx.dispose(); w.sfx = null; }
        w.vfx = root.VFX ? root.VFX.create().attach(g) : null;
        shell.vfx = w.vfx;
        const SfxCls = root.SFX && root.SFX.Sfx;
        if (SfxCls && SfxCls.forReplay) w.sfx = SfxCls.forReplay(shell.sfx, g);
        if (w.sfx && root.BGM && shell.bgm && shell.bgm.enabled) {
          try {
            w.bgm = root.BGM.create().attach(g, w.sfx, { headless: true });
            w.bgm._anchorsTotal = shell.bgm._anchorsTotal;
          } catch (e) { w.bgm = null; }
        }
      };

      try {
        watcher = new ns.Watcher(token, { onGame: bind });
      } catch (e) {
        shell.vfx = w.savedVfx;
        if (w.savedHud && shell._hudSwap) shell._hudSwap(w.savedHud);
        if (w.sfx) w.sfx.dispose();
        return this._note(e && e.name === 'ReplayError'
          ? 'That run cannot be replayed on this build: ' + e.message
          : 'Replay failed: ' + (e && e.message));
      }

      w.watcher = watcher;
      this._w = w;
      this._dropUrls();
      this.isOpen = false;

      // Borrow the loop. The live game keeps its state; it simply stops being
      // stepped, and nothing in it is written to.
      if (shell._raf) cancelAnimationFrame(shell._raf);
      shell._raf = null; shell._looping = false;
      shell._ending = null;
      this._hushLiveMusic();

      shell.showScreen(null);
      $('watchBar').classList.add('on');
      $('hud').classList.add('active');
      $('toolbar').style.display = 'none';
      this._paintWatch(true);

      let last = performance.now(), acc = 0;
      const DT = 1 / 60;
      const frame = (now) => {
        if (w.closed) return;
        let d = (now - last) / 1000; last = now;
        if (d > 0.25) d = 0.25;

        if (w.target != null) {
          // Crossing. The renderer is detached for the duration: a seek fires
          // every event between here and there, and drawing (or sounding) a
          // minute of them is noise, not information.
          const wasMuted = w.sfx ? w.sfx.muted : true;
          if (w.sfx) w.sfx.muted = true;
          const arrived = watcher.seek(w.target, SEEK_BUDGET);
          if (w.sfx) w.sfx.muted = wasMuted;
          if (arrived) { w.target = null; if (w.vfx) w.vfx.clear(); }
        } else if (w.playing && !watcher.finished) {
          acc += d * w.speed;
          let n = 0;
          while (acc >= DT && n < 16 * w.speed && !watcher.finished) {
            watcher.advance(1); acc -= DT; n++;
          }
          if (acc > DT) acc = DT;
          if (watcher.finished) w.playing = false;
        } else {
          acc = 0;
        }

        if (w.vfx) { w.vfx.tick(w.target != null ? 0 : d); }
        if (w.bgm) w.bgm.tick(d);
        shell.render(watcher.game);
        shell.updateHud(watcher.game);
        this._paintWatch();
        w.raf = requestAnimationFrame(frame);
      };
      w.raf = requestAnimationFrame(frame);
    }

    stopWatch() {
      const w = this._w, shell = this.shell;
      if (!w) return;
      w.closed = true;
      this._w = null;
      if (w.raf) cancelAnimationFrame(w.raf);
      if (w.sfx) w.sfx.dispose();
      w.bgm = null;
      shell.vfx = w.savedVfx;
      shell._ending = w.savedEnding;
      if (w.savedHud && shell._hudSwap) shell._hudSwap(w.savedHud);
      $('watchBar').classList.remove('on');
      $('hud').classList.remove('active');
      // Hand the loop back exactly the way share.js does after a clip render.
      if (shell._run && !shell._looping) {
        shell.game.lastT = performance.now();
        shell._looping = true;
        shell.loop();
      }
      this.open();
    }

    // The live music bus keeps whatever gain its last tick set, and the live
    // loop is about to stop ticking — so without this the title drone would sit
    // underneath the replay's own soundtrack. The resumed loop restores it.
    _hushLiveMusic() {
      const b = this.shell.bgm;
      try { if (b && b.bus && b.ctx) b.bus.gain.setTargetAtTime(0, b.ctx.currentTime, 0.08); }
      catch (e) {}
    }

    _paintWatch(full) {
      const w = this._w;
      if (!w) return;
      const wa = w.watcher;
      const cur = wa.step, total = Math.max(1, wa.steps);
      const bar = $('wbSeek');
      if (bar && !w.dragging) { bar.max = total; bar.value = w.target != null ? w.target : cur; }
      const t = $('wbTime');
      if (t) t.textContent = w.target != null
        ? 'Seeking… ' + Math.round(100 * cur / total) + '%'
        : clock(cur / 60) + ' / ' + clock(total / 60);
      const p = $('wbPlay');
      if (p) {
        p.textContent = wa.finished ? '↺' : w.playing ? '❚❚' : '▶';
        p.title = wa.finished ? 'Watch again' : w.playing ? 'Pause' : 'Play';
      }
      if (full) {
        const e = w.entry;
        $('wbTitle').textContent = 'Mastery ' + (e.mastery || 0) + ' · ' + (e.rank || '—')
                                 + ' · world #' + e.seed;
        for (const b of document.querySelectorAll('#wbSpeed [data-speed]'))
          b.classList.toggle('on', +b.dataset.speed === w.speed);
      }
    }

    _seekBy(seconds) {
      const w = this._w;
      if (!w) return;
      const from = w.target != null ? w.target : w.watcher.step;
      w.target = clamp(from + Math.round(seconds * 60), 0, w.watcher.steps);
    }

    _note(msg) {
      const el = $('galNote');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('on');
      clearTimeout(this._noteT);
      this._noteT = setTimeout(() => el.classList.remove('on'), 5000);
    }

    _disarmClear() {
      this._armedClear = false;
      const b = $('galClear');
      if (b) { b.textContent = 'Clear all'; b.classList.remove('danger'); }
    }

    // ---- wiring --------------------------------------------------------------
    _bind() {
      for (const b of document.querySelectorAll('.gallery-open')) b.onclick = () => this.open();
      const back = $('galBack');
      if (back) back.onclick = () => this.close();

      const sortEl = $('galSort');
      if (sortEl) {
        for (const [id, label] of SORTS) {
          const b = document.createElement('button');
          b.className = 'chip'; b.dataset.sort = id; b.textContent = label;
          b.onclick = () => { this.sort = id; this.render(); };
          sortEl.appendChild(b);
        }
      }
      const filtEl = $('galFilter');
      if (filtEl) {
        for (const [id, label] of FILTERS) {
          const b = document.createElement('button');
          b.className = 'chip'; b.dataset.filter = id; b.textContent = label;
          b.onclick = () => { this.filter = id; this.render(); };
          filtEl.appendChild(b);
        }
      }

      const clr = $('galClear');
      if (clr) clr.onclick = async () => {
        if (!this._armedClear) {
          this._armedClear = true;
          clr.textContent = 'Delete every run?';
          clr.classList.add('danger');
          setTimeout(() => { if (this._armedClear) this._disarmClear(); }, 4000);
          return;
        }
        this._disarmClear();
        await root.RunStore.clear();
        await this.render();
        this.refreshEntry();
      };

      const speedEl = $('wbSpeed');
      if (speedEl) {
        for (const s of SPEEDS) {
          const b = document.createElement('button');
          b.className = 'chip'; b.dataset.speed = s; b.textContent = s + '×';
          b.onclick = () => { if (this._w) { this._w.speed = s; this._paintWatch(true); } };
          speedEl.appendChild(b);
        }
      }
      const play = $('wbPlay');
      if (play) play.onclick = () => this._togglePlay();
      const close = $('wbClose');
      if (close) close.onclick = () => this.stopWatch();

      const seek = $('wbSeek');
      if (seek) {
        const grab = () => { if (this._w) { this._w.dragging = true; this._w.playing = false; } };
        const drop = () => {
          if (!this._w) return;
          this._w.dragging = false;
          this._w.target = clamp(+seek.value | 0, 0, this._w.watcher.steps);
        };
        seek.addEventListener('pointerdown', grab);
        seek.addEventListener('keydown', grab);
        seek.addEventListener('input', () => {
          if (this._w) $('wbTime').textContent = clock((+seek.value | 0) / 60) + ' / '
                                               + clock(this._w.watcher.steps / 60);
        });
        seek.addEventListener('change', drop);
        seek.addEventListener('pointerup', drop);
      }

      // Capture phase: the Shell binds the same keys for play, and a replay is
      // not play. Only claimed while a watch is actually running.
      window.addEventListener('keydown', (e) => {
        if (this._w) {
          const k = e.key;
          if (k === ' ')          { this._togglePlay(); }
          else if (k === 'ArrowLeft')  { this._seekBy(-5); }
          else if (k === 'ArrowRight') { this._seekBy(5); }
          else if (k === 'Escape')     { this.stopWatch(); }
          else return;
          e.preventDefault(); e.stopPropagation();
          return;
        }
        if (this.isOpen && e.key === 'Escape') { this.close(); e.preventDefault(); return; }
        // 'G' opens the shelf from anywhere that is not play.
        if ((e.key === 'g' || e.key === 'G') && !e.repeat && !e.ctrlKey && !e.metaKey &&
            this.game.state !== 'playing' && this.game.state !== 'tree') {
          this.toggle(); e.preventDefault();
        }
      }, true);
    }

    _togglePlay() {
      const w = this._w;
      if (!w) return;
      if (w.watcher.finished) { w.target = 0; w.playing = true; }
      else w.playing = !w.playing;
      this._paintWatch();
    }
  }

  root.Gallery = { create: () => new Gallery(), Gallery };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Gallery;
})();
