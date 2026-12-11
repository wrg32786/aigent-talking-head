// Part B of the frame review (kit/studio/frame-closeups.mjs; render-review.mjs readFrames and frameGate): once every sheet of a render is
// read, its close-ups. On ad take 1 as its render recorded it (tests/fixtures/frame-review-take1.json; the faults are in Pheme's brief,
// pheme-vault vault/handoff/studio-frame-review-2026-12-10/BRIEF.md) the list holds the frames the brief names at each edge of a word, a
// cut, a zoom, and a word behind the person during a zoom. A word edge is a crop of its box at full size, every other frame is whole and
// 540 wide, a chunk is under 5k tokens; effects count only in the -fx- reel. Then, on a real video: the close-ups come after the sheets and
// every reply waits on them, a saw is only ever credited to its own chunk, and a quick render gets close-ups only when the person asked for
// it (Titus 12-11: they cost about 7 times the sheets). The list and the plan need no ffmpeg; the pictures and the gate do (skipped
// without, and the smoke job runs them).
// Run: node --test tests/frame-closeups.test.mjs
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../kit/studio/core.mjs';
import * as CU from '../kit/studio/frame-closeups.mjs';
import * as RR from '../kit/studio/render-review.mjs';

const FF = ['ffmpeg', 'ffprobe'].every(c => spawnSync(c, ['-version'], { stdio: 'ignore' }).status === 0);
const test = nodeTest, withFF = (name, fn) => nodeTest(name, { skip: !FF && 'no ffmpeg on this machine' }, fn);
const T = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'frame-review-take1.json'), 'utf8'));
const put = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
const older = (file, ms) => { const t = new Date(Date.now() - ms); utimesSync(file, t, t); };
let n = 0;
// a job under jobs/ with a render and the files it was made with, as a render keeps them: the words in its reel-v1.build snapshot and in
// build/ (where the judge reads them for an -fx- reel), the cut, graphics and effects in the snapshot. reel: its name; video: a real one (seconds, size) or a stand-in file
function job(t, { reel = 'reel-fx-v1.mp4', words = T.words, cut = T.cut, effects = T.effects, graphics = T.graphics, video = null } = {}) {
  const jobs = join(C.ROOT, 'jobs'), made = !existsSync(jobs), name = `frame-closeups-${process.pid}-${++n}`, dir = join(jobs, name);
  t.after(() => { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); if (made && !readdirSync(jobs).length) rmSync(jobs, { recursive: true, force: true }); });
  const shown = { fps: 24, frames: T.frames, words: words.map(([w, kind, a, b, behind, box]) => ({ w, kind, a, b, behind, box })) };
  put(join(dir, 'build', 'shown.json'), shown); put(join(dir, 'reel-v1.build', 'shown.json'), shown);
  put(join(dir, 'reel-v1.build', 'cut.json'), cut); put(join(dir, 'reel-v1.build', 'fx.json'), { effects }); put(join(dir, 'reel-v1.build', 'graphics.json'), graphics);
  older(join(dir, 'build', 'shown.json'), 60000); // drawn before the reel was
  const file = join(dir, reel); mkdirSync(dir, { recursive: true });
  if (video) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${video.size || '540x960'}:rate=24:duration=${video.seconds}`, '-pix_fmt', 'yuv420p', file]); else writeFileSync(file, 'a stand-in: the list reads no pixels');
  return { s: { job: name, chat: [] }, dir, out: `jobs/${name}/${reel}` };
}
const at = (l, f) => (l.find(x => x.frame === f) || { why: [] }).why;

test('ad take 1: the list holds the frames the brief names at each edge, cut and zoom, and every word behind him during a zoom', t => {
  const { s, out } = job(t), l = CU.list(s, out, 24, T.frames), has = new Set(l.map(x => x.frame));
  const brief = {
    'opening fade from black, 0 to 5 (the first 3 frames of the reel)': [0, 1, 2],
    'YOU up for 3 frames, 7 to 9, and the frame it should be gone': [7, 8, 9, 10],
    'ASKED up for 7 frames, 83 to 89': [83, 84, 85, 87, 88, 89, 90],
    'the ChatGPT pill stretches on 120': [94, 95, 96, 118, 119, 120, 121],
    'lean-in under the behind-layer NEVER, 129 to 133': [129, 130, 131, 132, 133],
    'the bite stays in NEVER after the lean-in, 159 to 163': [159, 160, 161, 162, 163],
    'the panel comes in, 216': [214, 215, 216, 217],
    'AI EMPLOYEE jumps to his neck as the panel cuts out, 305': [303, 304, 305, 306],
    'WRITTEN / CODE THEN, 329 to 360: its edges': [329, 330, 331, 358, 359, 360, 361],
    'LIVE up 5 frames, 447 to 451': [447, 448, 449, 450, 451],
    'ANSWER up 6 frames, 474 to 479': [474, 475, 476, 477, 478, 479],
    '"a" alone before "month", 538 to 546: it comes on': [538, 539, 540],
    '"month" jumps place on its exit frame, 560': [557, 558, 559, 560],
    'the last NEVER floats above his head before the push, 643 to 649': [643, 644, 645, 646, 647, 648, 649],
    'the slow-push ends before the reel does, 672 to 679': [672, 673, 674, 675, 676, 677, 678, 679],
  };
  for (const [what, frames] of Object.entries(brief)) assert.deepEqual(frames.filter(f => !has.has(f)), [], what);
  assert.ok(at(l, 130).includes('title "never" behind the person during lean-in'), at(l, 130).join(' | '));
  assert.ok(at(l, 305).includes('B-roll goes') && at(l, 305).includes('caption "EMPLOYEE" goes'), at(l, 305).join(' | '));
  assert.ok(at(l, 560).includes('title "month" should be gone'), at(l, 560).join(' | '));
  assert.ok(at(l, 675).includes('slow-push ends') && at(l, 679).includes('the reel ends'));
  assert.ok(l.every(x => x.frame >= 0 && x.frame < T.frames), 'no frame outside the reel');
  const [bx, by, bw, bh] = T.words.find(w => w[0] === 'ChatGPT')[5];
  assert.deepEqual(l.find(x => x.frame === 120).boxes, { graphic: [bx, by, bx + bw, by + bh] }, 'a word edge carries its box');
  assert.equal(l.find(x => x.frame === 7).whole, false, 'a word edge alone is a crop, not a whole frame');
  assert.equal(l.find(x => x.frame === 305).whole, true, 'a cut is a whole frame');
});

test('ad take 1: crops at full size and whole frames 540 wide, in chunks under 5k tokens, about 7 times the sheets', t => {
  const { s, out } = job(t), l = CU.list(s, out, 24, T.frames), p = CU.plan(l, 1080, 1920);
  const whole = p.pictures.filter(x => x.kind === 'whole'), crops = p.pictures.filter(x => x.kind === 'crop');
  assert.ok(whole.every(x => x.width === 540 && x.frames.length <= 2), 'whole frames, two to a picture, 540 wide');
  assert.deepEqual(l.filter(x => x.whole).map(x => x.frame), whole.flatMap(x => x.frames), 'every whole frame is in a picture');
  assert.equal(crops.flatMap(x => x.crops).length, l.reduce((k, x) => k + Object.keys(x.boxes).length, 0), 'every word edge is cropped');
  for (const c of crops.flatMap(x => x.crops)) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1080 && c.y + c.h <= 1920 && c.w % 2 === 0 && c.h % 2 === 0, JSON.stringify(c));
  assert.ok(crops.every(x => new Set(x.crops.map(c => c.kind)).size === 1), 'captions, titles and graphics each have their own pictures');
  const byChunk = new Map(); for (const x of p.pictures) byChunk.set(x.chunk, (byChunk.get(x.chunk) || 0) + x.tokens);
  assert.ok(Math.max(...byChunk.values()) <= 5000, 'no chunk over 5k tokens');
  assert.equal(byChunk.size, p.chunks); assert.deepEqual([...byChunk.keys()], [...Array(p.chunks).keys()], 'chunks in order, none empty');
  const sheets = 14 * CU.tokens(2160, 1920); // part A: 680 frames, 50 a sheet
  assert.ok(p.tokens > 5 * sheets && p.tokens < 9 * sheets, `${p.tokens} tokens against ${sheets} for the sheets`);
});

test('a render without its effects pass lists no effect and no zoom; a render being made lists nothing yet', t => {
  const { s, out, dir } = job(t, { reel: 'reel-v1.mp4' }), l = CU.list(s, out, 24, T.frames);
  assert.ok(!l.some(x => x.why.some(w => /effect |lean-in|slow-push/.test(w))), 'the effects are only in reel-fx-v1');
  assert.ok(at(l, 305).includes('B-roll goes'), 'the cut is still there');
  writeFileSync(join(dir, 'reel-v2.mp4'), 'newer, still being made');
  assert.equal(CU.list(s, out, 24, T.frames), null, 'the files the judge reads are reel-v2\'s now: nothing is kept for reel-v1');
});

// a reel of 3 s (72 frames) with two words, a B-roll shot and no effects: a few close-ups
const small = { words: [['HELLO', 'caption', 5, 30, false, [0.3, 0.6, 0.4, 0.08]], ['NOW', 'title', 20, 60, true, [0.2, 0.2, 0.6, 0.1]]], cut: { segs: [{ file: 'x.mp4', in: 0, out: 2.7 }], inserts: [{ at: 1, dur: 0.5, place: 'top' }], tail: 0.3 }, effects: [], graphics: [] };
const said = (r, what = 'the test picture, its counter running, no fault') => r.sheets.map(x => `frames ${x.frames.join(', ')}: ${what}`);
const sheetsDone = async s => { let r = await RR.readFrames(s); while (!r.done && !r.closeup) r = await RR.readFrames(s, { output: basename(r.output), chunk: r.chunk, saw: said(r) }); return r; };
const refused = (f, re) => assert.throws(f, e => e.code === 409 && re.test(e.message), re);

withFF('the close-ups come after the sheets; every reply and the judge wait on them; a saw is credited to its own chunk only', async t => {
  const { s } = job(t, { reel: 'reel-v1.mp4', video: { seconds: 3 }, ...small });
  const first = await sheetsDone(s);
  assert.equal(first.closeup, true, JSON.stringify(first).slice(0, 300));
  assert.equal(first.chunk, 72, 'numbered after the last frame, so a sheet\'s answer is never taken for it');
  assert.ok(first.sheets.length && first.sheets.every(x => existsSync(x.file) && ['crop', 'whole'].includes(x.kind) && x.frames.every(f => x.why[f].length)), JSON.stringify(first.sheets[0]));
  const size = f => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', f], { encoding: 'utf8' })).streams[0];
  refused(() => RR.frameGate(s), /^Look at the close-ups of reel-v1\.mp4 first: studio_render_frames with output: "reel-v1\.mp4" \(every frame read, 0 of \d+ close-ups looked at\)/);
  refused(() => RR.frameGate(s, { judge: true }), /The judge waits/);
  const after = { id: 9, role: 'user', from: 'ui', text: 'make it faster', at: new Date().toISOString() }; s.chat.push(after);
  assert.match(RR.frameGate(s, { replyTo: 9 }).line, /^Studio: reel-v1\.mp4, every frame read, 0 of \d+ close-ups looked at; not checked yet\.$/);
  await assert.rejects(RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: [...said(first), 'and one picture too many'] }), new RegExp(`one entry for each picture you were given \\(${first.sheets.length}\\)`));
  await assert.rejects(RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: first.sheets.map(() => 'ok') }), /saw for the picture of frames \d/);
  const stale = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 0, saw: said(first) }); // a sheet's chunk number, sent again
  assert.match(stale.refused, /^chunk 0 is not open: nothing was marked read\.$/);
  assert.equal(stale.chunk, 72, 'the open chunk comes back');
  let r = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: said(first) }); const looked = first.sheets.length;
  if (!r.done) assert.match((await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: said(first) })).refused, /^chunk 72 is not open/, 'the same answer twice credits nothing');
  const all = [...first.sheets]; while (!r.done) { all.push(...r.sheets); r = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: r.chunk, saw: said(r) }); }
  const w = all.find(x => x.kind === 'whole'), c = all.find(x => x.kind === 'crop');
  assert.equal(size(w.file).width, 540 * w.frames.length, 'whole frames 540 wide, side by side');
  assert.ok(size(c.file).width < 540, 'a crop is the word\'s box, not the frame');
  assert.ok(r.closeups >= looked && r.looked === r.closeups && r.closeupNotes.length === r.closeups, JSON.stringify(r).slice(0, 300));
  assert.equal(RR.frameGate(s), null, 'every close-up looked at: the gate is open');
});

withFF('a quick render the agent made for itself gets the sheets only; one the person asked for gets its close-ups', async t => {
  const { s, dir } = job(t, { reel: 'reel-v1.mp4', video: { seconds: 3 }, ...small }), quick = join(dir, 'build', 'quick', 'quick.mp4');
  for (const f of ['shown.json']) put(join(dir, 'build', 'quick', f), readFileSync(join(dir, 'build', f), 'utf8'));
  put(join(dir, 'build', 'quick', 'cut.json'), small.cut);
  older(join(dir, 'reel-v1.mp4'), 120000);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=270x480:rate=24:duration=3', '-pix_fmt', 'yuv420p', quick]);
  assert.equal(RR.outputOf(s), `jobs/${s.job}/build/quick/quick.mp4`);
  const mine = await sheetsDone(s);
  assert.deepEqual([mine.done, mine.closeups], [true, undefined], 'the agent\'s own quick render: a draft, the sheets only');
  assert.equal(RR.frameGate(s), null);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=270x480:rate=24:duration=3', '-pix_fmt', 'yuv420p', quick]); // the person presses Quick render
  put(join(dir, 'build', 'quick', 'asked.json'), { by: 'person', mtimeMs: statSync(quick).mtimeMs });
  const theirs = await sheetsDone(s);
  assert.equal(theirs.closeup, true, 'the person asked for it: its close-ups too');
  assert.ok(theirs.sheets.every(x => x.kind === 'crop' || x.frames.length), 'pictures of the quick render');
  refused(() => RR.frameGate(s), /Look at the close-ups of quick\.mp4 first/);
});
