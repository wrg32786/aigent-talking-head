// Every frame of a render is read before the agent judges it or talks about it (kit/studio/render-review.mjs readFrames, frameGate):
// sheets of 50 numbered frames, 3 a call, each sheet said; the judge and every reply wait, except an answer to the person, which carries
// Studio's own line; a new render starts over; a render older than 12 h does not block; a review that cannot run opens the gate and says so.
// Needs ffmpeg and ffprobe. Run: node --test tests/render-frames.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as C from '../kit/studio/core.mjs';
import * as RR from '../kit/studio/render-review.mjs';

// a job folder under jobs/ with a 3 s reel at 24 fps (72 frames); removed after, and jobs/ with it when the test made it
const jobOf = t => {
  const jobs = join(C.ROOT, 'jobs'), made = !existsSync(jobs); mkdirSync(jobs, { recursive: true });
  const dir = mkdtempSync(join(jobs, 'render-frames-')), job = dir.split(/[\\/]/).pop(), reel = join(dir, 'reel-v1.mp4');
  t.after(() => { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); if (made && !readdirSync(jobs).length) rmSync(jobs, { recursive: true, force: true }); });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=270x480:rate=24:duration=3', '-pix_fmt', 'yuv420p', reel]);
  return { s: { job, chat: [] }, reel };
};
const refused = (f, re) => assert.throws(f, e => e.code === 409 && re.test(e.message), re);
const said = n => Array.from({ length: n }, (_, i) => `sheet ${i + 1}: the test picture, its counter running, no text, no cut`);

test('every frame, 50 to a numbered sheet; the judge and a reply wait until each sheet is said', t => {
  const { s } = jobOf(t);
  const first = RR.readFrames(s);
  assert.equal(first.frames, 72);
  assert.deepEqual(first.sheets.map(x => x.frames), [[0, 49], [50, 71]]);
  assert.ok(first.sheets.every(x => existsSync(x.file)), 'the sheets are made');
  refused(() => RR.frameGate(s), /Read every frame of reel-v1\.mp4 first: studio_render_frames \(0 of 72 frames read\)/);
  refused(() => RR.frameGate(s, { judge: true }), /The judge waits/);
  refused(() => RR.judge(s, {}), /run studio_review_render/); // the review comes first, as before
  mkdirSync(join(C.ROOT, 'jobs', s.job, 'review'), { recursive: true }); writeFileSync(join(C.ROOT, 'jobs', s.job, 'review', 'reel-v1.json'), JSON.stringify({ sheets: [] }));
  refused(() => RR.judge(s, {}), /Read every frame of reel-v1\.mp4 first/);
  assert.throws(() => RR.readFrames(s, { saw: 'one line for both sheets, which is not enough' }), /one entry for each sheet you were given \(2\)/);
  assert.throws(() => RR.readFrames(s, { saw: ['sheet 1: the test picture, its counter running', 'ok'] }), /saw for frames 50 to 71/);
  const done = RR.readFrames(s, { saw: said(2) });
  assert.deepEqual([done.done, done.read, done.notes.map(x => x.frames)], [true, 72, [[0, 49], [50, 71]]]);
  assert.equal(RR.frameGate(s), null, 'every frame read: the gate is open');
});

test('an answer to a message the person sent after the render goes through, with Studio\'s line on it', t => {
  const { s, reel } = jobOf(t);
  RR.readFrames(s);
  const old = new Date(Date.now() - 60000); utimesSync(reel, old, old);
  s.chat.push({ id: 1, role: 'user', text: 'before the render', at: new Date(Date.now() - 120000).toISOString() }, { id: 2, role: 'user', text: 'stop, change the title', at: new Date().toISOString() });
  refused(() => RR.frameGate(s, { replyTo: 1 }), /Read every frame/);
  assert.deepEqual(RR.frameGate(s, { replyTo: 2 }), { line: 'Studio: reel-v1.mp4, 0 of 72 frames read; not checked yet.' });
  refused(() => RR.frameGate(s, { replyTo: 2, judge: true }), /The judge waits/);
});

test('a new render starts the reading over; one older than 12 h does not block', t => {
  const { s, reel } = jobOf(t);
  RR.readFrames(s); RR.readFrames(s, { saw: said(2) }); assert.equal(RR.frameGate(s), null);
  const later = new Date(Date.now() + 5000); utimesSync(reel, later, later);
  assert.deepEqual(RR.frameReading(s).read, [], 'a new file: nothing read of it');
  refused(() => RR.frameGate(s), /0 of 72 frames read/);
  const past = new Date(Date.now() - 13 * 3600e3); utimesSync(reel, past, past);
  assert.equal(RR.frameGate(s), null);
});

test('a review that cannot run opens the gate and says why', t => {
  const { s, reel } = jobOf(t);
  writeFileSync(reel, 'not a video');
  const r = RR.readFrames(s);
  assert.ok(r.cannot, JSON.stringify(r));
  assert.match(RR.frameGate(s).line, /^Studio: the frame by frame review of reel-v1\.mp4 could not run \(.+\)\.$/);
});
