// The checks see what the render draws (lap5d item 2). The quick preview the storyboard and the draft checks are made from never drew a title's exit that
// moves the picture at a cut (each piece was drawn without the titles, and the pieces met at that cut), so the board showed a slight shrink of the title
// only; and the check of the finished render counted the swapped cut as a cut. Here on a garden-tour script:
//   1. the quick preview draws the move in one piece, as the render does, and the board's still falls in the middle of it
//   2. the board and the judge name the cut by what the render draws there (the exit), with what was planned beside it
//   3. a cut planned plain is a flag in plain words when a title's exit of the whole reel took it, or when the render's own frames move round it; Studio
//      takes that exit off before it hands over, and a title's own exit, a clean cut and a glitch seam are no flag
// Run: node tests/render-cuts.test.mjs   (the frame and preview parts need ffmpeg, Python with OpenCV and Chrome: they say so and skip without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'render-cuts-'));
Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), STUDIO_PREVIEWS: 'off' }); mkdirSync(join(work, 'studio'), { recursive: true });
const QR = await import('../kit/studio/quick-render.mjs'), BP = await import('../kit/studio/board-preview.mjs'), { PY } = await import('../kit/logo-fetch.mjs'), { findChrome } = await import('../kit/chrome.mjs');
const PFR = require('../kit/plan-fidelity/rendered.cjs'), R = require('../kit/rules.cjs');
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const ff = (cwd, ...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd, stdio: 'pipe' });

// a garden tour in three shots; the first title leaves on the first cut, by the reel's own exit (the job's titleExit), as on lap5d
const cut = { segs: [{ file: 'a.mp4', in: 0, out: 4.5 }, { file: 'b.mp4', in: 0, out: 2.5, transition: 'cut' }, { file: 'a.mp4', in: 1, out: 3 }], tail: 0 };
const caps = { titleExit: 'polaroid', flips: [{ start: 0.4, end: 4.46, mode: 7, text: 'TOMATOES|basil|MINT', phrase: true }, { start: 5, end: 6.4, mode: 7, text: 'compost', exit: false }] };
const words = [{ start: 0.4, end: 0.9, word: 'tomatoes' }, { start: 4.5, end: 4.9, word: 'then' }, { start: 7, end: 7.4, word: 'water' }];

