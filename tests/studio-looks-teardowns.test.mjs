// Saved Looks you can use, and Teardowns that stand alone (no Chrome, no keys, no network: a stand-in teardown).
// - a file uploaded on Teardowns needs no video name: it goes to the _teardowns holding folder and is broken down by itself
// - a teardown from the Teardowns tab leaves the open video as it was: no picks, no Look, the reference kept on Off
// - the reference is called by its own name, never studio-<video> or ref-<n>.mp4
// - a saved look keeps the name you typed; POST /api/style-looks/use puts it on the open video as one change with Undo
//   (a reference in use steps back to Off), or starts a new video with it and keeps the old one saved
// Run: node tests/studio-looks-teardowns.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { spawn } from 'child_process';
import http from 'http';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

process.env.STUDIO_MODE = 'gated'; // This fixture starts on Influence and exercises the legacy Copy the look workflow.
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-looks-td-test-')), LOOKS = join(STATE, 'looks'), JOB = 'looks-td-test-' + process.pid;
process.env.STUDIO_DIR = STATE; process.env.LOOKS_DIR = LOOKS;
const { refTitle } = await import('../kit/studio/teardown-layers.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const wait = ms => new Promise(r => setTimeout(r, ms));

const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, LOOKS_DIR: LOOKS, STUDIO_TEARDOWN: 'tests/fixtures/fake-teardown.mjs', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_VLM: 'off', STUDIO_BROLL_AUTO: '', CHROME_PATH: join(STATE, 'no-chrome') };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
let out = '';
const url = await new Promise((ok, bad) => { srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
const api = async (p, b) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); j.status = r.status; return j; };
const until = async (fn, ms = 90000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) { let extra = ''; try { extra = ' state=' + JSON.stringify((await api('/api/state')).state.reference); } catch (e) { extra = ' ' + e.message; } throw new Error('timed out' + (new Error().stack.match(/test\.mjs:\d+/g) || []).slice(1, 3).join(' ') + extra.slice(0, 1200) + ' ' + out.slice(-300)); } await wait(150); } };
const up = async (q, name) => { const r = await fetch(`${url}/api/upload?${q}&name=${name}`, { method: 'POST', body: Buffer.alloc(2048, 1) }); const j = await r.json(); j.status = r.status; return j; };
// pace.punch only: with the brain on (v2.0) a draft sets the pacing (brain-defaults.mjs), which is not your look
const lookOf = s => JSON.stringify({ pack: s.pack || null, picks: s.picks, music: s.music, sound: s.sound, pace: { punch: (s.pace || {}).punch }, styleLook: s.styleLook || null });
const made = [];

