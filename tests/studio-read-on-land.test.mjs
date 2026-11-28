// The words are read as soon as footage lands (v1.32.0 retest: in six of six runs nothing was read until a button was
// pressed, and a first-timer who went straight on rendered a 37 s take untrimmed). No Chrome, keys or network (a
// stand-in transcriber, reel and teardown):
// - a take that lands is read by itself and our clips are found (the rules), with no click on the Cut step
// - a Draft pressed before that is done waits for the clips and then drafts from them, never from the whole take
// - a read waits behind a reference that is being read, then runs
// - several takes: the words are read, the clips stay yours to find (the draft uses every take)
// - My clips are already trimmed: the clips we found go and the draft uses the files whole; STUDIO_AUTOREAD=0 switches the read off
// Run: node tests/studio-read-on-land.test.mjs   (needs ffmpeg)
import assert from 'assert';
import { spawn, execFileSync } from 'child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('skip the read-on-land tests (needs ffmpeg)'); process.exit(0); }

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TMP = mkdtempSync(join(tmpdir(), 'studio-read-on-land-'));
process.env.STUDIO_DIR = join(TMP, 'core');
const C = await import('../kit/studio/core.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out'); await wait(100); } };

// a 9 s take: tone bursts are the words, at the times the stand-in transcriber says
const SYN = join(TMP, 'syn.mp4'), REAL = [[1.0, 1.6], [1.75, 2.4], [3.3, 4.0], [4.1, 4.8], [6.0, 6.7], [6.8, 7.5]];
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x303840:s=360x640:r=12:d=9', '-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*200*t)*(${REAL.map(([a, b]) => `between(t,${a},${b})`).join('+')})':s=48000:d=9`,
  '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', SYN], { stdio: 'pipe' });
const TXW = join(TMP, 'words.json');
writeFileSync(TXW, JSON.stringify({ 'rol-take': { duration: 9, words: [[1.0, 1.6, 'One'], [1.75, 2.4, 'two.'], [3.3, 4.0, 'Three'], [4.1, 4.8, 'four.'], [6.0, 6.7, 'Five'], [6.8, 7.5, 'six.']] } }));
const HOLD = join(TMP, 'hold'); mkdirSync(HOLD);

const jobs = [], servers = [];
// one Studio per case, each with its own session
async function studio(tag, { state = {}, env = {} } = {}) {
  const dir = join(TMP, tag), job = `rol-${tag}-${process.pid}`; mkdirSync(dir); jobs.push(job);
  const base = C.defaultState();
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ ...base, job, sound: { ...base.sound, sfx: 'off' }, music: { ...base.music, bed: 'none' }, ...state }));
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, FAKE_TX_WORDS: TXW, CI: '1', STUDIO_DIR: dir, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_AGENT_CLIENT: '',
    STUDIO_TX: 'tests/fixtures/fake-tx.mjs', FAKE_TX_DELAY: '400', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TEARDOWN: 'tests/fixtures/fake-teardown.mjs', STUDIO_BROLL_AUTO: '', ...env } });
  servers.push(srv);
  let out = '';
  const url = await new Promise((ok, bad) => { srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
  const api = async (p, b) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); j.status = r.status; return j; };
  const upload = async (name, kind = 'footage', q = '') => { const j = await (await fetch(`${url}/api/upload?kind=${kind}&name=${name}${q}`, { method: 'POST', body: readFileSync(SYN) })).json(); assert.ok(j.path, JSON.stringify(j).slice(0, 300)); return j.path; };
  const txOf = async rel => ((await api('/api/state')).state.tx || {})[rel] || null;
  return { job, api, upload, txOf, stop: () => srv.kill() };
}

