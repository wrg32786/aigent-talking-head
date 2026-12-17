// The final picture in time chunks on Modal: opt-in, because it is billed (a cent or two). The synthetic reel of
// tests/cloud-render.test.mjs (no footage of anyone) is made whole here by kit/assemble.cjs and in 3 chunks on Modal CPU
// containers (kit/cloud/render-chunks.mjs), then held to the same limits: frame for frame by PSNR and SSIM, no frame
// repeated or dropped at a seam, every click of the sound on its flash, no gap or pop at a seam. Prints the times and
// the cost. Not in npm run check's list, and not a *.test.mjs, so neither the check nor the test shards run it.
// Run: env -u MODAL_TOKEN_ID -u MODAL_TOKEN_SECRET STUDIO_ALLOW_LIVE=1 STUDIO_CLOUD=modal node tests/cloud-render-live.mjs [--seconds 9]
// Exit 78 without STUDIO_ALLOW_LIVE=1, and exit 2 when the cloud is off or not set up (nothing was billed either way).
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import * as RC from '../kit/cloud/render-chunks.mjs';
import { compare, fixture, LIMITS } from './cloud-render.test.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const i = process.argv.indexOf('--seconds'), SECONDS = i > 0 ? +process.argv[i + 1] : 9;
// a shell with STUDIO_CLOUD=modal set is not consent to a bill: a reviewer ran this on 12-16
if (process.env.STUDIO_ALLOW_LIVE !== '1') { console.log('refused: this test is billed on Modal. Set STUDIO_ALLOW_LIVE=1 to run it.'); process.exit(78); }
const st = createRequire(import.meta.url)('../kit/cloud/index.cjs').status(process.env.PYTHON);
if (!st.on) { console.log(`skipped: the cloud is not on (${st.why || 'STUDIO_CLOUD=modal turns it on'})`); process.exit(2); }

const dir = mkdtempSync(join(tmpdir(), 'cloud-render-live-')), build = join(dir, 'build');
try {
  const cut = fixture(build, SECONDS), env = { ...process.env, BASE: 'base.mp4', STUDIO_CLOUD: 'off' };
  for (const k of ['NOSFX', 'NOBED', 'REEL_EFFORT', 'OVL_OFF']) delete env[k];
  let t = Date.now();
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), join(dir, 'whole.mp4')], { cwd: build, env, stdio: 'pipe' });
  const here = (Date.now() - t) / 1000, plan = RC.plan(cut, { seconds: SECONDS / 3 });
  t = Date.now();
  const r = await RC.render({ build, out: join(dir, 'chunked.mp4'), env, seconds: SECONDS / 3, min: 0, run: RC.cloudRun });
  assert.ok(r.ok, JSON.stringify(r));
  const got = compare(join(dir, 'whole.mp4'), join(dir, 'chunked.mp4'), plan.chunks, dir);
  console.log(JSON.stringify({ limits: LIMITS, ...got, wholeHere_s: +here.toFixed(1), cloud_s: +((Date.now() - t) / 1000).toFixed(1), upload_s: r.upload_s, slowest_chunk_s: r.slowest_chunk_s, container_s: r.container_s, usd: r.usd }, null, 1));
  console.log('cloud render live test passed');
} finally { rmSync(dir, { recursive: true, force: true }); }
