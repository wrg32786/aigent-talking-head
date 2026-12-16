// AI-first mode: a reel starts on picture and ends as the agent asked. A plain agent's video opened on a black frame nobody asked for (our house opening), and the two
// seconds it asked its closing title to hold were taken and never given: the whole end of a reel was skipped in this mode. Needs ffmpeg and Chrome.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { tmpdir } from 'node:os'; import { fileURLToPath } from 'node:url'; import { findChrome } from '../kit/chrome.mjs';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), TE = require('../kit/take-end.cjs'), WE = require('../kit/word-edits.cjs');
const chrome = (() => { try { return existsSync(findChrome()); } catch { return false; } })(), ff = spawnSync('ffmpeg', ['-version']).status === 0;

test('the hold of a closing title: as long as asked, given back when it goes, and nothing stays up that nobody asked for', () => {
  const T = (start, text, more = {}) => ({ mode: 7, start, end: start + 1.4, text, words: [[start, start + 0.3, text]], ...more }), cut = () => ({ segs: [{ file: 'a.mp4', in: 0, out: 5 }], tail: 0.3 }), run = (flips, c = cut()) => { const caps = { authoredPlan: true, flips }; TE.asked(caps, c); return { caps, c }; };
  const held = run([T(1, 'one'), T(4.4, 'two', { holdLast: 2 })]); assert.deepEqual([held.c.tail, held.c.holdLast, held.caps.flips[1].end], [1.4, true, 99]);
  run([T(1, 'one'), T(4.4, 'two', { holdLast: 2 })], held.c); assert.equal(held.c.tail, 1.4, 'a rebuild adds nothing');
  run([T(1, 'one'), T(4.4, 'two', { holdLast: 3 })], held.c); assert.equal(held.c.tail, 2.4, 'a new length counts from the start'); run([T(1, 'one'), T(4.4, 'two')], held.c); assert.deepEqual([held.c.tail, held.c.holdLast, held.c.heldTail], [0.3, undefined, undefined], 'taken out again');
  const room = run([T(4.4, 'two', { holdLast: 1 })], { ...cut(), tail: 2 }); assert.deepEqual([room.c.tail, room.c.heldTail, room.caps.flips[0].end], [2, undefined, 99], 'the picture lasts longer than asked already: the title still stands to the end');
  for (const flips of [[T(4.4, 'two')], [T(4.4, 'two', { cta: true, ask: 1 })], [T(1, 'one', { holdLast: 2 }), T(4.4, 'two')]]) { const was = JSON.stringify(flips), r = run(flips); assert.deepEqual([r.c.tail, JSON.stringify(r.caps.flips)], [0.3, was]); }
});

test('a real draft and render: the first frame is the take, and the last title stands to the end', { skip: chrome && ff ? false : 'this needs Chrome and ffmpeg' }, () => {
  const d = mkdtempSync(join(tmpdir(), 'ends-')), take = join(d, 'take'), job = join(d, 'jobs', 'ends'), b = join(job, 'build'); mkdirSync(take); mkdirSync(job, { recursive: true });
  try {
    const words = 'this is how it ends today'.split(' ').map((w, i) => [+(0.2 + i * 0.4).toFixed(2), +(0.5 + i * 0.4).toFixed(2), w]), clip = join(take, 'clip-001.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=270x480:r=24:d=2.8', '-f', 'lavfi', '-i', `aevalsrc=exprs='0.4*sin(2*PI*220*t)*(${words.map(([a, z]) => `between(t\\,${a}\\,${z})`).join('+')})':s=48000:d=2.8`, '-shortest', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip]);
    writeFileSync(join(take, 'clips.json'), JSON.stringify({ src: [clip], clips: [{ id: 'clip-001', file: clip, take: '0.mp4', src_in: 0, src_out: 2.8, dur: 2.8, status: 'keep', text: words.map(w => w[2]).join(' '), words }] }));
    const reel = (...a) => { const r = spawnSync(process.execPath, [join(KIT, 'reel.cjs'), '--jobs', join(d, 'jobs'), '--name', 'ends', '--authored', ...a], { encoding: 'utf8', env: { ...process.env, STUDIO_CLOUD: 'off' }, maxBuffer: 1 << 26 }); assert.equal(r.status, 0, (r.stdout + r.stderr).slice(-1500)); return r.stdout + r.stderr; };
    WE.write(job, { titles: [{ say: 'ends today', text: 'ends | today', hero: 'today', layer: 'front', effect: ['titleBuild:line'], hold: 2 }] });
    reel('--clips', take, '--draft', '--force', '--no-reframe', '--no-grade-match'); assert.equal(JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')).segs[0].fadeIn, 0);
    const log = reel('--rebuild'), out = join(job, 'reel-v1.mp4'), long = f => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString(), len = long(out);
    assert.match(log, /the closing title "ends today" stands to the end, 2 s or more from its last word on, as asked/); assert.ok(Math.abs(len - 4.2) < 0.15, `"today" is said at 2.2 and 2 s follow it: ${len} s`);
    const light = t => { const px = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', out, '-frames:v', '1', '-vf', 'scale=90:160,format=gray', '-f', 'rawvideo', '-']); return px.reduce((a, x) => a + x, 0) / px.length; };
    assert.ok(light(0) > light(0.5) * 0.8, `the first frame: ${light(0).toFixed(0)}, half a second on: ${light(0.5).toFixed(0)}`);
    const up = JSON.parse(readFileSync(join(b, 'shown.json'), 'utf8')).words.filter(w => /today/i.test(w.w)); assert.ok(Math.max(...up.map(w => w.b)) / 24 > len - 0.15, 'the title is up on the last frames: ' + JSON.stringify(up));
    // taken out again, the time goes too: in the file the render reads, and in the video
    const { hold, ...plain } = WE.read(job).titles[0]; WE.write(job, { titles: [plain] }); assert.match(reel('--rebuild'), /the closing title no longer holds the end/);
    const after = JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')); assert.deepEqual([after.tail, after.holdLast, after.heldTail], [0.3, undefined, undefined]); const short = long(join(job, 'reel-v2.mp4')); assert.ok(Math.abs(short - 3.1) < 0.15, `${short} s without the hold`);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
