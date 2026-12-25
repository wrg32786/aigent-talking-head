// Takes, a silent take, and Keep my look (1.32.1):
// - Keep take N (record.mjs act 'only') makes that take the video's footage: the other takes filmed here leave it, an
//   uploaded clip stays, no file is deleted. A retake (discard, then the new take) leaves one take in the footage.
// - new footage on a video with an edit clears the cuts and the draft, and keeps the look, the reference with its mode
//   and the point
// - New video with Keep my look off: no template, no reference, default picks, and the chat line says so
// - a take with no words: the Cut view carries words: 0, which the page turns into "We couldn't hear you"
// - the page: Back to my video and Keep take in the recorder, the mic check, and a Toggle label that flips its switch
// Run: node tests/studio-takes.test.mjs   (npm run check runs it too)
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-takes-'));
process.env.STUDIO_DIR = STATE;
const C = await import('../kit/studio/core.mjs');
const REC = await import('../kit/studio/record.mjs');
const P = process.pid, JOB = `takes-${P}`, QUIET = `takes-quiet-${P}`;
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok', name); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = join(ROOT, 'inbox', 'studio', JOB, 'takes'); mkdirSync(dir, { recursive: true });
const take = id => { writeFileSync(join(dir, `take-${id}.mp4`), 'x'); return `inbox/studio/${JOB}/takes/take-${id}.mp4`; };
const UP = `inbox/studio/${JOB}/upload.mp4`;
// a video with a reference in Recreate, a point, a pack and takes 1 and 2 in the footage next to an uploaded clip
function board() {
  const s = C.freshSession(C.defaultState(), { job: JOB, keepLook: true }), cat = C.catalog();
  Object.assign(s, { pack: cat.packs[0].name, point: 'Ship on Fridays', footage: [UP], reference: { ...s.reference, mode: 'recreate', status: 'ready', file: 'teardown-in/x.mp4' } });
  s.takes = [1, 2].map(id => ({ id, file: take(id), thumb: null, seconds: 5, status: 'ready', kept: true, held: false }));
  for (const x of s.takes) C.addFootage(s, x.file);
  s.cut = { source: UP, candidates: [{ id: 'c1' }] }; s.drafted = { key: 'k', at: 1 };
  return s;
}
const startKept = (s, pack) => { assert.strictEqual(s.pack, pack, 'the look'); assert.strictEqual(s.reference.mode, 'recreate', 'the reference mode'); assert.strictEqual(s.reference.file, 'teardown-in/x.mp4'); assert.strictEqual(s.point, 'Ship on Fridays', 'the point'); };

