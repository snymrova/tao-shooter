/* ============================================================================
 * vfx.js — render-only juice for Tao Shooter (roadmap step 4)
 * ----------------------------------------------------------------------------
 * Particles, event banners, and a damage vignette. STRICTLY presentation:
 *   - subscribes to the game's event bus (kill / chaos / anchorDestroyed /
 *     dash / contact / playerHit / terrainDamage) and only ever READS the sim
 *   - all randomness comes from fxrand (the render stream) — never RNG(), so
 *     seeded runs and replay tokens are untouched (the determinism keystone)
 *   - advanced with RENDER frame time (Shell's rAF delta), not sim dt: a
 *     dropped frame stretches particles, it never desyncs a run
 *
 * FRAME-TIME GOVERNOR — the guard the roadmap requires. The Shell feeds every
 * rAF delta into tick(); an EMA of frame ms drives a quality level:
 *     1.0 full   → all spawns, glow (baked sprite) on
 *     0.6 reduced→ ~60% spawn counts, glow off
 *     0.3 minimal→ ~30% spawn counts, glow off, no vignette pulse
 * Quality drops fast (2 frames over budget) and recovers slowly (2s under),
 * so a weak machine settles instead of oscillating. Telemetry records the
 * frame-time stats + the lowest quality reached per run (see renderFrame()).
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const MAX_PARTICLES = 700;   // hard pool cap — spawns beyond it are dropped
  const DROP_MS    = 15;       // EMA above this → step quality down
  const RECOVER_MS = 11;       // EMA below this (sustained) → step back up
  const RECOVER_SEC = 2.0;     // how long "under budget" must hold to recover
  const QUALITY_LEVELS = [1.0, 0.6, 0.3];
  const KIND_SPARK = 0, KIND_RING = 1, KIND_CASING = 2, KIND_GHOST = 3;
  const MAX_COLORS = 16;       // palette slots (spawn colors are a fixed handful)
  const ALPHA_BUCKETS = 6;     // sparks batch per (color, alpha bucket) path

  const CASCADE_WINDOW = 0.4;  // seconds — matches the sfx purify ladder's reset
  const CASCADE_MAX = 9;       // ladder ceiling, same as sfx's Math.min(deg, 8)
  const GLOW_PX = 32;          // baked glow sprite diameter (scaled per spark)
  const GLOW_SCALE = 2.6;      // glow radius = spark radius * this (~ shadowBlur 8 reach)

  // Bake one soft radial glow per palette color, once. Returns null when no
  // DOM (headless replay/tests) — the draw simply skips the glow layer.
  function bakeGlow(color) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas');
    cv.width = cv.height = GLOW_PX;
    const c = cv.getContext('2d');
    if (!c) return null;
    const h = GLOW_PX / 2;
    const g = c.createRadialGradient(h, h, 0, h, h, h);
    g.addColorStop(0, color);
    g.addColorStop(0.35, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    // multiply the ramp's alpha: colours arrive as opaque hex, so fade via
    // globalAlpha bands rather than parsing the string
    c.globalAlpha = 0.55;
    c.fillStyle = g;
    c.fillRect(0, 0, GLOW_PX, GLOW_PX);
    return cv;
  }

  const fxr = (a, b) => (root.fxrand ? root.fxrand(a, b) : a + Math.random() * (b - a));
  const TAU = Math.PI * 2;

  class Vfx {
    constructor() {
      // Particle pool — structure-of-arrays typed storage (plan §5.2):
      // allocated once, swap-removed, zero per-frame GC. Colors are palette
      // indices (strings only touched at spawn) so the draw can batch.
      this._n = 0;
      this.px = new Float32Array(MAX_PARTICLES); this.py = new Float32Array(MAX_PARTICLES);
      this.vx = new Float32Array(MAX_PARTICLES); this.vy = new Float32Array(MAX_PARTICLES);
      this.life = new Float32Array(MAX_PARTICLES); this.maxLife = new Float32Array(MAX_PARTICLES);
      this.size = new Float32Array(MAX_PARTICLES);
      this.rot = new Float32Array(MAX_PARTICLES); this.vr = new Float32Array(MAX_PARTICLES);
      this.kind = new Uint8Array(MAX_PARTICLES);   // KIND_*
      this.col  = new Uint8Array(MAX_PARTICLES);   // palette index
      this._palette = [];                          // idx -> css color
      this._paletteIdx = new Map();                // css color -> idx
      this._glow = [];                             // idx -> baked glow sprite (canvas) or null
      // scratch for the batched spark draw (counting sort by color+alpha bucket)
      this._binCount = new Uint16Array(MAX_COLORS * ALPHA_BUCKETS + 1);
      this._order = new Uint16Array(MAX_PARTICLES);
      this.banner = null;        // {text,sub,color,life,maxLife}
      this.vignette = 0;         // 0..1 red damage pulse
      this.quality = 1.0;
      this._qIndex = 0;
      this._emaMs = 8;
      this._overCount = 0;
      this._underSec = 0;
      this.minQuality = 1.0;     // lowest level this run (telemetry reads it)
      this._game = null;
      // weapon-juice state (all render-side, advanced on rAF time)
      this.recoil = 0;           // 0..1 kick, offsets the weapon layer backward
      this.zoomPunch = 0;        // 0..1 camera scale pulse (render-only "hit-stop")
      this._muzzle = 0;          // seconds of muzzle flash remaining
      this._ghostAcc = 0;        // dash afterimage spawn accumulator
      this._casingSide = 1;      // alternate shell eject side
      this._t = 0;               // render clock (seconds), for the cascade window
      this.purifyStreak = 0;     // consecutive purifies inside CASCADE_WINDOW
      this._purifyLast = -99;    // render time of the last purify
      this._view = null;         // {x,y,w,h} camera rect in world px (Shell sets it)
    }

    // Shell hands us the camera each frame; tile-driven spawns cull against it.
    // Absent (headless, tests), _inView is permissive and nothing changes.
    setView(x, y, w, h) {
      const v = this._view || (this._view = { x: 0, y: 0, w: 0, h: 0 });
      v.x = x; v.y = y; v.w = w; v.h = h;
    }
    _inView(x, y, pad) {
      const v = this._view;
      if (!v) return true;
      pad = pad || 48;
      return x >= v.x - pad && x <= v.x + v.w + pad && y >= v.y - pad && y <= v.y + v.h + pad;
    }

    // Drop every live particle and every one-shot render flourish. A run start
    // does this; so does the gallery after a scrub, which fast-forwards the sim
    // with the renderer detached and would otherwise arrive carrying a whole
    // minute of queued sparks.
    clear() {
      this._n = 0; this.banner = null; this._view = null;
      this.vignette = 0; this.minQuality = this.quality;
      this.recoil = 0; this.zoomPunch = 0;
      this._muzzle = 0; this._ghostAcc = 0;
      this.purifyStreak = 0; this._purifyLast = -99;
      return this;
    }

    attach(game) {
      if (!game || !game.on) return this;
      this._game = game;
      game.on('runStart', () => this.clear());
      game.on('shotFired', (d) => this._onShot(d));
      game.on('reaction', (d) => this._onReaction(d));
      game.on('terraform', (d) => this._onTerraform(d));
      game.on('hit', (d) => this._onHit(d));
      game.on('kill', (d) => this._onKill(d));
      game.on('chaos', (d) => this._onChaos(d));
      game.on('anchorDestroyed', (d) => this._onAnchor(d));
      game.on('bossSpawn',  (d) => { this.banner = { text: 'THE KEEPER', sub: 'the last anchor wakes its keeper', color: '#ff5a7a', life: 2.8, maxLife: 2.8 };
                                     this._ring(d.x, d.y, '#ff5a7a', 220, 0.9); this.zoomPunch = Math.min(1, this.zoomPunch + 0.6); });
      game.on('bossEnrage', (d) => { this.banner = { text: 'THE KEEPER RAGES', sub: 'half down — it stops pacing itself', color: '#ff5a7a', life: 2.2, maxLife: 2.2 };
                                     this._ring(d.x, d.y, '#ff5a7a', 150, 0.6); this.zoomPunch = Math.min(1, this.zoomPunch + 0.45); });
      game.on('bossWindup', (d) => this._ring(d.x, d.y, '#ff5a5a', 70, 0.45));
      game.on('bossBurst',  (d) => this._ring(d.x, d.y, '#ff9a5a', 60, 0.3));
      game.on('bossKilled', (d) => { this.banner = { text: 'THE KEEPER FALLS', sub: 'finish the anchor', color: '#ffd27a', life: 2.6, maxLife: 2.6 };
                                     this._burst(d.x, d.y, 40, '#ffd27a', 380, 5, 1.0); this._ring(d.x, d.y, '#ffd27a', 160, 0.7);
                                     this.zoomPunch = Math.min(1, this.zoomPunch + 0.8); });
      // Severance: the shock is invisible otherwise — one ring at the kill,
      // sized to the real radius so the capstone's reach is legible.
      game.on('shatter',    (d) => { this._ring(d.x, d.y, '#ffd27a', d.r, 0.35);
                                     if (d.struck) this._burst(d.x, d.y, Math.min(12, 3 * d.struck), '#ffd27a', 200, 3, 0.4); });
      game.on('seedLand',   (d) => this._burst(d.x, d.y, 7, '#b07ad6', 110, 2.5, 0.5));
      game.on('dash', () => this._onDash());
      game.on('contact', (d) => this._pulse(d.dmg));
      game.on('playerHit', (d) => this._pulse(d.dmg));
      game.on('terrainDamage', (d) => this._pulse(Math.min(d.dmg, 6) * 0.6));
      return this;
    }

    // ---- frame-time governor (Shell calls once per rAF with the frame delta) ----
    tick(frameSec) {
      const ms = frameSec * 1000;
      this._emaMs += (ms - this._emaMs) * 0.1;
      if (this._emaMs > DROP_MS) {
        if (++this._overCount >= 2 && this._qIndex < QUALITY_LEVELS.length - 1) {
          this._qIndex++; this._overCount = 0; this._underSec = 0;
          this.quality = QUALITY_LEVELS[this._qIndex];
          if (this.quality < this.minQuality) this.minQuality = this.quality;
        }
      } else {
        this._overCount = 0;
        if (this._emaMs < RECOVER_MS && this._qIndex > 0) {
          this._underSec += frameSec;
          if (this._underSec >= RECOVER_SEC) {
            this._qIndex--; this._underSec = 0;
            this.quality = QUALITY_LEVELS[this._qIndex];
          }
        } else this._underSec = 0;
      }
      this._update(frameSec);
    }

    _update(dt) {
      this._t += dt;
      // the purify cascade already exists in sound (sfx's rising ladder); this
      // is the same streak on the render clock so the HUD can show it with the
      // sound off, and so a muted run still gets the feedback.
      if (this.purifyStreak && this._t - this._purifyLast > CASCADE_WINDOW) this.purifyStreak = 0;
      // weapon-juice timers
      if (this.recoil > 0)    this.recoil = Math.max(0, this.recoil - dt * 9);
      if (this.zoomPunch > 0) this.zoomPunch = Math.max(0, this.zoomPunch - dt * 3.2);
      if (this._muzzle > 0)   this._muzzle = Math.max(0, this._muzzle - dt);
      // dash afterimages: ghost silhouettes trail the dash (spawn-budgeted,
      // so the governor thins them like everything else)
      const gp = this._game && this._game.player;
      if (gp && gp.dashActive > 0) {
        this._ghostAcc += dt;
        while (this._ghostAcc >= 0.016) {
          this._ghostAcc -= 0.016;
          if (this._spawnBudget(1) >= 1)
            this._emit(gp.x, gp.y, 0, 0, 0.22, 0.22, gp.r, '#4fd6ff', KIND_GHOST, 0, 0);
        }
      } else this._ghostAcc = 0;
      const life = this.life, px = this.px, py = this.py, vx = this.vx, vy = this.vy, kind = this.kind;
      for (let i = this._n - 1; i >= 0; i--) {
        life[i] -= dt;
        if (life[i] <= 0) { this._remove(i); continue; }
        px[i] += vx[i] * dt; py[i] += vy[i] * dt;
        const k = kind[i];
        if (k === KIND_SPARK) { vx[i] *= 0.92; vy[i] *= 0.92; }
        else if (k === KIND_CASING) { vx[i] *= 0.90; vy[i] *= 0.90; }
      }
      if (this.banner) {
        this.banner.life -= dt;
        if (this.banner.life <= 0) this.banner = null;
      }
      if (this.vignette > 0) this.vignette = Math.max(0, this.vignette - dt * 1.6);
    }

    // ---- event reactions ----
    get count() { return this._n; }
    _spawnBudget(n) {
      n = Math.round(n * this.quality);
      return Math.min(n, MAX_PARTICLES - this._n);
    }
    _colorIdx(color) {
      let i = this._paletteIdx.get(color);
      if (i === undefined) {
        i = this._palette.length;
        if (i >= MAX_COLORS) return 0;          // palette full: fall back to slot 0
        this._palette.push(color); this._paletteIdx.set(color, i);
        this._glow.push(bakeGlow(color));
      }
      return i;
    }
    _emit(x, y, vx, vy, life, maxLife, size, color, kind, rot, vr) {
      const i = this._n;
      if (i >= MAX_PARTICLES) return false;
      this.px[i] = x; this.py[i] = y; this.vx[i] = vx; this.vy[i] = vy;
      this.life[i] = life; this.maxLife[i] = maxLife; this.size[i] = size;
      this.rot[i] = rot; this.vr[i] = vr;
      this.kind[i] = kind; this.col[i] = this._colorIdx(color);
      this._n = i + 1;
      return true;
    }
    _remove(i) {
      const l = --this._n;
      if (i === l) return;
      this.px[i] = this.px[l]; this.py[i] = this.py[l]; this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l];
      this.life[i] = this.life[l]; this.maxLife[i] = this.maxLife[l]; this.size[i] = this.size[l];
      this.rot[i] = this.rot[l]; this.vr[i] = this.vr[l];
      this.kind[i] = this.kind[l]; this.col[i] = this.col[l];
    }
    _burst(x, y, n, color, speed, size, life) {
      n = this._spawnBudget(n);
      for (let i = 0; i < n; i++) {
        const a = fxr(0, TAU), sp = fxr(speed * 0.3, speed);
        this._emit(x, y, Math.cos(a) * sp, Math.sin(a) * sp, fxr(life * 0.5, life), life,
                   fxr(size * 0.6, size), color, KIND_SPARK, 0, 0);
      }
    }
    _ring(x, y, color, maxR, life) {
      if (this._spawnBudget(1) < 1) return;
      this._emit(x, y, 0, 0, life, life, maxR, color, KIND_RING, 0, 0);
    }
    _onShot(d) {
      const p = this._game && this._game.player;
      if (!p) return;
      this.recoil = Math.min(1, this.recoil + 0.55);
      this._muzzle = 0.05;
      // muzzle sparks in an aim-aligned cone
      const base = Math.atan2(p.aimy, p.aimx);
      const mx = p.x + p.aimx * (p.r + 10), my = p.y + p.aimy * (p.r + 10);
      const n = this._spawnBudget(2 + (d.count || 1));
      for (let i = 0; i < n; i++) {
        const a = base + fxr(-0.4, 0.4), sp = fxr(160, 420);
        this._emit(mx, my, Math.cos(a) * sp, Math.sin(a) * sp, fxr(0.05, 0.14), 0.14,
                   fxr(1.5, 2.6), '#ffe9b0', KIND_SPARK, 0, 0);
      }
      // shell casing, ejected sideways (alternating), spinning as it skids out
      if (this._spawnBudget(1) >= 1) {
        const side = (this._casingSide = -this._casingSide);
        const ex = -p.aimy * side, ey = p.aimx * side;
        const sp = fxr(90, 150);
        this._emit(p.x + ex * p.r, p.y + ey * p.r,
                   ex * sp + fxr(-20, 20) - p.aimx * 30,
                   ey * sp + fxr(-20, 20) - p.aimy * 30,
                   fxr(0.35, 0.6), 0.6, 2.2, '#c8a24f', KIND_CASING,
                   fxr(0, TAU), fxr(-14, 14));
      }
    }
    _onHit(d) {
      // impact sparks at the wound; the kill burst covers lethal hits
      if (d.x == null || d.killed) return;
      if (d.target === 'anchor') {
        // The purify-first gate made visible (item 15). A shielded anchor
        // throws a grey puff that goes nowhere; a bare one sheds violet. Same
        // shot, different ground — which is the rule the whole game rests on.
        if (d.resisted) { this._burst(d.x, d.y, 5, '#8a8a9a', 55, 2.6, 0.5); return; }
        const bite = 1 - Math.min(1, d.shield || 0);
        this._burst(d.x, d.y, 3 + Math.round(bite * 6), '#b07ad6', 110 + bite * 190, 3, 0.4);
        return;
      }
      this._burst(d.x, d.y, d.crit ? 6 : 3, '#ffd9a0', 240, 2.2, 0.3);
    }

    // ---- the world's own chemistry (item 13) ----
    // Tile coords in, world pixels here: the sim never carries render units.
    _onReaction(d) {
      const g = this._game;
      if (!g || !g.world) return;
      const [x, y] = g.world.tileToWorld(d.col, d.row);
      if (!this._inView(x, y)) return;
      if (d.effect === 'purify') {
        // water unmaking corruption with no player action — Tao Te Ching 78,
        // and until now the one thing the game says loudest that you could not see
        const n = this._spawnBudget(4);
        for (let i = 0; i < n; i++)
          this._emit(x + fxr(-14, 14), y + fxr(-14, 14), fxr(-14, 14), fxr(-46, -16),
                     fxr(0.5, 1.1), 1.1, fxr(1.6, 3), '#7ad6c8', KIND_SPARK, 0, 0);
        this._ring(x, y, '#7ad6c8', 26, 0.4);
      } else if (d.effect === 'steam') {
        const n = this._spawnBudget(5);
        for (let i = 0; i < n; i++)
          this._emit(x + fxr(-12, 12), y + fxr(-12, 12), fxr(-20, 20), fxr(-70, -30),
                     fxr(0.4, 0.9), 0.9, fxr(2.5, 5), '#d8e6ee', KIND_SPARK, 0, 0);
      } else if (d.effect === 'explosion') {
        this._burst(x, y, 16, '#ff9a5a', 300, 4, 0.6);
        this._ring(x, y, '#ff9a5a', 90, 0.45);
      }
    }

    // ---- the purify tool gets eyes (item 14) ----
    _onTerraform(d) {
      const g = this._game;
      if (!g || !g.world) return;
      const [x, y] = g.world.tileToWorld(d.col, d.row);
      // the streak is counted even off-screen (it is the player's own action),
      // only the particles are culled
      if (d.tool === 'purify' || d.tool === 'purgeChain') {
        // Clamped to the sound ladder's own ceiling (sfx caps the rising
        // degree at 8). Uncapped it just counted how long the tool was held —
        // a hold-the-button number, which is the register Phase 2 removed.
        this.purifyStreak = (this._t - this._purifyLast <= CASCADE_WINDOW)
                          ? Math.min(this.purifyStreak + 1, CASCADE_MAX) : 1;
        this._purifyLast = this._t;
        if (!this._inView(x, y)) return;
        this._ring(x, y, '#9fe8b0', 30, 0.35);
        this._burst(x, y, 3, '#9fe8b0', 45, 2.2, 0.5);
        return;
      }
      if (!this._inView(x, y)) return;
      if (d.tool === 'water') {
        this._ring(x, y, '#4fd6ff', 30, 0.35);
      } else if (d.tool === 'lava') {
        this._burst(x, y, 5, '#ff9a5a', 75, 2.4, 0.4);
      } else if (d.tool === 'wall') {
        this._ring(x, y, '#8a8a9a', 22, 0.28);
      } else if (d.tool === 'corrupt') {
        this._burst(x, y, 4, '#b07ad6', 60, 2.4, 0.4);
      } else {
        this._ring(x, y, '#9ad6b0', 24, 0.3);          // biomass
      }
    }

    // Low-priority banner: teaching lines never step on SURGE or THE KEEPER.
    // Returns false when something louder is already on screen, so the caller
    // can hold the hint back rather than spend it.
    softBanner(text, sub, color, life) {
      if (this.banner && this.banner.life > 0.4) return false;
      const L = life || 3.2;
      this.banner = { text, sub, color: color || '#9ad6b0', life: L, maxLife: L };
      return true;
    }
    _onKill(d) {
      if (d.elite) {
        this._burst(d.x, d.y, 26, '#ffd27a', 340, 4.5, 0.8);
        this._ring(d.x, d.y, '#ffd27a', 90, 0.5);
      } else {
        this._burst(d.x, d.y, 8, '#ffb454', 220, 3, 0.45);
      }
      if (d.combo >= 8) this._burst(d.x, d.y, 6, '#ff8fb0', 260, 3, 0.5);
      if (d.elite) this.zoomPunch = Math.min(1, this.zoomPunch + 0.35);
    }
    _onChaos(d) {
      const p = this._game && this._game.player;
      this.banner = d.kind === 'elite'
        ? { text: 'ELITE', sub: 'a greater corruption stirs', color: '#ff5a7a',
            life: 2.2, maxLife: 2.2 }
        : { text: 'SURGE', sub: d.spawned + ' converge', color: '#b07ad6',
            life: 2.2, maxLife: 2.2 };
      if (p) this._ring(p.x, p.y, this.banner.color, 160, 0.7);
    }
    _onAnchor(d) {
      const g = this._game;
      if (!g || !g.world) return;
      const [wx, wy] = g.world.tileToWorld(d.col, d.row);
      this._burst(wx, wy, 30, '#b07ad6', 320, 4, 0.9);
      this._ring(wx, wy, '#b07ad6', 120, 0.6);
      this.zoomPunch = Math.min(1, this.zoomPunch + 0.7);
      // Item 17's presentation half: with the sources gone the run stops being
      // a fight. Say it once, quietly — the bgm drops its pulse to match.
      if (g.world.livingAnchors() === 0)
        this.banner = { text: 'the sources are gone', sub: 'tend what remains',
                        color: '#9fe8b0', life: 3.4, maxLife: 3.4 };
    }
    _onDash() {
      const p = this._game && this._game.player;
      if (!p) return;
      this._burst(p.x, p.y, 6, '#4fd6ff', 120, 2.5, 0.3);
    }
    _pulse(dmg) {
      if (this.quality <= 0.3) return;   // minimal tier: skip the overlay
      this.vignette = Math.min(1, this.vignette + Math.min(0.5, dmg / 40));
    }

    // ---- drawing (Shell calls these; world-space inside the camera, then screen) ----
    drawWorld(ctx) {
      const glow = this.quality >= 1.0;
      const n = this._n, px = this.px, py = this.py, life = this.life, maxLife = this.maxLife,
            size = this.size, kind = this.kind, col = this.col, pal = this._palette;
      ctx.save();
      // -- non-spark kinds: few per frame, drawn directly --
      for (let i = 0; i < n; i++) {
        const k = kind[i];
        if (k === KIND_SPARK) continue;
        const a = Math.max(0, life[i] / maxLife[i]);
        if (k === KIND_RING) {
          const r = (1 - a) * size[i] + 4;
          ctx.globalAlpha = a * 0.8;
          ctx.strokeStyle = pal[col[i]];
          ctx.lineWidth = 3 * a + 1;
          ctx.beginPath(); ctx.arc(px[i], py[i], r, 0, TAU); ctx.stroke();
        } else if (k === KIND_CASING) {
          const rot = this.rot[i] + (maxLife[i] - life[i]) * this.vr[i];
          ctx.globalAlpha = a;
          ctx.fillStyle = pal[col[i]];
          ctx.save(); ctx.translate(px[i], py[i]); ctx.rotate(rot);
          ctx.fillRect(-2.6, -1.1, 5.2, 2.2);
          ctx.restore();
        } else {   // ghost
          ctx.globalAlpha = a * 0.35;
          ctx.fillStyle = pal[col[i]];
          ctx.beginPath(); ctx.arc(px[i], py[i], size[i], 0, TAU); ctx.fill();
        }
      }
      // -- sparks: counting-sort by (color, alpha bucket), one path + fill per bin --
      const bins = this._binCount, order = this._order;
      bins.fill(0);
      for (let i = 0; i < n; i++) {
        if (kind[i] !== KIND_SPARK) continue;
        const a = Math.max(0, life[i] / maxLife[i]);
        const b = Math.min(ALPHA_BUCKETS - 1, (a * ALPHA_BUCKETS) | 0);
        bins[col[i] * ALPHA_BUCKETS + b + 1]++;
      }
      const nb = MAX_COLORS * ALPHA_BUCKETS;
      for (let k = 1; k <= nb; k++) bins[k] += bins[k - 1];   // prefix → bin starts
      const total = bins[nb];
      for (let i = 0; i < n; i++) {
        if (kind[i] !== KIND_SPARK) continue;
        const a = Math.max(0, life[i] / maxLife[i]);
        const b = Math.min(ALPHA_BUCKETS - 1, (a * ALPHA_BUCKETS) | 0);
        order[bins[col[i] * ALPHA_BUCKETS + b]++] = i;
      }
      // after scatter, bins[k] is the END of bin k (== start of k+1)
      let start = 0;
      for (let k = 0; k < nb; k++) {
        const end = bins[k];
        if (end > start) {
          const c = (k / ALPHA_BUCKETS) | 0, b = k % ALPHA_BUCKETS;
          ctx.globalAlpha = (b + 0.5) / ALPHA_BUCKETS;
          ctx.fillStyle = pal[c];
          // Glow: a baked radial sprite under each spark. shadowBlur on a
          // batched path blurred the whole bin's bbox (up to ~29 ms when a bin
          // spanned the viewport) — this is a handful of tiny drawImage calls.
          const gs = glow ? this._glow[c] : null;
          if (gs) {
            for (let j = start; j < end; j++) {
              const i = order[j];
              const d = GLOW_SCALE * size[i] * Math.max(0, life[i] / maxLife[i]);
              ctx.drawImage(gs, px[i] - d, py[i] - d, d * 2, d * 2);
            }
          }
          ctx.beginPath();
          for (let j = start; j < end; j++) {
            const i = order[j];
            const r = size[i] * Math.max(0, life[i] / maxLife[i]);
            ctx.moveTo(px[i] + r, py[i]);
            ctx.arc(px[i], py[i], r, 0, TAU);
          }
          ctx.fill();
        }
        start = end;
      }
      ctx.restore();
      this._drawWeapon(ctx);
    }

    // Weapon layer: a barrel pinned to the player, aimed at the cursor, kicked
    // backward by recoil, with a triangular muzzle flash while _muzzle runs.
    // Drawn after particles so it sits on top of the player disc.
    _drawWeapon(ctx) {
      const g = this._game, p = g && g.player;
      if (!p || g.state !== 'playing') return;
      const kick = this.recoil * 4.5;
      ctx.save();
      ctx.translate(p.x - p.aimx * kick, p.y - p.aimy * kick);
      ctx.rotate(Math.atan2(p.aimy, p.aimx));
      const L = p.r + 9;
      ctx.fillStyle = '#2b2b33';
      ctx.strokeStyle = 'rgba(255,210,122,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(p.r * 0.4, -3, L - p.r * 0.4, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(L - 3, -3, 3, 6);
      if (this._muzzle > 0) {
        const m = this._muzzle / 0.05;
        ctx.globalAlpha = m;
        ctx.fillStyle = '#fff3c9';
        ctx.beginPath();
        ctx.moveTo(L, 0);
        ctx.lineTo(L + 14 * m + 6, -5 * m - 2);
        ctx.lineTo(L + 20 * m + 8, 0);
        ctx.lineTo(L + 14 * m + 6, 5 * m + 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    drawScreen(ctx, w, h) {
      if (this.vignette > 0.01) {
        const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35,
                                           w / 2, h / 2, Math.max(w, h) * 0.7);
        g.addColorStop(0, 'rgba(224,82,79,0)');
        g.addColorStop(1, 'rgba(224,82,79,' + (0.42 * this.vignette).toFixed(3) + ')');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      const b = this.banner;
      if (b) {
        // ease in fast, hold, fade out
        const t = 1 - b.life / b.maxLife;
        const alpha = t < 0.1 ? t / 0.1 : b.life < 0.6 ? b.life / 0.6 : 1;
        const rise = t < 0.1 ? (1 - t / 0.1) * 14 : 0;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';
        ctx.fillStyle = b.color;
        ctx.shadowBlur = this.quality >= 1.0 ? 18 : 0;
        ctx.shadowColor = b.color;
        ctx.font = 'bold 44px Segoe UI, sans-serif';
        ctx.fillText(b.text, w / 2, h * 0.24 + rise);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = alpha * 0.8;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '15px Segoe UI, sans-serif';
        ctx.fillText(b.sub, w / 2, h * 0.24 + 26 + rise);
        ctx.restore();
      }
    }
  }

  const api = { create: () => new Vfx(), Vfx };
  root.VFX = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
