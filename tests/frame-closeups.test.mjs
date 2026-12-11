// Part B of the frame review: once every sheet of a render is read, its close-ups (kit/studio/frame-closeups.mjs, through render-review.mjs
// frameReading, readFrames and frameGate). Each test is a row of Titus's closed list for PR 203 (Titus reports/gates
// 2026-12-11-studio-pr203-partb-threat-model.md) and goes through render-review.mjs, so on main it fails at its own assert:
//   brief  on ad take 1 as its render recorded it (tests/fixtures/frame-review-take1.json; the faults are in Pheme's brief, pheme-vault
//          vault/handoff/studio-frame-review-2026-12-10/BRIEF.md) the frames the brief names at each edge, cut, zoom and word behind him
//   T1     a render is a render by Studio's own record of it: the named output's own files, whatever the agent names or renders next
//   T2     the person's ask: only the Quick render button writes it, keyed to the quick render it was made for and held until met; it
//          never turns a render's close-ups off
//   T3     a word whose box cannot be cropped is shown whole, never left out; with no cut kept, the ends and words are still there
//   T4     every reply and the judge wait on every close-up, with part A's exception for an answer to the person; a quick render the agent
//          makes for itself never lifts the gate of the newest render (R1)
//   R4     when the close-ups cannot be made, the sheets and their gate stay as they were
//   T5     crops at full size and whole frames 540 wide, chunks of 5k tokens or less, every frame in a picture
// Needs ffmpeg and ffprobe for the videos (skipped without, and the smoke job runs them); the T2 source check needs neither.
// Run: node --test tests/frame-closeups.test.mjs
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../kit/studio/core.mjs';
import * as NOTES from '../kit/studio/notes.mjs';
import * as RR from '../kit/studio/render-review.mjs';

const FF = ['ffmpeg', 'ffprobe'].every(c => spawnSync(c, ['-version'], { stdio: 'ignore' }).status === 0);
const test = (name, fn) => nodeTest(name, { skip: !FF && 'no ffmpeg on this machine' }, fn);
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), T = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'frame-review-take1.json'), 'utf8'));
const put = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
const older = (file, ms) => { const t = new Date(Date.now() - ms); utimesSync(file, t, t); };
// a video of n frames at 24 fps: a plain gray one is made fast at any size, the test picture when its pictures are looked at
const video = (file, { frames, size = '540x960', plain = true }) => { mkdirSync(dirname(file), { recursive: true }); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', plain ? `color=c=gray:s=${size}:r=24` : `testsrc=size=${size}:rate=24`, '-frames:v', String(frames), '-pix_fmt', 'yuv420p', file]); };
let n = 0;
// a job under jobs/ with a render and the files it was made with, as a render keeps them: the words in its reel-v1.build snapshot and in
// build/ (where the judge reads them for an -fx- reel), the cut, graphics and effects in the snapshot
function job(t, { reel = 'reel-fx-v1.mp4', words = T.words, cut = T.cut, effects = T.effects, graphics = T.graphics, frames = T.frames, size = '1080x1920', plain = true } = {}) {
  const jobs = join(C.ROOT, 'jobs'), made = !existsSync(jobs), name = `frame-closeups-${process.pid}-${++n}`, dir = join(jobs, name);
  t.after(() => { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); if (made && !readdirSync(jobs).length) rmSync(jobs, { recursive: true, force: true }); });
  const shown = { fps: 24, frames, words: words.map(([w, kind, a, b, behind, box]) => ({ w, kind, a, b, behind, box })) };
  put(join(dir, 'build', 'shown.json'), shown); put(join(dir, 'reel-v1.build', 'shown.json'), shown);
  if (cut) put(join(dir, 'reel-v1.build', 'cut.json'), cut);
  put(join(dir, 'reel-v1.build', 'fx.json'), { effects }); put(join(dir, 'reel-v1.build', 'graphics.json'), graphics);
  older(join(dir, 'build', 'shown.json'), 60000); // drawn before the reel was
  video(join(dir, reel), { frames, size, plain });
  return { s: { job: name, chat: [] }, dir, out: `jobs/${name}/${reel}` };
}
// part B's close-ups of an output, as Studio keeps them: { why: { frame: [why] }, pictures }
const closeups = (s, out) => { const d = RR.frameReading(s, out); assert.ok(d && d.full && d.full.pictures, `no close-ups listed for ${out}`); return d.full; };
const has = (P, f) => Object.prototype.hasOwnProperty.call(P.why, f);
const whyOf = (P, f) => P.why[f] || [];
const shownWhole = P => new Set(P.pictures.filter(x => x.kind === 'whole').flatMap(x => x.frames));
const cropped = P => P.pictures.filter(x => x.kind === 'crop').flatMap(x => x.crops);
// how the model counts a picture: resized to 1568 px on its long side and 1.15 megapixels at most, then w x h / 750
const tokens = (w, h) => { const k = Math.min(1, 1568 / Math.max(w, h), Math.sqrt(1.15e6 / (w * h))); return Math.ceil((w * k) * (h * k) / 750); };

