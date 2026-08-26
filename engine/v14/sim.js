/* ============================================================================
 * sim.js — DOM-free simulation core for Tao Shooter
 * ----------------------------------------------------------------------------
 * The deterministic heart of the game. Loads in three runtimes:
 *   - browser (live play, driven by the Shell in index.html)
 *   - browser Worker (offline clip render — OffscreenCanvas)         [Phase 1]
 *   - Node / workerd (server-side token re-sim for anti-cheat)       [Phase 3]
 *
 * It references NO `document`, NO live `window` globals at module load, and the
 * Game core never touches the DOM. All UI is delegated to a `view` object
 * (NullView by default); the browser Shell supplies a real view.
 *
 * DETERMINISM CONTRACT (the keystone everything else depends on):
 *   - TWO independent RNG streams:
 *       RNG   (mulberry32, seeded)  -> SIM ONLY. Spawns, colors, crits, shuffles,
 *                                      spawn timing. Replay-critical. Counted.
 *       fxRand (Math.random / seeded) -> RENDER & JUICE ONLY. Screen shake,
 *                                      particle jitter. Disposable. NOT counted.
 *     The render layer must NEVER call RNG()/rand(); only fxRand()/fxrand().
 *     (Before this split, render's screen-shake pulled the sim stream, so the
 *      same seed desynced live vs headless and broke replays.)
 *   - Sim advances on a FIXED timestep (the Shell feeds a constant dt via an
 *     accumulator; headless uses fixed dt directly). step(dt) is a pure
 *     function of (state, input, dt).
 *
 *        SIM STREAM  ──RNG()──▶  step(dt)   pure, identical live & headless
 *        FX STREAM   ─fxRand()─▶ render()   never touches sim RNG
 *
 *   - EVERY run is seeded and the seed is RECORDED (game._seed). Human runs pick
 *     a fresh random seed at startRun(); replay / batch / daily inject one via
 *     useSeed(seed) BEFORE the run. Therefore:
 *         seed + recorded inputs (per step) + recorded buys  ⇒  bit-identical re-sim
 *     This is exactly what replay.js and the offline clip renderer replay.
 *
 * Exposed (browser/worker via root, Node via module.exports):
 *   Game, Projectile, Enemy, Player, Spawner, FloatText, NullView,
 *   seedRNG, resetRNG, seedFx, resetFx, rngCalls, hashState, mulberry32,
 *   rand, fxrand, clamp, dist2,
 *   SKILL_DEFS, nodeCost, nodeLocked, catLevels, CAPSTONE_REQ, SKILL_CATS, ALL_CATS, ENEMY_TYPES, HUES,
 *   TOOLS, TOOL_BY_ID, VIEW_W, VIEW_H, WIN_THRESHOLD, TAU, SIM_VERSION
 * ========================================================================== */
