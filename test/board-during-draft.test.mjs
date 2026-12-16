// The last finished storyboard stays on screen while a new draft runs (kit/studio/board-hands.mjs keptBoard), and a hand change made on
// it then lands on the new board: it is tied to the words said under it and follows them onto the new cut (kit/card-pins.cjs).
// A stand-in engine (tests/fixtures/fake-reel.mjs) drafts; FAKE_REEL_CTL holds the second draft open and re-cuts it.
// Run: node --test test/board-during-draft.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'kept-board-'));
Object.assign(process.env, { STUDIO_DIR: join(work, 'studio') }); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs'), { keptBoard } = await import('../kit/studio/board-hands.mjs'), need = createRequire(import.meta.url), R = need('../kit/rules.cjs'), CE = need('../kit/card-edits.cjs'), PINS = need('../kit/card-pins.cjs');
const job = 'kept-board-' + process.pid, take = `inbox/studio/${job}/take.mp4`, JD = join(ROOT, 'jobs', job), CTL = join(work, 'ctl.json'), GO = join(work, 'go');
// the words of the take, so the board has cards and a hand change has words to follow
const SAID = 'Editing used to eat my whole weekend Now the dashboard shows every sale Revenue doubled in three months'.split(' ').map((w, i) => [+(0.2 + i * 0.6).toFixed(2), +(0.2 + i * 0.6 + 0.5).toFixed(2), w]);

test('the kept board keeps the cut and the words it was made from, also when the new draft writes its own cut while the board is being read', () => {
  const root = join(work, 'quick'), build = join(root, 'jobs', 'quick', 'build'), cut = from => writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: from, out: 12 }] }));
  mkdirSync(build, { recursive: true }); writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': SAID })); cut(1);
  const was = { cut: CE.cutSig(dirname(build)), tl: PINS.said(build) }; assert.ok(was.cut && was.tl.length);
  const H = keptBoard({ root, drafting: () => true, pinView: () => ({}), storyPayload: () => { cut(2); return { ready: true, cards: [] }; } });
  H.keep({ job: 'quick', drafted: true }); assert.notEqual(CE.cutSig(dirname(build)), was.cut, 'the new draft has its own cut by now'); assert.deepEqual(H.opts(), was);
});

