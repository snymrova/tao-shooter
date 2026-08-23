/* ============================================================================
 * test/balance-batch.js — seeded balance batches in plain Node.
 * ----------------------------------------------------------------------------
 * Runs bot-driven headless runs across skill levels and appends a markdown
 * report to balance-log.md, so balance work leaves a visible paper trail
 * (`tail -f balance-log.md` while a batch runs). Also appends a structured,
 * telemetry-enriched record to balance-data.json after each skill block —
 * open /dashboard.html (served over HTTP) to watch batches live; backfill
 * old markdown-only batches with `node test/backfill-balance-data.js`.
 *
 *   node test/balance-batch.js [--runs N] [--seed S] [--cap SECONDS]
 *                              [--skills 1.0,0.6,0.3] [--no-terraform]
 *                              [--label "why this batch ran"]
 *
 * One fresh Game per run (no cross-run state), seed = S + runIndex.
 * ========================================================================== */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const sim = require('../sim.js');
require('../world.js');
require('../amp.js');
require('../director.js');
require('../bot.js');
require('../telemetry.js');

const { Game } = sim;
const Bot = globalThis.Bot;
const Telemetry = globalThis.Telemetry;

// ---- args ----
const argv = process.argv.slice(2);
function arg(name, dflt) {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] != null ? argv[i + 1] : dflt;
}
const RUNS = +arg('runs', 10);
const SEED = +arg('seed', 1);
const CAP_S = +arg('cap', 300);
const SKILLS = String(arg('skills', '1.0,0.6,0.3')).split(',').map(Number);
const TERRAFORM = argv.indexOf('--no-terraform') < 0;
const LABEL = arg('label', '');
const LOG = path.join(__dirname, '..', 'balance-log.md');

function runOne(seed, skill) {
  const game = new Game({ headless: true });
  Telemetry.attach(game);
  game.controller = new Bot({ skill, terraform: TERRAFORM });
  game.useSeed(seed);
  game.state = 'title';
  const capFrames = Math.round(CAP_S * 60);
  let frames = 0;
  for (; frames < capFrames; frames++) {
    game.step(1 / 60);
    Telemetry.frame(game, 1 / 60);
    if (game.state === 'gameover' || game.state === 'victory') break;
  }
  // timeout: close the telemetry record so mastery etc. are computed
  if (Telemetry.current) Telemetry._finishRun('timeout', {});
  const tr = Telemetry.runs[Telemetry.runs.length - 1] || {};
  const bs = tr.botStats || {};
  const anchorsLeft = game.world ? game.world.livingAnchors() : -1;
  const anchorsTotal = game.world ? game.world.anchors.length : -1;
  return {
    seed,
    result: game.state === 'victory' ? 'win'
          : game.state === 'gameover' ? 'death' : 'timeout',
    t: game.clock,
    clean: game.cleanPercent,
    anchorsLeft,
    anchorsTotal,
    // telemetry enrichment (the dashboard reads these; md report is unchanged)
    mastery: tr.mastery, rank: tr.rank,
    acc: tr.accuracy, surv: tr.survival,
    peakEAPM: bs.peakEAPM, kpm: tr.killsPerMin,
    avgInt: tr.frames ? +(bs.sumIntensity / tr.frames).toFixed(3) : null,
    hiInt: tr.frames ? +(bs.framesIntensityHigh / tr.frames).toFixed(3) : null,
    peakEnemies: bs.peakEnemies,
    dodges: bs.dodges,
    chaos: tr.chaos ? (tr.chaos.surges || 0) + (tr.chaos.elites || 0) : null,
  };
}

// ---- JSON sidecar (balance-data.json) ----
// Structured twin of the markdown report, consumed by dashboard.html (which
// polls it, so a running batch shows up skill-block by skill-block). The md
// stays the human paper trail; this stays the machine one.
const DATA = path.join(__dirname, '..', 'balance-data.json');
function appendBatchJson(batch) {
  let all = [];
  try { all = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) { /* first write */ }
  const i = all.findIndex((b) => b.id === batch.id);
  if (i >= 0) all[i] = batch; else all.push(batch);
  fs.writeFileSync(DATA, JSON.stringify(all));
}

function fmt(n, d) { return Number(n).toFixed(d == null ? 1 : d); }

const startedAt = new Date().toISOString().replace('T', ' ').slice(0, 19);
let out = '\n## Batch ' + startedAt +
  (LABEL ? ' — ' + LABEL : '') + '\n\n' +
  '`runs=' + RUNS + ' seed=' + SEED + ' cap=' + CAP_S + 's terraform=' + TERRAFORM +
  ' skills=' + SKILLS.join(',') + '`\n\n';

const batchRec = {
  id: startedAt,
  ts: startedAt,
  label: LABEL,
  simVersion: globalThis.SIM_VERSION != null ? globalThis.SIM_VERSION : null,
  params: { runs: RUNS, seed: SEED, cap: CAP_S, terraform: TERRAFORM, skills: SKILLS },
  skills: [],
};

for (const skill of SKILLS) {
  Telemetry.reset();
  const rows = [];
  for (let i = 0; i < RUNS; i++) rows.push(runOne(SEED + i, skill));
  batchRec.skills.push({ skill, runs: rows });
  appendBatchJson(batchRec);
  const wins = rows.filter(r => r.result === 'win');
  const deaths = rows.filter(r => r.result === 'death');
  const winTimes = wins.map(r => r.t).sort((a, b) => a - b);
  const med = winTimes.length ? winTimes[winTimes.length >> 1] : NaN;
  out += '### skill=' + skill + ' — win ' + wins.length + '/' + rows.length +
    ' (deaths ' + deaths.length + ', timeouts ' +
    (rows.length - wins.length - deaths.length) + ')' +
    (winTimes.length
      ? ' | win time min/med/max ' + fmt(winTimes[0]) + '/' + fmt(med) + '/' +
        fmt(winTimes[winTimes.length - 1]) + 's'
      : '') + '\n\n';
  out += '| seed | result | t (s) | clean% | anchors left |\n';
  out += '|---|---|---|---|---|\n';
  for (const r of rows) {
    out += '| ' + r.seed + ' | ' + r.result + ' | ' + fmt(r.t) + ' | ' +
      fmt(r.clean * 100) + ' | ' + r.anchorsLeft + '/' + r.anchorsTotal + ' |\n';
  }
  out += '\n';
  process.stdout.write(out.split('###').pop().split('\n')[0] + '\n');
}

if (!fs.existsSync(LOG)) {
  fs.writeFileSync(LOG,
    '# balance-log.md — batch telemetry paper trail\n' +
    'Appended by `node test/balance-batch.js`. Newest at the bottom.\n');
}
fs.appendFileSync(LOG, out);
console.log('appended to ' + LOG);
