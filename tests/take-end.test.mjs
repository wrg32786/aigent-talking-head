// How a reel ends (kit/take-end.cjs): in Loop 4 the last 1.3 seconds were one frozen frame of the owner, held so the closing title could stand, and the office file was cut
// off at its end. The reel runs on the take's own picture after the last word, and ends on its last good frame.
// Run: node tests/take-end.test.mjs   (needs ffmpeg; part of npm run check)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'end-')), TE = require('../kit/take-end.cjs');
if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.log('skipped: no ffmpeg'); process.exit(0); }
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); }, ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), near = (a, b, d = 0.12) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
// a take that moves all the time: somebody speaks until `talk`, then it is quiet
const take = (name, secs, talk, vf = 'null') => { const f = join(work, name); ff('-f', 'lavfi', '-i', `testsrc2=s=180x320:r=25:d=${secs}`, '-f', 'lavfi', '-i', `sine=440:d=${secs}`, '-vf', vf, '-af', `volume='if(lt(t,${talk}),0.5,0)':eval=frame`, '-c:v', 'libx264', '-crf', '6', '-g', vf === 'null' ? '10' : '250', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', '-t', String(secs), f); return f; };
// how many seconds at the end of a video stand still
const frozen = f => { const p = spawnSync('ffmpeg', ['-v', 'quiet', '-i', f, '-an', '-vf', 'scale=45:80,format=gray,fps=24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 }).stdout, S = 45 * 80, N = p.length / S; let k = 0; for (let i = N - 1; i > 0; i--, k++) { let d = 0; for (let q = 0; q < S; q++) d += Math.abs(p[i * S + q] - p[(i - 1) * S + q]); if (d / S > 0.15) break; } return k / 24; };

try {
  const whole = take('whole.mp4', 6, 3);
  await t('where a take really ends is found when it is probed: whole, cut off, and one that stands still', () => {
    const w = TE.good(whole); near(w.end, 6); assert.deepStrictEqual([w.why, TE.note(whole)], [null, null]);
    const cut = take('cut.mp4', 6, 3); truncateSync(cut, Math.round(statSync(cut).size * 0.8)); const c = TE.good(cut); near(c.says, 6); assert.ok(c.why === 'cut off' && c.end > 3 && c.end < 5.6, JSON.stringify(c)); assert.match(TE.note(cut), /is damaged: its picture stops at [\d.]+ s of 6\.0\. The reel ends there/); assert.ok(!/[—]/.test(TE.note(cut)));
    const still = take('still.mp4', 6, 3, "trim=0:4.5,setpts=PTS-STARTPTS,fps=25,tpad=stop_duration=1.5:stop_mode=clone"), s = TE.good(still); assert.strictEqual(s.why, 'stands still'); near(s.end, 4.5, 0.2); assert.strictEqual(TE.good(join(work, 'none.mp4')), null);
  });
  await t('somebody who holds a pose at the end is no frozen file, and a frozen end is found in a file with many keyframes too', () => {
    // the picture stands, and one small thing in it still moves, the way somebody breathes and blinks
    const stop = 'trim=0:4.5,setpts=PTS-STARTPTS,fps=25,tpad=stop_duration=1.5:stop_mode=clone', pose = take('pose.mp4', 6, 3, stop + ",geq=lum='lum(X,Y)+if(between(X,10+mod(N,60),17+mod(N,60))*between(Y,200,207),80,0)':cb='cb(X,Y)':cr='cr(X,Y)'"), p = TE.good(pose);
    assert.deepStrictEqual([p.why, TE.note(pose)], [null, null], JSON.stringify(p)); near(p.end, 6);
    const keys = join(work, 'keys.mp4'); ff('-f', 'lavfi', '-i', 'testsrc2=s=180x320:r=25:d=6', '-vf', stop, '-c:v', 'libx264', '-crf', '18', '-g', '12', '-pix_fmt', 'yuv420p', '-t', '6', keys); const k = TE.good(keys); assert.strictEqual(k.why, 'stands still', JSON.stringify(k)); near(k.end, 4.5, 0.2);
  });

  // a build whose last clip ends with the last word, and a closing title that wants 1.4 s more
  const build = (name, src, srcOut) => { const job = join(work, name), b = join(job, 'build'), clip = join(job, 'clips', 'clip-001.mp4'); mkdirSync(b, { recursive: true }); mkdirSync(dirname(clip), { recursive: true }); ff('-i', src, '-t', String(srcOut), '-vf', 'fps=24,format=yuv420p', '-c:v', 'libx264', '-c:a', 'aac', clip);
    writeFileSync(join(job, 'clips', 'clips.json'), JSON.stringify({ src: [src], takes: ['x'], clips: [{ id: 'clip-001', file: clip, take: src.split('/').pop(), src_in: 0, src_out: srcOut, dur: srcOut, words: [] }] })); const cut = { segs: [{ file: '../clips/clip-001.mp4', in: 0, out: srcOut }], tail: 1.4, punch: false, beatSync: false, glitch: false, grade: false, vignette: false }; return { b, cut, clip }; };
  await t('the end runs on the take itself, and nothing stands still in the video', () => {
    const { b, cut } = build('more', whole, 3.1), said = TE.into(b, cut); assert.match(said, /nothing stands still/); near(cut.segs[0].more, 1.4); assert.deepStrictEqual([cut.tail, cut.ended], [1.4, undefined]);
    writeFileSync(join(b, 'cut.json'), JSON.stringify(cut)); const run = () => execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: b, stdio: 'pipe', env: { ...process.env, NOSFX: '1', NOBED: '1' } }); run(); const out = join(b, 'out.mp4'); near(TE.good(out).end, 4.5, 0.15); assert.ok(frozen(out) < 0.15, `${frozen(out)} s stand still`);
    delete cut.segs[0].more; writeFileSync(join(b, 'cut.json'), JSON.stringify(cut)); run(); assert.ok(frozen(out) > 1.2, 'without it, the last frame is held: what the owner saw');
  });
  await t('with several takes, each of another shape than the reel, the end still runs on its own take', () => {
    // a wide take, cut upright the way kit/clip.py does it, with a crop for each take in clips.json
    const wide = join(work, 'wide.mp4'); ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=6', '-f', 'lavfi', '-i', 'sine=440:d=6', '-af', "volume='if(lt(t,3),0.5,0)':eval=frame", '-c:v', 'libx264', '-g', '10', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-t', '6', wide);
    const { b, cut, clip } = build('wide', wide, 3.1), list = join(dirname(clip), 'clips.json'); ff('-i', wide, '-t', '3.1', '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)*0.3:(ih-1920)*0.5,setsar=1,fps=24,format=yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', clip);
    writeFileSync(list, JSON.stringify({ ...JSON.parse(readFileSync(list, 'utf8')), cropx: { 'wide.mp4': 0.3, 'other.mp4': 0.7 } })); assert.match(TE.into(b, cut), /^the end: 1\.4 s of your own picture/); near(cut.segs[0].more, 1.4);
  });
  await t('a take with no more picture: the reel ends there. Speech that goes on is not shown without its sound. The short tail of every reel stays', () => {
    const a = build('short', take('short.mp4', 3.3, 3), 3.1), said = TE.into(a.b, a.cut); assert.match(said, /^WARNING: the take has only 0\.\d s of picture/); assert.ok(a.cut.ended && a.cut.tail < 0.35 && a.cut.tail === a.cut.segs[0].more, JSON.stringify(a.cut));
    const talks = build('talks', take('talks.mp4', 6, 6), 3.1); TE.into(talks.b, talks.cut); assert.ok(talks.cut.tail <= 0.35, 'lips that move without a sound: ' + talks.cut.tail); const c = { segs: [{ file: 'x.mp4', in: 0, out: 1 }], tail: 0.3 }; assert.strictEqual(TE.into(work, c), null); assert.strictEqual(c.tail, 0.3);
  });
  await t('every way to a video uses it: the render, the quick preview and the storyboard', () => { for (const [f, call] of [['reel.cjs', 'TE.into(build, cut, caps)'], ['placing.cjs', 'TE.into(build, cut, caps)'], ['studio/media.mjs', 'TE.good(abs)']]) assert.ok(readFileSync(join(KIT, f), 'utf8').includes(call), f); });
  console.log(`\ntake end: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
