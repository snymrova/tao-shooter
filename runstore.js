/* ============================================================================
 * runstore.js — every run you have ever played, kept.
 * ----------------------------------------------------------------------------
 * storage.js remembers NUMBERS across runs (bests, achievements, the daily
 * ledger). It has never remembered a RUN. The replay token was recorded on
 * every run and thrown away at unload — so the one artefact the whole platform
 * is built on (11 KB that reproduces a run exactly) had a lifetime of one page
 * view. This module is where it lives instead.
 *
 * WHAT A RUN COSTS HERE
 *   summary   ~2 KB    the telemetry run WITHOUT its samples[] (see below)
 *   token     ~13 KB   gzipped codec-v2 bytes (replay.js)
 *   poster   ~40 KB    the frozen final frame, downscaled to a JPEG
 *   ────────────────
 *   ~55 KB/run → 800 runs ≈ 44 MB, comfortably inside an origin's IndexedDB.
 *
 * The samples[] array is deliberately NOT stored: it is 235 KB for a 2-minute
 * run, 100x the token that can regenerate it. Anything that needs per-second
 * detail replays the token and re-derives it.
 *
 * IDENTITY is the SHA-256 of the packed token — content-addressed, so the same
 * run cannot be stored (or later uploaded) twice, and so a server can name a
 * run without trusting the client's idea of what to call it.
 *
 * DEGRADES, never throws. No IndexedDB (privacy mode, file://) falls back to an
 * in-memory store with the same API: the gallery still works for this session,
 * exactly the bargain storage.js already makes.
 *
 *   await RunStore.put({ run, token, poster, seed, dailyKey, endHash })  -> entry
 *   await RunStore.list({ sort, limit, offset, filter })        -> [entry]
 *   await RunStore.get(id)  / .token(id, engine) / .del(id) / .pin(id, on)
 *   await RunStore.stats()                                      -> {count, bytes, ...}
 * ========================================================================== */
