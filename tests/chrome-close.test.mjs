// A render ends when Chrome does. On a Mac, Chrome's crash reporter can outlive Chrome and hold its output open, and Playwright's
// close() waited for that output with no limit (a clean install's reel hung 45 minutes after its last frame). A stand-in Chrome
// leaves such a helper behind; a script that opens and closes it has to come back and end by itself.
// Run: node tests/chrome-close.test.mjs   (needs Chrome; says skip on Windows, where the stand-in, a shell script, cannot run)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findChrome } from '../kit/chrome.mjs';

if (process.platform === 'win32') { console.log('skip: the stand-in Chrome is a shell script'); process.exit(0); }
const HANG = 20; // seconds close() may take before the script gives up with code 3
const HELPER = "const p = require('child_process').spawn('sleep', ['90'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] }); p.unref(); require('fs').writeFileSync(process.argv[1], String(p.pid));";
const SCRIPT = `
  import { chromium } from 'playwright-core';
  const { findChrome } = await import(${JSON.stringify(new URL('../kit/chrome.mjs', import.meta.url).href)});
  const b = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'] });
  await b.newPage();
  setTimeout(() => process.exit(3), ${HANG}e3).unref();
  await b.close(); console.log('closed');`;

const d = mkdtempSync(join(tmpdir(), 'chrome-close-')), standIn = join(d, 'chrome'), pidFile = join(d, 'pid');
let helper = 0;
try {
  writeFileSync(standIn, `#!/bin/sh\n"${process.execPath}" -e "${HELPER}" "${pidFile}"\nexec "${findChrome()}" "$@"\n`, { mode: 0o755 });
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', SCRIPT], { cwd: new URL('..', import.meta.url), env: { ...process.env, CHROME_PATH: standIn }, encoding: 'utf8', timeout: 180e3 });
  helper = +(spawnSync('cat', [pidFile], { encoding: 'utf8' }).stdout || 0);
  assert.ok(helper > 0, 'the stand-in left no helper behind, so this proves nothing: ' + r.stderr);
  process.kill(helper, 0); // throws when the helper is gone: then nothing held the output open
  assert.equal(r.status, 0, `the script did not end by itself (3 = close() still waiting after ${HANG} s): ${r.status} ${r.signal || ''} ${r.stderr}`);
  assert.match(r.stdout, /closed/);
  console.log('ok a script ends when Chrome does, with a helper still holding its output');
} finally {
  if (helper) try { process.kill(helper); } catch {}
  rmSync(d, { recursive: true, force: true });
}