// a reel of 3 s (72 frames) with two words, a B-roll shot and no effects: a few close-ups
const small = { words: [['HELLO', 'caption', 5, 30, false, [0.3, 0.6, 0.4, 0.08]], ['NOW', 'title', 20, 60, true, [0.2, 0.2, 0.6, 0.1]]], cut: { segs: [{ file: 'x.mp4', in: 0, out: 2.7 }], inserts: [{ at: 1, dur: 0.5, place: 'top' }], tail: 0.3 }, effects: [], graphics: [], frames: 72, size: '540x960', plain: false };
const said = (r, what = 'the test picture, its counter running, no fault') => r.sheets.map(x => `frames ${x.frames.join(', ')}: ${what}`);
const sheetsDone = async s => { let r = await RR.readFrames(s); while (!r.done && !r.closeup) r = await RR.readFrames(s, { output: basename(r.output), chunk: r.chunk, saw: said(r) }); return r; };
const refused = (f, re) => assert.throws(f, e => e.code === 409 && re.test(e.message), re);
// a quick render beside the job's render, with the files a quick render keeps; the person asks for it, or the agent made it for itself
const quickOf = (s, dir, { ask = false } = {}) => { const q = join(dir, 'build', 'quick'), file = join(q, 'quick.mp4'); put(join(q, 'shown.json'), readFileSync(join(dir, 'build', 'shown.json'), 'utf8')); put(join(q, 'cut.json'), { segs: [{ file: 'x.mp4', in: 0, out: 2.7 }], tail: 0.3 }); video(file, { frames: 72, size: '270x480', plain: false }); if (ask) put(join(q, 'asked.json'), { by: 'person', mtimeMs: statSync(file).mtimeMs }); return { file, out: `jobs/${s.job}/build/quick/quick.mp4`, ask: join(q, 'asked.json') }; };
const readAll = async (s, output) => { let r = await RR.readFrames(s, { output }); while (!r.done) r = await RR.readFrames(s, { output: basename(r.output), chunk: r.chunk, saw: said(r) }); return r; };

test('brief: ad take 1\'s close-ups hold the frames the brief names at each edge, cut and zoom, and every word behind him during a zoom', t => {
  const { s, out } = job(t), P = closeups(s, out);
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
  for (const [what, frames] of Object.entries(brief)) assert.deepEqual(frames.filter(f => !has(P, f)), [], what);
  assert.ok(whyOf(P, 130).includes('title "never" behind the person during lean-in'), whyOf(P, 130).join(' | '));
  assert.ok(whyOf(P, 305).includes('B-roll goes') && whyOf(P, 305).includes('caption "EMPLOYEE" goes'), whyOf(P, 305).join(' | '));
  assert.ok(whyOf(P, 560).includes('title "month" should be gone') && whyOf(P, 675).includes('slow-push ends') && whyOf(P, 679).includes('the reel ends'));
  const [bx, by, bw, bh] = T.words.find(w => w[0] === 'ChatGPT')[5], c = cropped(P).find(c => c.frame === 120);
  assert.ok(c && c.kind === 'graphic' && c.x <= bx * 1080 && c.y <= by * 1920 && c.x + c.w >= (bx + bw) * 1080 - 2 && c.y + c.h >= (by + bh) * 1920 - 2, `the pill's crop holds its box: ${JSON.stringify(c)}`);
  assert.ok(!shownWhole(P).has(7) && cropped(P).some(c => c.frame === 7), 'a word edge alone is a crop, not a whole frame');
  assert.ok(shownWhole(P).has(305) && shownWhole(P).has(130), 'a cut and a word behind him during a zoom are whole frames');
});