try {
  await t('the quick preview keeps a cut a title\'s exit moves in one piece; with no exit the pieces meet there as before', () => {
    const g = QR.groupsOf(cut, { seconds: 4, shots: 3, caps }).map(x => [x.t0, +x.dur.toFixed(2)]);
    assert.deepStrictEqual(g, [[0, 7], [7, 2]], 'no piece ends on the cut the polaroid owns: ' + JSON.stringify(g));
    assert.deepStrictEqual(QR.groupsOf(cut, { seconds: 4, shots: 3, caps: { flips: [] } }).map(x => x.t0), [0, 4.5], 'with no exit the first piece ends on that cut');
  });
  await t('the board and the judge name the cut by what the render draws there, and the board\'s still falls in the middle of the move', () => {
    const C = BP.cutsOf(cut, words, caps), first = C.find(c => Math.abs(c.at - 4.5) < 0.01);
    assert.deepStrictEqual([first.transition, first.planned, first.lead, first.title], ['polaroid', 'cut', 0.45, 'TOMATOES basil MINT']);
    assert.strictEqual(BP.cutsOf(cut, words).find(c => Math.abs(c.at - 4.5) < 0.01).transition, 'cut', 'without the titles it is the plain cut it says');
    const mv = BP.movesOf(cut, [{ n: 1, cuts: C }]);
    assert.strictEqual(mv.length, 1); assert.ok(mv[0].t > 4.05 && mv[0].t < 4.5, `the still is before the cut, half way through the shrink (${mv[0].t})`);
  });
  await t('a cut planned plain that a title\'s exit took is a flag in plain words, and Studio takes the exit off before it hands over', () => {
    const cuts = BP.cutsOf(cut, words, caps).map(c => ({ ...c, moving: Math.abs(c.at - 4.5) < 0.01 ? 9 : 0 }));
    const fl = PFR.flags({ cut, shown: { words: [], fps: 24 }, caps, cuts });
    assert.deepStrictEqual(fl.map(f => f.drift), ['cut-swap'], JSON.stringify(fl));
    assert.match(fl[0].what, /the cut at 4\.5 s was planned as a plain cut, and the render drew the title "TOMATOES basil MINT" leaving by polaroid there instead: the picture shrinks into a tilted card/);
    assert.ok(!/[\u2014]/.test(fl[0].what + fl[0].fix), 'plain words, no dashes');
    const b = join(work, 'build'); mkdirSync(b); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
    const log = PFR.fix(b, fl), after = R.readCaptions(join(b, 'captions.js'));
    assert.strictEqual(after.flips[0].exit, false); assert.match(log.join(' '), /leaves without its polaroid, so the cut at 4\.5 s is plain as planned/);
    assert.deepStrictEqual(R.titleExitSeams(after, cut), {}, 'drawn again, the cut is plain');
    assert.strictEqual(PFR.rows(fl)[0].ok, false);
  });
  await t('the render\'s own frames: a plain cut that moves is a flag; a clean cut, a title\'s own exit and a glitch seam are not', () => {
    const own = { ...caps, titleExit: undefined, flips: [{ ...caps.flips[0], exit: 'polaroid' }] }, oc = BP.cutsOf(cut, words, own).map(c => ({ ...c, moving: 9 }));
    assert.deepStrictEqual(PFR.flags({ cut, shown: { words: [], fps: 24 }, caps: own, cuts: oc }).map(f => f.drift), ['cut-moves'], 'the title\'s own exit is planned, yet the plain cut at 7 s that moves is not');
    const plain = BP.cutsOf(cut, words).map(c => ({ ...c, moving: 0 }));
    assert.deepStrictEqual(PFR.flags({ cut, shown: { words: [], fps: 24 }, caps: { flips: [] }, cuts: plain }), []);
    const glitch = { ...cut, segs: cut.segs.map((s, i) => (i === 2 ? { ...s, transition: 'glitch' } : s)) };
    assert.deepStrictEqual(PFR.flags({ cut: glitch, shown: { words: [], fps: 24 }, caps: { flips: [] }, cuts: BP.cutsOf(glitch, words).map(c => ({ ...c, moving: c.at > 6 ? 6 : 0 })) }), [], 'a glitch seam is planned to move');
    const moved = PFR.flags({ cut, shown: { words: [], fps: 24 }, caps: { flips: [] }, cuts: BP.cutsOf(cut, words).map(c => ({ ...c, moving: c.at > 6 ? 5 : 0 })) });
    assert.deepStrictEqual(moved.map(f => [f.drift, f.cut]), [['cut-moves', 7]]); assert.match(moved[0].what, /planned as a plain cut, and on the render the whole picture moves on 5 frames round it/);
  });
  await t('judge_frames.py counts the frames that move round a cut: the shrink-to-card many, a plain cut none', () => {
    if (!FF || !CV) return skip('no ffmpeg or Python with OpenCV for the frames');
    const d = join(work, 'asm'); mkdirSync(d);
    for (const [f, src] of [['a.mp4', 'smptebars=s=1080x1920:r=24:d=5'], ['b.mp4', 'rgbtestsrc=s=1080x1920:r=24:d=5']]) ff(d, '-f', 'lavfi', '-i', src, '-f', 'lavfi', '-i', 'sine=f=300:d=5', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f);
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ ...cut, grade: false, glitch: false })); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: d, env: { ...process.env, NOBED: '1', NOSFX: '1' }, stdio: 'pipe' });
    writeFileSync(join(d, 'ask.json'), JSON.stringify({ words: [], cuts: [108, 168] }));
    const P = JSON.parse(execFileSync(PY, [join(KIT, 'judge_frames.py'), join(d, 'out.mp4'), join(d, 'ask.json')]).toString().trim().split('\n').pop());
    assert.ok(P.cuts[0].moving >= PFR.LIMITS.MOVING, `the polaroid at 4.5 s moves on ${P.cuts[0].moving} frames`);
    assert.strictEqual(P.cuts[1].moving, 0, 'the plain cut at 7 s moves on none');
  });
  await t('the quick preview itself draws the shrink-to-card, as the render does', () => {
    if (!FF || !CV || !CHROME) return skip('no ffmpeg, Python with OpenCV or Chrome for the quick preview');
    const JOB = `render-cuts-test-${process.pid}`, jd = join(ROOT, 'jobs', JOB), b = join(jd, 'build'); mkdirSync(b, { recursive: true });
    try {
      for (const [f, c] of [['a.mp4', '0x3a6a4a'], ['b.mp4', '0x6a3a4a']]) ff(b, '-f', 'lavfi', '-i', `color=c=${c}:s=270x480:r=24:d=5`, '-f', 'lavfi', '-i', 'sine=f=300:d=5', '-shortest', '-pix_fmt', 'yuv420p', f);
      writeFileSync(join(b, 'cut.json'), JSON.stringify({ ...cut, grade: false, glitch: false, vignette: false })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ ...caps, runningCaptions: false }) + ';\n');
      const P = QR.stage(b, () => {}), raw = join(work, 'q.raw'), [w, h] = QR.SIZE;
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', P.picture, '-vf', `select=eq(n\\,${Math.round(4.25 * 24)})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw]);
      const px = readFileSync(raw); let paper = 0, second = 0; for (let i = 0; i < px.length; i += 3) { if (px[i] > 220 && px[i + 1] > 220 && px[i + 2] > 210) paper++; if (px[i] > 85 && px[i + 1] < 75) second++; }
      assert.ok(paper > w * h * 0.01 && second > w * h * 0.05, `0.25 s before the cut the first shot is a print with its border over the second (${paper} paper, ${second} of the second shot of ${w * h})`);
    } finally { rmSync(jd, { recursive: true, force: true }); }
  });
  console.log(`\nrender cuts: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
