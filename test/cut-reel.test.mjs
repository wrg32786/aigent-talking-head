// Render makes the reel from a video's HyperFrames cut (found while making a real ad, 12-19: Render's reel-v1 left out every
// HyperFrames graphic while the board showed the cut, so a learner downloading it would ship the bare draft). Tiny real renders
// stand in for the parts: red, then blue, each with a tone, so a joined reel says which part each second came from.
// Run: node --test test/cut-reel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as CR from '../kit/studio/cut-reel.mjs';
import { CONTRACT, tools } from '../kit/hyperframes/tools.mjs';

const FF = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = mkdtempSync(join(tmpdir(), 'cut-reel-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

// a job with two 320x180 compositions (2 s and 1.5 s) and a render of each unless told otherwise
function job(name, { renders = ['p1', 'p2'], rate2 = 10 } = {}) {
  const jd = join(dir, name), hf = join(jd, 'assets', 'hyperframes'); mkdirSync(join(hf, 'renders'), { recursive: true });
  for (const [c, s] of [['p1', 2], ['p2', 1.5]]) {
    mkdirSync(join(hf, c), { recursive: true });
    writeFileSync(join(hf, c, 'index.html'), `<div id="root" data-composition-id="${c}" data-start="0" data-duration="${s}" data-width="320" data-height="180"></div>`);
  }
  for (const [c, colour, s, r] of [['p1', 'red', 2, 10], ['p2', 'blue', 1.5, rate2]].filter(([c]) => renders.includes(c))) {
    const f = join(hf, 'renders', `${c}-a1b2c3d4.mp4`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colour}:s=320x180:r=${r}:d=${s}`, '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${s}`,
      '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', f]);
    const later = Date.now() / 1000 + 60; utimesSync(f, later, later); // rendered after the composition was written
  }
  return { jd, hf };
}
const cutOf = (hf, parts) => writeFileSync(join(hf, 'cut.json'), JSON.stringify({ parts }));
const seconds = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();
const picture = (f) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-'], { encoding: 'utf8' }).trim();
const lufs = (f) => +JSON.parse(spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-map', '0:a', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/\{[^{}]*"input_i"[^{}]*\}/)[0]).input_i;
const colourAt = (f, t) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-vf', 'crop=2:2:iw/2:ih/2', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); return b[0] > 150 && b[2] < 100 ? 'red' : b[2] > 150 && b[0] < 100 ? 'blue' : `rgb(${b[0]},${b[1]},${b[2]})`; };

test('no HyperFrames cut: Render renders the draft as before', () => {
  const jd = join(dir, 'plain'); mkdirSync(jd, { recursive: true });
  assert.equal(CR.plan(jd), null);
});

test('a cut whose parts all have a fresh render: Render makes the reel from it and says so', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('ready'); cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  const p = CR.plan(jd);
  assert.equal(p.refuse, undefined);
  assert.deepEqual(p.parts.map((x) => x.composition), ['p1', 'p2']);
  assert.match(p.note, /HyperFrames cut \(p1, p2\)/);
});

test('Render refuses a cut it cannot make: a part with no render, a part changed after its render, a gap', { skip: !FF && 'no ffmpeg' }, () => {
  const a = job('unrendered', { renders: ['p1'] }); cutOf(a.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  assert.match(CR.plan(a.jd).refuse, /p2 has no render.*render p2 with hyperframes_render first/);
  const b = job('stale'); cutOf(b.hf, [{ composition: 'p1', at: 0 }]);
  const later = Date.now() / 1000 + 120; utimesSync(join(b.hf, 'p1', 'index.html'), later, later);
  assert.match(CR.plan(b.jd).refuse, /p1 changed after its last render/);
  const c = job('gap'); cutOf(c.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 3 }]);
  assert.match(CR.plan(c.jd).refuse, /no part from 2 to 3 s/);
  const d = job('late'); cutOf(d.hf, [{ composition: 'p1', at: 1 }]);
  assert.match(CR.plan(d.jd).refuse, /no part from 0 to 1 s/);
  assert.throws(() => CR.make(a.jd), /p2 has no render/);
  // parts that overlap are no cut at all (wide-cut.check refuses them, and the board shows the draft), so the reel never plays a second twice
  const e = job('overlap'); cutOf(e.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 1 }]);
  assert.equal(CR.plan(e.jd), null);
});

test('the steps: the cut reel and the judge; the draft reel, its effects and the plan refix do not run', () => {
  const draft = [['kit/studio/broll-run.mjs', []], ['kit/reel.cjs', []], ['kit/fx.cjs', []], ['kit/spoken-fx.cjs', []], ['kit/studio/judge.mjs', ['--name', 'j', '--on', 'render']], ['kit/plan-fidelity/refix.mjs', []]];
  assert.deepEqual(CR.steps('j', draft), [['kit/studio/cut-reel.mjs', ['--name', 'j']], ['kit/studio/judge.mjs', ['--name', 'j', '--on', 'render']]]);
});