test('T5: word crops at full size and whole frames 540 wide, in chunks of 5k tokens or less, every listed frame in a picture', t => {
  const { s, out } = job(t), P = closeups(s, out), whole = P.pictures.filter(x => x.kind === 'whole'), crops = P.pictures.filter(x => x.kind === 'crop');
  assert.ok(whole.every(x => x.width === 540 && x.frames.length <= 2), 'whole frames, two to a picture, 540 wide');
  const pictured = new Set([...shownWhole(P), ...cropped(P).map(c => c.frame)]);
  assert.deepEqual(Object.keys(P.why).map(Number).filter(f => !pictured.has(f)), [], 'no listed frame is left out of the pictures');
  for (const c of cropped(P)) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1080 && c.y + c.h <= 1920 && c.w % 2 === 0 && c.h % 2 === 0, JSON.stringify(c));
  assert.ok(crops.every(x => new Set(x.crops.map(c => c.kind)).size === 1), 'captions, titles and graphics each have their own pictures');
  const byChunk = new Map(); for (const x of P.pictures) byChunk.set(x.chunk, (byChunk.get(x.chunk) || 0) + x.tokens);
  assert.ok(Math.max(...byChunk.values()) <= 5000, 'no chunk over 5k tokens: the cap splits chunks');
  assert.deepEqual([...byChunk.keys()].sort((a, b) => a - b), [...Array(P.chunks).keys()], 'chunks in order, none empty');
  const sheets = 14 * tokens(2160, 1920); // part A: 680 frames, 50 a sheet
  assert.ok(P.tokens > 5 * sheets && P.tokens < 9 * sheets, `${P.tokens} tokens against ${sheets} for the sheets`);
});

test('a render without its effects pass has no effect or zoom among its close-ups', t => {
  const { s, out } = job(t, { reel: 'reel-v1.mp4' }), P = closeups(s, out);
  assert.ok(!Object.values(P.why).flat().some(w => /effect |lean-in|slow-push/.test(w)), 'the effects are only in reel-fx-v1');
  assert.ok(whyOf(P, 305).includes('B-roll goes'), 'the cut is still there');
});

test('T1: a render is a render by its own record: a newer one being made, or the agent naming the quick render, never turns its close-ups off', async t => {
  const { s, dir, out } = job(t, { reel: 'reel-v1.mp4' });
  older(join(dir, 'reel-v1.mp4'), 120000);
  s.task = { kind: 'render', status: 'running', at: Date.now() - 1000 }; writeFileSync(join(dir, 'reel-v2.mp4'), 'half written'); // the next render, being written
  assert.equal(RR.outputOf(s), out);
  assert.ok(has(closeups(s, out), 305), 'reel-v1 is listed from its own files while reel-v2 is written');
  await assert.rejects(RR.readFrames(s, { output: 'quick.mp4' }), /output: quick\.mp4 is not the newest render or quick render/, 'there is no quick render to name');
});

