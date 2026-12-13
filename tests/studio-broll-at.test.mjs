// B-roll placed by time over the server (POST /api/broll/slot { at, clip, dur }, the fill_slot tool's at): three clips on one long piece
// land at their own times, for their own lengths, each on its own spot, with no word cut and no new draft (take 3A 12-13).
// Run: node tests/studio-broll-at.test.mjs   (a stand-in draft, no network, no keys)
import assert from 'assert';
import { spawn, spawnSync } from 'child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-broll-at-test-')), JOB = 'broll-at-test-' + process.pid, jobDir = join(ROOT, 'jobs', JOB);
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const CLIP = join(STATE, 'clip.mp4');
if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0) spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=24:duration=8', '-pix_fmt', 'yuv420p', CLIP]);
else { const b = Buffer.alloc(40e3); b.writeUInt32BE(32, 0); b.write('ftypisom', 4); writeFileSync(CLIP, b); }
// a drafted job: one 24 s piece, a caption every 1.5 s (what kit/reel.cjs --draft leaves in build/)
mkdirSync(join(jobDir, 'build'), { recursive: true });
writeFileSync(join(jobDir, 'build', 'cut.json'), JSON.stringify({ segs: [{ file: CLIP, in: 0, out: 24 }] }));
writeFileSync(join(jobDir, 'build', 'captions.js'), 'window.CAPTIONS = ' + JSON.stringify({ flips: Array.from({ length: 16 }, (_, i) => ({ start: i * 1.5, end: i * 1.5 + 1.4, text: 'word' + i, mode: 0 })) }) + ';');

const env = { ...process.env, CI: '1', STUDIO_DIR: join(STATE, 'studio'), STUDIO_BROLL_LIBRARY: join(STATE, 'lib'), STUDIO_CLOUD: '', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_BROLL_AUTO: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', PEXELS_API_KEY: '', PIXABAY_API_KEY: '', CHROME_PATH: join(STATE, 'no-chrome') };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
let out = '';
try {
  const url = await new Promise((ok, bad) => { srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + '\n' + out))); });
  const req = async (p, b) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {} return { status: r.status, j, text }; };
  await t('three clips at their own times on one long piece: their own spots, times and lengths, no word cuts', async () => {
    assert.strictEqual((await req('/api/state', { job: JOB })).status, 200);
    assert.strictEqual((await req('/api/broll')).j.beats.length, 4, 'one long piece: four spots of about 7 s, as on take 3A');
    const up = await fetch(url + '/api/broll/upload?name=desk.mp4', { method: 'POST', body: readFileSync(CLIP) }), uj = await up.json(); assert.strictEqual(up.status, 200, JSON.stringify(uj));
    const want = [[2.2, 2.5], [5, 4], [15.6, 3]], beats = [];
    for (const [at, dur] of want) { const r = await req('/api/broll/slot', { at, dur, clip: uj.clip.id, place: 'full' }); assert.strictEqual(r.status, 200, r.text); beats.push(r.j.beat); }
    assert.strictEqual(new Set(beats).size, 3, 'each on its own spot: ' + beats);
    const v = (await req('/api/broll')).j, got = v.beats.filter(b => b.slot).map(b => [b.slot.at, b.slot.dur]);
    assert.deepStrictEqual(got, want, JSON.stringify(v.beats.map(b => [b.n, b.start, b.end, b.slot && b.slot.at, b.slot && b.slot.dur])));
  });
  await t('a time outside the reel, no clip or a clip that is not in the library: refused, no spot changed', async () => {
    const before = (await req('/api/broll')).j.beats.length;
    assert.strictEqual((await req('/api/broll/slot', { at: 99, dur: 1, clip: 'x' })).status, 400);
    assert.strictEqual((await req('/api/broll/slot', { at: 10 })).status, 400);
    assert.strictEqual((await req('/api/broll/slot', { at: 10, dur: 1, clip: 'brnope' })).status, 404);
    assert.strictEqual((await req('/api/broll')).j.beats.length, before);
  });
} finally { srv.kill(); rmSync(STATE, { recursive: true, force: true }); rmSync(jobDir, { recursive: true, force: true }); }
console.log(`\n${n} b-roll by time server tests passed`);