test('one part: the reel is its render, the picture as it was and the sound at delivery level, as the next reel-vN', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('one'); cutOf(hf, [{ composition: 'p1', at: 0 }]);
  writeFileSync(join(jd, 'reel-v1.mp4'), 'an earlier render');
  const out = CR.make(jd);
  assert.equal(out, join(jd, 'reel-v2.mp4'));
  const part = join(hf, 'renders', 'p1-a1b2c3d4.mp4');
  assert.equal(picture(out), picture(part), 'the picture is not encoded again');
  assert.ok(Math.abs(lufs(out) + 14) < 1, `-14 LUFS, got ${lufs(out)} from ${lufs(part)}`);
});

test('two parts: joined in order without encoding again, picture and sound', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('two'); cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  const out = CR.make(jd);
  assert.ok(Math.abs(seconds(out) - 3.5) < 0.15, `3.5 s, got ${seconds(out)}`);
  assert.equal(colourAt(out, 1), 'red');
  assert.equal(colourAt(out, 2.8), 'blue');
  assert.ok(Math.abs(lufs(out) + 14) < 1, `-14 LUFS, got ${lufs(out)}`);
  assert.match(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', out], { encoding: 'utf8' }), /audio/);
  assert.ok(!existsSync(join(jd, 'reel-v2.mp4')));
});

// Each AAC track starts with silence that only its own file says to skip, and ends padded. Copied end to end those stay in: a real video's
// voice was 26 ms late before the join, 53 ms late after it, with a 20 ms hole between. A click at 0.5 s of each part, over a steady tone
// (the limiter itself is 5 ms late, the same everywhere)
test('two parts: the sound stays with the picture on both sides of the join, with no hole between them', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('sync'), later = Date.now() / 1000 + 60;
  for (const [c, colour, s] of [['p1', 'red', 2], ['p2', 'blue', 1.6]]) {
    const f = join(hf, 'renders', `${c}-a1b2c3d4.mp4`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colour}:s=320x180:r=25:d=${s}`, '-f', 'lavfi', '-i', `aevalsrc='0.1*sin(2*PI*440*t)+0.7*between(t,0.5,0.502)':s=48000:d=${s}`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '256k', f]); utimesSync(f, later, later);
  }
  cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  for (const f of [CR.make(jd), join(CR.review(jd, { env: {} }).dir, 'video.mp4')]) {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 }), n = raw.length >> 2, s = Array.from({ length: n }, (_, i) => raw.readFloatLE(i * 4));
    const peak = (a, b) => { let at = a; for (let i = a; i < b; i++) if (Math.abs(s[i]) > Math.abs(s[at])) at = i; return at / 48000; };
    for (const [from, want] of [[0, 0.501], [96000, 2.501]]) { const got = peak(from, from + 48000); assert.ok(Math.abs(got - want) < 0.008, `${f}: the click of ${want} s is at ${got.toFixed(4)} s`); }
    const loud = (i) => Math.sqrt(s.slice(i, i + 240).reduce((t, x) => t + x * x, 0) / 240), usual = loud(72000);
    for (let i = 93600; i < 98400; i += 240) assert.ok(loud(i) > usual * 0.5, `${f}: a hole in the sound at ${(i / 48000).toFixed(3)} s`);
    const t = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim().split(/\r?\n/).map(parseFloat);
    assert.equal(t.length, 90, f); assert.ok(t.every((x, i) => Math.abs(x - i / 25) < 0.002), `${f}: frame times ${t.slice(0, 3)} ... ${t.slice(48, 53)}`);
  }
});

test('two parts encoded differently: refused, never a broken join', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('mismatch', { rate2: 25 }); cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  assert.throws(() => CR.make(jd), /p2's render is not encoded like p1's/);
  assert.ok(!existsSync(join(jd, 'reel-v1.mp4')));
});

test('a part with no sound, or silent, is joined as it is', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('quiet'); cutOf(hf, [{ composition: 'p1', at: 0 }]); const part = join(hf, 'renders', 'p1-a1b2c3d4.mp4'), later = Date.now() / 1000 + 60;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=10:d=2', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', part]); utimesSync(part, later, later);
  assert.ok(readFileSync(CR.make(jd)).equals(readFileSync(part)));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=10:d=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', part]); utimesSync(part, later, later);
  assert.ok(readFileSync(CR.make(jd)).equals(readFileSync(part)));
});

// Send to review: one small file to look at on a phone, a still and a note of what changed; whoever watches the folder looks for review.json
test('send to review: the joined cut, a poster and review.json last, each send its own version; no reel is made', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('review'); cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  const a = CR.review(jd, { title: 'The offer', changes: ['New hook'], question: 'Is the music loud enough?', env: {} }), at = join(jd, 'review-out', 'v1');
  assert.equal(a.dir, at);
  assert.deepEqual(readdirSync(at).sort(), ['poster.jpg', 'review.json', 'video.mp4']);
  const when = (f) => statSync(join(at, f)).mtimeMs; assert.ok(when('review.json') >= Math.max(when('video.mp4'), when('poster.jpg')), 'whoever finds review.json finds the rest');
  const j = JSON.parse(readFileSync(join(at, 'review.json'), 'utf8'));
  assert.deepEqual([j.title, j.job, j.version, j.changes, j.question], ['The offer', 'review', 'v1', ['New hook'], 'Is the music loud enough?']);
  assert.ok(Math.abs(j.seconds - 3.5) < 0.15); assert.ok(!Number.isNaN(Date.parse(j.date)));
  assert.deepEqual([colourAt(join(at, 'video.mp4'), 1), colourAt(join(at, 'video.mp4'), 2.8)], ['red', 'blue']);
  assert.ok(Math.abs(lufs(join(at, 'video.mp4')) + 14) < 1);
  assert.ok(readdirSync(jd).every((f) => !/^reel-v/.test(f)), 'a look is not a finished reel');
  assert.equal(CR.review(jd, { env: {} }).version, 'v2');
});

test('send to review: wide video comes down to 1280; with no cut it takes the newest reel; nothing to send says so and leaves nothing', { skip: !FF && 'no ffmpeg' }, () => {
  const jd = join(dir, 'reels'); mkdirSync(jd, { recursive: true });
  assert.throws(() => CR.review(jd, { env: {} }), /no finished render/i); assert.ok(!existsSync(join(jd, 'review-out')));
  for (const [v, c] of [[2, 'red'], [10, 'blue']]) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=1920x1080:r=10:d=1`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(jd, `reel-v${v}.mp4`)]);
  const out = join(CR.review(jd, { env: {} }).dir, 'video.mp4');
  assert.equal(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim(), '1280,720');
  assert.equal(colourAt(out, 0.5), 'blue', 'reel-v10, not reel-v2');
  const bad = job('bad', { renders: ['p1'] }); cutOf(bad.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  assert.throws(() => CR.review(bad.jd, { env: {} }), /p2 has no render/); assert.ok(!existsSync(join(bad.jd, 'review-out')));
});