(function () {
"use strict";

// ---------- Config ----------
// The sim's own reference resolution. It is NOT the render viewport: the Shell
// sizes its camera to the window at runtime. Keeping these fixed is what stops
// a seeded run from depending on the player's monitor size.
const VIEW_W = 960, VIEW_H = 640;
const TAU = Math.PI * 2;
const WIN_THRESHOLD = 0.70;          // clean territory fraction to win (decaying avg)
const WIN_AVG_SEC = 10;             // seconds over which to average clean% for victory
const WIN_CHECK_INTERVAL = 0.25;    // s between territory scans (O(tiles), don't run per step)
const RESOURCE_INTERVAL  = 1.0;     // s between passive resource payouts
const REBIRTH_RADIUS     = 360;     // px: range of the Rebirth spread-resistance aura

// Bump whenever sim logic that affects RNG draw order or state evolution changes
// (enemy stats, spawn rules, skill math, RNG usage). Replay tokens carry this; a
// mismatch means an old token would re-sim WRONG, so the renderer refuses it
// instead of producing a garbage clip. (CQ3)
const SIM_VERSION = 14;  // world.generate() now resets the world's own update
                         // clocks and round-robin scan cursors. Run 1 of a game is
                         // byte-identical (they were already zero) — but every
                         // CHAINED run (Restart, Play Again, a bot batch) used to
                         // inherit run 1's spread phase and cursor position, so its
                         // token re-simulated to a different run on a fresh game.
                         // No token can be told apart from a good one without
                         // re-simulating it, so the whole of v13 is retired.

// ---------- aim quantization (platform plan D2) ----------
// A replay token stores mouse aim once per input CHANGE, so a mouse that moves
// every frame writes a keyframe every frame — 301 KB of JSON for a 131 s run.
// Snapping aim to a grid makes those keyframes integers that delta-code and
// gzip: the same run becomes 10.9 KB. That is the difference between a run you
// can put in a URL or a database row and one you cannot.
//
// It happens HERE, in the sim, and not in the Shell or the bot, for the reason
// every other determinism seam in this file exists: one owner. Two producers
// rounding independently is two producers that can drift. Quantizing at the top
// of update(), BEFORE the _onStep recorder seam, means the recorder captures
// exactly the number the sim consumes — no desync is representable.
//
// The deadzone is the whole reason this is safe to do. A flat 4 px grid is
// invisible at normal aim distance (0.4-1.1 degrees at 200-600 px) but violent
// when the cursor sits on top of the player in a melee panic (11 degrees at
// 10 px). Measured over a full bot run, only 0.7% of keyframes are ever within
// 48 px of the player — so keeping those at full precision costs 0.1 KB and
// buys back exactly the feel the grid would have damaged.
const AIM_QUANT = 4;        // world px grid outside the deadzone
const AIM_DEADZONE = 48;    // px from the player: full precision inside this
const AIM_DEADZONE2 = AIM_DEADZONE * AIM_DEADZONE;

// Snap aim to the grid unless the cursor is close to the player. Pure function
// of (aim, player position) — no RNG, no state — so it is replay-safe by
// construction.
function quantizeAim(input, px, py) {
  const dx = input.mouseX - px, dy = input.mouseY - py;
  if (dx * dx + dy * dy <= AIM_DEADZONE2) return;
  input.mouseX = Math.round(input.mouseX / AIM_QUANT) * AIM_QUANT;
  input.mouseY = Math.round(input.mouseY / AIM_QUANT) * AIM_QUANT;
}

// ---------- RNG ----------
// mulberry32 — tiny, fast, seedable PRNG. ONE implementation; both the SIM
// stream and the FX stream are built from it (these were two byte-identical
// copies before — DRY). Returns a fresh generator closure for a given seed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// SIM stream (replay-critical). Default Math.random so un-seeded play is
// untouched; seedRNG() installs a deterministic stream. Every draw is counted
// (_rngCalls) so tests can assert the render layer never touches it. The counter
// resets per seed, so rngCalls() is a per-run checkpoint cursor.
let _rngCalls = 0;
let RNG = Math.random;
function seedRNG(seed) {
  const gen = mulberry32(seed);
  _rngCalls = 0;
  RNG = function () { _rngCalls++; return gen(); };
}
function resetRNG() { RNG = Math.random; }
function rngCalls() { return _rngCalls; }

// FX stream (render/juice only, NOT replay-critical). Default Math.random for
// live play; seedFx() lets the offline clip renderer make visuals reproducible.
let fxRand = Math.random;
function seedFx(seed) { fxRand = mulberry32(seed); }
function resetFx() { fxRand = Math.random; }

// ---------- Math helpers ----------
const rand   = (a, b) => a + RNG() * (b - a);       // SIM randomness
const fxrand = (a, b) => a + fxRand() * (b - a);    // RENDER/JUICE randomness
const clamp  = (v, a, b) => v < a ? a : v > b ? b : v;
const dist2  = (ax, ay, bx, by) => { const dx = ax-bx, dy = ay-by; return dx*dx + dy*dy; };

// ---------- Terrain sampling / collision ----------
// Terrain is a SIM concern (it moves and damages entities), so these live here
// and are used identically by the player and by enemies — the asymmetry where
// only enemies felt speedMul was a bug.
function terrainAt(game, x, y) {
  if (!game.world || !game.world.inBounds) return null;
  const [c, r] = game.world.coordToTile(x, y);
  const FX = _root().TERRAIN_EFFECTS;
  return FX ? (FX[game.world.getTile(c, r)] || null) : null;
}

// Axis-separated move that refuses to enter `solid` tiles (so entities slide
// along barriers instead of stopping dead). An entity that is ALREADY inside a
// solid tile — e.g. a water+lava reaction turned the ground to obsidian under
// it — may move freely, otherwise it would be trapped there forever.
function moveEntity(game, ent, dx, dy) {
  const here = terrainAt(game, ent.x, ent.y);
  const trapped = !!(here && here.solid);
  if (dx) {
    const nx = clamp(ent.x + dx, ent.r, worldW() - ent.r);
    const t = terrainAt(game, nx, ent.y);
    if (trapped || !t || !t.solid) ent.x = nx;
  }
  if (dy) {
    const ny = clamp(ent.y + dy, ent.r, worldH() - ent.r);
    const t = terrainAt(game, ent.x, ny);
    if (trapped || !t || !t.solid) ent.y = ny;
  }
}

// ---------- Skill tree definition ----------
// `cat` groups nodes (offense / sustain / mobility). Depth in ONE category pays
// a "focus dividend" (see applySkills) and unlocks that category's capstone; a
// single point spent outside it pays a flat bonus on top. Committing is
// objectively rewarded, not just flavor — and so is leaving one door open.
const CAPSTONE_REQ = 3;   // levels in a category before its capstone opens
const SKILL_DEFS = [
  { id:'edge',  glyph:'⚔', name:'Severing Edge', desc:'+6 projectile damage', cat:'offense',
    baseCost:14, costStep:10, max:5 },
  { id:'twin',  glyph:'◎', name:'Twin Tao', desc:'+1 projectile (spread)', cat:'offense',
    baseCost:30, costStep:24, max:3 },
  { id:'rapid', glyph:'✦', name:'Rapid Tao', desc:'+18% fire rate', cat:'offense',
    baseCost:16, costStep:12, max:5 },
  { id:'crit',  glyph:'✸', name:'Critical Tao', desc:'+9% critical hit (2× dmg)', cat:'offense',
    baseCost:20, costStep:16, max:4 },
  { id:'vital', glyph:'❤', name:'Vitality', desc:'+25 max vitality (heals)', cat:'sustain',
    baseCost:14, costStep:10, max:6 },
  { id:'tan',   glyph:'⚕', name:'Tan Fragment', desc:'Lifesteal: +4 HP per kill', cat:'sustain',
    baseCost:22, costStep:18, max:4 },
  { id:'step',  glyph:'⚡', name:'Still Step', desc:'-12% dash cooldown', cat:'mobility',
    baseCost:18, costStep:14, max:4 },
  // Zone-control skills (Phase 1 expansion)
  { id:'fortify', glyph:'🧱', name:'Fortify', desc:'Barrier cost -20%', cat:'sustain',
    baseCost:18, costStep:14, max:4 },
  { id:'purge',  glyph:'✨', name:'Purge', desc:'Purify: 30% chain-clear adjacent', cat:'offense',
    baseCost:22, costStep:16, max:3 },
  { id:'rebirth',glyph:'🌱', name:'Rebirth', desc:'Corruption spread -25% near you', cat:'sustain',
    baseCost:20, costStep:16, max:3 },
  { id:'siphon', glyph:'💎', name:'Siphon', desc:'Clean zones generate +50% resources', cat:'mobility',
    baseCost:16, costStep:12, max:4 },
  // Capstones (Phase 4 — build identity). Each needs CAPSTONE_REQ levels
  // already spent in its OWN category, so it is the end of a commitment rather
  // than one more thing to sprinkle: one level, no repeat, and dear enough that
  // buying it is the run's statement about what kind of player you were.
  { id:'severance',  glyph:'❋', name:'Severance', desc:'Kills shock everything within 90 px for 26', cat:'offense',
    baseCost:64, costStep:0, max:1, req:CAPSTONE_REQ },
  { id:'wellspring', glyph:'⛲', name:'Wellspring', desc:'Clean ground under you restores 2 HP/s', cat:'sustain',
    baseCost:58, costStep:0, max:1, req:CAPSTONE_REQ },
];
const nodeCost = (def, lvl) => def.baseCost + def.costStep * lvl;
const SKILL_CATS = { offense:'#e07a5f', sustain:'#5fce7a', mobility:'#4fd6ff' };
const ALL_CATS = Array.from(new Set(SKILL_DEFS.map(d => d.cat)));
// Capstone gating + the focus dividend. Both read the same number — levels
// spent in one category — so the tree says one thing in two places: go deep.
// Calibrated to be roughly POWER-NEUTRAL against the old breadth rule it
// replaces (+6% per extra category touched, so 1.06 for two and 1.12 for
// three), which is what keeps this change a change of SHAPE rather than a
// stealth damage buff the batch would then have to untangle. Measured over the
// bot's actual builds: seeds 1/2/3/5 move 1.12/1.12/1.06/1.06 -> 1.10/1.13/
// 1.10/1.09. Shallow spreads lose a little, committed builds gain a little.
const DIVIDEND_DEPTH  = 0.01;  // damage per level in the deepest category...
const DIVIDEND_CAP    = 10;    // ...counted up to here (+10%)
const DIVIDEND_SPLASH = 0.04;  // ...plus this for a single point outside it
const SHATTER_DMG     = 26;    // Severance: damage the shock deals
const SHATTER_RADIUS  = 90;    // px
const WELLSPRING_HPS  = 2;     // HP/s on clean, non-draining ground
// Levels spent in one category, and whether a node's requirement is unmet.
const catLevels = (skills, cat) =>
  SKILL_DEFS.reduce((n, d) => d.cat === cat ? n + (skills[d.id] || 0) : n, 0);
const nodeLocked = (def, skills) => !!def.req && catLevels(skills, def.cat) < def.req;

// ---------- Terraforming tool definitions ----------
// Each tool maps to a tile type and costs resources (or health) to apply.
// Cooldown is per-tool; the player can swap tools instantly.
const TOOLS = [
  { id:'water',   key:'1', name:'Water',      cost:{water:8},                   cooldown:0.3, tile:1 /*WATER*/ },
  { id:'lava',    key:'2', name:'Fire/Lava',   cost:{biomass:6},                 cooldown:0.5, tile:2 /*LAVA*/ },
  { id:'purify',  key:'3', name:'Purify',      cost:{water:4},                   cooldown:0.2, tile:0 /*GRASS*/ },
  { id:'biomass', key:'4', name:'Biomass',     cost:{water:2, biomass:3},        cooldown:0.4, tile:0 /*GRASS*/, gives:{biomass:4} },
  { id:'wall',    key:'5', name:'Barrier',     cost:{biomass:8, water:4},        cooldown:0.8, tile:4 /*OBSIDIAN*/ },
  { id:'corrupt', key:'6', name:'Corruption',  cost:{}, healthCost:2,            cooldown:0.6, tile:3 /*CORRUPTION*/ },
];
const TOOL_BY_ID = {};
TOOLS.forEach(t => TOOL_BY_ID[t.id] = t);

// ---------- Weapon archetype definitions ----------
// The player owns ONE fire pipeline (Player.shoot); these defs parameterize it.
// Skills stay universal multipliers (edge -> power, rapid -> fireDelay, twin ->
// +pellets, crit everywhere), so weapons multiply on top of the skill build.
// Switching is an INPUT (input.weaponSlot) so the replay recorder captures it
// in the keymask and a golden token reproduces every switch bit-identically.
const WEAPON_DEFS = [
  { id:'tao',    glyph:'☯', name:'Tao Bolt',       dmgMul:1,    delayMul:1,    speed:560, pellets:1, spread:0.16, r:5, color:'#ffe6b0' },
  { id:'fan',    glyph:'⋔', name:'Fan of Blades',  dmgMul:0.68, delayMul:2.2,  speed:470, pellets:4, spread:0.30, r:4, color:'#ff9a5a', life:0.70 },
  { id:'lance',  glyph:'↟', name:'Piercing Lance', dmgMul:1.45, delayMul:1.8,  speed:780, pellets:1, spread:0.10, r:6, color:'#7ae0ff', pierce:2 },
  { id:'seeker', glyph:'❂', name:'Seeker Orb',     dmgMul:0.5,  delayMul:1.6,  speed:400, pellets:1, spread:0.50, r:5, color:'#c89aff', homing:3.5, life:1.5 },
];

// World-bound helpers — resolve WORLD_W/H from globalThis at call time so
// sim.js loads before world.js without parse-time dependency.
function worldW() { const r = _root(); return (r.WORLD_W != null) ? r.WORLD_W : VIEW_W; }
function worldH() { const r = _root(); return (r.WORLD_H != null) ? r.WORLD_H : VIEW_H; }
function _root() {
  return (typeof window !== 'undefined') ? window
       : (typeof self !== 'undefined') ? self
       : (typeof globalThis !== 'undefined') ? globalThis : {};
}

// ---------- Enemy archetypes ----------
// Roster (v11). Each archetype asks a different question of the player:
//   triangle  swarm pressure           square   tank, contact damage
//   hexagon   ranged, keeps distance   spitter  lobs corruption seeds at the
//                                               ground near you — the only
//                                               enemy that attacks the OBJECTIVE
//   splitter  dies into two shards     shard    the shards (fast, fragile)
//   warden    front-facing shield: shots from its facing arc are mostly
//             blocked — flank it, pierce it, or seek around it
//   guardian  the boss. Wakes when the LAST anchor first takes damage; charges
//             and fires radial bursts. Never spawns from pressure.
const ENEMY_TYPES = {
  triangle: { shape:'triangle', hp:18,  speed:108, r:13, dmg:10, tao:3,  ai:'chase' },
  square:   { shape:'square',   hp:55,  speed:54,  r:18, dmg:18, tao:6,  ai:'chase' },
  hexagon:  { shape:'hexagon',  hp:34,  speed:46,  r:16, dmg:8,  tao:8,  ai:'ranged' },
  spitter:  { shape:'diamond',  hp:42,  speed:40,  r:15, dmg:6,  tao:9,  ai:'spitter' },
  splitter: { shape:'pentagon', hp:48,  speed:62,  r:17, dmg:12, tao:7,  ai:'chase', splitInto:'shard', splitCount:2 },
  shard:    { shape:'shard',    hp:8,   speed:132, r:9,  dmg:5,  tao:1,  ai:'chase' },
  warden:   { shape:'octagon',  hp:64,  speed:58,  r:19, dmg:10, tao:10, ai:'chase', frontShield:0.7, shieldArc:0.95, turnRate:1.7 },
  guardian: { shape:'star',     hp:520, speed:66,  r:34, dmg:26, tao:60, ai:'guardian' },
};
const SPITTER_RANGE = 300;      // px: holds this distance, lobs seeds inside 1.5x
const SPITTER_CD = [4.0, 5.4];  // s between seeds
const GUARDIAN_CHARGE_CD = 3.6; // s between charges (windup 0.45 s, dash 0.4 s)
const GUARDIAN_BURST_CD  = 4.6; // s between radial bursts (12 shots)
const GUARDIAN_FIGHT_S   = 22;  // target seconds of sustained player fire to kill it
// Sub-50% the Keeper stops pacing itself: charges and bursts come faster, it
// moves harder, and the burst goes from 12 shots to 15. One threshold, one
// emit ('bossEnrage'), so the music and the vfx can turn at the same instant.
const GUARDIAN_ENRAGE_HP    = 0.5;
const GUARDIAN_ENRAGE_CHARGE = 0.62;  // x charge cooldown
const GUARDIAN_ENRAGE_BURST  = 0.68;  // x burst cooldown
const GUARDIAN_ENRAGE_SPEED  = 1.18;  // x stalk speed
const GUARDIAN_ENRAGE_SHOTS  = 15;    // radial shots (12 normally)
// Enemies are born from the blight (experience plan Phase 4): the spawn drip
// picks a living corruption tile this far from the player, and only falls back
// to a map edge when the sampler comes up empty.
const SPAWN_CORRUPT_DIST  = 400;  // px: minimum distance from the player. Tried
                                  // 520 to soften the extra local pressure: worse
                                  // (34/40 vs 35/40 at skill 0.6, median 155 s vs
                                  // 135 s). Births that land off-screen cost the
                                  // whole point of the change and buy nothing.
const SPAWN_CORRUPT_TRIES = 10;   // rejection-sampling budget (rng draws)
const HUES = ['#e0524f', '#4fa3e0', '#5fce7a', '#b07ad6']; // fire / ice / poison / void

// ============================================================
//  Entities  (draw(ctx) is render-only; the passed ctx is the only
//  "view" surface they touch — no document/window, so they're sim-safe.)
// ============================================================
class Projectile {
  constructor(x, y, vx, vy, dmg, friendly, color, r) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.dmg = dmg; this.friendly = friendly;
    this.color = color; this.r = r || (friendly ? 5 : 6);
    this.dead = false; this.life = 2.2;
  }
  update(dt, game) {
    // corruption seed (spitter): flies for a fixed time, then lands and
    // corrupts the tile under it — hitting the player consumes it instead
    if (this.seed && !this.friendly && game) {
      this.life -= dt;
      this.x += this.vx * dt; this.y += this.vy * dt;
      if (this.life <= 0) { this.dead = true; game.seedLand(this.x, this.y); }
      return;
    }
    if (this.homing && this.friendly && game) {
      let best = null, bd = Infinity;
      for (const e of game.enemies) {
        if (e.dead) continue;
        const dx = e.x - this.x, dy = e.y - this.y, d = dx*dx + dy*dy;
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        const cur = Math.atan2(this.vy, this.vx);
        const want = Math.atan2(best.y - this.y, best.x - this.x);
        let da = want - cur;
        while (da >  Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        const maxTurn = this.homing * dt;
        const na = cur + clamp(da, -maxTurn, maxTurn);
        const sp = Math.hypot(this.vx, this.vy);
        this.vx = Math.cos(na) * sp; this.vy = Math.sin(na) * sp;
      }
    }
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0 || this.x < -20 || this.x > worldW()+20 || this.y < -20 || this.y > worldH()+20)
      this.dead = true;
  }
  draw(ctx) {
    // Velocity-stretched tracer: wide faint tail + tight bright tail + hot
    // white head. Reads as motion at a glance and is CHEAPER than the old
    // glow dot (no shadowBlur, which cost real ms across hundreds of shots).
    ctx.save();
    const sp = Math.hypot(this.vx, this.vy) || 1;
    const ux = this.vx / sp, uy = this.vy / sp;
    const L = Math.min(26, Math.max(8, sp * 0.035));
    ctx.strokeStyle = this.color;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.30;
    ctx.lineWidth = this.r * 1.7;
    ctx.beginPath(); ctx.moveTo(this.x - ux * L, this.y - uy * L);
    ctx.lineTo(this.x, this.y); ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = this.r * 0.9;
    ctx.beginPath(); ctx.moveTo(this.x - ux * L * 0.45, this.y - uy * L * 0.45);
    ctx.lineTo(this.x, this.y); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r * 0.55, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

class Enemy {
  constructor(type, x, y, layer) {
    const t = ENEMY_TYPES[type];
    this.type = type; this.shape = t.shape; this.ai = t.ai;
    this.x = x; this.y = y; this.r = t.r;
    const scale = 1 + (layer - 1) * 0.22;          // hp/speed difficulty ramp
    this.maxHp = Math.round(t.hp * scale);
    this.hp = this.maxHp;
    this.speed = t.speed * (1 + (layer - 1) * 0.06);
    this.dmg = t.dmg; this.tao = t.tao;
    this.layer = layer;                            // shards inherit the parent's ramp
    this.color = HUES[Math.floor(RNG()*HUES.length)];
    this.dead = false; this.hitFlash = 0; this.fireCd = rand(0.6, 1.6);
    this.spin = rand(0, TAU); this.contactCd = 0;
    if (t.splitInto)   { this.splitInto = t.splitInto; this.splitCount = t.splitCount; }
    if (t.frontShield) { this.frontShield = t.frontShield; this.shieldArc = t.shieldArc; this.turnRate = t.turnRate; this.faceA = null; }
    if (this.ai === 'guardian') {
      this.boss = true;
      this.chargeCd = GUARDIAN_CHARGE_CD * 0.6;   // first charge comes early
      this.burstCd = GUARDIAN_BURST_CD;
      this.enraged = false;                       // flips once, sub-50% HP
      this.windup = 0; this.dashT = 0; this.dashX = 0; this.dashY = 0;
    }
  }
  update(dt, game) {
    const p = game.player;
    const dx = p.x - this.x, dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx/d, uy = dy/d;
    if (this.turnRate) {
      // shield facing turns toward the player at a capped rate — a strafing
      // player gets around it; a stationary one is always blocked
      const want = Math.atan2(uy, ux);
      if (this.faceA == null) this.faceA = want;
      let da = want - this.faceA;
      while (da >  Math.PI) da -= TAU;
      while (da < -Math.PI) da += TAU;
      const mx = this.turnRate * dt;
      this.faceA += clamp(da, -mx, mx);
      this.faceX = Math.cos(this.faceA); this.faceY = Math.sin(this.faceA);
    } else {
      this.faceX = ux; this.faceY = uy;           // facing = toward player (draw)
    }

    // terrain speed modifier (sample before moving)
    const fx = terrainAt(game, this.x, this.y);
    // A solid tile never zeroes movement — solidity is handled by moveEntity's
    // collision test, so an enemy standing on obsidian can still walk off it.
    let speedMul = fx ? (fx.solid ? 1 : fx.speedMul) : 1;
    let hpDrain = fx ? fx.hpDrain : 0;

    if (this.ai === 'ranged') {
      const want = 230;
      let mvx = 0, mvy = 0;
      if (d > want + 30) { mvx = ux; mvy = uy; }
      else if (d < want - 30) { mvx = -ux; mvy = -uy; }
      mvx += -uy * 0.5; mvy += ux * 0.5;
      const m = Math.hypot(mvx, mvy) || 1;
      moveEntity(game, this, (mvx/m) * this.speed * speedMul * dt,
                             (mvy/m) * this.speed * speedMul * dt);
      this.fireCd -= dt;
      if (this.fireCd <= 0 && d < 460) {
        this.fireCd = rand(1.3, 2.1);
        const sp = 230;
        const shot = new Projectile(this.x, this.y, ux*sp, uy*sp, this.dmg, false, this.color, 6);
        shot.src = 'hexagon';
        game.enemyShots.add(shot);
      }
    } else if (this.ai === 'spitter') {
      // holds range, strafes, and lobs a corruption seed at the ground near
      // the player: an objective threat, not a health threat
      const want = SPITTER_RANGE;
      let mvx = 0, mvy = 0;
      if (d > want + 40) { mvx = ux; mvy = uy; }
      else if (d < want - 60) { mvx = -ux; mvy = -uy; }
      mvx += -uy * 0.35; mvy += ux * 0.35;
      const m = Math.hypot(mvx, mvy) || 1;
      moveEntity(game, this, (mvx/m) * this.speed * speedMul * dt,
                             (mvy/m) * this.speed * speedMul * dt);
      this.fireCd -= dt;
      if (this.fireCd <= 0 && d < want * 1.5) {
        this.fireCd = rand(SPITTER_CD[0], SPITTER_CD[1]);
        // target: a point near the player, scattered so a moving player is
        // still hit on the ground — the seed lands at its own life end
        const tx = p.x + rand(-70, 70), ty = p.y + rand(-70, 70);
        const ddx = tx - this.x, ddy = ty - this.y;
        const dd = Math.hypot(ddx, ddy) || 1;
        const sp = 190;
        const seed = new Projectile(this.x, this.y, ddx/dd*sp, ddy/dd*sp, this.dmg, false, '#b07ad6', 7);
        seed.seed = true; seed.life = dd / sp;
        game.enemyShots.add(seed);
        game.emit('seedFired', { x: this.x, y: this.y, tx, ty });
      }
    } else if (this.ai === 'guardian') {
      this._updateGuardian(dt, game, d, ux, uy, speedMul);
    } else {
      moveEntity(game, this, ux * this.speed * speedMul * dt,
                             uy * this.speed * speedMul * dt);
    }

    // terrain damage over time
    if (hpDrain > 0) {
      this.hp -= hpDrain * dt;
      if (this.hp <= 0) this.dead = true;
    }

    this.spin += dt * (this.shape === 'triangle' ? 3 : 1);
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.contactCd > 0) this.contactCd -= dt;
  }
  // Guardian: stalk -> windup (telegraph, stands still) -> charge (dash at the
  // player's position when the windup began) ; radial burst on its own clock.
  _updateGuardian(dt, game, d, ux, uy, speedMul) {
    // Sub-50% it stops pacing itself: one threshold, one emit, and everything
    // downstream (music's drum lane, vfx, the HUD ring) turns on that instant.
    // The next charge is pulled in so the turn is felt, not just heard.
    if (!this.enraged && this.hp <= this.maxHp * GUARDIAN_ENRAGE_HP) {
      this.enraged = true;
      this.chargeCd = Math.min(this.chargeCd, 0.7);
      game.shake = Math.max(game.shake, 10);
      game.emit('bossEnrage', { x: this.x, y: this.y, hp: this.hp, maxHp: this.maxHp });
    }
    if (this.enraged) speedMul *= GUARDIAN_ENRAGE_SPEED;
    const rageC = this.enraged ? GUARDIAN_ENRAGE_CHARGE : 1;
    const rageB = this.enraged ? GUARDIAN_ENRAGE_BURST : 1;
    if (this.dashT > 0) {
      this.dashT -= dt;
      moveEntity(game, this, this.dashX * this.speed * 4.2 * dt, this.dashY * this.speed * 4.2 * dt);
    } else if (this.windup > 0) {
      this.windup -= dt;
      if (this.windup <= 0) {
        this.dashT = 0.4; this.dashX = ux; this.dashY = uy;
        this.contactCd = 0;                        // the charge itself is the hit
        game.emit('bossCharge', { x: this.x, y: this.y, ux, uy });
      }
    } else {
      // stalk: close to mid range, orbit a little so it is not a static target
      let mvx = 0, mvy = 0;
      if (d > 160) { mvx = ux; mvy = uy; }
      mvx += -uy * 0.4; mvy += ux * 0.4;
      const m = Math.hypot(mvx, mvy) || 1;
      moveEntity(game, this, (mvx/m) * this.speed * speedMul * dt,
                             (mvy/m) * this.speed * speedMul * dt);
      this.chargeCd -= dt;
      if (this.chargeCd <= 0 && d < 520) {
        this.chargeCd = (GUARDIAN_CHARGE_CD + rand(-0.4, 0.4)) * rageC;
        this.windup = 0.45;
        game.emit('bossWindup', { x: this.x, y: this.y });
      }
    }
    this.burstCd -= dt;
    if (this.burstCd <= 0) {
      this.burstCd = GUARDIAN_BURST_CD * rageB;
      const n = this.enraged ? GUARDIAN_ENRAGE_SHOTS : 12, base = rand(0, TAU), sp = 210;
      for (let i = 0; i < n; i++) {
        const a = base + i * TAU / n;
        const shot = new Projectile(this.x, this.y, Math.cos(a)*sp, Math.sin(a)*sp,
                                    Math.round(this.dmg * 0.45), false, this.color, 7);
        shot.src = 'boss'; game.enemyShots.add(shot);
      }
      game.emit('bossBurst', { x: this.x, y: this.y, count: n });
    }
  }
  hurt(amount) {
    this.hp -= amount; this.hitFlash = 0.09;
    if (this.hp <= 0) this.dead = true;
  }
  // Shield check for a shot travelling (vx, vy): blocked when the shot comes
  // in against the facing vector within the shield arc. Returns the damage
  // multiplier (1 = unshielded). Facing is set in update(); a fresh spawn that
  // has not ticked yet is unshielded.
  shieldMul(vx, vy) {
    if (!this.frontShield || this.faceX == null) return 1;
    const sp = Math.hypot(vx, vy) || 1;
    const dot = -(vx / sp) * this.faceX - (vy / sp) * this.faceY;   // 1 = head-on
    return dot > Math.cos(this.shieldArc) ? 1 - this.frontShield : 1;
  }
  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    // shield arc: drawn in world orientation (facing), before the body spins
    if (this.frontShield && this.faceX != null) {
      const fa = Math.atan2(this.faceY, this.faceX);
      ctx.strokeStyle = '#7ae0ff'; ctx.globalAlpha = 0.85; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, this.r + 6, fa - this.shieldArc, fa + this.shieldArc); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (this.boss && this.windup > 0) {              // charge telegraph
      ctx.strokeStyle = '#ff5a5a'; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.windup * 40);
      ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, this.r + 10, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.rotate(this.spin);
    const flash = this.hitFlash > 0;
    // impact pop: brief squash keyed off the existing hitFlash timer (render-only)
    if (flash) {
      const f = Math.min(1, this.hitFlash / 0.09);
      ctx.scale(1 + 0.22 * f, 1 - 0.12 * f);
    }
    ctx.fillStyle = flash ? '#ffffff' : this.color;
    ctx.strokeStyle = flash ? '#ffffff' : ((this.elite || this.boss) ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.25)');
    ctx.lineWidth = (this.elite || this.boss) ? 4 : 2;
    ctx.shadowBlur = (this.elite || this.boss) ? 26 : 12; ctx.shadowColor = this.color;
    ctx.beginPath();
    const r = this.r;
    const poly = (n, rad, rot) => {
      for (let i=0;i<n;i++){ const a=(rot||0) + i*TAU/n; const px=Math.cos(a)*rad, py=Math.sin(a)*rad; i?ctx.lineTo(px,py):ctx.moveTo(px,py);} ctx.closePath();
    };
    if (this.shape === 'triangle') {
      poly(3, r*1.2, -Math.PI/2);
    } else if (this.shape === 'square') {
      ctx.rect(-r, -r, r*2, r*2);
    } else if (this.shape === 'diamond') {          // spitter: tall rhombus
      ctx.moveTo(0, -r*1.3); ctx.lineTo(r*0.8, 0); ctx.lineTo(0, r*1.3); ctx.lineTo(-r*0.8, 0); ctx.closePath();
    } else if (this.shape === 'pentagon') {         // splitter
      poly(5, r*1.1, -Math.PI/2);
    } else if (this.shape === 'shard') {            // thin sliver
      ctx.moveTo(0, -r*1.5); ctx.lineTo(r*0.55, r*0.9); ctx.lineTo(-r*0.55, r*0.9); ctx.closePath();
    } else if (this.shape === 'octagon') {          // warden
      poly(8, r, Math.PI/8);
    } else if (this.shape === 'star') {             // guardian: 8-point star
      for (let i=0;i<16;i++){ const a=i*TAU/16; const rad = (i%2) ? r*0.62 : r; const px=Math.cos(a)*rad, py=Math.sin(a)*rad; i?ctx.lineTo(px,py):ctx.moveTo(px,py);} ctx.closePath();
    } else { // hexagon
      poly(6, r, 0);
    }
    ctx.fill(); ctx.stroke();
    if (this.shape === 'star') {                    // boss core
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(0, 0, r*0.35, 0, TAU); ctx.fill();
    }
    ctx.restore();

    // hp pip
    if (this.hp < this.maxHp) {
      const w = this.r * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(this.x - w/2, this.y - this.r - 9, w, 3);
      ctx.fillStyle = '#e07a5f';
      ctx.fillRect(this.x - w/2, this.y - this.r - 9, w * (this.hp/this.maxHp), 3);
    }
  }
}

class Player {
  constructor() { this.reset(); }
  reset() {
    // World centre, not view centre: the arena is WORLD_W x WORLD_H and the
    // camera scrolls across it. Spawning at VIEW_W/2 dropped the player (and
    // the bot's "pull to centre" steering) into the top-left corner.
    this.x = worldW()/2; this.y = worldH()/2;
    this.r = 14;
    this.maxHp = 100; this.hp = 100;
    this.tao = 0;
    this.power = 10;
    this.fireDelay = 0.22;
    this.projectiles = 1;
    this.dashCd = 2.0;
    this.lifesteal = 0;
    this.shatter = 0;      // Severance capstone: kill shock damage
    this.regen = 0;        // Wellspring capstone: HP/s on clean ground
    this.crit = 0;
    this.focus = 1;          // focus dividend multiplier (see applySkills)
    this.speed = 250;
    this.fireTimer = 0;
    this.dashTimer = 0;
    this.dashActive = 0;
    this.hitFlash = 0;
    this.aimx = 1; this.aimy = 0;
    this._terrainAcc = 0;    // undelivered terrain drain (see 'terrainDamage')
    this._terrainTick = 0;
  }
  applySkills(skills, healDelta) {
    // Focus dividend (Phase 4). The old rule paid +6% per extra category
    // touched, so the arithmetic optimum was the same shallow 1/1/1 spread in
    // every run and no build had a shape. This one pays for DEPTH in a single
    // category and adds a flat bonus for exactly one point spent outside it:
    // commit, but stay open. Ties resolve by ALL_CATS order, which is fixed by
    // SKILL_DEFS — no set iteration order reaches the sim.
    const byCat = {};
    let total = 0;
    for (const d of SKILL_DEFS) {
      const l = skills[d.id] || 0;
      if (l > 0) { byCat[d.cat] = (byCat[d.cat] || 0) + l; total += l; }
    }
    let deep = 0;
    for (const c of ALL_CATS) if ((byCat[c] || 0) > deep) deep = byCat[c];
    this.focus = 1 + DIVIDEND_DEPTH * Math.min(deep, DIVIDEND_CAP)
                   + (total > deep ? DIVIDEND_SPLASH : 0);

    this.power     = (10 + 6 * skills.edge) * this.focus;
    this.projectiles = 1 + skills.twin;
    this.fireDelay = 0.22 * Math.pow(0.82, skills.rapid);
    this.crit      = 0.09 * (skills.crit || 0);
    const newMax   = 100 + 25 * skills.vital;
    if (healDelta) this.hp += newMax - this.maxHp;
    this.maxHp = newMax;
    this.hp = clamp(this.hp, 0, this.maxHp);
    this.dashCd    = 2.0 * Math.pow(0.88, skills.step);
    this.lifesteal = 4 * skills.tan;
    // capstones
    this.shatter   = skills.severance ? SHATTER_DMG : 0;
    this.regen     = skills.wellspring ? WELLSPRING_HPS : 0;
  }
  update(dt, input, game) {
    let mx = (input.keys.d?1:0) - (input.keys.a?1:0);
    let my = (input.keys.s?1:0) - (input.keys.w?1:0);
    const m = Math.hypot(mx, my);
    // ---- terrain effect (sampled BEFORE moving, like enemies) ----
    const fx = terrainAt(game, this.x, this.y);
    let spd = this.speed * (fx ? (fx.solid ? 1 : fx.speedMul) : 1);
    if (this.dashActive > 0) { spd *= 3.0; this.dashActive -= dt; }
    if (m > 0) { mx/=m; my/=m; moveEntity(game, this, mx*spd*dt, my*spd*dt); }
    else { this.x = clamp(this.x, this.r, worldW() - this.r);
           this.y = clamp(this.y, this.r, worldH() - this.r); }

    // ---- terrain damage over time from hazardous tiles ----
    // Emitted as throttled 'terrainDamage' events (~2Hz, flush on death):
    // batch data showed lava/corruption deaths reporting damageTaken=0
    // because this drain bypassed the contact/playerHit events entirely.
    if (fx && fx.hpDrain > 0) {
      this.hp -= fx.hpDrain * dt;
      if (this.hp <= 0) this.hp = 0;
      this._terrainAcc += fx.hpDrain * dt;
      this._terrainTick += dt;
      if (this._terrainTick >= 0.5 || this.hp <= 0) {
        game.emit('terrainDamage', { dmg: +this._terrainAcc.toFixed(2), hp: this.hp });
        this._terrainAcc = 0; this._terrainTick = 0;
      }
    }

    // ---- Wellspring: clean ground gives back ----
    // Draining tiles are never clean, so the heal and the drain can never fight
    // over the same tile: this only runs where the player already did the work.
    if (this.regen > 0 && fx && fx.hpDrain === 0 && !fx.solid && this.hp > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.regen * dt);
    }

    const adx = input.mouseX - this.x, ady = input.mouseY - this.y;
    const ad = Math.hypot(adx, ady) || 1;
    this.aimx = adx/ad; this.aimy = ady/ad;

    this.fireTimer -= dt;
    if (input.firing && this.fireTimer <= 0) {
      const wdef = WEAPON_DEFS[game.weapon] || WEAPON_DEFS[0];
      this.fireTimer = this.fireDelay * wdef.delayMul;
      this.shoot(game);
    }

    if (this.dashTimer > 0) this.dashTimer -= dt;
    if (input.keys.space && this.dashTimer <= 0) {
      this.dashTimer = this.dashCd;
      this.dashActive = 0.16;
      game.shake = Math.max(game.shake, 6);
      game.emit('dash', {});
    }
    if (this.hitFlash > 0) this.hitFlash -= dt;
  }
  shoot(game) {
    const wdef = WEAPON_DEFS[game.weapon] || WEAPON_DEFS[0];
    const n = wdef.pellets + (this.projectiles - 1);   // twin adds pellets to any weapon
    const base = Math.atan2(this.aimy, this.aimx);
    for (let i=0;i<n;i++) {
      const off = (n === 1) ? 0 : (i - (n-1)/2) * wdef.spread;
      const a = base + off;
      const pr = new Projectile(
        this.x + this.aimx*this.r, this.y + this.aimy*this.r,
        Math.cos(a)*wdef.speed, Math.sin(a)*wdef.speed,
        this.power * wdef.dmgMul, true, wdef.color, wdef.r);
      if (wdef.life)   pr.life = wdef.life;
      if (wdef.pierce) pr.pierce = wdef.pierce;
      if (wdef.homing) pr.homing = wdef.homing;
      pr.wep = wdef.id;
      game.shots.add(pr);
    }
    game.emit('shotFired', { count: n, weapon: wdef.id });
  }
  hurt(amount) {
    if (this.dashActive > 0) return; // i-frames
    this.hp -= amount; this.hitFlash = 0.12;
    if (this.hp < 0) this.hp = 0;
  }
  draw(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,180,84,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(this.x, this.y);
    ctx.lineTo(this.x + this.aimx*30, this.y + this.aimy*30); ctx.stroke();
    ctx.restore();

    ctx.save();
    const dashing = this.dashActive > 0;
    const col = this.hitFlash > 0 ? '#ffffff' : (dashing ? '#bff0ff' : '#ffd27a');
    ctx.shadowBlur = dashing ? 24 : 16;
    ctx.shadowColor = dashing ? '#4fd6ff' : '#ffb454';
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, TAU); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,10,15,0.55)';
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r*0.55, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}