let srv = null;
try {
  await t('Keep take 2: only that take of the ones filmed here stays in the footage; the upload and every file stay', () => {
    const s = board(), [t1, t2] = s.takes.map(x => x.file), pack = s.pack;
    REC.act(s, 2, 'only');
    assert.deepStrictEqual(s.footage, [UP, t2]);
    assert.deepStrictEqual(s.takes.map(x => x.kept), [false, true]);
    assert.ok(existsSync(join(ROOT, t1)), 'take 1 is still on disk');
    assert.strictEqual(s.drafted, null, 'the draft was for the old footage'); startKept(s, pack);
    REC.act(s, 2, 'only'); assert.deepStrictEqual(s.footage, [UP, t2], 'again changes nothing');
    REC.act(s, 1, 'only'); assert.deepStrictEqual(s.footage, [UP, t1], 'a take that was out comes back alone');
    assert.throws(() => REC.act(s, 9, 'only'), e => e.code === 404);
  });
  await t('Keep take 1 while take 3 is still saving: take 3 is not kept, so it stays out when it lands; a take not saved yet cannot be kept alone', () => {
    const s = board(), t1 = s.takes[0].file; s.takes.push({ id: 3, file: null, status: 'converting', kept: true, held: false });
    assert.throws(() => REC.act(s, 3, 'only'), e => e.code === 409);
    REC.act(s, 1, 'only');
    assert.deepStrictEqual(s.takes.map(x => x.kept), [true, false, false]); // finish() adds a take to the footage only when it is kept
    assert.deepStrictEqual(s.footage, [UP, t1]);
  });
  await t('a retake replaces the take: the old one leaves the footage and the disk, the look, reference mode and point stay', () => {
    const s = board(), pack = s.pack; REC.act(s, 2, 'only');
    REC.act(s, 2, 'discard'); // what Retake sends before it films again
    const t3 = take(3); s.takes.push({ id: 3, file: t3, status: 'ready', kept: true, held: false }); const r = C.addFootage(s, t3);
    assert.deepStrictEqual(s.footage, [UP, t3]); assert.ok(!existsSync(join(dir, 'take-2.mp4')));
    assert.strictEqual(r.reset, true); assert.ok(/look, your reference and your point are kept/.test(r.note), r.note);
    assert.strictEqual(s.cut, null); startKept(s, pack);
  });
  await t('New video with Keep my look off: no template, no reference, default picks, and the chat says so', () => {
    const s = board(), d = C.defaultState(); s.styleLook = 'my-look'; C.applyPatch(s, { music: { bed: 'none' } });
    C.switchVideo(s, { name: `takes-new-${P}`, keepLook: false }, { checkBusy: false });
    assert.strictEqual(s.pack, d.pack); assert.strictEqual(s.styleLook, null); assert.deepStrictEqual(s.picks, {});
    assert.deepStrictEqual(s.reference, d.reference); assert.deepStrictEqual(s.music, d.music); assert.strictEqual(s.keepLook, false);
    const said = s.chat.at(-1).text; assert.ok(/with a clean look/.test(said) && !/kept the look/.test(said), said);
    C.switchVideo(s, { name: `takes-new2-${P}` }, { checkBusy: false }); assert.ok(/kept the look/.test(s.chat.at(-1).text));
  });
  await t('the page: Back to my video, Keep take (only), the mic check, the Cut message, a Toggle label wired to its switch', () => {
    const src = f => readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', f), 'utf8'), rec = src('Recorder.jsx'), cut = src('Cut.jsx');
    assert.ok(/id="rec-back"[^>]*label="Back to my video"/.test(rec)); assert.ok(/action: 'only'/.test(rec) && /label=\{`Keep take \$\{t\.id\}`\}/.test(rec));
    assert.ok(/peak\.current < QUIET_LEVEL/.test(rec) && /id="rec-quiet"/.test(rec));
    assert.ok(/!mine\.current\.has\(id\) && !confirm\(/.test(rec), 'Retake asks before it deletes a take filmed earlier'); assert.ok(/takes\.find\(t => t\.kept && !t\.held\) \|\| takes\[0\]/.test(rec), 'Retake sits on the take in the footage');
    assert.ok(/We couldn\\'t hear you in this take\. Check your mic is on and picked, then record again\./.test(cut) && /tx\.words < QUIET_WORDS/.test(cut));
    assert.ok(/<Label htmlFor=\{id\}/.test(src('ui.jsx')), 'Headless UI links the label to the Field id, and our switches have their own');
  });

  // a silent clip through the real transcriber: no words, and the Cut view says so
  const ff = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
  if (!ff) console.log('skip the silent take: no ffmpeg on PATH');
  else await t('a silent take: the transcript has no words and the Cut view carries words: 0', async () => {
    const rel = `inbox/studio/${QUIET}/silent.mp4`; mkdirSync(join(ROOT, 'inbox', 'studio', QUIET), { recursive: true });
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=12', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '4', '-pix_fmt', 'yuv420p', join(ROOT, rel)]);
    assert.strictEqual(r.status, 0, String(r.stderr));
    writeFileSync(join(STATE, 'state.json'), JSON.stringify({ ...C.defaultState(), job: QUIET, footage: [rel], takes: [{ id: 1, file: rel, status: 'ready', kept: false, held: false }] }));
    const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_TX: '' };
    srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
    const post = (p, b) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const kept = await post('/api/record/take', { id: 1, action: 'only' }); assert.strictEqual(kept.status, 200); assert.strictEqual((await (await fetch(url + '/api/record/takes')).json()).takes[0].kept, true, 'only through the API');
    assert.strictEqual((await post('/api/record/take', { id: 1, action: 'nope' })).status, 400);
    assert.strictEqual((await fetch(url + '/api/cut/transcribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: rel }) })).status, 202);
    let tx; for (const end = Date.now() + 180e3; Date.now() < end; await sleep(300)) { tx = (await (await fetch(url + '/api/state')).json()).cut.tx; if (tx && tx.status !== 'running') break; }
    if (tx.status === 'failed' && tx.fix === 'python') return left('no Python transcriber here: ' + tx.error);
    assert.strictEqual(tx.status, 'ready', JSON.stringify(tx)); assert.strictEqual(tx.words, 0);
    assert.strictEqual(tx.words, 0);
    srv.kill(); srv = null; // a restart has no tx in memory to lean on: the count comes from the saved transcript
    const M = await import('../kit/studio/media.mjs'); assert.deepStrictEqual(M.transcript(rel).words, []);
  });
  console.log(`\n${n} studio takes tests passed`);
} finally {
  if (srv) srv.kill();
  for (const j of [JOB, QUIET, `takes-new-${P}`, `takes-new2-${P}`]) for (const d of [join(ROOT, 'inbox', 'studio', j), join(ROOT, 'jobs', j)]) rmSync(d, { recursive: true, force: true });
  try { const M = await import('../kit/studio/media.mjs'); rmSync(M.txFile(`inbox/studio/${QUIET}/silent.mp4`), { force: true }); } catch {}
  rmSync(STATE, { recursive: true, force: true });
}