try {
  await t('the name of a reference: its own, the title or the file, never our folder or download name', async () => {
    assert.strictEqual(refTitle({ extracted: { name: 'studio-my-first-reel' }, file: 'teardown-in/studio/x/ref-3.mp4', active: 3, queue: [{ id: 3, title: 'Claude tips' }] }), 'Claude tips');
    assert.strictEqual(refTitle({ extracted: { name: 'studio-x' }, file: 'teardown-in/studio/_teardowns/my clip.mov' }), 'my clip');
    assert.strictEqual(refTitle({ extracted: { name: 'ref4' } }), 'ref4');
    assert.strictEqual(refTitle({ extracted: { name: 'studio-x' }, file: '/dl/x/ref-3.mp4' }), null);
  });

  let before;
  await t('Teardowns with no video name: an uploaded file is broken down by itself, in its own holding folder', async () => {
    const s0 = (await api('/api/state')).state; assert.ok(!s0.job, 'no video named'); assert.strictEqual(s0.reference.mode, 'influence'); before = lookOf(s0);
    const j = await up('kind=reference&alone=1', 'my-clip.mp4'); assert.strictEqual(j.status, 200, JSON.stringify(j).slice(0, 300));
    assert.strictEqual(j.path, 'teardown-in/studio/_teardowns/my-clip.mp4'); made.push(join(ROOT, j.path));
    const it = j.state.reference.queue[0]; assert.ok(it.local && it.alone && !it.url); assert.strictEqual(it.title, 'my-clip');
    assert.ok(!j.state.reference.file, 'the video\'s own reference slot is left alone until it is ready');
    const v = await until(async () => { const x = await api('/api/state'); return x.state.reference.queue[0].status === 'ready' ? x : (assert.notStrictEqual(x.state.reference.queue[0].status, 'failed', JSON.stringify(x.state.reference.queue[0])), null); });
    made.push(join(ROOT, v.state.reference.out)); assert.match(v.state.reference.out, /^teardown\/studio-_teardowns-r\d+$/);
    assert.ok(v.state.reference.extracted, 'the breakdown shows'); assert.ok(!v.state.job, 'still no video name');
    assert.ok(v.state.reference.queue[0].stages.list.every(x => x.id !== 'download'), 'nothing to download');
  });

  await t('the teardown changed nothing on the open video: Off until you ask, the same picks and Look', async () => {
    const s = (await api('/api/state')).state;
    assert.strictEqual(s.reference.mode, 'off'); assert.ok(!s.reference.auto && !(s.reference.added || []).length); assert.strictEqual(lookOf(s), before);
    assert.match(s.reference.queue[0].note, /^Kept apart from your open video/, 'the switch to Off is said, not quiet');
  });

  await t('a link on Teardowns needs no video name either', async () => {
    const j = await api('/api/reference/url', { urls: ['not a link'], alone: true }); assert.strictEqual(j.status, 202, JSON.stringify(j).slice(0, 300));
    assert.strictEqual(j.added.length, 1); assert.ok(!/name the job/.test(JSON.stringify(j.added)));
    await api('/api/reference/item', { id: j.added[0].id, action: 'remove' });
  });

  await t('Use this look in my video is the explicit step: only then does the reference set the look', async () => {
    const v = await api('/api/state', { reference: { mode: 'look' } }); assert.strictEqual(v.status, 200); assert.strictEqual(v.state.reference.mode, 'look');
    assert.match(v.edit.look.text, /^style look cinematic, reference \(copy the look\)/, 'the reference by its name (the stand-in recipe is named cinematic), never look-<video>');
    assert.ok(!v.state.reference.queue[0].note, 'the mode changed, so "set to Off" is no longer said');
  });

  await t('a second teardown from the Teardowns tab waits in the list: the reference in use and its mode stay, and the same file name keeps its own file', async () => {
    const s0 = (await api('/api/state')).state, active = s0.reference.active;
    const j = await up('kind=reference&alone=1', 'my-clip.mp4'); assert.strictEqual(j.status, 200); made.push(join(ROOT, j.path));
    assert.strictEqual(j.path, 'teardown-in/studio/_teardowns/my-clip-2.mp4', 'the same file name gets its own file');
    const id = j.state.reference.queue.at(-1).id;
    const v = await until(async () => { const x = (await api('/api/state')).state; const it = x.reference.queue.find(q => q.id === id); return it && it.status === 'ready' ? x : null; });
    made.push(join(ROOT, v.reference.queue.find(q => q.id === id).out));
    assert.strictEqual(v.reference.active, active); assert.strictEqual(v.reference.mode, 'look'); assert.ok(!v.reference.queue.find(q => q.id === id).note);
  });

  await t('a saved look keeps the name you typed, and shows once', async () => {
    const r = await api('/api/style-looks/save', { name: 'Claude Tips Reel' }); assert.strictEqual(r.status, 200, JSON.stringify(r).slice(0, 300));
    assert.deepStrictEqual(r.looks.map(x => [x.name, x.label, x.from]), [['claude-tips-reel', 'Claude Tips Reel', 'cinematic']]);
    const T = await import('../kit/studio/templates.mjs'), C = await import('../kit/studio/core.mjs');
    const mine = T.list(C.catalog()).filter(x => x.name === 'claude-tips-reel'); assert.strictEqual(mine.length, 1); assert.strictEqual(mine[0].label, 'Claude Tips Reel'); assert.strictEqual(mine[0].look, true, 'the Teardowns Template Library leaves it out');
  });

  await t('older per-video look drafts stay out of the library; a look you named Look 1 stays in', async () => {
    const SLK = await import('../kit/studio/stylelooks.mjs');
    const base = JSON.parse(readFileSync(join(LOOKS, 'claude-tips-reel', 'look.json'), 'utf8')); delete base.label; delete base.internal;
    const put = (name, teardown) => { mkdirSync(join(LOOKS, name), { recursive: true }); writeFileSync(join(LOOKS, name, 'look.json'), JSON.stringify({ ...base, name, from: { ...base.from, teardown } })); };
    put('look-my-video', 'studio-my-video-r3'); put('look-other', 'studio-other'); put('look-1', 'studio-my-video-r3'); put('look-warm', 'studio-my-video');
    const names = SLK.list().map(x => x.name);
    assert.ok(!names.includes('look-my-video') && !names.includes('look-other'), 'the old drafts are hidden: ' + names);
    assert.ok(names.includes('look-1') && names.includes('look-warm'), 'your own looks are kept: ' + names);
    for (const n of ['look-my-video', 'look-other', 'look-1', 'look-warm']) rmSync(join(LOOKS, n), { recursive: true, force: true });
  });

  await t('Use in this video: one change, the reference steps back to Off, Undo puts it all back', async () => {
    assert.strictEqual((await api('/api/style-looks/use', { name: 'no-such' })).status, 404);
    const was = (await api('/api/state')).state;
    const j = await api('/api/style-looks/use', { name: 'claude-tips-reel' }); assert.strictEqual(j.status, 200, JSON.stringify(j).slice(0, 300));
    assert.strictEqual(j.state.styleLook, 'claude-tips-reel'); assert.strictEqual(j.state.reference.mode, 'off'); assert.match(j.note, /^Claude Tips Reel is now the look of this video/);
    assert.match(j.state.lastChange.text, /Claude Tips Reel/); assert.match(j.edit.look.text, /^style look Claude Tips Reel/);
    assert.match((await api('/api/style-looks/use', { name: 'claude-tips-reel' })).note, /already/);
    const u = await api('/api/state', { undoChange: true }); assert.strictEqual(u.status, 200, JSON.stringify(u).slice(0, 300));
    assert.strictEqual(u.state.styleLook, null); assert.strictEqual(u.state.reference.mode, 'look'); assert.strictEqual(lookOf(u.state), lookOf(was));
  });

  await t('Use for a new video: a new video with the look, and the old one stays saved', async () => {
    await api('/api/state', { job: JOB });
    const j = await api('/api/style-looks/use', { name: 'claude-tips-reel', target: 'new' }); assert.strictEqual(j.status, 200, JSON.stringify(j).slice(0, 300));
    assert.notStrictEqual(j.state.job, JOB); assert.ok(j.state.job); assert.strictEqual(j.state.styleLook, 'claude-tips-reel'); assert.ok(!j.state.reference.extracted);
    assert.match(j.note, /^New video started with Claude Tips Reel/);
    const vs = await api('/api/videos'); assert.ok(vs.videos.some(x => x.job === JOB), 'the old video is in Past videos');
    made.push(join(ROOT, 'jobs', j.state.job), join(ROOT, 'jobs', JOB));
  });

  let job;
  await t('a clip is kept when the video takes its name from the point while the clip is still uploading', async () => {
    const v = await api('/api/videos/new', { name: '', keepLook: false }); assert.match(v.state.job, /^video-\d{4}-\d{2}-\d{2}/); const old = v.state.job;
    made.push(join(ROOT, 'inbox', 'studio', old), join(ROOT, 'jobs', old));
    const req = http.request(`${url}/api/upload?kind=footage&name=race.mp4`, { method: 'POST' }), done = new Promise((ok, bad) => { req.on('error', bad); req.on('response', r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => ok({ ...JSON.parse(b), status: r.statusCode })); }); });
    req.write(Buffer.alloc(1024, 1)); await wait(200);
    const p = await api('/api/state', { point: `race clip ${process.pid}` }); job = p.state.job; assert.match(job, /^race-clip-/, 'renamed mid-upload');
    made.push(join(ROOT, 'inbox', 'studio', job), join(ROOT, 'jobs', job));
    req.end(Buffer.alloc(1024, 1)); const j = await done; assert.strictEqual(j.status, 200, JSON.stringify(j).slice(0, 300));
    assert.strictEqual(j.path, `inbox/studio/${job}/race.mp4`); assert.ok(existsSync(join(ROOT, j.path)), 'the clip is in the renamed folder');
    assert.deepStrictEqual(j.state.footage, [j.path]); assert.ok(!existsSync(join(ROOT, 'inbox', 'studio', old)));
  });

  await t('a Teardowns link on its way, then failing, is never this video\'s reference: Look, picks and mode stay, and a draft is not refused', async () => {
    // a link that never answers; once `gone` is set it hangs up on every new connection, as the download child may connect after the destroy below
    const socks = new Set(), hang = http.createServer(() => {}); let gone = false; hang.on('connection', c => { c.on('error', () => {}); if (gone) return c.destroy(); socks.add(c); }); await new Promise(r => hang.listen(0, '127.0.0.1', r));
    try {
      const was = (await api('/api/state', { pack: 'magazine', reference: { mode: 'look' } })).state; assert.strictEqual(was.pack, 'magazine'); assert.strictEqual(was.reference.mode, 'look');
      const j = await api('/api/reference/url', { urls: [`http://127.0.0.1:${hang.address().port}/x.mp4`], alone: true }); assert.strictEqual(j.status, 202);
      const id = j.added[0].id, item = async () => (await api('/api/state')).state.reference.queue.find(q => q.id === id);
      assert.strictEqual(j.added[0].status, 'queued'); assert.strictEqual(lookOf(j.state), lookOf(was), 'nothing set aside when it is queued');
      await until(async () => (await item()).status === 'downloading');
      const d = await api('/api/draft', {}); assert.ok(d.status !== 409 && !/reference is still/.test(d.error || ''), 'the draft is not refused: ' + JSON.stringify(d).slice(0, 200));
      await api('/api/task/cancel', {}); await until(async () => { const t = (await api('/api/state')).state.task; return !t || t.status !== 'running'; });
      gone = true; for (const c of socks) c.destroy();
      await until(async () => (await item()).status === 'failed');
      const s = (await api('/api/state')).state; assert.strictEqual(lookOf(s), lookOf(was)); assert.strictEqual(s.reference.mode, 'look'); assert.ok(!(await item()).note);
      await api('/api/reference/item', { id, action: 'remove' });
    } finally { for (const c of socks) c.destroy(); hang.close(); }
  });

  await t('the same file name on Start and then on Teardowns: two files, the reference in use is not overwritten', async () => {
    const a = await up('kind=reference', 'same.mp4'); assert.strictEqual(a.path, `teardown-in/studio/${job}/same.mp4`); made.push(join(ROOT, 'teardown-in', 'studio', job));
    const ia = await until(async () => { const x = (await api('/api/state')).state.reference.queue.at(-1); return ['ready', 'failed'].includes(x.status) ? x : null; }); assert.strictEqual(ia.status, 'ready', 'a file from Start is read without a second press'); made.push(join(ROOT, ia.out));
    const b = await up('kind=reference&alone=1', 'same.mp4'); assert.strictEqual(b.path, `teardown-in/studio/${job}/same-2.mp4`);
    assert.strictEqual(b.state.reference.file, a.path); assert.ok(existsSync(join(ROOT, a.path)) && existsSync(join(ROOT, b.path)));
    const it = await until(async () => { const x = (await api('/api/state')).state.reference.queue.at(-1); return ['ready', 'failed'].includes(x.status) ? x : null; }); if (it.out) made.push(join(ROOT, it.out));
    await api('/api/reference/item', { id: it.id, action: 'remove' }); assert.ok(existsSync(join(ROOT, a.path)), 'removing the Teardowns one leaves the Start file');
  });

  console.log(`studio-looks-teardowns: ${n} passed`);
} finally {
  srv.kill();
  for (const f of made) rmSync(f, { recursive: true, force: true });
  rmSync(STATE, { recursive: true, force: true });
}
