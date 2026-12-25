// The words are read as soon as footage lands (v1.32.0 retest: in six of six runs nothing was read until a button was
// pressed, and a first-timer who went straight on rendered a 37 s take untrimmed). No Chrome, keys or network (a
// stand-in transcriber, reel and teardown):
// - a take that lands is read by itself and our clips are found (the rules), with no click on the Cut step
// - a Draft pressed before that is done waits for the clips and then drafts from them, never from the whole take
// - a take is read while a reference is being read (lap1: the take waited ten minutes behind reading a reel)
// - several takes: the words of every take are read, one at a time, the clips stay yours to find (the draft uses every take);
//   Loop 4d: three takes that landed during a reference read are all read, one at a time (kit/studio/tx-queue.mjs)
// - My clips are already trimmed: the clips we found go and the draft uses the files whole; STUDIO_AUTOREAD=0 switches the read off
// - a read that fails never drops a waiting draft; a read cut off by a restart is read again; a read never blocks
//   New video; Find highlights asked during the read is answered; your keep and drop picks survive "already trimmed"
// Run: node tests/studio-read-on-land.test.mjs   (needs ffmpeg)
import assert from 'assert';
import { spawn, execFileSync } from 'child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, copyFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('skip the read-on-land tests (needs ffmpeg)'); process.exit(0); }

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TMP = mkdtempSync(join(tmpdir(), 'studio-read-on-land-'));
process.env.STUDIO_DIR = join(TMP, 'core');
// reading a take as it lands and holding a Draft for its clips is the opt-in gated workflow (kit/studio/server.mjs autoTake, since 12-08); the
// Studios below run it, and the last case checks AI-first Studio, where a Draft does not wait
process.env.STUDIO_MODE = 'gated';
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
// a transcriber that fails once the test says so, so a Draft is always pressed while it still runs (a delay of 0.8 s ran out on a loaded runner)
const BADTX = join(TMP, 'bad-tx.mjs'); writeFileSync(BADTX, "import { existsSync } from 'fs'; setTimeout(() => { console.error('the test never let this reader go'); process.exit(4); }, 60000); setInterval(() => { if (!existsSync(process.env.BADTX_GO)) return; console.error('faster-whisper said no (test)'); process.exit(3); }, 50);\n");