// ============================================================
//  Spawner
// ============================================================
class Spawner {
  static buildWave(layer) {
    const wave = [];
    const tri = 4 + layer * 3;
    for (let i=0;i<tri;i++) wave.push('triangle');
    if (layer >= 2) { const sq = 1 + Math.floor(layer * 1.2); for (let i=0;i<sq;i++) wave.push('square'); }
    if (layer >= 3) { const hx = layer - 1; for (let i=0;i<hx;i++) wave.push('hexagon'); }
    for (let i=wave.length-1;i>0;i--){ const j=Math.floor(RNG()*(i+1)); [wave[i],wave[j]]=[wave[j],wave[i]]; }
    return wave;
  }
  // Weighted roster by corruption pressure (0..1). `roll` is the caller's
  // single RNG draw. Weights are per-entry gates + linear ramps so each
  // archetype phases in as the map degrades:
  //   triangle always · square >0.4 · hexagon >0.6 (anchors alive) ·
  //   spitter >0.4 (anchors alive: it feeds them) · splitter >0.45 · warden >0.6
  static pickType(pressure, anchorCount, roll) {
    const w = [['triangle', 1.0]];
    const ramp = (t0, k) => Math.max(0, pressure - t0) * k;
    if (pressure > 0.4) w.push(['square', ramp(0.4, 1.6)]);
    if (pressure > 0.6 && anchorCount > 0) w.push(['hexagon', ramp(0.6, 1.4)]);
    if (pressure > 0.4 && anchorCount > 0) w.push(['spitter', 0.07 + ramp(0.4, 0.35)]);
    if (pressure > 0.45) w.push(['splitter', 0.06 + ramp(0.45, 0.5)]);
    if (pressure > 0.6) w.push(['warden', 0.05 + ramp(0.6, 0.4)]);
    let total = 0; for (const e of w) total += e[1];
    let x = roll * total;
    for (const e of w) { x -= e[1]; if (x <= 0) return e[0]; }
    return w[w.length - 1][0];
  }
  // Corruption-born placement: a living corruption tile >= SPAWN_CORRUPT_DIST
  // from the player, else the edge. The blight visibly births its symptoms —
  // and clearing ground pushes the spawns back out to the rim where they
  // started. Chaos surges deliberately keep using spawnPos(): a surge arriving
  // from outside the map is the event reading as an invasion, not a bloom.
  static spawnFromCorruption(world, px, py) {
    const at = (world && world.sampleCorruption)
      ? world.sampleCorruption(RNG, px, py, SPAWN_CORRUPT_DIST, SPAWN_CORRUPT_TRIES)
      : null;
    return at || Spawner.spawnPos();
  }
  static spawnPos() {
    const ww = worldW(), wh = worldH();
    const side = Math.floor(RNG()*4);
    if (side===0) return [rand(0,ww), -20];
    if (side===1) return [ww+20, rand(0,wh)];
    if (side===2) return [rand(0,ww), wh+20];
    return [-20, rand(0,wh)];
  }
}

