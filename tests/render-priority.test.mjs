// Studio's drafts and renders run below the person's own programs (fleet 15: a render at normal priority on the machine Will watches the preview on
// may starve its playback; he ran the whole Studio server at BelowNormal by hand). kit/render-priority.cjs lowers each step Studio starts
// (kit/studio/server.mjs runs reel.cjs, fx.cjs and the rest through it); what that step starts (ffmpeg, Chrome, Python) inherits it.
// STUDIO_PRIORITY=normal leaves them as they are. No server.
// Run: node tests/render-priority.test.mjs
import assert from 'assert';
import { spawn } from 'child_process';
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import os from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), RP = require('../kit/render-priority.cjs');
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok ' + name); };
const child = () => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' });
const mine = os.getPriority();
await ok('a step Studio starts runs below normal, and what it starts after that inherits it', async () => {
  const p = child(); try { assert.strictEqual(RP.lower(p.pid), true); assert.ok(os.getPriority(p.pid) >= os.constants.priority.PRIORITY_BELOW_NORMAL && os.getPriority(p.pid) >= mine, `nice ${os.getPriority(p.pid)} (ours ${mine})`); } finally { p.kill(); }
});
await ok('STUDIO_PRIORITY=normal leaves it as it is', async () => {
  const p = child(); process.env.STUDIO_PRIORITY = 'normal'; try { assert.strictEqual(RP.lower(p.pid), false); assert.strictEqual(os.getPriority(p.pid), mine); } finally { delete process.env.STUDIO_PRIORITY; p.kill(); }
});
await ok('the step runner uses it', () => { assert.ok(/RP\.lower\(p\.pid\)/.test(readFileSync(join(KIT, 'studio', 'server.mjs'), 'utf8'))); });
console.log(`\n${n} render priority tests passed`);