const jobs = [], servers = [];
// one Studio per case, each with its own session
async function studio(tag, { state = {}, env = {} } = {}) {
  const dir = join(TMP, tag), job = `rol-${tag}-${process.pid}`; mkdirSync(dir); jobs.push(job);
  const base = C.defaultState();
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ ...base, job, sound: { ...base.sound, sfx: 'off' }, music: { ...base.music, bed: 'none' }, ...(typeof state === 'function' ? state(job) : state) }));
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
    const go = join(TMP, 'one-go'), S = await studio('one', { env: { FAKE_TX_HOLD: go } }), rel = await S.upload('rol-take.mp4'); // the read holds until Draft is pressed
    const d = await S.api('/api/draft', {});
    assert.strictEqual(d.status, 202, JSON.stringify(d).slice(0, 300)); assert.strictEqual(d.waiting, 'words'); assert.strictEqual(d.state.draftWaiting, true); writeFileSync(go, '');
    assert.ok(!(d.task && d.task.kind === 'draft'), 'no draft of the whole take was started');
    const cut = await until(async () => { const v = await S.api('/api/cut'); return v.candidates.length ? v : null; });
    assert.strictEqual((await S.txOf(rel)).status, 'ready'); assert.strictEqual(cut.scoredBy, 'rules'); assert.ok(cut.candidates.some(c => c.keep), 'a clip is kept, so the reel defaults to it');
    const v = await until(async () => { const x = await S.api('/api/state'); return x.task && x.task.kind === 'draft' && x.task.status !== 'running' ? x : null; }, 60000);
    assert.strictEqual(v.task.status, 'done', JSON.stringify(v.task).slice(0, 600)); assert.ok(!v.state.draftWaiting); assert.strictEqual(v.state.drafted.from, 'pieces');
    const L = readFileSync(join(ROOT, 'jobs', S.job, 'fake-reel.log'), 'utf8').trim().split('\n').pop();
    assert.ok(/\/cuts\/\S+\.mp4/.test(L) && /--as-is/.test(L) && !/rol-take\.mp4/.test(L), 'the draft is our clips, not the whole take: ' + L);
    S.stop();
  });
  await t('lap1: a take is read while a reference is being read, and its clips are found before the reference is done', async () => {
    const S = await studio('queue', { env: { FAKE_TEARDOWN_HOLD: HOLD } });
    await S.upload('ref.mp4', 'reference', '&alone=1');
    await until(async () => ((await S.api('/api/state')).state.reference.queue || []).some(q => q.status === 'tearing'));
    const rel = await S.upload('rol-take.mp4');
    await until(async () => (await S.api('/api/cut')).candidates.length > 0);
    assert.strictEqual((await S.txOf(rel)).status, 'ready');
    assert.ok(((await S.api('/api/state')).state.reference.queue || []).some(q => q.status === 'tearing'), 'the reference is still being read');
    writeFileSync(join(HOLD, 'go-all'), '');
    S.stop();
  });
  await t('several takes: the words are read, the clips are left to you, and a draft does not wait', async () => {
    const S = await studio('two'), a = await S.upload('rol-take.mp4'), b = await S.upload('rol-take-b.mp4');
    await until(async () => { const x = (await S.api('/api/state')).state.tx || {}; return [a, b].every(f => x[f] && x[f].status === 'ready'); });
    await wait(600); const cut = await S.api('/api/cut'); assert.strictEqual(cut.candidates.length, 0);
    const d = await S.api('/api/draft', {}); assert.strictEqual(d.status, 202); assert.strictEqual(d.waiting, undefined); assert.strictEqual(d.from, 'take');
    await until(async () => { const x = await S.api('/api/state'); return x.task && x.task.status !== 'running'; }, 60000);
    S.stop();
  });
  await t('Loop 4d: three takes that land while a reference is read are all read, one at a time, with no take picked by hand (lap1: while it is read)', async () => {
    const S = await studio('three', { env: { FAKE_TEARDOWN_HOLD: join(TMP, 'hold3'), FAKE_TX_DELAY: '700' } }); mkdirSync(join(TMP, 'hold3'));
    await S.upload('ref.mp4', 'reference', '&alone=1');
    await until(async () => ((await S.api('/api/state')).state.reference.queue || []).some(q => q.status === 'tearing'));
    const takes = []; for (const n of ['rol-forest.mp4', 'rol-camp.mp4', 'rol-office-long.mp4']) takes.push(await S.upload(n));
    const seen = new Set(); let most = 0;
    await until(async () => { const x = (await S.api('/api/state')).state.tx || {}, run = takes.filter(f => x[f] && x[f].status === 'running'); run.forEach(f => seen.add(f)); most = Math.max(most, run.length); return takes.every(f => x[f] && x[f].status === 'ready'); }, 40000);
    assert.ok(most <= 1, 'one read at a time'); assert.ok(((await S.api('/api/state')).state.reference.queue || []).some(q => q.status === 'tearing'), 'all read while the reference is still being read');
    writeFileSync(join(TMP, 'hold3', 'go-all'), '');
    for (const f of takes) { const v = await S.api('/api/transcript?path=' + encodeURIComponent(f)); assert.ok(v.words && v.words.length, f + ' has its words: ' + JSON.stringify(v).slice(0, 200)); }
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
  await t('a read that fails while a draft waits: the draft goes ahead with the whole take and Review says why', async () => {
    const go = join(TMP, 'bad-go'), S = await studio('fail', { env: { STUDIO_TX: BADTX, BADTX_GO: go } });
    try { await S.upload('rol-take.mp4'); const d = await S.api('/api/draft', {}); assert.strictEqual(d.status, 202, JSON.stringify(d).slice(0, 300)); assert.strictEqual(d.waiting, 'words'); } finally { writeFileSync(go, ''); }
    const v = await until(async () => { const x = await S.api('/api/state'); return x.task && x.task.kind === 'draft' && x.task.status !== 'running' ? x : null; }, 60000);
    assert.strictEqual(v.task.status, 'done', JSON.stringify(v.task).slice(0, 600)); assert.ok(!v.state.draftWaiting); assert.match(v.state.draftNote, /could not read the words.*whole take/); assert.strictEqual(v.state.drafted.from, 'take');
    const L = readFileSync(join(ROOT, 'jobs', S.job, 'fake-reel.log'), 'utf8').trim().split('\n').pop(); assert.ok(/rol-take\.mp4/.test(L), L);
    S.stop();
    // the read failed before Draft was pressed: the draft does not wait, and it still says why it is the whole take
    const F = await studio('failed', { env: { FAKE_TX_FAIL: '1' } }), rel = await F.upload('rol-take.mp4');
    await until(async () => { const x = await F.txOf(rel); return x && x.status === 'failed'; });
    const d2 = await F.api('/api/draft', {}); assert.strictEqual(d2.waiting, undefined); assert.match(d2.state.draftNote, /whole take/);
    await until(async () => { const x = await F.api('/api/state'); return x.task && x.task.status !== 'running'; }, 60000);
    F.stop();
  });
  await t('Studio stopped in the middle of a read: the take is read again when it starts', async () => {
    let rel;
    const S = await studio('restart', { state: job => { rel = `inbox/studio/${job}/rol-take.mp4`; mkdirSync(join(ROOT, 'inbox', 'studio', job), { recursive: true }); copyFileSync(SYN, join(ROOT, rel));
      return { footage: [rel], tx: { [rel]: { status: 'running', done: 0, total: 1 } }, draftWaiting: true }; } });
    const cut = await until(async () => { const v = await S.api('/api/cut'); return v.candidates.length ? v : null; });
    assert.strictEqual((await S.txOf(rel)).status, 'ready'); assert.strictEqual(cut.scoredBy, 'rules');
    const v = await S.api('/api/state'); assert.ok(!v.state.draftWaiting && !v.task, 'the draft that waited when Studio stopped does not start by itself');
    S.stop();
  });
  await t('a read never blocks New video: the switch goes through, and the take is read when its video is opened again', async () => {
    const go = join(TMP, 'switch-go'), S = await studio('switch', { env: { FAKE_TX_HOLD: go } }), rel = await S.upload('rol-take.mp4'); // the read holds until the switch is made: a delay of 1.5 s ran out before the first look on a loaded runner
    try {
      await until(async () => { const x = await S.txOf(rel); return x && x.status === 'running'; });
      const pid = await until(() => existsSync(go + '.pid') && +readFileSync(go + '.pid', 'utf8')); // "running" is said before the reader has started
      const seen = Date.now();
      assert.strictEqual((await S.api('/api/videos')).busy, null);
      const nv = await S.api('/api/videos/new', { name: `${S.job}-b` }); jobs.push(`${S.job}-b`);
      assert.strictEqual(nv.status, 200, JSON.stringify(nv).slice(0, 300)); assert.strictEqual(nv.state.job, `${S.job}-b`);
      await until(() => { try { process.kill(pid, 0); return false; } catch { return true; } }); // the switch ended the old reader: its hold is still closed
      assert.ok(Date.now() - seen < 30000, 'the switch ended it, not the reader\'s own limit of a minute');
    } finally { writeFileSync(go, ''); }
    await wait(500); const now = await S.api('/api/state'); assert.deepEqual(now.state.tx || {}, {}, 'the old read says nothing in the new video'); assert.ok(!now.state.cut);
    const back = await S.api('/api/videos/open', { job: S.job }); assert.strictEqual(back.status, 200, JSON.stringify(back).slice(0, 300));
    await until(async () => (await S.api('/api/cut')).candidates.length > 0);
    assert.strictEqual((await S.txOf(rel)).status, 'ready');
    S.stop();
  });
  await t('Find highlights asked during the read is answered when the read ends', async () => {
    const go = join(TMP, 'hl-go'), S = await studio('hl', { env: { FAKE_TX_HOLD: go } }), rel = await S.upload('rol-take.mp4'); // the read holds until the question is asked: a delay of 3 s still ran out under a load of 17
    await until(async () => { const x = await S.txOf(rel); return x && x.status === 'running'; });
    const f = await S.api('/api/highlights/find', {}); writeFileSync(go, ''); assert.strictEqual(f.status, 202, JSON.stringify(f).slice(0, 300));
    await until(async () => { const h = await S.api('/api/highlights'); return h.pending === null && h.tx && h.tx.status === 'ready'; });
    await until(async () => (await S.api('/api/cut')).candidates.length > 0); // and our clips are still found
    S.stop();
  });
  await t('My clips are already trimmed keeps clips you kept or dropped, and forgets a read that was waiting its turn', async () => {
    const S = await studio('picks'); await S.upload('rol-take.mp4');
    const cut = await until(async () => { const v = await S.api('/api/cut'); return v.candidates.length ? v : null; });
    const e = await S.api('/api/cut/edit', { id: cut.candidates[0].id, keep: !cut.candidates[0].keep }); assert.strictEqual(e.status, 200, JSON.stringify(e).slice(0, 300));
    await S.api('/api/state', { asIs: true }); await wait(800);
    assert.strictEqual((await S.api('/api/cut')).candidates.length, cut.candidates.length, 'your picks stay');
    S.stop();
    // two takes: one is read, the other waits its turn (a take no longer waits behind a reference, lap1)
    const go = join(TMP, 'hold2-go'), two = job => ['rol-take.mp4', 'rol-take-b.mp4'].map(f => { const rel = `inbox/studio/${job}/${f}`; mkdirSync(join(ROOT, dirname(rel)), { recursive: true }); copyFileSync(SYN, join(ROOT, rel)); return rel; });
    const Q = await studio('unqueue', { state: job => ({ footage: two(job) }), env: { FAKE_TX_HOLD: go } });
    const waits = await until(async () => { const x = (await Q.api('/api/state')).state.tx || {}; return Object.keys(x).find(k => x[k] && x[k].status === 'queued'); });
    await Q.api('/api/state', { asIs: true });
    await until(async () => (await Q.txOf(waits)) === null);
    writeFileSync(go, ''); Q.stop();
  });
  await t('AI-first Studio (the default): a Draft pressed when the take lands drafts at once, it does not wait for words', async () => {
    const S = await studio('ai-first', { env: { STUDIO_MODE: '' } }); await S.upload('rol-take.mp4');
    const d = await S.api('/api/draft', {}); assert.strictEqual(d.status, 202, JSON.stringify(d).slice(0, 300)); assert.deepStrictEqual([d.waiting, !!d.state.draftWaiting, d.task && d.task.kind], [undefined, false, 'draft']);
    S.stop();
  });
  console.log(`\nstudio-read-on-land: ${n} passed`);
} finally {
  for (const s of servers) try { s.kill(); } catch {}
  await wait(300);
  for (const j of jobs) for (const d of [join(ROOT, 'jobs', j), join(ROOT, 'inbox', 'studio', j), join(ROOT, 'teardown-in', 'studio', j), join(ROOT, 'teardown', `studio-${j}-r1`)]) rmSync(d, { recursive: true, force: true });
  rmSync(TMP, { recursive: true, force: true });
}