test('T2: the ask is keyed to the quick render it was made for: the agent\'s own gets the sheets only, the person\'s gets close-ups, an ask holds until it is met, and no ask turns a render\'s off', async t => {
  const { s, dir } = job(t, { reel: 'reel-v1.mp4', ...small }), rOut = `jobs/${s.job}/reel-v1.mp4`;
  assert.ok(RR.frameReading(s, rOut).full, 'a render: close-ups, with no ask anywhere');
  older(join(dir, 'reel-v1.mp4'), 120000);
  let q = quickOf(s, dir);
  assert.equal(RR.outputOf(s), q.out);
  assert.equal(RR.frameReading(s, q.out).full, undefined, 'the agent\'s own quick render (no ask): a draft, the sheets only');
  put(q.ask, { by: 'person', mtimeMs: statSync(q.file).mtimeMs + 5000 });
  assert.equal(RR.frameReading(s, q.out).full, undefined, 'an ask made after this quick render is not for it');
  q = quickOf(s, dir, { ask: true }); // the person presses Quick render
  assert.ok(RR.frameReading(s, q.out).full.pictures.length, 'the person asked for this one: close-ups');
  q = quickOf(s, dir); // the agent makes its own over it before the close-ups are looked at
  assert.ok(RR.frameReading(s, q.out).full.pictures.length, 'an ask not met yet holds for the quick render made over it');
  const r = await readAll(s, 'quick.mp4');
  assert.ok(r.closeups > 0 && r.looked === r.closeups, 'every close-up looked at: the ask is met');
  q = quickOf(s, dir);
  assert.equal(RR.frameReading(s, q.out).full, undefined, 'a met ask does not carry to the next quick render');
  put(q.ask, { by: 'person', mtimeMs: 1 }); assert.ok(RR.frameReading(s, rOut).full, 'a stale ask: the render keeps its close-ups');
  unlinkSync(q.ask); assert.ok(RR.frameReading(s, rOut).full, 'no ask: the render keeps its close-ups');
});

