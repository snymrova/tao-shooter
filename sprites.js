/* ============================================================================
 * sprites.js — baked low-poly sprite atlases (beautification Phase B look test)
 * ----------------------------------------------------------------------------
 * Loads the atlases baked by tools/bake.html (16 rotation steps at the golden
 * gnomon camera elevation, atan(PHI)) and draws entities as drawImage calls.
 * STRICTLY presentation:
 *   - enabled only behind ?sprites=1 — the procedural shapes remain both the
 *     default and the permanent fallback (and the batch/headless path, which
 *     never constructs this module)
 *   - facing is DERIVED at draw time (aim vector, vector to player) — nothing
 *     is written to or read from sim RNG/state beyond public positions
 *   - atlases decode via createImageBitmap (off-thread, GPU-friendly); until
 *     ready every draw returns false and callers fall back to shapes
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const TAU = Math.PI * 2;

  class SpriteSet {
    constructor() {
      this.ready = false;
      this.manifest = null;
      this.bitmaps = {};        // name -> ImageBitmap
    }

    load(base) {
      base = base || 'assets/atlas/';
      fetch(base + 'manifest.json')
        .then((r) => { if (!r.ok) throw new Error('no manifest'); return r.json(); })
        .then((man) => {
          this.manifest = man;
          const names = Object.keys(man.models);
          return Promise.all(names.map((n) =>
            fetch(base + man.models[n].file)
              .then((r) => { if (!r.ok) throw new Error(man.models[n].file); return r.blob(); })
              .then((b) => createImageBitmap(b))
              .then((bmp) => { this.bitmaps[n] = bmp; })));
        })
        .then(() => { this.ready = true; console.log('[sprites] atlases ready'); })
        .catch((e) => { console.warn('[sprites] disabled:', e.message); });
      return this;
    }

    /* Draw `name` centered at (x, y) facing `angle` (game convention: 0 =
     * +x, y-down clockwise), scaled so the sprite square is `size` px wide.
     * Returns false (caller falls back to shapes) until atlases are ready. */
    draw(ctx, name, x, y, angle, size, alpha) {
      const bmp = this.bitmaps[name];
      if (!this.ready || !bmp) return false;
      const m = this.manifest;
      const dir = ((Math.round((angle || 0) / (TAU / m.dirs)) % m.dirs) + m.dirs) % m.dirs;
      const sx = (dir % m.cols) * m.cell;
      const sy = Math.floor(dir / m.cols) * m.cell;
      if (alpha != null && alpha < 1) { ctx.save(); ctx.globalAlpha *= alpha; }
      ctx.drawImage(bmp, sx, sy, m.cell, m.cell,
                    x - size / 2, y - size / 2, size, size);
      if (alpha != null && alpha < 1) ctx.restore();
      return true;
    }
  }

  const Sprites = { create: () => new SpriteSet(), SpriteSet };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sprites;
  root.Sprites = Sprites;
})();
