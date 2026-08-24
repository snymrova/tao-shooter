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
 *     1.0 full   → all spawns, glow (shadowBlur) on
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

  const fxr = (a, b) => (root.fxrand ? root.fxrand(a, b) : a + Math.random() * (b - a));
  const TAU = Math.PI * 2;

  class Vfx {
    constructor() {
      this.parts = [];           // {x,y,vx,vy,life,maxLife,size,color,kind}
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
    }

    attach(game) {
      if (!game || !game.on) return this;
      this._game = game;
      game.on('runStart', () => { this.parts.length = 0; this.banner = null;
                                  this.vignette = 0; this.minQuality = this.quality;
                                  this.recoil = 0; this.zoomPunch = 0;
                                  this._muzzle = 0; this._ghostAcc = 0; });
      game.on('shotFired', (d) => this._onShot(d));
      game.on('hit', (d) => this._onHit(d));
      game.on('kill', (d) => this._onKill(d));
      game.on('chaos', (d) => this._onChaos(d));
      game.on('anchorDestroyed', (d) => this._onAnchor(d));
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
            this.parts.push({ x: gp.x, y: gp.y, vx: 0, vy: 0, life: 0.22,
                              maxLife: 0.22, size: gp.r, color: '#4fd6ff', kind: 'ghost' });
        }
      } else this._ghostAcc = 0;
      const parts = this.parts;
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.kind === 'spark') { p.vx *= 0.92; p.vy *= 0.92; }
        else if (p.kind === 'casing') { p.vx *= 0.90; p.vy *= 0.90; }
      }
      if (this.banner) {
        this.banner.life -= dt;
        if (this.banner.life <= 0) this.banner = null;
      }
      if (this.vignette > 0) this.vignette = Math.max(0, this.vignette - dt * 1.6);
    }

    // ---- event reactions ----
    _spawnBudget(n) {
      n = Math.round(n * this.quality);
      return Math.min(n, MAX_PARTICLES - this.parts.length);
    }
    _burst(x, y, n, color, speed, size, life) {
      n = this._spawnBudget(n);
      for (let i = 0; i < n; i++) {
        const a = fxr(0, TAU), sp = fxr(speed * 0.3, speed);
        this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
                          life: fxr(life * 0.5, life), maxLife: life,
                          size: fxr(size * 0.6, size), color, kind: 'spark' });
      }
    }
    _ring(x, y, color, maxR, life) {
      if (this._spawnBudget(1) < 1) return;
      this.parts.push({ x, y, vx: 0, vy: 0, life, maxLife: life,
                        size: maxR, color, kind: 'ring' });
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
        this.parts.push({ x: mx, y: my, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
                          life: fxr(0.05, 0.14), maxLife: 0.14,
                          size: fxr(1.5, 2.6), color: '#ffe9b0', kind: 'spark' });
      }
      // shell casing, ejected sideways (alternating), spinning as it skids out
      if (this._spawnBudget(1) >= 1) {
        const side = (this._casingSide = -this._casingSide);
        const ex = -p.aimy * side, ey = p.aimx * side;
        const sp = fxr(90, 150);
        this.parts.push({ x: p.x + ex * p.r, y: p.y + ey * p.r,
                          vx: ex * sp + fxr(-20, 20) - p.aimx * 30,
                          vy: ey * sp + fxr(-20, 20) - p.aimy * 30,
                          life: fxr(0.35, 0.6), maxLife: 0.6, size: 2.2,
                          color: '#c8a24f', kind: 'casing',
                          rot: fxr(0, TAU), vr: fxr(-14, 14) });
      }
    }
    _onHit(d) {
      // impact sparks at the wound; the kill burst covers lethal hits
      if (d.x == null || d.killed) return;
      this._burst(d.x, d.y, d.crit ? 6 : 3, '#ffd9a0', 240, 2.2, 0.3);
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
      ctx.save();
      for (const p of this.parts) {
        const a = Math.max(0, p.life / p.maxLife);
        if (p.kind === 'ring') {
          const r = (1 - a) * p.size + 4;
          ctx.globalAlpha = a * 0.8;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3 * a + 1;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
        } else if (p.kind === 'casing') {
          const rot = p.rot + (p.maxLife - p.life) * p.vr;
          ctx.globalAlpha = a;
          ctx.fillStyle = p.color;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(rot);
          ctx.fillRect(-2.6, -1.1, 5.2, 2.2);
          ctx.restore();
        } else if (p.kind === 'ghost') {
          ctx.globalAlpha = a * 0.35;
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
        } else {
          ctx.globalAlpha = a;
          if (glow) { ctx.shadowBlur = 8; ctx.shadowColor = p.color; }
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a, 0, TAU); ctx.fill();
          if (glow) ctx.shadowBlur = 0;
        }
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