nodeTest('T2: only the person\'s Quick render writes the ask; every MCP call that makes a quick render says it is the agent\'s', () => {
  const src = f => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), 'utf8') : ''), kit = ['kit/mcp.mjs', 'kit/studio/memory-tools.mjs', 'kit/studio/server.mjs', 'kit/studio/render-review.mjs', 'kit/studio/frame-closeups.mjs'];
  assert.deepEqual(kit.filter(f => /writeFileSync\([^;]*asked\.json/.test(src(f))), ['kit/studio/server.mjs'], 'the ask is written by Studio\'s server only');
  const s = src('kit/studio/server.mjs'), handler = s.slice(s.indexOf("if (p === '/api/quick' && M === 'POST')"), s.indexOf('// point and say'));
  assert.match(handler, /if \(qb\?\.by !== 'agent'\) try \{ writeFileSync\(join\(QR\.dirOf\(st\.job\), 'asked\.json'\)/, 'in the Quick render handler, and only when the agent did not ask for it');
  for (const f of ['kit/mcp.mjs', 'kit/studio/memory-tools.mjs']) for (const m of src(f).matchAll(/studioPost\(a, ([^,]+), (\{[^}]*\})/g)) if (/quick|a\.action/.test(m[1])) assert.match(m[2], /by: 'agent'/, `${f}: ${m[0]}`);
  assert.ok(!/asked\.json/.test(src('kit/mcp.mjs')) && !/asked\.json/.test(src('kit/studio/memory-tools.mjs')), 'no MCP tool names the ask');
});

test('T3: a word whose box cannot be cropped (none, under 2 px, off the frame, not numbers) is shown whole; a box over the edge is cut to the frame; with no cut kept, the ends and words are still listed', t => {
  const bad = [['NOBOX', 'caption', 10, 20, false, null], ['FLAT', 'caption', 30, 40, false, [0.3, 0.6, 0, 0.08]], ['AWAY', 'title', 50, 60, false, [1.4, 0.2, 0.3, 0.1]], ['NAN', 'title', 70, 80, false, [0.2, 'x', 0.3, 0.1]],
    ['BELOW', 'title', 90, 95, false, [0.2, 1.2, 0.3, 0.1]], ['DOT', 'caption', 100, 105, false, [0.5, 0.5, 0.0005, 0.0005]], ['EDGE', 'caption', 110, 115, false, [0.95, 0.5, 0.2, 0.05]], ['OK', 'caption', 125, 135, false, [0.3, 0.6, 0.4, 0.08]]];
  const { s, out } = job(t, { reel: 'reel-v1.mp4', words: bad, cut: null, effects: [], graphics: [], frames: 150, size: '540x960' }), P = closeups(s, out);
  for (const f of [10, 11, 12, 17, 18, 19, 20, 30, 39, 40, 50, 60, 70, 80, 90, 95, 100, 105]) assert.ok(has(P, f) && shownWhole(P).has(f) && !cropped(P).some(c => c.frame === f), `frame ${f}: listed and whole (${whyOf(P, f).join(' | ')})`);
  const edge = cropped(P).filter(c => c.frame === 110);
  assert.ok(edge.length === 1 && edge[0].x + edge[0].w <= 540 && edge[0].w >= 20 && edge[0].h >= 20, `a box over the edge: a crop inside the frame, not a sliver: ${JSON.stringify(edge)}`);
  assert.ok(cropped(P).some(c => c.frame === 125) && !shownWhole(P).has(125), 'a good box is still a crop');
  assert.ok([0, 1, 2, 147, 148, 149].every(f => has(P, f)), 'no cut.json: the reel\'s ends are still listed');
});

test('R4: when the close-ups cannot be made, the sheets and their gate stay as they were; once they are read the gate opens with Studio\'s line, and it is logged', async t => {
  const { s } = job(t, { reel: 'reel-v1.mp4', ...small, cut: { segs: 7 } }); // a cut the list cannot read
  for (let i = 0; i < 3; i++) refused(() => RR.frameGate(s), /^Read every frame of reel-v1\.mp4 first: .*\(0 of 72 frames read\)/); // three refused replies
  const r = await readAll(s);
  assert.deepEqual([r.done, r.read, typeof r.closeupsCannot], [true, 72, 'string'], JSON.stringify(r).slice(0, 300));
  assert.match(RR.frameGate(s).line, /^Studio: the close-ups of reel-v1\.mp4 could not be made \(.+\)\.$/);
  assert.equal(NOTES.read(s.job).notes.filter(x => /The close-ups of reel-v1\.mp4 could not be made/.test(x.text)).length, 1, 'in the job\'s notes, once');
});

test('R1: a quick render the agent made for itself never lifts the gate of the newest render while that render\'s close-ups are unread; one the person asked for does', async t => {
  const { s, dir } = job(t, { reel: 'reel-v1.mp4', ...small }); older(join(dir, 'reel-v1.mp4'), 120000); // made before the quick renders below
  const first = await sheetsDone(s); assert.equal(first.closeup, true);
  refused(() => RR.frameGate(s), /^Look at the close-ups of reel-v1\.mp4 first/);
  let q = quickOf(s, dir); assert.equal(RR.outputOf(s), q.out);
  refused(() => RR.frameGate(s), /^Read every frame of quick\.mp4 first/);
  const mine = await readAll(s, 'quick.mp4'); assert.equal(mine.closeups, undefined, 'the agent\'s own: sheets only');
  refused(() => RR.frameGate(s), /^Look at the close-ups of reel-v1\.mp4 first: studio_render_frames with output: "reel-v1\.mp4"/);
  s.chat.push({ id: 7, role: 'user', from: 'ui', text: 'is it done?', at: new Date().toISOString() });
  assert.match(RR.frameGate(s, { replyTo: 7 }).line, /^Studio: reel-v1\.mp4, every frame read, 0 of \d+ close-ups looked at; not checked yet\.$/, 'an answer to the person still goes, with the render\'s line');
  await readAll(s, 'reel-v1.mp4');
  assert.equal(RR.frameGate(s), null, 'the render\'s close-ups looked at: open');
  q = quickOf(s, dir, { ask: true });
  refused(() => RR.frameGate(s), /^Read every frame of quick\.mp4 first/);
  await readAll(s, 'quick.mp4');
  assert.equal(RR.frameGate(s), null, 'the person\'s quick render, read with its close-ups: open');
});

test('R1: a render the person has moved past is not held: once their quick render made after it has every close-up looked at, the render\'s unread close-ups do not come back', async t => {
  const { s, dir } = job(t, { reel: 'reel-v1.mp4', ...small }); older(join(dir, 'reel-v1.mp4'), 120000);
  assert.equal((await sheetsDone(s)).closeup, true, 'the render\'s sheets read, its close-ups not');
  quickOf(s, dir, { ask: true });
  await readAll(s, 'quick.mp4');
  assert.equal(RR.frameGate(s), null, 'the person\'s quick render read with its close-ups (the ask met): the render is behind them');
  quickOf(s, dir);
  await readAll(s, 'quick.mp4');
  assert.equal(RR.frameGate(s), null, 'nor after a quick render the agent makes next');
});

test('T4: the close-ups come after the sheets; every reply and the judge wait on each of them, but an answer to the person; a saw is credited to its own chunk only', async t => {
  const { s } = job(t, { reel: 'reel-v1.mp4', ...small });
  const first = await sheetsDone(s);
  assert.equal(first.closeup, true, `after the last sheet: ${JSON.stringify(first).slice(0, 200)}`);
  assert.equal(first.chunk, 72, 'numbered after the last frame, so a sheet\'s answer is never taken for it');
  assert.ok(first.sheets.length && first.sheets.every(x => existsSync(x.file) && ['crop', 'whole'].includes(x.kind) && x.frames.every(f => x.why[f].length)), JSON.stringify(first.sheets[0]));
  refused(() => RR.frameGate(s), /^Look at the close-ups of reel-v1\.mp4 first: studio_render_frames with output: "reel-v1\.mp4" \(every frame read, 0 of \d+ close-ups looked at\)/);
  refused(() => RR.frameGate(s, { judge: true }), /The judge waits/);
  s.chat.push({ id: 9, role: 'user', from: 'ui', text: 'make it faster', at: new Date().toISOString() });
  assert.match(RR.frameGate(s, { replyTo: 9 }).line, /^Studio: reel-v1\.mp4, every frame read, 0 of \d+ close-ups looked at; not checked yet\.$/);
  await assert.rejects(RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: [...said(first), 'and one picture too many'] }), new RegExp(`one entry for each picture you were given \\(${first.sheets.length}\\)`));
  await assert.rejects(RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: first.sheets.map(() => 'ok') }), /saw for the picture of frames \d/);
  const stale = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 0, saw: said(first) }); // a sheet's chunk number, sent again
  assert.deepEqual([stale.refused, stale.chunk], ['chunk 0 is not open: nothing was marked read.', 72], 'the open chunk comes back');
  let r = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: said(first) });
  if (!r.done) assert.match((await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: 72, saw: said(first) })).refused, /^chunk 72 is not open/, 'the same answer twice credits nothing');
  const all = [...first.sheets]; while (!r.done) { refused(() => RR.frameGate(s), /Look at the close-ups/); all.push(...r.sheets); r = await RR.readFrames(s, { output: 'reel-v1.mp4', chunk: r.chunk, saw: said(r) }); }
  const size = f => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', f], { encoding: 'utf8' })).streams[0];
  const w = all.find(x => x.kind === 'whole'), c = all.find(x => x.kind === 'crop');
  assert.equal(size(w.file).width, 540 * w.frames.length, 'whole frames 540 wide, side by side');
  assert.ok(size(c.file).width < 540, 'a crop is the word\'s box, not the frame');
  assert.ok(r.closeups === all.length && r.looked === r.closeups && r.closeupNotes.length === r.closeups, JSON.stringify(r).slice(0, 300));
  assert.equal(RR.frameGate(s), null, 'every close-up looked at: the gate is open');
});
