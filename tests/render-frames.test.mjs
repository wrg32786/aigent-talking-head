// Every frame of a render is read before the agent judges it or talks about it (kit/studio/render-review.mjs readFrames, frameGate):
// sheets of 50 numbered frames, 3 a call, each sheet said with the chunk it answers; every reply waits (core.mjs checkWords, whichever tool
// sends it), except an answer to a message the person sent, which carries Studio's own line; the judge waits on the reel it judges; a new
// render starts over; one older than 12 h does not block; a render still being made is not an output yet; a review that cannot run opens the
// gate, says so and is logged; the sheets are cut without blocking the server.
// Needs ffmpeg and ffprobe. Run: node --test tests/render-frames.test.mjs
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import * as CH from '../kit/studio/channel.mjs';
import * as C from '../kit/studio/core.mjs';
import * as NOTES from '../kit/studio/notes.mjs';
import * as RR from '../kit/studio/render-review.mjs';

// ffmpeg and ffprobe cut the sheets: without them (npm run check on CI) every case is skipped and says so; the smoke job (kit/smoke.mjs) runs them
const FF = ['ffmpeg', 'ffprobe'].every(c => spawnSync(c, ['-version'], { stdio: 'ignore' }).status === 0);
const test = (name, fn) => nodeTest(name, { skip: !FF && 'no ffmpeg on this machine' }, fn);
// a job folder under jobs/ with a reel at 24 fps (3 s: 72 frames), named as Studio names a job (lowercase); removed after, and jobs/ with it when the test made it
const video = (file, seconds) => { mkdirSync(dirname(file), { recursive: true }); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=270x480:rate=24:duration=${seconds}`, '-pix_fmt', 'yuv420p', file]); };
let n = 0;
const jobOf = (t, seconds = 3) => {
  const jobs = join(C.ROOT, 'jobs'), made = !existsSync(jobs); mkdirSync(jobs, { recursive: true });
  const job = `render-frames-${process.pid}-${++n}`, dir = join(jobs, job), reel = join(dir, 'reel-v1.mp4');
  t.after(() => { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); if (made && !readdirSync(jobs).length) rmSync(jobs, { recursive: true, force: true }); });
  video(reel, seconds);
  return { s: { job, chat: [] }, dir, reel };
};
const age = (file, ms) => { const t = new Date(Date.now() - ms); utimesSync(file, t, t); };
const refused = (f, re) => assert.throws(f, e => e.code === 409 && re.test(e.message), re);
const said = n => Array.from({ length: n }, (_, i) => `sheet ${i + 1}: the test picture, its counter running, no text, no cut`);
const readAll = async (s, o = {}) => { let r = await RR.readFrames(s, o); while (!r.done) r = await RR.readFrames(s, { output: basename(r.output), chunk: r.chunk, saw: said(r.sheets.length) }); return r; };
const reviewed = (s, reel = 'reel-v1.mp4') => { mkdirSync(join(C.ROOT, 'jobs', s.job, 'review'), { recursive: true }); writeFileSync(join(C.ROOT, 'jobs', s.job, 'review', reel.replace(/\.mp4$/, '.json')), JSON.stringify({ reel, seconds: 3, sheets: [], findings: [] })); };
const scores = () => ['hook', 'text', 'pace', 'effects', 'cuts', 'ending'].map(area => ({ area, score: 8, at: 1, saw: 'the test picture with its counter, no text on it' }));

test('every frame, 50 to a numbered sheet; the judge and a reply wait until each sheet is said for its chunk', async t => {
  const { s } = jobOf(t);
  const first = await RR.readFrames(s);
  assert.deepEqual([first.frames, first.chunk], [72, 0]);
  assert.deepEqual(first.sheets.map(x => x.frames), [[0, 49], [50, 71]]);
  assert.ok(first.sheets.every(x => existsSync(x.file)), 'the sheets are made');
  refused(() => RR.frameGate(s), /Read every frame of reel-v1\.mp4 first: studio_render_frames with output: "reel-v1\.mp4" \(0 of 72 frames read\)/);
  refused(() => RR.frameGate(s, { judge: true }), /The judge waits/);
  refused(() => RR.judge(s, {}), /run studio_review_render/); // the review comes first, as before
  reviewed(s);
  refused(() => RR.judge(s, {}), /Read every frame of reel-v1\.mp4 first/);
  await assert.rejects(RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 0, saw: ['one line for both sheets, which is not enough'] }), /one entry for each sheet you were given \(2\)/);
  await assert.rejects(RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 0, saw: ['sheet 1: the test picture, its counter running', 'ok'] }), /saw for frames 50 to 71/);
  const done = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 0, saw: said(2) });
  assert.deepEqual([done.done, done.read, done.notes.map(x => x.frames)], [true, 72, [[0, 49], [50, 71]]]);
  assert.equal(RR.frameGate(s), null, 'every frame read: the gate is open');
});

test('R1: a retried saw never credits the next chunk; the open chunk comes back', async t => {
  const { s } = jobOf(t, 8); // 192 frames: chunks 0 (0 to 149) and 150 (150 to 191)
  const a = await RR.readFrames(s);
  const b = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: a.chunk, saw: said(3) });
  assert.deepEqual([b.chunk, b.read, b.sheets.map(x => x.frames)], [150, 150, [[150, 191]]]);
  const again = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: a.chunk, saw: said(3) }); // the same answer sent twice: its reply was lost
  assert.match(again.refused, /^chunk 0 is not open: nothing was marked read\.$/);
  assert.match(again.next, /^chunk 0 is not open: nothing was marked read\. .*call again with output: "reel-v1\.mp4", chunk: 150 \(its first frame, not a count\)/);
  assert.match((await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 1, saw: said(1) })).next, /^chunk 1 is not open: .*chunk: 150/, 'an index instead of the first frame');
  assert.deepEqual([again.chunk, again.read, again.sheets.map(x => x.frames)], [150, 150, [[150, 191]]]);
  assert.match((await RR.readFrames(s, { output: 'reel-v1.mp4', saw: said(1) })).refused, /^saw named no chunk: nothing was marked read\.$/);
  assert.equal(RR.frameReading(s).read.length, 1, 'only chunk 0 is read');
  assert.equal((await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 150, saw: said(1) })).done, true);
});

test('R2: what a render still being made wrote is not an output yet: no line, no log, no saved failure', async t => {
  const { s, dir, reel } = jobOf(t);
  age(reel, 60000); await readAll(s);
  s.task = { kind: 'render', status: 'running', at: Date.now() - 1000 };
  writeFileSync(join(dir, 'reel-v2.mp4'), 'half written');
  assert.equal(RR.outputOf(s), `jobs/${s.job}/reel-v1.mp4`, 'the gate keeps to the last finished output');
  assert.equal(RR.frameGate(s, { replyTo: 1 }), null, 'reel-v1 is read: a reply goes, with no line');
  assert.ok(!existsSync(join(dir, 'review', 'frames', 'reel-v2.json')), 'no failure saved');
  assert.ok(!NOTES.read(s.job).notes.some(x => /reel-v2/.test(x.text)), 'nothing logged');
  s.task = { kind: 'cuts', status: 'running', at: Date.now() - 1000 }; // render_cuts and render_bites write a full reel too (R2b)
  assert.equal(RR.outputOf(s), `jobs/${s.job}/reel-v1.mp4`);
  s.task = { kind: 'cuts', status: 'done' };
  assert.match(RR.frameGate(s).line, /^Studio: the frame by frame review of reel-v2\.mp4 could not run/, 'done: now it is the output');
});

test('R4: the judge waits on every frame of the reel it judges, not on a newer quick render', async t => {
  const { s, dir, reel } = jobOf(t);
  await RR.readFrames(s); reviewed(s); age(reel, 60000);
  video(join(dir, 'build', 'quick', 'quick.mp4'), 1);
  assert.equal(RR.outputOf(s), `jobs/${s.job}/build/quick/quick.mp4`);
  await readAll(s);
  assert.equal(RR.frameGate(s), null, 'the quick render is read');
  refused(() => RR.judge(s, { scores: scores() }), /Read every frame of reel-v1\.mp4 first: studio_render_frames with output: "reel-v1\.mp4" \(0 of 72 frames read\)/);
  const first = await RR.readFrames(s, { output: 'reel-v1.mp4' });
  assert.match(first.next, /output: "reel-v1\.mp4", chunk: 0/, 'next names the output');
  const wrong = await RR.readFrames(s, { chunk: 0, saw: said(2) }); // the output left out: the quick render, which is read; nothing is credited (R10)
  assert.deepEqual([wrong.done, wrong.refused], [true, 'saw named no output: nothing was marked read.']);
  assert.equal((await RR.readFrames(s, { output: 'quick.mp4', chunk: 0, saw: said(2) })).done, true, 'the quick render has no open chunk: nothing to credit');
  assert.deepEqual(RR.frameReading(s, `jobs/${s.job}/reel-v1.mp4`).read, [], 'no saw went to the reel but its own');
  assert.match((await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 0, saw: said(2) })).refused || '', /^$/);
  await assert.rejects(RR.readFrames(s, { output: 'reel-v9.mp4' }), /output: reel-v9\.mp4 is not the newest render or quick render \(quick\.mp4 or reel-v1\.mp4\)/);
  const r = await readAll(s, { output: 'reel-v1.mp4' });
  assert.deepEqual([r.output, r.read], [`jobs/${s.job}/reel-v1.mp4`, 72]);
  assert.equal(RR.judge(s, { scores: scores() }).reel, 'reel-v1.mp4');
});

test('an answer to a message the person sent after the render goes through, with Studio\'s line; Studio\'s own notice does not count (R5)', async t => {
  const { s, reel } = jobOf(t);
  await RR.readFrames(s); age(reel, 60000);
  const now = new Date().toISOString();
  s.chat.push({ id: 1, role: 'user', from: 'ui', text: 'before the render', at: new Date(Date.now() - 120000).toISOString() }, { id: 2, role: 'user', from: 'ui', text: 'stop, change the title', at: now },
    { id: 3, role: 'user', from: 'studio', text: 'My render stopped with an error. What happened, and what will you do next?', at: now, attach: { kind: 'task-failed' } }, { id: 4, role: 'user', text: 'typed before from was kept', at: now });
  refused(() => RR.frameGate(s, { replyTo: 1 }), /Read every frame/);
  assert.deepEqual(RR.frameGate(s, { replyTo: 2 }), { line: 'Studio: reel-v1.mp4, 0 of 72 frames read; not checked yet.' });
  assert.ok(RR.frameGate(s, { replyTo: 4 }), 'a line with no from is the person\'s');
  refused(() => RR.frameGate(s, { replyTo: 3 }), /Read every frame/);
  refused(() => RR.frameGate(s, { replyTo: 2, judge: true }), /The judge waits/);
});

test('R3: every reply of the agent goes through the check, whichever tool sends it', async t => {
  const { s } = jobOf(t);
  await RR.readFrames(s);
  t.after(() => C.checkWords(null));
  C.checkWords((st, p) => (p.from === 'Agent' ? RR.frameGate(st, { replyTo: p.replyTo }) : null));
  const st = { ...C.load(), job: s.job, chat: [] };
  refused(() => C.applyPatch(st, { reply: 'The render is up!', from: 'Agent' }), /Read every frame of reel-v1\.mp4 first/);
  assert.equal(st.chat.length, 0, 'nothing was said');
  C.applyPatch(st, { reply: 'Studio note', from: 'studio', kind: 'action' });
  C.applyPatch(st, { reply: 'from the chat model', from: 'anthropic' });
  assert.equal(st.chat.length, 2, 'Studio\'s own notes and the built-in chat are not the agent');
});

test('R11: an answer to the person and to Studio\'s notice at once goes through (every id the reply answers is checked)', async t => {
  const { s, reel } = jobOf(t), was = process.env.STUDIO_DIR;
  process.env.STUDIO_DIR = mkdtempSync(join(tmpdir(), 'render-frames-state-'));
  t.after(() => { rmSync(process.env.STUDIO_DIR, { recursive: true, force: true }); if (was == null) delete process.env.STUDIO_DIR; else process.env.STUDIO_DIR = was; C.checkWords(null); });
  age(reel, 60000); await RR.readFrames(s);
  const now = new Date().toISOString(), st = C.load();
  Object.assign(st, { job: s.job, chat: [{ id: 1, role: 'user', from: 'ui', text: 'make the title bigger', at: now, to: 'agent', status: 'seen' }, { id: 2, role: 'user', from: 'studio', text: 'My render stopped with an error. What happened, and what will you do next?', at: now, to: 'agent', status: 'seen' }], chatSeq: 2 });
  C.save(st);
  C.checkWords((x, p) => (p.from === CH.prettyName('test-agent') ? RR.frameGate(x, { replyTo: p.answers || p.replyTo }) : null));
  const r = CH.reply({ text: 'On it: the title goes bigger in the next draft.', replyTo: [1, 2], agent: 'test-agent' });
  assert.deepEqual(r.errs, []);
  assert.match(C.load().chat.at(-1).text, /Studio: reel-v1\.mp4, 0 of 72 frames read; not checked yet\.$/);
  assert.throws(() => CH.reply({ text: 'All done!', replyTo: [2], agent: 'test-agent' }), /Read every frame/, 'Studio\'s notice alone is not the person');
});

test('R6: a review that cannot run opens the gate, says why, lands in the notes and the judge says it too', async t => {
  const { s, reel } = jobOf(t);
  writeFileSync(reel, 'not a video');
  const r = await RR.readFrames(s);
  assert.ok(r.cannot, JSON.stringify(r));
  assert.match(RR.frameGate(s).line, /^Studio: the frame by frame review of reel-v1\.mp4 could not run \(.+\)\.$/);
  assert.ok(NOTES.read(s.job).notes.some(x => x.kind === 'render' && /The frame by frame review of reel-v1\.mp4 could not run/.test(x.text)), 'read back from the job notes');
  reviewed(s);
  assert.match(RR.judge(s, { scores: scores() }).frames, /could not run/, 'the judge\'s answer carries the line');
});

test('a new render starts the reading over; one older than 12 h does not block', async t => {
  const { s, reel } = jobOf(t);
  await readAll(s); assert.equal(RR.frameGate(s), null);
  const later = new Date(Date.now() + 5000); utimesSync(reel, later, later);
  assert.deepEqual(RR.frameReading(s).read, [], 'a new file: nothing read of it');
  refused(() => RR.frameGate(s), /0 of 72 frames read/);
  age(reel, 13 * 3600e3);
  assert.equal(RR.frameGate(s), null);
});

test('R7: the sheets are cut while the server keeps answering', async t => {
  const { s } = jobOf(t, 8);
  let ticks = 0; const tick = setInterval(() => ticks++, 1);
  const r = await RR.readFrames(s);
  clearInterval(tick);
  assert.equal(r.sheets.length, 3);
  assert.ok(ticks > 0, `the event loop ran ${ticks} times while ffmpeg cut the sheets`);
});

// The flash count (16ecc3e5): read from the output's own frames on the frame review, whatever made the flash, with the frames named.
// WCAG 2.3.1: more than three flashes in any second (7+ alternating changes) is over the limit
test('the frame review counts flashes from the frames: a strobe is flagged with its frames and in the notes; a clean reel is not', async t => {
  const { s, reel } = jobOf(t);
  const clean = await RR.readFrames(s);
  assert.match(clean.flash, /^ok/, clean.flash);
  // white and black every 3 frames at 24 fps: 8 changes in every second
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:size=270x480:rate=24:duration=3', '-vf', "geq=lum='if(lt(mod(N\\,6)\\,3)\\,16\\,235)':cb=128:cr=128", '-pix_fmt', 'yuv420p', reel]);
  const later = new Date(Date.now() + 5000); utimesSync(reel, later, later);
  const r = await RR.readFrames(s);
  assert.match(r.flash, /more than three flashes/);
  assert.match(r.flash, /8 times in frames 3 to 26 \(0.13 to 1.13 s\)/, r.flash); // frames 0-2 dark, the first change on frame 3, one second of 24 frames from there
  assert.match(r.next, /more than three flashes/);
  assert.ok(NOTES.read(s.job).notes.some(x => x.kind === 'render' && /reel-v1\.mp4 has more than three flashes/.test(x.text)), 'the person sees it in the job notes');
});