// ============================================================
//  Floating text (damage / tao popups)
// ============================================================
class FloatText {
  constructor(x,y,text,color){ this.x=x; this.y=y; this.text=text; this.color=color; this.life=0.8; this.dead=false; }
  update(dt){ this.y -= 28*dt; this.life-=dt; if(this.life<=0) this.dead=true; }
  draw(ctx){ ctx.save(); ctx.globalAlpha=clamp(this.life/0.8,0,1); ctx.fillStyle=this.color;
    ctx.font='bold 14px Segoe UI, sans-serif'; ctx.textAlign='center';
    ctx.fillText(this.text,this.x,this.y); ctx.restore(); }
}

// ============================================================
//  EntityPool — pre-allocated compacting pool (Phase 2: horde combat).
//  Replaces raw arrays to avoid GC pressure at 200+ entities.
//  Iterable (for…of), has `.length`, supports `.add()` / `.compact()` / `.reset()`.
// ============================================================
class EntityPool {
  constructor(maxSize) {
    this.max = maxSize;
    this.items = new Array(maxSize);
    this.count = 0;
  }

  // Append a live entity. Returns entity on success, null if pool is full.
  add(entity) {
    if (this.count >= this.max) return null;
    this.items[this.count++] = entity;
    return entity;
  }

  // Sweep dead entities to the end via write-pointer compaction.
  // Stable order: alive entities keep their relative order.
  compact() {
    let w = 0;
    for (let r = 0; r < this.count; r++) {
      const e = this.items[r];
      if (!e.dead) {
        if (w !== r) this.items[w] = e;
        w++;
      }
    }
    this.count = w;
  }