try {
  await t('a take that lands is read by itself, and a Draft pressed at once waits for our clips', async () => {
    const S = await studio('one'), rel = await S.upload('rol-take.mp4');
    const d = await S.api('/api/draft', {});
    assert.strictEqual(d.status, 202, JSON.stringify(d).slice(0, 300)); assert.strictEqual(d.waiting, 'words'); assert.strictEqual(d.state.draftWaiting, true);
    assert.ok(!(d.task && d.task.kind === 'draft'), 'no draft of the whole take was started');
    const cut = await until(async () => { const v = await S.api('/api/cut'); return v.candidates.length ? v : null; });
    assert.strictEqual((await S.txOf(rel)).status, 'ready'); assert.strictEqual(cut.scoredBy, 'rules'); assert.ok(cut.candidates.some(c => c.keep), 'a clip is kept, so the reel defaults to it');
    const v = await until(async () => { const x = await S.api('/api/state'); return x.task && x.task.kind === 'draft' && x.task.status !== 'running' ? x : null; }, 60000);
    assert.strictEqual(v.task.status, 'done', JSON.stringify(v.task).slice(0, 600)); assert.ok(!v.state.draftWaiting); assert.strictEqual(v.state.drafted.from, 'pieces');
    const L = readFileSync(join(ROOT, 'jobs', S.job, 'fake-reel.log'), 'utf8').trim().split('\n').pop();
    assert.ok(/\/cuts\/\S+\.mp4/.test(L) && /--as-is/.test(L) && !/rol-take\.mp4/.test(L), 'the draft is our clips, not the whole take: ' + L);
    S.stop();
  });
  await t('a read waits behind a reference that is being read, then runs and finds the clips', async () => {
    const S = await studio('queue', { env: { FAKE_TEARDOWN_HOLD: HOLD } });
    await S.upload('ref.mp4', 'reference', '&alone=1');
    await until(async () => ((await S.api('/api/state')).state.reference.queue || []).some(q => q.status === 'tearing'));
    const rel = await S.upload('rol-take.mp4');
    await until(async () => { const x = await S.txOf(rel); return x && x.status === 'queued'; });
    await wait(700); assert.strictEqual((await S.txOf(rel)).status, 'queued', 'still waiting while the reference is read');
    writeFileSync(join(HOLD, 'go-all'), '');
    await until(async () => (await S.api('/api/cut')).candidates.length > 0);
    assert.strictEqual((await S.txOf(rel)).status, 'ready');
    S.stop();
  });
  await t('several takes: the words are read, the clips are left to you, and a draft does not wait', async () => {
    const S = await studio('two'), a = await S.upload('rol-take.mp4'), b = await S.upload('rol-take-b.mp4');
    await until(async () => { const x = (await S.api('/api/state')).state.tx || {}; return [a, b].some(f => x[f] && x[f].status === 'ready'); });
    await wait(600); const cut = await S.api('/api/cut'); assert.strictEqual(cut.candidates.length, 0);
    const d = await S.api('/api/draft', {}); assert.strictEqual(d.status, 202); assert.strictEqual(d.waiting, undefined); assert.strictEqual(d.from, 'take');
    await until(async () => { const x = await S.api('/api/state'); return x.task && x.task.status !== 'running'; }, 60000);
    S.stop();
  });
  await t('My clips are already trimmed: the clips we found go, nothing is found again, and the draft uses the files whole', async () => {
    const S = await studio('asis'), rel = await S.upload('rol-take.mp4');
    await until(async () => (await S.api('/api/cut')).candidates.length > 0);
    const v = await S.api('/api/state', { asIs: true }); assert.strictEqual(v.status, 200, JSON.stringify(v).slice(0, 300));
    await until(async () => (await S.api('/api/state')).state.cut === null);
    await wait(800); assert.strictEqual((await S.api('/api/state')).state.cut, null, 'not found again');
    const d = await S.api('/api/draft', {}); assert.strictEqual(d.waiting, undefined); assert.strictEqual(d.from, 'take');
    await until(async () => { const x = await S.api('/api/state'); return x.task && x.task.status !== 'running'; }, 60000);
    const L = readFileSync(join(ROOT, 'jobs', S.job, 'fake-reel.log'), 'utf8').trim().split('\n').pop(); assert.ok(/rol-take\.mp4/.test(L) && /--as-is/.test(L), L);
    S.stop();
  });
  await t('STUDIO_AUTOREAD=0 switches the read off', async () => {
    const S = await studio('off', { env: { STUDIO_AUTOREAD: '0' } }), rel = await S.upload('rol-take.mp4');
    await wait(1500); assert.strictEqual(await S.txOf(rel), null);
    S.stop();
  });
  console.log(`\nstudio-read-on-land: ${n} passed`);
} finally {
  for (const s of servers) try { s.kill(); } catch {}
  await wait(300);
  for (const j of jobs) for (const d of [join(ROOT, 'jobs', j), join(ROOT, 'inbox', 'studio', j), join(ROOT, 'teardown-in', 'studio', j), join(ROOT, 'teardown', `studio-${j}-r1`)]) rmSync(d, { recursive: true, force: true });
  rmSync(TMP, { recursive: true, force: true });
}
