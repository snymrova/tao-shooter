/* ==========================================================================
 *  studio/chrome.js — launch and dispose of a headless Chrome for rendering.
 *
 *  Flags, and why each one is here:
 *    --headless=new            the modern headless, which has WebCodecs
 *    --autoplay-policy=...     no user gesture exists in a render, and the
 *                              audio graph must be allowed to build
 *    --disable-gpu             a SOFTWARE encoder and a software canvas. This
 *                              is not a compatibility crutch: it is what makes
 *                              two renders of the same token come out the
 *                              same bytes on two different machines. A GPU
 *                              encoder's output is a property of the GPU.
 *    --hide-scrollbars         they would be composited into the frames
 *    --force-device-scale...   the studio owns pixel size, not the display
 *    --mute-audio              audio is rendered offline, never played
 * ========================================================================== */
'use strict';
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { httpJson } = require('./cdp.js');

const CANDIDATES = [
  process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

function findChrome() {
  for (const c of CANDIDATES) if (c && fs.existsSync(c)) return c;
  try { return execSync('which google-chrome chromium 2>/dev/null | head -1').toString().trim() || null; } catch (e) { return null; }
}

/** Launch headless Chrome on a free debugging port. Resolves { port, kill() }. */
async function launch(opts) {
  const o = opts || {};
  const bin = o.bin || findChrome();
  if (!bin) throw new Error('studio: no Chrome found. Set CHROME_PATH.');
  const port = o.port || (9400 + Math.floor(Math.random() * 500));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tao-studio-'));
  const args = [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--no-sandbox',
    '--autoplay-policy=no-user-gesture-required', '--mute-audio',
    '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--disable-dev-shm-usage',
    `--window-size=${o.width || 1280},${o.height || 800}`,
  ].concat(o.args || []);
  args.push(o.url || 'about:blank');

  const proc = spawn(bin, args, { stdio: o.verbose ? 'inherit' : 'ignore' });
  const kill = () => {
    try { proc.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  };
  process.once('exit', kill);

  const deadline = Date.now() + 20000;
  for (;;) {
    try { await httpJson(port, '/json/version'); break; } catch (e) { /* still booting */ }
    if (proc.exitCode != null) { kill(); throw new Error('studio: Chrome exited (' + proc.exitCode + ')'); }
    if (Date.now() > deadline) { kill(); throw new Error('studio: Chrome never opened its debug port'); }
    await new Promise((r) => setTimeout(r, 120));
  }
  return { port, proc, kill, bin };
}

module.exports = { launch, findChrome };
