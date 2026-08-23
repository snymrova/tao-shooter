/* ============================================================================
 * test/backfill-balance-data.js — one-shot: parse balance-log.md into
 * balance-data.json so dashboard.html can chart batches that predate the JSON
 * sidecar. Historical rows only carry outcome fields (no telemetry columns —
 * those didn't exist yet). Existing JSON entries with the same id win; safe to
 * re-run any time.
 *
 *   node test/backfill-balance-data.js
 * ========================================================================== */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const LOG = path.join(__dirname, '..', 'balance-log.md');
const DATA = path.join(__dirname, '..', 'balance-data.json');

const md = fs.readFileSync(LOG, 'utf8');
const batches = [];
let batch = null, block = null;

for (const line of md.split('\n')) {
  let m = line.match(/^## Batch (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)(?: — (.*))?$/);
  if (m) {
    batch = { id: m[1], ts: m[1], label: m[2] || '', simVersion: null, params: {}, skills: [] };
    batches.push(batch);
    block = null;
    continue;
  }
  if (!batch) continue;
  m = line.match(/^`runs=(\d+) seed=(\d+) cap=(\d+)s terraform=(\w+) skills=([\d.,]+)`/);
  if (m) {
    batch.params = {
      runs: +m[1], seed: +m[2], cap: +m[3],
      terraform: m[4] === 'true',
      skills: m[5].split(',').map(Number),
    };
    continue;
  }
  m = line.match(/^### skill=([\d.]+)/);
  if (m) {
    block = { skill: +m[1], runs: [] };
    batch.skills.push(block);
    continue;
  }
  m = line.match(/^\| (\d+) \| (win|death|timeout) \| ([\d.]+) \| ([\d.]+) \| (-?\d+)\/(-?\d+) \|/);
  if (m && block) {
    block.runs.push({
      seed: +m[1], result: m[2], t: +m[3], clean: +m[4] / 100,
      anchorsLeft: +m[5], anchorsTotal: +m[6],
    });
  }
}

let existing = [];
try { existing = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) { /* none yet */ }
const byId = new Map(existing.map((b) => [b.id, b]));
let added = 0;
for (const b of batches) {
  if (!byId.has(b.id)) { byId.set(b.id, b); added++; }
}
const all = [...byId.values()].sort((a, b) => a.ts < b.ts ? -1 : 1);
fs.writeFileSync(DATA, JSON.stringify(all));
console.log(`parsed ${batches.length} batches from balance-log.md, added ${added} new; ` +
  `balance-data.json now holds ${all.length}`);