  // Kill all entities (set count to 0, no destructors needed).
  reset() { this.count = 0; }

  // for…of iteration over the live range [0, count). One iterator + ONE result
  // object per loop: the result is mutated and re-returned by next() (legal for
  // a custom iterator; for…of never retains it). A fresh {value, done} per
  // element was the biggest GC source in the sim (~14% of headless step time).
  // Hot loops in Game.update use index form instead and skip this entirely.
  [Symbol.iterator]() {
    let i = 0;
    const self = this;
    const res = { value: undefined, done: false };
    return {
      next() {
        if (i < self.count) { res.value = self.items[i++]; res.done = false; return res; }
        res.value = undefined; res.done = true; return res;
      },
    };
  }

  // Compat: .length reads like an array (director.js, telemetry.js)
  get length() { return this.count; }
}

// ============================================================
//  NullView — default UI delegate. Headless / Node / Worker use this;
//  the browser Shell supplies a real view that drives the DOM.
// ============================================================
const NullView = {
  showScreen() {}, renderTree() {}, updateHud() {},
  presentVictory() {}, presentGameOver() {}, updateTitleBests() {}, render() {},
};

// ============================================================
//  Game — DOM-FREE simulation core.
//  Owns state + the event bus + the step/update logic. Never touches the DOM:
//  all UI goes through this.view (NullView by default). The live rAF loop, the
//  fixed-timestep accumulator, rendering, input and UI live in the Shell.
// ============================================================
class Game {
  constructor(opts) {
    opts = opts || {};
    this.view = opts.view || NullView;
    this.headless = !!opts.headless;   // when true, no view callbacks fire from the loop

    // ---- event bus (telemetry / external observers) ----
    this._listeners = {};
    this.on   = (t, fn) => { (this._listeners[t] ||= []).push(fn); return this; };
    this.emit = (t, d)  => { const ls = this._listeners[t]; if (ls) for (let i=0;i<ls.length;i++) ls[i](d); };

    // ---- external control / headless seams ----
    this.controller = null;   // controller.tick(game, dt) runs each step (bot input)
    this._seed = null;        // seed THIS run used (recorded; read by token/telemetry)
    this._nextSeed = null;    // seed injected for the NEXT run (null = pick fresh)

    this.state = 'title';     // title | playing | tree | gameover | victory
    this.player = new Player();
    this.input = { keys:{}, mouseX:worldW()/2, mouseY:worldH()/2, firing:false,
                   toolSlot:-1, toolApply:false, weaponSlot:0 };
    this.weapon = 0;             // current weapon index (consumed from input each step)
    this.skills = {};
    SKILL_DEFS.forEach(d => this.skills[d.id] = 0);

    // entity pools (Phase 2: replace GC-heavy arrays with pre-allocated pools)
    this.enemyPool    = new EntityPool(256);
    this.shotPool     = new EntityPool(512);
    this.enemyShotPool = new EntityPool(512);
    this.floatPool    = new EntityPool(128);
    // backward-compat: for…of + .length work via pool's iterator + getter
    Object.defineProperty(this, 'enemies',    { get() { return this.enemyPool; }, enumerable: true, configurable: true });
    Object.defineProperty(this, 'shots',       { get() { return this.shotPool; }, enumerable: true, configurable: true });
    Object.defineProperty(this, 'enemyShots',  { get() { return this.enemyShotPool; }, enumerable: true, configurable: true });
    Object.defineProperty(this, 'floats',     { get() { return this.floatPool; }, enumerable: true, configurable: true });
    this.toSpawn = [];
    this.spawnTimer = 0;
    this.shake = 0;
    this.lastT = (typeof performance !== 'undefined' ? performance.now() : Date.now());

    // ---- zone control / territory tracking ----
    this.cleanPercent = 0;
    this._cleanHistory = [];       // rolling window for decaying average
    this._cleanHistoryTimer = 0;
    this._winCheckTimer = 0;
    this.treeOpen = false;         // T key toggles skill tree overlay
    this._corruptionRate = 1.0;    // multiplier from Director
    this._resourceTimer = 0;       // passive resource generation accumulator
    this._terraformTimer = 0;      // terraform cooldown tracker
    this._newAnchors = 0;          // counter for achievements
    this._purifiedTiles = 0;       // counter for achievements

    // ---- engagement systems (all optional / guarded; resolved from whichever
    //      global root exists — window in browser, self in worker, none in Node) ----
    const root = (typeof window !== 'undefined') ? window
               : (typeof self !== 'undefined') ? self : (typeof globalThis !== 'undefined' ? globalThis : {});
    this.amp = root.AMP ? root.AMP.create() : null;
    this.director = root.Director ? root.Director.create() : null;
    this.store = root.Store ? root.Store.load() : null;

    // ---- world grid (Phase 1: open-world terraforming) ----
    this.world = root.WorldGrid
      ? new root.WorldGrid(worldW() / (root.TILE_SIZE || 48), worldH() / (root.TILE_SIZE || 48), root.TILE_SIZE || 48)
      : null;

    // ---- resources & tools ----
    this.resources = { water: 100, biomass: 100, corruptionPct: 0 };
    this.toolSlot = -1;          // -1 = weapon mode, 0-5 = tool index
    this.toolCd = 0;             // seconds remaining on selected tool cooldown
    this.toolWorldPos = null;    // {col, row} for placement preview

    this.clock = 0;
    this.combo = 0;
    this.comboMult = 1;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this._lastKillClock = -1;
    this._multiKill = 0;
  }

  // Inject the seed for the NEXT run. Pass null (or omit) to let startRun pick a
  // fresh random one. The SINGLE seed entry point — replay, batch, daily, and the
  // URL path all funnel through here so there's never a second place fighting it.
  useSeed(seed) { this._nextSeed = (seed == null) ? null : (seed >>> 0); return this; }

  // ---- run / layer flow ----
  startRun() {
    // --- seed selection (determinism keystone) ---
    let seed = this._nextSeed;
    if (seed == null) seed = (Math.random() * 0x100000000) >>> 0;
    this._seed = seed >>> 0;
    this._nextSeed = null;
    if (typeof seedRNG === 'function') seedRNG(this._seed);

    // ---- world generation (deterministic — anchors placed here) ----
    if (this.world) this.world.generate(RNG);
    // reset resources for the new run
    this.resources.water = 100;
    this.resources.biomass = 100;
    this.resources.corruptionPct = this.world
      ? this.world.territory().corruption : 0;
    this.toolSlot = -1;
    this.toolCd = 0;
    this.treeOpen = false;
    this._cleanHistory = [];
    this._cleanHistoryTimer = 0;
    this._winCheckTimer = 0;
    this._resourceTimer = 0;
    this._corruptionRate = 1.0;
    this._newAnchors = 0;
    this._purifiedTiles = 0;
    this._guardianSpawned = false;
    this._shattering = false;      // Severance re-entry guard (see onKill)
    this.boss = null;
    this._pendingSpawns = [];

    this.emit('runStart', { seed: this._seed });
    this.player.reset();
    SKILL_DEFS.forEach(d => this.skills[d.id] = 0);
    this.player.applySkills(this.skills, false);
    this.clock = 0;
    this.bestCombo = 0;
    this.cleanPercent = this.world ? this.world.territory().clean / 100 : 0;
    if (this.amp) this.amp.reset();

    // Start in a single persistent world (no layer structure)
    this.enemyPool.reset(); this.shotPool.reset(); this.enemyShotPool.reset(); this.floatPool.reset();
    this.player.x = worldW()/2; this.player.y = worldH()/2;
    this.input.firing = false;
    this.input.weaponSlot = 0;
    this.weapon = 0;
    this.toSpawn = [];      // enemies spawn from corruption, not pre-built waves
    this.spawnTimer = 1.5;  // initial grace period before first spawns
    this.resetCombo();
    if (this.director) this.director.reset();
    this.state = 'playing';
    this.view.showScreen(null);
    this.emit('gameStart', { seed: this._seed });
  }

