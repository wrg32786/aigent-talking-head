// The real server: a video cut in HyperFrames whose part has no render yet. Render must say so, not render the bare draft
// (found while making a real ad, 12-19: Render's reel-v1 left out every HyperFrames graphic). See kit/studio/cut-reel.mjs.
// Run: node --test test/cut-reel-server.test.mjs   (no ffmpeg, no Chrome)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'cut-reel-server-')), JOB = 'cut-reel-server-' + process.pid;
process.env.STUDIO_DIR = join(STATE, 'studio');
const C = await import('../kit/studio/core.mjs');
test.after(() => { rmSync(STATE, { recursive: true, force: true }); for (const x of [join('jobs', JOB), join('inbox', 'studio', JOB)]) rmSync(join(ROOT, x), { recursive: true, force: true }); });

test('Render on the real server refuses a HyperFrames cut with an unrendered part, and names it', async () => {
  const take = `inbox/studio/${JOB}/take.mp4`, dir = process.env.STUDIO_DIR; mkdirSync(dirname(join(ROOT, take)), { recursive: true }); mkdirSync(dir, { recursive: true });
  const body = Buffer.alloc(40e3); body.writeUInt32BE(32, 0); body.write('ftypisom', 4); writeFileSync(join(ROOT, take), body);
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ ...C.defaultState(), job: JOB, footage: [take], asIs: true }));
  const hf = join(ROOT, 'jobs', JOB, 'assets', 'hyperframes'); mkdirSync(join(hf, 'signs'), { recursive: true });
  writeFileSync(join(hf, 'signs', 'index.html'), '<div id="root" data-composition-id="signs" data-start="0" data-duration="3" data-width="1080" data-height="1920"></div>');
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs' } });
  try {
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
    const render = async () => { const r = await fetch(url + '/api/render', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return { status: r.status, ...(await r.json()) }; };
    // no cut named yet: Render goes its usual way (here another check stops it), never this refusal
    const before = await render(); assert.doesNotMatch(String(before.error || ''), /HyperFrames/, JSON.stringify(before).slice(0, 300));
    writeFileSync(join(hf, 'cut.json'), JSON.stringify({ parts: [{ composition: 'signs', at: 0 }] }));
    const j = await render();
    assert.equal(j.status, 409, JSON.stringify(j).slice(0, 300));
    assert.match(j.error, /^signs has no render\. The board shows this video's HyperFrames cut and Render makes the reel from it: render signs with hyperframes_render first\.$/);
  } finally { srv.kill(); }
});