test('the board stays up while a draft runs (and after one fails or is cancelled), and a title set on it then is on the new board, moved with its words', async () => {
  const clip = Buffer.alloc(40e3); clip.writeUInt32BE(32, 0); clip.write('ftypisom', 4); mkdirSync(dirname(join(ROOT, take)), { recursive: true }); writeFileSync(join(ROOT, take), clip);
  mkdirSync(join(JD, 'build'), { recursive: true }); writeFileSync(join(JD, 'build', 'words.json'), JSON.stringify({ 'take.mp4': SAID }));
  C.save({ ...C.defaultState(), job, footage: [take], asIs: true });
  const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_MODE: 'gated', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', FAKE_REEL_CTL: CTL, STUDIO_BRAIN: '0', STUDIO_VAULT: join(work, 'vault'), STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome'), PEXELS_API_KEY: '', PIXABAY_API_KEY: '' } });
  try {
    let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
    const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (fn, why) => { for (let i = 0; i < 300; i++) { if (await fn()) return; await wait(100); } throw new Error('timed out: ' + why + '\n' + out.slice(-800)); };
    const req = async (p, b, h = {}) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json() }; };
    const board = async () => (await req('/api/storyboard')).j, draft = async () => { const r = await req('/api/draft', {}); assert.equal(r.status, 202, JSON.stringify(r.j)); };
    const taskIs = st => (C.load().task || {}).status === st;

    await draft(); await until(() => taskIs('done'), 'the first draft');
    const first = await board(); assert.equal(first.ready, true, JSON.stringify(first).slice(0, 300)); assert.ok(!first.kept);
    const cards = first.cards.map(c => [c.start, c.end, c.said]);

    // the second draft: held open, then the first second is cut out, so everything is said 1 s earlier
    writeFileSync(CTL, JSON.stringify({ wait: GO, segs: [{ in: 1, out: 4 }, { in: 4, out: 8 }, { in: 8, out: 12 }] }));
    await draft(); await until(() => taskIs('running'), 'the second draft running'); await wait(400);
    const during = await board();
    assert.equal(during.ready, true, 'the board is still up: ' + JSON.stringify(during).slice(0, 200));
    assert.equal(during.kept.drafting, true, 'it says it is the last board, kept while the draft runs');
    assert.deepEqual(during.cards.map(c => [c.start, c.end, c.said]), cards, 'the same cards as before the draft');

    // a hand change on the kept board, mid-draft: "dashboard shows every" (said at 7.4 to 9.1 s on the first cut)
    const [ws, we] = [SAID.find(w => w[2] === 'dashboard')[0], SAID.find(w => w[2] === 'every')[1]];
    const set = await req('/api/storyboard/pin', { action: 'set', kind: 'title', start: ws, end: we, text: 'Every sale' }, { 'x-studio-page': '1' });
    assert.equal(set.status, 200, JSON.stringify(set.j));
    assert.ok((await board()).cards.some(c => c.pin.overrides.titles.some(t => t.text === 'Every sale' && t.start === ws)), 'shown on the kept board at once');

    writeFileSync(GO, 'go'); await until(() => taskIs('done'), 'the second draft');
    const after = await board();
    assert.ok(!after.kept, 'the new board replaced the kept one');
    const t = after.cards.flatMap(c => c.pin.overrides.titles).find(x => x.text === 'Every sale');
    assert.ok(t && Math.abs(t.start - (ws - 1)) < 0.05, 'on the new board, 1 s earlier with its words: ' + JSON.stringify(t));
    const caps = R.readCaptions(join(JD, 'build', 'captions.js'));
    assert.ok(caps.flips.some(f => f.mode === R.TITLE_MODE && f.text === 'Every sale' && Math.abs(f.start - (ws - 1)) < 0.05), 'drawn in the new draft');
    assert.ok(!existsSync(join(JD, 'card-pins.json')) || JSON.parse(readFileSync(join(JD, 'card-pins.json'), 'utf8')).lost === undefined, 'nothing lost');
    // a failed draft leaves the last board up (drafted stays empty), not build/ as the draft left it: this one wrote its cut (2 s earlier) before failing
    const kept2 = after.cards.map(c => [c.start, c.end, c.said]), cardsOf = b => b.cards.map(c => [c.start, c.end, c.said]);
    writeFileSync(CTL, JSON.stringify({ fail: 'after-cut', segs: [{ in: 2, out: 4 }, { in: 4, out: 8 }, { in: 8, out: 12 }] }));
    await draft(); await until(() => taskIs('failed'), 'the failed draft');
    let b = await board(); assert.equal(b.ready, true, 'after a failed draft'); assert.equal(b.kept.drafting, false); assert.deepEqual(cardsOf(b), kept2);
    // a hand change on it after the failure, then a retry: the good board stays up during the retry and the change lands on the retry's board
    const [ts, te] = [SAID.find(w => w[2] === 'three')[0] - 1, SAID.find(w => w[2] === 'months')[1] - 1]; // said 1 s earlier on the kept cut
    assert.equal((await req('/api/storyboard/pin', { action: 'set', kind: 'title', start: ts, end: te, text: 'Three months' }, { 'x-studio-page': '1' })).status, 200);
    rmSync(GO, { force: true }); writeFileSync(CTL, JSON.stringify({ wait: GO, segs: [{ in: 0.5, out: 4 }, { in: 4, out: 8 }, { in: 8, out: 12 }] }));
    await draft(); await until(() => taskIs('running'), 'the retry running'); await wait(400);
    b = await board(); assert.equal(b.kept && b.kept.drafting, true, 'the kept board during the retry'); assert.deepEqual(cardsOf(b), kept2, 'the good board, not the failed draft');
    assert.ok(b.cards.some(c => c.pin.overrides.titles.some(t => t.text === 'Three months' && Math.abs(t.start - ts) < 0.05)), 'the change made after the failure is on it where it was set');
    writeFileSync(GO, 'go'); await until(() => taskIs('done'), 'the retry');
    b = await board(); assert.ok(!b.kept, 'the retry board replaced it');
    const tm = b.cards.flatMap(c => c.pin.overrides.titles).find(x => x.text === 'Three months');
    assert.ok(tm && Math.abs(tm.start - (ts + 0.5)) < 0.05, 'on the retry board, moved with its words: ' + JSON.stringify(tm));
    assert.ok(R.readCaptions(join(JD, 'build', 'captions.js')).flips.some(f => f.mode === R.TITLE_MODE && f.text === 'Three months' && Math.abs(f.start - (ts + 0.5)) < 0.05), 'drawn in the retry');
    // a cancelled draft leaves the last board up too
    const kept3 = cardsOf(b);
    rmSync(GO, { force: true }); writeFileSync(CTL, JSON.stringify({ wait: GO }));
    await draft(); await until(() => taskIs('running'), 'the draft to cancel'); await wait(300);
    assert.equal((await req('/api/task/cancel', {})).status, 200); await until(() => ['cancelled', 'failed'].includes((C.load().task || {}).status), 'the cancel');
    b = await board(); assert.equal(b.ready, true, 'after a cancelled draft'); assert.deepEqual(cardsOf(b), kept3);
    // another video: the kept board and its copy go
    assert.ok(existsSync(join(JD, 'board-shown')), 'the stills copy is there while it is kept');
    { const st = C.load(); st.job = job + '-other'; C.save(st); }
    b = await board(); assert.ok(!b.kept, 'not shown for another video'); assert.ok(!existsSync(join(JD, 'board-shown')), 'its copy is removed');
    assert.match(readFileSync(join(KIT, 'studio', 'board-hands.mjs'), 'utf8'), /if \(set\) PINS\.setOverride\(jd, 'motion', e, po\); else PINS\.clearOverride\(jd, 'motion', e, po\);/, 'a motion edit on the kept board is saved against its cut too');
  } finally { srv.kill(); for (const x of [JD, join(ROOT, 'inbox', 'studio', job)]) rmSync(x, { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
});