  // Skill tree overlay — toggle with T key
  toggleTree() {
    if (this.state === 'playing') {
      this.treeOpen = true;
      this.state = 'tree';
      this.view.renderTree(this);
      this.view.showScreen('treeScreen');
    } else if (this.state === 'tree') {
      this.treeOpen = false;
      this.state = 'playing';
      this.view.showScreen(null);
    }
  }

  // Descend from tree back to play (called by the "Close" / continue button)
  closeTree() {
    this.treeOpen = false;
    this.state = 'playing';
    this.view.showScreen(null);
    this.emit('treeClosed', {});
  }

  _checkWinCondition() {
    if (!this.world) return;
    const terr = this.world.territory();
    this.resources.corruptionPct = terr.corruption;
    this.cleanPercent = terr.clean / 100;

    // Decaying average of clean% over WIN_AVG_SEC
    this._cleanHistory.push({ t: this.clock, v: this.cleanPercent });
    // prune old entries
    while (this._cleanHistory.length && this.clock - this._cleanHistory[0].t > WIN_AVG_SEC) {
      this._cleanHistory.shift();
    }
    let sum = 0, totalWeight = 0;
    for (const entry of this._cleanHistory) {
      const age = this.clock - entry.t;
      const weight = Math.max(0, 1 - age / WIN_AVG_SEC);  // linear decay
      sum += entry.v * weight;
      totalWeight += weight;
    }
    const avgClean = totalWeight > 0 ? sum / totalWeight : this.cleanPercent;

    // Victory needs BOTH halves of the objective:
    //   1. every corruption anchor destroyed — they are the sources, and while
    //      one lives the map re-corrupts faster than you can purify it, and
    //   2. the clean average held above the threshold.
    // Clean% alone is not a goal: the map GENERATES at ~99% clean, so a bare
    // threshold test declared victory on the first frame of every run.
    const anchorsLeft = this.world.livingAnchors();
    if (anchorsLeft === 0 && avgClean >= WIN_THRESHOLD) {
      this.state = 'victory';
      this.emit('victory', { tao: this.player.tao, cleanPct: avgClean });
      this.view.presentVictory(this);
      return true;
    }
    // Lose: corruption consumed everything
    if (terr.corruption >= 95) {
      this.state = 'gameover';
      this.emit('gameOver', { reason: 'consumed', tao: this.player.tao });
      this.view.presentGameOver(this);
      return true;
    }
    return false;
  }

  gameOver() {
    this.state = 'gameover';
    this.emit('gameOver', { tao: this.player.tao, cleanPct: this.cleanPercent }); // telemetry finishes run first
    this.view.presentGameOver(this);
  }

  buyNode(def, el) {
    const lvl = this.skills[def.id];
    if (lvl >= def.max) return false;
    // A capstone stays shut until its category has been committed to.
    if (nodeLocked(def, this.skills)) {
      this.view.denyNode && this.view.denyNode(el);
      return false;
    }
    const cost = nodeCost(def, lvl);
    if (this.player.tao < cost) {
      this.view.denyNode && this.view.denyNode(el);
      return false;
    }
    this.player.tao -= cost;
    this.skills[def.id] = lvl + 1;
    this.player.applySkills(this.skills, def.id === 'vital'); // vitality heals on purchase
    this.emit('buy', { id: def.id, lvl: this.skills[def.id], cost });
    this.view.renderTree(this);
    return true;
  }

  // ---- main loop primitives ----
  // One simulation step: lets an attached controller act (in ANY state, so a bot
  // can press Begin / buy skills / descend / retry), then advances play.
  // One simulation step. The skill tree is a PAUSE: while state === 'tree'
  // update() does not run, so no sim time passes and no RNG is drawn. That is
  // why a replay token does not need to reproduce tree visits at all — only the
  // buys, each stamped with the playing-step ordinal it happened before.
  step(dt) {
    if (this.controller) this.controller.tick(this, dt);
    if (this.state === 'playing') this.update(dt);
  }

  // Tight fixed-dt loop for batch data collection (no render). The attached
  // controller is responsible for chaining runs across game-over.
  runHeadless(maxFrames = 36000, fixedDt = 1/60) {
    this.headless = true;
    this._stopHeadless = false;
    for (let i = 0; i < maxFrames && !this._stopHeadless; i++) this.step(fixedDt);
  }

  update(dt) {
    const p = this.player;
    // resolve tile constants at runtime (world.js loads after sim.js parse)
    const rt = _root();
    const TC = rt.TILE ? rt.TILE.CORRUPTION : 3;
    const TG = rt.TILE ? rt.TILE.GRASS : 0;
    // Aim quantization (D2) runs BEFORE the recorder seam, so what is recorded
    // is what is consumed. Everything downstream — Player.update, tool
    // targeting, the recorder — sees the same snapped value.
    quantizeAim(this.input, p.x, p.y);
    // recorder seam (replay.js): fires once per PLAYING step, BEFORE update reads
    // input, so it captures exactly the input this step consumes (A1: per step,
    // not per rAF frame). No-op unless a recorder is attached.
    if (this._onStep) this._onStep(this, dt);
    this.clock += dt;
    const ws = this.input.weaponSlot;
    this.weapon = (ws >= 0 && ws < WEAPON_DEFS.length) ? ws : 0;
    p.update(dt, this.input, this);

    if (this.amp) this.amp.sample(this, dt);
    if (this.director) this.director.update(this, dt);

    // ---- territory bookkeeping + win/loss check ----
    // territory() is an O(tiles) scan, so run it a few times a second rather
    // than every step. This is the ONLY writer of cleanPercent /
    // resources.corruptionPct after startRun; without it the HUD, the Director's
    // corruption pressure, telemetry and every territory achievement read a
    // value frozen at run start.
    this._winCheckTimer -= dt;
    if (this._winCheckTimer <= 0) {
      this._winCheckTimer = WIN_CHECK_INTERVAL;
      if (this._checkWinCondition()) return;
    }

    // ---- passive resource generation from held (clean) territory ----
    this._resourceTimer -= dt;
    if (this._resourceTimer <= 0) {
      this._resourceTimer = RESOURCE_INTERVAL;
      this._generateResources();
    }

    // ---- terraforming tool application ----
    if (this.toolSlot >= 0 && this.toolCd <= 0 && this.world && this.input.toolApply) {
      const tool = TOOLS[this.toolSlot];
      this.input.toolApply = false;  // consume the click whatever happens
      const [col, row] = tool ? this.world.coordToTile(this.input.mouseX, this.input.mouseY) : [-1, -1];
      if (tool && this.world.inBounds(col, row)) {
        const cur = this.world.getTile(col, row);
        const cost = this.toolCost(tool);          // Fortify discounts Barrier
        const sameTile = (cur === tool.tile && tool.id !== 'corrupt');
        const canAfford = !sameTile
          && this.resources.water   >= cost.water
          && this.resources.biomass >= cost.biomass
          && (!tool.healthCost || p.hp > tool.healthCost);
        if (canAfford) {
          this.resources.water   -= cost.water;
          this.resources.biomass -= cost.biomass;
          if (tool.healthCost) p.hurt(tool.healthCost);
          if (tool.gives && tool.gives.water)   this.resources.water   += tool.gives.water;
          if (tool.gives && tool.gives.biomass) this.resources.biomass += tool.gives.biomass;
          this.resources.water   = clamp(this.resources.water, 0, 200);
          this.resources.biomass = clamp(this.resources.biomass, 0, 200);

          this.world.setTile(col, row, tool.tile);
          this.toolCd = tool.cooldown;
          if (cur === TC && tool.tile !== TC) this._purifiedTiles++;

          if (tool.id === 'corrupt') this._spreadCorruption(col, row);

          // Purge: purifying has a chance to chain-clear adjacent corruption.
          // This used to live in a second block further down that could never
          // run — input.toolApply was already consumed by the time it was read.
          if (tool.id === 'purify' && this.skills.purge > 0) {
            if (RNG() < Math.min(0.9, 0.30 * this.skills.purge)) {
              for (const [nc, nr] of [[col-1,row],[col+1,row],[col,row-1],[col,row+1]]) {
                if (this.world.inBounds(nc, nr) && this.world.getTile(nc, nr) === TC) {
                  this.world.setTile(nc, nr, TG);
                  this._purifiedTiles++;
                  this.emit('terraform', { tool: 'purgeChain', col: nc, row: nr, tile: TG });
                }
              }
            }
          }
          this.emit('terraform', { tool: tool.id, col, row, tile: tool.tile });
        }
      }
    }
    // tool cooldown ticks down
    if (this.toolCd > 0) this.toolCd = Math.max(0, this.toolCd - dt);

    // ---- world tick: anchors, corruption spread, chain reactions ----
    if (this.world && typeof this.world.update === 'function') {
      const effects = this.world.update(dt, this, RNG);
      if (effects && effects.length) {
        for (const r of effects) {
          if (r.effect === 'explosion') {
            this.shake = Math.max(this.shake, 12);
            // damage nearby enemies
            const [wx, wy] = this.world.tileToWorld(r.colA, r.rowA);
            for (const e of this.enemies) {
              if (!e.dead && dist2(e.x, e.y, wx, wy) < 80 * 80) {
                e.hurt(25);
              }
            }
            // damage player if close
            if (dist2(p.x, p.y, wx, wy) < 80 * 80) {
              p.hurt(12);
            }
          }
          if (r.effect === 'steam') {
            this.shake = Math.max(this.shake, 4);
          }
          // Emit-only (experience plan item 13). The reactions the world runs
          // by itself — water unmaking corruption, steam off lava, the blast —
          // had no channel at all: the tile repainted and that was the whole
          // feedback. vfx/sfx subscribe; nothing here reads a listener back and
          // no RNG is drawn, so replay tokens are unchanged. corruptSpread is
          // deliberately excluded: it fires in bulk (MAX_SPREADS a sweep) and
          // the map already shows it spreading.
          if (r.effect !== 'corruptSpread')
            this.emit('reaction', { effect: r.effect, col: r.colA, row: r.rowA });
        }
      }
    }

    // combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.resetCombo();
    }

