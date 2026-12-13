// A B-roll clip whose file is gone (renamed, moved or deleted outside Studio) was left out of the board, the quick preview and the
// render without a word (kit/studio/broll-run.mjs applyLane skips it with a log line). Take 2, 12-12: a Vault item renamed by hand
// lost card 7's full B-roll everywhere, and nobody was told. Now the render refuses first and says which clip, at what time.
// Run: node --test test/broll-missing.test.mjs   (no ffmpeg, no Chrome)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'broll-missing-')), LIB = join(STATE, 'lib'), JOB = 'broll-missing-' + process.pid;
process.env.STUDIO_DIR = join(STATE, 'studio'); process.env.STUDIO_BROLL_LIBRARY = LIB;
const { goneClips } = await import('../kit/studio/broll-run.mjs'), { renderPreflight } = await import('../kit/studio/render-preflight.mjs');
const BR = await import('../kit/studio/broll.mjs'), C = await import('../kit/studio/core.mjs');
const SAY = /^The B-roll clip at 17\.8 s is missing: gone\.mp4\. Put the file back or pick another clip there\.$/;
test.after(() => { rmSync(STATE, { recursive: true, force: true }); for (const x of [join('jobs', JOB), join('inbox', 'studio', JOB)]) rmSync(join(ROOT, x), { recursive: true, force: true }); });

test('a placed clip with no file is named with its time; one that is there says nothing', () => {
  const here = join(STATE, 'here.mp4'); writeFileSync(here, 'x');
  const said = goneClips({ inserts: [{ at: 9.89, file: here, place: 'top' }, { at: 17.8, file: join(STATE, 'gone.mp4'), place: 'full' }] });
  assert.equal(said.length, 1); assert.match(said[0], SAY);
  assert.deepEqual([goneClips(null), goneClips({ inserts: [] })], [[], []]);
});

test('the render preflight refuses before anything else when a clip is gone', () => {
  mkdirSync(join(ROOT, 'jobs', JOB, 'build'), { recursive: true }); writeFileSync(join(ROOT, 'jobs', JOB, 'build', 'cut.json'), '{}');
  const checks = { needFor: () => null, checkTranscript: () => {}, syncLane: () => {} };
  assert.throws(() => renderPreflight({ job: JOB }, true, null, { ...checks, laneGone: () => ['The B-roll clip at 17.8 s is missing: gone.mp4. Put the file back or pick another clip there.'] }), e => e.code === 409 && SAY.test(e.message));
  rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true });
});

// the real server: a drafted job with a Vault clip on a full slot, then the clip's file is deleted, as a hand rename leaves it
test('Render on the real server says the clip is missing, with its time, instead of rendering without it', async () => {
  const take = `inbox/studio/${JOB}/take.mp4`, dir = process.env.STUDIO_DIR; mkdirSync(dirname(join(ROOT, take)), { recursive: true }); mkdirSync(dir, { recursive: true });
  const body = Buffer.alloc(40e3); body.writeUInt32BE(32, 0); body.write('ftypisom', 4); writeFileSync(join(ROOT, take), body);
  const src = join(STATE, 'gone.mp4'); writeFileSync(src, Buffer.concat([body, Buffer.alloc(16, 7)]));
  const clip = BR.add(src, { name: 'gone.mp4', title: 'a clip renamed by hand', source: 'agent', madeFor: JOB });
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ ...C.defaultState(), job: JOB, footage: [take], asIs: true, broll: { [JOB]: { slots: { 1: { clip: clip.id, place: 'full' } } } } }));
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs' } });
  try {
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
    const post = (p, b = {}) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    assert.equal((await post('/api/draft')).status, 202);
    for (let i = 0; i < 300 && ((await (await fetch(url + '/api/state')).json()).task || {}).status !== 'done'; i++) await new Promise(r => setTimeout(r, 100));
    const plan = JSON.parse(readFileSync(join(ROOT, 'jobs', JOB, 'build', 'cut.json'), 'utf8')); assert.ok(plan, 'drafted');
    // with the file there, Render goes on to its next check (here the storyboard stop): never refused for a missing clip
    assert.ok(isAbsolute(BR.pathOf(clip)), 'the Vault hands out absolute paths, so the check does not depend on where Studio was started');
    const ok = await (await post('/api/render')).json(); assert.doesNotMatch(String(ok.error || ''), /B-roll clip/, JSON.stringify(ok)); assert.ok(ok.error, 'stopped by a later check, not rendering: ' + JSON.stringify(ok));
    rmSync(BR.pathOf(clip)); assert.ok(!existsSync(BR.pathOf(clip)));
    const r = await post('/api/render'), j = await r.json();
    assert.equal(r.status, 409, JSON.stringify(j)); assert.match(j.error, /^The B-roll clip at \d+\.\d s is missing: gone\.mp4\. Put the file back or pick another clip there\.$/);
  } finally { srv.kill(); }
});