test('a long video still fits a phone: its rate is set so the file stays under 30 MB', () => {
  assert.ok(CR.rate(10) <= 3500e3); for (const s of [60, 129, 600]) assert.ok((CR.rate(s) + 192e3) * s / 8 < 30e6, `${s} s`);
});

test('the agent sends the open video, and never without one', { skip: !FF && 'no ffmpeg' }, async () => {
  const { jd, hf } = job('jobs/open'); cutOf(hf, [{ composition: 'p1', at: 0 }]);
  const tool = tools({ root: () => hf }).find((x) => x.name === 'send_to_review');
  assert.equal((await tool.direct({ title: 'A look' })).dir, join(jd, 'review-out', 'v1'));
  const { hf: elsewhere } = job('motion/none'); await assert.rejects(tools({ root: () => elsewhere }).find((x) => x.name === 'send_to_review').direct({}), /Open a video first/);
  assert.ok(CONTRACT.some((l) => /Music sits about 10 dB under the voice/.test(l)));
});

// A gain that would push the peaks too high must not turn into one that rides the sound: loudnorm's linear mode does that quietly, and
// the music under a pause comes up. Voice with sharp peaks for 4 s, then the bed alone for 4 s: both must move by the same amount
test('the level is one gain: the music stays where it was under the voice, even when the peaks need holding down', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('balance'); const part = join(hf, 'renders', 'p1-a1b2c3d4.mp4'), later = Date.now() / 1000 + 60;
  writeFileSync(join(hf, 'p1', 'index.html'), readFileSync(join(hf, 'p1', 'index.html'), 'utf8').replace('data-duration="2"', 'data-duration="8"'));
  const voice = "if(lt(t,4),0.1*sin(2*PI*440*t)+0.6*exp(-900*mod(t,0.5)),0)", bed = '0.0126*sin(2*PI*2000*t)';
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=10:d=8', '-f', 'lavfi', '-i', `aevalsrc='${voice}+${bed}':s=48000:d=8`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '256k', part]); utimesSync(part, later, later);
  cutOf(hf, [{ composition: 'p1', at: 0 }]);
  const mean = (file, from) => +/mean_volume: (-?[\d.]+)/.exec(spawnSync('ffmpeg', ['-hide_banner', '-ss', String(from), '-t', '3', '-i', file, '-map', '0:a', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)[1];
  const out = CR.make(jd), voiceUp = mean(out, 0.5) - mean(part, 0.5), bedUp = mean(out, 4.5) - mean(part, 4.5);
  assert.ok(voiceUp > 4, `the test needs a real gain, got ${voiceUp} dB`);
  assert.ok(Math.abs(voiceUp - bedUp) < 0.7, `voice +${voiceUp.toFixed(1)} dB, music +${bedUp.toFixed(1)} dB`);
});

// The page's button: POST /api/review runs the same send as a task of its own, so Studio keeps answering while ffmpeg works
const post = async (res0, { file, job: name = 'one', busy, path = '/api/review', method = 'POST' } = {}) => {
  const said = [], ran = []; let state = { job: name };
  const run = (kind, steps, done) => { if (busy) throw Object.assign(new Error('busy: draft is running'), { code: 409 }); ran.push([kind, steps(), done]); };
  const took = await CR.route({ ROOT: dir, C: { load: () => state, applyPatch: (st, x) => said.push(x) }, json: (res, code, body) => Object.assign(res, { code, body }), readBody: async () => ({ file }),
    runTask: run, update: (fn) => { fn(state); return state; }, view: (st) => ({ state: st }) }, path, method, {}, res0);
  return { took, code: res0.code, body: res0.body, ran, said };
};

test('the button: the finished video on screen is sent as a task, and the chat says where the copy is', async () => {
  const jd = join(dir, 'jobs', 'one'); mkdirSync(jd, { recursive: true }); for (const n of [2, 10]) writeFileSync(join(jd, `reel-v${n}.mp4`), 'a reel');
  const a = await post({}, { file: 'jobs/one/reel-v10.mp4' });
  assert.deepEqual([a.took, a.code, a.ran[0][0], a.ran[0][1]], [true, 202, 'review copy', [['kit/studio/cut-reel.mjs', ['--name', 'one', '--review']]]]);
  a.ran[0][2]('noise\nReview copy v1 is ready, 0:41 and 12.3 MB: jobs/one/review-out/v1/video.mp4\n');
  assert.deepEqual(a.said, [{ reply: 'Review copy v1 is ready, 0:41 and 12.3 MB: jobs/one/review-out/v1/video.mp4', from: 'studio', kind: 'action' }]);
  assert.equal((await post({}, { path: '/api/reviews' })).took, false); assert.equal((await post({}, { method: 'GET' })).took, false);
  await assert.rejects(post({}, { file: 'jobs/one/reel-v10.mp4', busy: true }), (e) => e.code === 409);
});

test('the button never sends another video than the one on screen, and says what to do instead', async () => {
  const jd = join(dir, 'jobs', 'two'); mkdirSync(join(jd, 'build'), { recursive: true });
  const none = await post({}, { job: 'two', file: 'jobs/two/build/quick/preview.mp4' }); assert.deepEqual([none.code, none.ran.length], [409, 0]); assert.match(none.body.error, /no finished render.*Ask the chat to render/);
  writeFileSync(join(jd, 'reel-v1.mp4'), 'an older render');
  const rough = await post({}, { job: 'two', file: 'jobs/two/build/quick/preview.mp4' }); assert.deepEqual([rough.code, rough.ran.length], [409, 0]); assert.match(rough.body.error, /on screen is not the newest finished render.*Ask the chat to render/);
  const nothing = await post({}, { job: '' }); assert.equal(nothing.code, 409); assert.match(nothing.body.error, /Open a video first/);
});

test('the button on a HyperFrames cut: the cut is what the board shows, so it goes whatever is on the player; an unfinished cut does not', { skip: !FF && 'no ffmpeg' }, async () => {
  const ok = job('jobs/cut'); cutOf(ok.hf, [{ composition: 'p1', at: 0 }]);
  assert.equal((await post({}, { job: 'cut', file: 'jobs/cut/build/quick/preview.mp4' })).code, 202);
  const bad = job('jobs/half', { renders: ['p1'] }); cutOf(bad.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  const r = await post({}, { job: 'half' }); assert.equal(r.code, 409); assert.match(r.body.error, /p2 has no render/); assert.match(r.body.error, /Ask the chat/); assert.ok(!/hyperframes_/.test(r.body.error), 'no tool name for the person');
});

test('the page has the button under the player, for a video that is there, and Studio answers its route', () => {
  const read = (f) => readFileSync(new URL('../kit/studio/' + f, import.meta.url), 'utf8');
  assert.match(read('web/src/studio/Watch.jsx'), /onClick=\{\(\) => !reviewOff && onReview\(p\.file\)\}>Send to review<\/button>/);
  assert.match(read('web/src/studio/Storyboard.jsx'), /onReview=\{S\.review\}/); assert.match(read('web/src/studio/store.jsx'), /call\('\/api\/review', \{ file \}\)/);
  assert.match(read('server.mjs'), /await CR\.route\(\{[^}]*runTask[^}]*\}, p, M, req, res\)/);
});