    // ---- spawn from corruption (replaces old wave-based spawn drip) ----
    if (this.world) {
      const dir = this.director;
      const cap = dir ? dir.difficulty.maxConcurrent : 20;
      const rt2 = _root();
      const CORRUPTION = rt2.TILE ? rt2.TILE.CORRUPTION : 3;
      const corrCount = this.world.countType(CORRUPTION);
      const anchorCount = this.world.livingAnchors();
      // spawn rate scales with corruption presence
      const pressure = Math.min(1, corrCount / (this.world.cols * this.world.rows * 0.15));
      // The +3 floor drops to 0 once every anchor is down: what is left of the
      // run is tending the ground back to 70% clean, and a floor kept feeding
      // it enemies out of a map with almost no corruption left to birth them.
      // Pressure still spawns while real corruption remains, so the coda is
      // quiet only once the work is nearly done, never free.
      //
      // anchorCount*1 (was *2): tuned when anchors died in seconds. With shield
      // gating they are long-lived objectives, and *2 meant +10 enemies for the
      // whole run on a 5-anchor map — corruption pressure already scales spawns.
      // (Tried dropping the term entirely as compensation for corruption-born
      // spawns, on the theory that an anchor's own blight now defends it: worth
      // +1 win in 40 at skill 0.6, i.e. nothing. Kept.)
      const floor = anchorCount === 0 ? 0 : 3;
      const targetCount = Math.round(floor + pressure * cap * 0.7 + anchorCount);

      // ---- chaos events (roadmap step 3): the Director arms them
      // deterministically (state + timers, no RNG); the sim executes here
      // because spawn positions/types draw RNG. Same call order every step,
      // so seeded replays reproduce chaos exactly.
      const chaos = dir && dir.consumeChaos ? dir.consumeChaos() : null;
      if (chaos) {
        const inten = dir.intensity;
        const diffLayer = Math.round(1 + pressure * 3);
        let spawned = 0;
        if (chaos.kind === 'surge') {
          const burst = 6 + Math.round(inten * 6);   // 6..12 at once
          for (let i = 0; i < burst; i++) {
            const roll = RNG();
            const type = roll > 0.85 ? 'hexagon' : roll > 0.6 ? 'square' : 'triangle';
            const [sx, sy] = Spawner.spawnPos();
            const e = new Enemy(type, sx, sy, diffLayer);
            e.maxHp = Math.max(1, Math.round(e.maxHp * dir.difficulty.hpScale));
            e.hp = e.maxHp;
            e.speed *= dir.difficulty.speedScale;
            if (this.enemies.add(e)) spawned++;
          }
        } else {                                     // elite: one big threat
          const roll = RNG();
          const type = roll < 0.5 ? 'square' : roll < 0.8 ? 'hexagon' : 'triangle';
          const [sx, sy] = Spawner.spawnPos();
          const e = new Enemy(type, sx, sy, diffLayer);
          e.elite = true;
          e.r *= 1.45;
          e.maxHp = Math.max(1, Math.round(e.maxHp * 3.2 * dir.difficulty.hpScale));
          e.hp = e.maxHp;
          e.speed *= 1.08 * dir.difficulty.speedScale;
          e.dmg = Math.round(e.dmg * 1.5);
          e.tao *= 4;
          if (this.enemies.add(e)) spawned++;
        }
        this.shake = Math.max(this.shake, 9);
        this.emit('chaos', { kind: chaos.kind, spawned, intensity: +inten.toFixed(2) });
      }

      if (this.enemies.length < Math.min(targetCount, cap)) {
        this.spawnTimer -= dt;
        const lo = dir ? dir.difficulty.spawnMin : 0.4;
        const hi = dir ? dir.difficulty.spawnMax : 1.2;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = rand(lo, hi);
          // pick enemy type: weighted roster keyed to corruption pressure.
          // ONE RNG draw per spawn regardless of which entries are open, so
          // the roster can grow without reshuffling every later draw.
          const type = Spawner.pickType(pressure, anchorCount, RNG());
          // born from a living corruption tile away from the player, else edge
          const [sx, sy] = Spawner.spawnFromCorruption(this.world, p.x, p.y);
          const diff = 1 + pressure * 3;  // effective difficulty for enemy scaling
          const e = new Enemy(type, sx, sy, Math.round(diff));
          if (dir) {
            e.maxHp = Math.max(1, Math.round(e.maxHp * dir.difficulty.hpScale));
            e.hp = e.maxHp;
            e.speed *= dir.difficulty.speedScale;
          }
          this.enemies.add(e);
        }
      }
    }

    // enemies (index loops: no iterator allocation on the hot path; count is
    // re-read each iteration so entities added mid-loop are visited, exactly
    // as the pool iterator does)
    const enemies = this.enemyPool, shots = this.shotPool, eshots = this.enemyShotPool, floats = this.floatPool;
    for (let i = 0; i < enemies.count; i++) {
      const e = enemies.items[i];
      e.update(dt, this);
      if (e.contactCd <= 0 && dist2(e.x,e.y,p.x,p.y) < (e.r+p.r)*(e.r+p.r)) {
        const before = p.hp;
        p.hurt(e.dmg); e.contactCd = 0.6;
        if (p.hp < before) {
          this.shake = Math.max(this.shake, 5);
          this.breakCombo();
          this.emit('contact', { dmg: e.dmg, etype: e.type, hp: p.hp });
        }
      }
    }

    // player shots vs enemies
    for (let si = 0; si < shots.count; si++) {
      const s = shots.items[si];
      s.update(dt, this);
      if (s.dead) continue;
      for (let ei = 0; ei < enemies.count; ei++) {
        const e = enemies.items[ei];
        if (e.dead) continue;
        if (s.hitSet && s.hitSet.has(e)) continue;   // a piercing shot hits each enemy once
        if (dist2(s.x,s.y,e.x,e.y) < (e.r+s.r)*(e.r+s.r)) {
          let dmg = s.dmg;
          const crit = p.crit > 0 && RNG() < p.crit;
          if (crit) dmg *= 2;
          const shieldMul = e.shieldMul(s.vx, s.vy);
          const blocked = shieldMul < 1;
          dmg *= shieldMul;
          e.hurt(dmg);
          if (s.pierce > 0) { s.pierce--; (s.hitSet || (s.hitSet = new Set())).add(e); }
          else s.dead = true;
          // first=false marks pierce follow-through hits so telemetry can keep
          // accuracy a true connect rate (hits/shots would exceed 1 otherwise)
          const first = !s.hitSet || s.hitSet.size <= 1;
          this.floats.add(new FloatText(
            e.x, e.y - e.r,
            blocked ? 'blocked' : crit ? Math.round(dmg) + '!' : Math.round(dmg),
            blocked ? '#7ae0ff' : crit ? '#ff5a5a' : '#ffe6b0'));
          this.emit('hit', { dmg, etype: e.type, killed: e.dead, crit, blocked, weapon: s.wep, first, x: e.x, y: e.y });
          if (e.dead) this.onKill(e);
          if (s.dead) break;
        }
      }
    }

    // ---- player shots vs corruption anchors ----
    if (this.world && this.world.anchors) {
      const anchors = this.world.anchors;
      for (let si = 0; si < shots.count; si++) {
        const s = shots.items[si];
        if (s.dead) continue;
        for (let ai = 0; ai < anchors.length; ai++) {
          const anchor = anchors[ai];
          if (anchor.dead) continue;
          const [ax, ay] = this.world.tileToWorld(anchor.col, anchor.row);
          const hitR = 36;  // anchor hit radius in world pixels
          if (dist2(s.x, s.y, ax, ay) < hitR * hitR) {
            const dealt = anchor.hurt(s.dmg); s.dead = true;
            // The Guardian wakes the first time the LAST anchor is struck —
            // once per run, spawned at the anchor's side so the final siege
            // is a fight, not a chip.
            if (!this._guardianSpawned && this.world.livingAnchors() === 1) this._spawnGuardian(anchor);
            // shielded hits float grey "RESIST" ticks so the purify-first gate
            // reads as a rule, not a bug
            const resisted = anchor.shield > 0.6;
            this.floats.add(new FloatText(
              ax, ay - 18,
              resisted ? 'RESIST' : Math.round(dealt),
              resisted ? '#8a8a9a' : '#b07ad6'));
            // x/y are emit-only (item 15): without them vfx bailed out of every
            // anchor hit, so the purify-first gate was audible and never visible.
            this.emit('hit', { dmg: dealt, target: 'anchor', tier: anchor.tier,
                               shield: anchor.shield, killed: anchor.dead, weapon: s.wep,
                               x: ax, y: ay, resisted });
            if (anchor.dead) {
              // clear corruption in radius around destroyed anchor. tier+4 (was
              // +2): with shield gating, each kill must claw back real map
              // control or a corrupted map death-spirals the water economy.
              const clearR = anchor.tier + 4;
              for (let dr = -clearR; dr <= clearR; dr++) {
                for (let dc = -clearR; dc <= clearR; dc++) {
                  const nc = anchor.col + dc, nr = anchor.row + dr;
                  if (this.world.inBounds(nc, nr) && this.world.getTile(nc, nr) === TC) {
                    this.world.setTile(nc, nr, TG);
                    this._purifiedTiles++;
                  }
                }
              }
              // major Essence drop
              const essence = anchor.tier * 15;
              this.player.tao += essence;
              this.floats.add(new FloatText(
                ax, ay - 36,
                '+' + essence + ' ☯ Anchor destroyed!',
                '#ffb454'));
              this.shake = Math.max(this.shake, 16);
              this.emit('anchorDestroyed', { col: anchor.col, row: anchor.row, tier: anchor.tier });
            }
            break;
          }
        }
      }
    }


    // enemy shots vs player
    for (let si = 0; si < eshots.count; si++) {
      const s = eshots.items[si];
      s.update(dt);
      if (s.dead) continue;
      if (dist2(s.x,s.y,p.x,p.y) < (p.r+s.r)*(p.r+s.r)) {
        const before = p.hp;
        p.hurt(s.dmg); s.dead = true;
        if (p.hp < before) {
          this.shake = Math.max(this.shake, 4);
          this.breakCombo();
          this.emit('playerHit', { dmg: s.dmg, hp: p.hp, src: s.src || (s.seed ? 'seed' : 'shot') });
        }
      }
    }

    for (let i = 0; i < floats.count; i++) floats.items[i].update(dt);

    // cleanup (pool compaction replaces GC-heavy .filter())
    this._flushSpawns();
    this.enemyPool.compact();
    this.shotPool.compact();
    this.enemyShotPool.compact();
    this.floatPool.compact();

    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt*30);

    // end condition: player death (corruption consumption handled in _checkWinCondition)
    if (p.hp <= 0) { this.gameOver(); return; }
  }

  onKill(e) {
    const p = this.player;

    // combo: clean-kill streak drives a Tao multiplier (rewards skilled play)
    this.combo++;
    this.comboTimer = 3.5;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    this.comboMult = Math.min(3, 1 + Math.floor(this.combo / 4) * 0.15);

    // Director income floor: a smaller field caps kill throughput, so an eased
    // player earns less Tao per second and can no longer buy the skills that
    // break anchor shields. taoScale (>= 1, and 1 at or above neutral) pays
    // that back per kill. Objective essence is untouched -- it is a one-off
    // reward, not throughput-limited.
    const taoScale = this.director ? this.director.difficulty.taoScale : 1;
    const gained = Math.max(1, Math.round(e.tao * this.comboMult * taoScale));
    p.tao += gained;
    const label = this.comboMult > 1 ? '+' + gained + ' ☯ ×' + this.comboMult.toFixed(2)
                                     : '+' + gained + ' ☯';
    this.floats.add(new FloatText(e.x, e.y, label, '#ffb454'));

    // multikill style flourish
    if (this.clock - this._lastKillClock < 0.3) this._multiKill++;
    else this._multiKill = 1;
    this._lastKillClock = this.clock;
    if (this._multiKill >= 2) {
      const tag = this._multiKill >= 4 ? 'FLOW' : this._multiKill === 3 ? 'TRIPLE!' : 'DOUBLE!';
      this.floats.add(new FloatText(e.x, e.y - 18, tag, '#ff8fb0'));
    }

    if (p.lifesteal > 0) { p.hp = clamp(p.hp + p.lifesteal, 0, p.maxHp); }

    // Severance (offense capstone): the kill goes through the crowd. ONE hop —
    // `_shattering` stops a chain from folding the whole field off a single
    // shot — and no RNG: the shock never crits, so the stream stays flat and a
    // capstone purchase cannot shift a replay's draw count. A warden's shield
    // still applies, measured from the corpse outward: it is a real direction.
    if (p.shatter > 0 && !this._shattering) {
      this._shattering = true;
      const r2 = SHATTER_RADIUS * SHATTER_RADIUS, pool = this.enemyPool;
      let struck = 0;
      for (let i = 0; i < pool.count; i++) {
        const o = pool.items[i];
        if (o === e || o.dead) continue;
        if (dist2(o.x, o.y, e.x, e.y) > r2) continue;
        const dmg = p.shatter * o.shieldMul(o.x - e.x, o.y - e.y);
        o.hurt(dmg);
        struck++;
        this.floats.add(new FloatText(o.x, o.y - o.r, Math.round(dmg) + '', '#ffd27a'));
        if (o.dead) this.onKill(o);
      }
      this._shattering = false;
      this.emit('shatter', { x: e.x, y: e.y, r: SHATTER_RADIUS, struck });
    }
    this.shake = Math.max(this.shake, this.combo >= 8 ? 5 : 3);
    this.emit('kill', { etype: e.type, elite: !!e.elite, boss: !!e.boss, tao: gained, x: e.x, y: e.y, combo: this.combo });

    // splitter: sheds shards. Deferred to _flushSpawns so the pool is never
    // appended to mid-iteration (the shots loop is walking it right now).
    if (e.splitInto) {
      const base = rand(0, TAU);
      for (let i = 0; i < e.splitCount; i++) {
        const a = base + i * TAU / e.splitCount;
        const s = new Enemy(e.splitInto, e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, e.layer);
        s.color = e.color; s.contactCd = 0.3;
        this._pendingSpawns.push(s);
      }
    }
    if (e.boss) {
      this.boss = null;
      const bounty = 60;
      p.tao += bounty;
      this.floats.add(new FloatText(e.x, e.y - 30, 'THE KEEPER FALLS  +' + bounty + ' ☯', '#ffd27a'));
      this.shake = Math.max(this.shake, 14);
      this.emit('bossKilled', { x: e.x, y: e.y, bounty });
    }
  }

  _flushSpawns() {
    if (!this._pendingSpawns || !this._pendingSpawns.length) return;
    for (const s of this._pendingSpawns) this.enemies.add(s);
    this._pendingSpawns.length = 0;
  }

  _spawnGuardian(anchor) {
    this._guardianSpawned = true;
    const [ax, ay] = this.world.tileToWorld(anchor.col, anchor.row);
    const a = rand(0, TAU);
    const e = new Enemy('guardian', ax + Math.cos(a) * 90, ay + Math.sin(a) * 90, 1 + anchor.tier);
    // HP is budgeted against the player's CURRENT output so the fight lasts
    // about GUARDIAN_FIGHT_S of sustained fire whatever the build: a flat
    // number was a 5 s speed bump for a late build and a wall for an early one.
    const p = this.player;
    const dps = (p.power * p.projectiles / p.fireDelay) * (1 + p.crit);
    const hpScale = this.director ? this.director.difficulty.hpScale : 1;
    e.maxHp = Math.round(clamp(dps * GUARDIAN_FIGHT_S * 0.7, 700, 6000) * hpScale);
    e.hp = e.maxHp;
    e.color = '#ff5a7a';
    this._pendingSpawns.push(e);
    this.boss = e;
    this.shake = Math.max(this.shake, 12);
    this.emit('bossSpawn', { x: e.x, y: e.y, hp: e.maxHp });
  }

  // A spitter seed reached the ground: corrupt the tile under it (grass or
  // water only — never through obsidian/lava, and Rebirth resistance applies
  // like any other spread).
  seedLand(x, y) {
    if (!this.world) return;
    const [c, r] = this.world.coordToTile(x, y);
    if (!this.world.inBounds(c, r)) return;
    const rt = _root();
    const T = rt.TILE; if (!T) return;
    const t = this.world.getTile(c, r);
    if (t !== T.GRASS && t !== T.WATER) return;
    if (RNG() >= this.spreadResistanceAt(c, r)) return;
    this.world.setTile(c, r, T.CORRUPTION);
    this.emit('seedLand', { col: c, row: r, x, y });
  }

  // Rebirth: corruption spreads 25%/level more slowly within REBIRTH_RADIUS of
  // the player, so standing your ground actually holds ground. Returns a
  // multiplier in (0,1] applied to every spread roll — including the world's
  // own background spread and its anchors (world.js calls this through `game`).
  spreadResistanceAt(col, row) {
    const lvl = this.skills.rebirth || 0;
    if (!lvl || !this.world) return 1;
    const [wx, wy] = this.world.tileToWorld(col, row);
    if (dist2(wx, wy, this.player.x, this.player.y) > REBIRTH_RADIUS * REBIRTH_RADIUS) return 1;
    return Math.max(0.1, 1 - 0.25 * lvl);
  }

  // ---- passive resource income ----
  // Clean territory pays out; Siphon multiplies the yield. Without this the
  // economy was a one-way drain and terraforming ran dry after ~15 uses.
  _generateResources() {
    const clean = clamp(this.cleanPercent, 0, 1);
    const siphon = 1 + 0.5 * (this.skills.siphon || 0);
    const gain = (2 + 8 * clean) * siphon * RESOURCE_INTERVAL;
    this.resources.water   = clamp(this.resources.water   + gain, 0, 200);
    this.resources.biomass = clamp(this.resources.biomass + gain * 0.75, 0, 200);
  }

  // Resource cost of a tool AFTER skill discounts (Fortify cheapens Barrier).
  toolCost(tool) {
    const c = { water: tool.cost.water || 0, biomass: tool.cost.biomass || 0 };
    if (tool.id === 'wall') {
      const disc = Math.max(0.2, 1 - 0.20 * (this.skills.fortify || 0));
      c.water = Math.ceil(c.water * disc);
      c.biomass = Math.ceil(c.biomass * disc);
    }
    return c;
  }

  // ---- corruption spread helper ----
  _spreadCorruption(col, row) {
    if (!this.world) return;
    const neighbours = [
      [col-1,row], [col+1,row], [col,row-1], [col,row+1],
    ];
    for (const [nc, nr] of neighbours) {
      if (this.world.inBounds(nc, nr) && this.world.getTile(nc, nr) === 0 /*GRASS*/) {
        if (RNG() < 0.4 * this.spreadResistanceAt(nc, nr)) {
          this.world.setTile(nc, nr, 3 /*CORRUPTION*/);
          this.resources.corruptionPct = clamp(this.resources.corruptionPct + 1, 0, 100);
        }
      }
    }
  }

  resetCombo() { this.combo = 0; this.comboMult = 1; this.comboTimer = 0; this._multiKill = 0; }
  breakCombo() {
    if (this.combo >= 5) this.floats.add(new FloatText(this.player.x, this.player.y - 24, 'COMBO LOST', '#e07a5f'));
    this.resetCombo();
  }
}