(function () {
  'use strict';

  const root = (typeof window !== 'undefined') ? window
             : (typeof self !== 'undefined') ? self
             : (typeof globalThis !== 'undefined') ? globalThis : {};

  const DB_NAME = 'taoshooter';
  const DB_VERSION = 1;
  const STORE = 'runs';

  // Eviction budget. Tokens are cheap and posters are not, so they age out at
  // different rates: a run older than POSTER_KEEP loses its picture but stays
  // watchable, which is the right thing to lose first.
  const MAX_RUNS = 800;
  const POSTER_KEEP = 200;

  // ---- summary: what is worth keeping off a telemetry run --------------------
  // An allow-list, not a delete-list. A blocklist would silently start storing
  // whatever telemetry.js adds next — which is how samples[] would come back.
  const SUMMARY_FIELDS = [
    'seed', 'outcome', 'durationSec', 'mastery', 'rank', 'tao', 'kills',
    'accuracy', 'shotsFired', 'hits', 'damageDealt', 'damageTaken', 'minHpFrac',
    'cleanPct', 'purifiedTiles', 'anchorsDestroyed', 'bestCombo', 'killsPerMin',
    'survival', 'engagement', 'focus', 'grace', 'saturation', 'finalSkills',
    'daily', 'dailyKey', 'startedAt', 'frames',
  ];

  function summarize(run) {
    const out = {};
    if (!run) return out;
    for (const k of SUMMARY_FIELDS) if (run[k] !== undefined) out[k] = run[k];
    // kills is an object ({total, byType}) in telemetry; keep the shape but drop
    // nothing — it is a few dozen bytes and the gallery filters on it.
    if (run.botStats) out.peakEAPM = run.botStats.peakEAPM || 0;
    return out;
  }

  // ---- id --------------------------------------------------------------------
  async function hashBytes(bytes) {
    const subtle = (root.crypto && root.crypto.subtle) || null;
    if (subtle) {
      const buf = await subtle.digest('SHA-256', bytes);
      const b = new Uint8Array(buf);
      let s = '';
      for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
      return s;
    }
    // node without webcrypto exposed — only reachable in tests
    const nodeCrypto = require('crypto');
    return nodeCrypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex');
  }

  // ---- backend: IndexedDB, or memory ----------------------------------------
  let _dbPromise = null;
  const memory = new Map();
  let _useMemory = false;

  function openDB() {
    if (_useMemory) return Promise.resolve(null);
    if (_dbPromise) return _dbPromise;
    const idb = root.indexedDB;
    if (!idb) { _useMemory = true; return Promise.resolve(null); }
    _dbPromise = new Promise((resolve) => {
      let req;
      try { req = idb.open(DB_NAME, DB_VERSION); }
      catch (e) { _useMemory = true; return resolve(null); }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const os = db.createObjectStore(STORE, { keyPath: 'id' });
          os.createIndex('createdAt', 'createdAt');
          os.createIndex('mastery', 'mastery');
          os.createIndex('dailyKey', 'dailyKey');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { _useMemory = true; resolve(null); };
      req.onblocked = () => { _useMemory = true; resolve(null); };
    });
    return _dbPromise;
  }

  function tx(db, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let result;
      try { result = fn(store); } catch (e) { reject(e); return; }
      t.oncomplete = () => resolve(result && result.__req ? result.__req.result : result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  const wrap = (req) => { const o = { __req: req }; return o; };

  async function _put(entry) {
    const db = await openDB();
    if (!db) { memory.set(entry.id, entry); return entry; }
    await tx(db, 'readwrite', (s) => wrap(s.put(entry)));
    return entry;
  }
  async function _get(id) {
    const db = await openDB();
    if (!db) return memory.get(id) || null;
    return (await tx(db, 'readonly', (s) => wrap(s.get(id)))) || null;
  }
  async function _del(id) {
    const db = await openDB();
    if (!db) return memory.delete(id);
    await tx(db, 'readwrite', (s) => wrap(s.delete(id)));
    return true;
  }
  async function _all() {
    const db = await openDB();
    if (!db) return Array.from(memory.values());
    return (await tx(db, 'readonly', (s) => wrap(s.getAll()))) || [];
  }

  // ---- api -------------------------------------------------------------------

  // Runs stored inside the same millisecond (a batch, an import) would sort
  // arbitrarily on createdAt alone, and eviction decisions would wobble between
  // calls. A monotonic sequence breaks the tie in insertion order.
  let _seq = 0;

  const SORTS = {
    recent:  (a, b) => (b.createdAt - a.createdAt) || ((b.seq || 0) - (a.seq || 0)),
    mastery: (a, b) => (b.mastery - a.mastery) || (b.createdAt - a.createdAt),
    longest: (a, b) => ((b.summary.durationSec || 0) - (a.summary.durationSec || 0)),
  };

  /**
   * Store one finished run. `token` may be a token object or already-packed
   * bytes; `poster` a canvas, blob or data URL. Returns the stored entry.
   * Idempotent by content: replaying the same token stores one row.
   */
  async function put(opts) {
    const Replay = root.Replay || (root.pack ? root : null);
    const packer = root.pack || (Replay && Replay.pack);
    if (!opts || !opts.token) throw new Error('RunStore.put: token required');

    let bytes = opts.token;
    if (!(bytes instanceof Uint8Array)) {
      if (!packer) throw new Error('RunStore.put: replay.js not loaded');
      bytes = await packer(opts.token);
    }
    const id = await hashBytes(bytes);
    const existing = await _get(id);
    if (existing) return existing;               // content-addressed: already here

    const run = opts.run || {};
    const summary = summarize(run);
    const entry = {
      id,
      sv: (opts.sv != null ? opts.sv : (root.SIM_VERSION != null ? root.SIM_VERSION : null)),
      seed: (opts.seed != null ? opts.seed : (summary.seed >>> 0)) >>> 0,
      createdAt: Date.now(),
      seq: ++_seq,
      dailyKey: opts.dailyKey || summary.dailyKey || '',
      mastery: summary.mastery || 0,
      rank: summary.rank || '',
      outcome: summary.outcome || 'gameover',
      steps: opts.steps || (opts.token && opts.token.steps) || 0,
      // The state hash the run actually ended on. A token plus an end hash is a
      // CHECKABLE claim: re-simulate on the matching frozen engine and the two
      // either agree or the record is not of the run that was played. Runs saved
      // before this field existed have null and fall back to a coarser check
      // (outcome + length) — see gallery.js `_verify`.
      endHash: (opts.endHash != null ? String(opts.endHash) : null),
      summary,
      token: bytes,
      poster: await toPoster(opts.poster),
      pinned: false,
      uploaded: null,                            // set by the gallery upload path
    };
    await _put(entry);
    prune().catch(() => {});                     // best-effort, never blocks a run end
    return entry;
  }

  // Posters are stored as JPEG blobs (or data URLs where Blob is absent). 480px
  // wide is enough for a gallery card at 2x and roughly a tenth of the token's
  // neighbours in cost.
  async function toPoster(src) {
    if (!src) return null;
    if (typeof src === 'string') return src;
    if (typeof Blob !== 'undefined' && src instanceof Blob) return src;
    if (src.getContext && typeof document !== 'undefined') {
      const W = 480, H = Math.round(W * src.height / Math.max(1, src.width));
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      c.getContext('2d').drawImage(src, 0, 0, W, H);
      if (c.toBlob) return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
      return c.toDataURL('image/jpeg', 0.82);
    }
    return null;
  }

  async function list(opts) {
    const o = opts || {};
    let rows = await _all();
    if (o.filter) rows = rows.filter(o.filter);
    if (o.dailyKey) rows = rows.filter((r) => r.dailyKey === o.dailyKey);
    if (o.seed != null) rows = rows.filter((r) => r.seed === (o.seed >>> 0));
    if (o.sv != null) rows = rows.filter((r) => r.sv === o.sv);
    rows.sort(SORTS[o.sort] || SORTS.recent);
    const off = o.offset || 0;
    return o.limit ? rows.slice(off, off + o.limit) : rows.slice(off);
  }

  const get = (id) => _get(id);
  const del = (id) => _del(id);

  /**
   * The stored token, decoded back into the shape ReplayController wants.
   *
   * `engine` is an optional namespace from engine-loader.js — the FROZEN build
   * the run was recorded on. Today every bundle speaks codec v2 so the live
   * decoder would do, but the codec is versioned for the same reason the sim is,
   * and a run must be read by the build that wrote it or not at all.
   */
  async function token(id, engine) {
    const e = await _get(id);
    if (!e) return null;
    const src = engine || root;
    const decode = src.unpack || (src.Replay && src.Replay.unpack)
                || root.unpack || (root.Replay && root.Replay.unpack);
    if (!decode) throw new Error('RunStore.token: replay.js not loaded');
    return decode(e.token);
  }

  async function pin(id, on) {
    const e = await _get(id);
    if (!e) return null;
    e.pinned = on !== false;
    await _put(e);
    return e;
  }

  /**
   * Remember whether this run's token re-simulates to the state it claims. The
   * check costs about a second of CPU, so it is paid once and kept: `{ at, ok,
   * sv, why }`. Phase 2 will write the same field from the server's verdict.
   */
  async function markVerified(id, info) {
    const e = await _get(id);
    if (!e) return null;
    e.verified = Object.assign({ at: Date.now() }, info || {});
    await _put(e);
    return e;
  }

  async function markUploaded(id, info) {
    const e = await _get(id);
    if (!e) return null;
    e.uploaded = Object.assign({ at: Date.now() }, info || {});
    await _put(e);
    return e;
  }

  /**
   * Age out what is cheap to lose first: posters beyond POSTER_KEEP, then whole
   * runs beyond MAX_RUNS. Pinned runs and the current personal best are never
   * evicted — losing the run you are proudest of to a quota is the one failure
   * this store is not allowed to have.
   */
  async function prune() {
    const rows = (await _all()).sort(SORTS.recent);
    if (rows.length <= POSTER_KEEP) return { posters: 0, runs: 0 };
    const bestMastery = rows.reduce((m, r) => Math.max(m, r.mastery || 0), 0);
    const keep = (r) => r.pinned || (r.mastery || 0) >= bestMastery;

    let posters = 0, runs = 0;
    for (let i = POSTER_KEEP; i < rows.length; i++) {
      const r = rows[i];
      if (r.poster && !keep(r)) { r.poster = null; await _put(r); posters++; }
    }
    for (let i = MAX_RUNS; i < rows.length; i++) {
      const r = rows[i];
      if (!keep(r)) { await _del(r.id); runs++; }
    }
    return { posters, runs };
  }

  async function stats() {
    const rows = await _all();
    let bytes = 0, posters = 0;
    for (const r of rows) {
      bytes += (r.token && r.token.length) || 0;
      if (r.poster) { posters++; bytes += (r.poster.size || (r.poster.length || 0)); }
      bytes += 2048;                                    // summary, roughly
    }
    let quota = null;
    try {
      if (root.navigator && navigator.storage && navigator.storage.estimate)
        quota = await navigator.storage.estimate();
    } catch (e) { /* ignore */ }
    return {
      count: rows.length, posters, bytes,
      backend: _useMemory ? 'memory' : 'indexeddb',
      best: rows.reduce((m, r) => Math.max(m, r.mastery || 0), 0),
      quota,
    };
  }

  async function clear() {
    for (const r of await _all()) await _del(r.id);
    memory.clear();
    return true;
  }

  // Test seam: force the in-memory backend (also what a private window gets).
  function _forceMemory(on) { _useMemory = on !== false; _dbPromise = null; return _useMemory; }

  const api = { put, list, get, del, token, pin, markUploaded, prune, stats, clear,
                summarize, hashBytes, markVerified, _forceMemory,
                MAX_RUNS, POSTER_KEEP, SUMMARY_FIELDS };
  root.RunStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