// ============================================================
//  hashState — stable fingerprint of observable sim state, for determinism
//  regression tests (same seed + same inputs -> identical hash). FNV-1a over a
//  field digest. Same-engine (V8) FP is exact, so no tolerance needed here.
// ============================================================
function hashState(game) {
  let s = '';
  const p = game.player;
  s += 'P' + p.x.toFixed(4) + ',' + p.y.toFixed(4) + ',' + p.hp.toFixed(4) + ',' + p.tao + ';';
  s += 'C' + game.clock.toFixed(4) + 'K' + game.combo + 'S' + game.state + ';';
  s += 'Z' + (game.cleanPercent || 0).toFixed(4) + ';';
  // world tile digest + resources
  if (game.world && typeof game.world.digest === 'function') {
    s += 'W' + game.world.digest() + ';';
    s += 'R' + game.resources.water + ',' + game.resources.biomass + ',' + game.resources.corruptionPct + ';';
  }
  s += 'E';
  for (const e of game.enemies) s += e.x.toFixed(3) + ',' + e.y.toFixed(3) + ',' + e.hp.toFixed(3) + '|';
  s += ';s';
  for (const sh of game.shots) s += sh.x.toFixed(2) + ',' + sh.y.toFixed(2) + '|';
  s += ';es';
  for (const sh of game.enemyShots) s += sh.x.toFixed(2) + ',' + sh.y.toFixed(2) + '|';
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------- exports (browser window / worker self / Node module) ----------
const api = {
  Game, Projectile, Enemy, Player, Spawner, FloatText, NullView, EntityPool,
  seedRNG, resetRNG, seedFx, resetFx, rngCalls, hashState, mulberry32,
  rand, fxrand, clamp, dist2,
  SKILL_DEFS, nodeCost, nodeLocked, catLevels, CAPSTONE_REQ, SKILL_CATS, ALL_CATS, ENEMY_TYPES, HUES,
  DIVIDEND_DEPTH, DIVIDEND_CAP, DIVIDEND_SPLASH,
  TOOLS, TOOL_BY_ID, WEAPON_DEFS,
  VIEW_W, VIEW_H, WIN_THRESHOLD, TAU, SIM_VERSION,
  AIM_QUANT, AIM_DEADZONE, quantizeAim,
};
const root = (typeof window !== 'undefined') ? window
           : (typeof self !== 'undefined') ? self : (typeof globalThis !== 'undefined' ? globalThis : {});
for (const k in api) root[k] = api[k];
if (typeof module !== 'undefined' && module.exports) module.exports = api;

})();
