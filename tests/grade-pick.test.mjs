// The grade they pick goes on and reaches its look (lap5e item 1: they picked the teal and orange of the second reel; the look they copied put it on
// no shot, "lock finishes (teal): 0 scene finishes changed", and the colour match was held at 35 percent by the reference's own black, so a bright
// green office stayed light and green and nothing said so). On a bright office of our own making, against the second reel's measured colour:
//   1. a finish they picked that the look put on no shot goes on every shot; the look's own placing, a pack's lock and "none" are left alone
//   2. the colour match is held back by blow-out, and by black only past the black the reference has itself; the log says which
//   3. the teal is set as strong as it needs to be on the take's own frames through the render's filters, and reaches the look: as dark as the
//      reference within a tolerance, teal shadows, orange skin; when it cannot, one plain line says what is off and what held it
//   4. the judge measures the same on the frames of the video made: the bright office graded passes, lap5e's own frames fail with plain words
// Run: node tests/grade-pick.test.mjs
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), ROOT = join(import.meta.dirname, '..'), work = mkdtempSync(join(tmpdir(), 'grade-pick-'));
const GP = require('../kit/grade-pick.cjs'), GM = require('../kit/grade-match.cjs'), L = require('../kit/locks.cjs'), B = require('../kit/beats.cjs');
const PY = process.env.PYTHON || [join(ROOT, '.venv', 'bin', 'python'), join(ROOT, '.venv', 'Scripts', 'python.exe')].find(f => existsSync(f)) || 'python3';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
// the second reel's colour as its breakdown measured it (its style look's grade target)
const REF2 = { mean: [17, 2.8, -5.9], std: [20.8, 7.7, 13.3] };
const segs = () => [0, 1, 2, 3, 4].map(i => ({ file: '../take.mp4', in: i * 0.6, out: i * 0.6 + 0.6 }));

try {
  t('a finish they picked goes on every shot when the look put it on none; the look\'s own placing stays', () => {
    const cut = { segs: segs() };
    assert.deepStrictEqual(L.applyCut({ finishes: ['teal'] }, cut, {}), ['lock finishes (teal): 0 scene finishes changed'], 'the lock alone places nothing (lap5e)');
    assert.ok(cut.segs.every(s => s.finish == null));
    assert.deepStrictEqual(GP.place(cut, ['teal']), ['finish teal: on all 5 shots, as they picked it (the look had put it on none)']);
    assert.ok(cut.segs.every(s => s.finish === 'teal'));
    assert.deepStrictEqual(GP.place(cut, ['teal']), [], 'once is enough');
    const look = { segs: segs() }; look.segs[1].finish = 'teal'; look.segs[3].finish = 'teal';
    assert.deepStrictEqual(GP.place(look, ['teal']), [], 'the look put it where it wanted');
    assert.deepStrictEqual(look.segs.map(s => s.finish || null), [null, 'teal', null, 'teal', null]);
    const alias = { segs: segs() }; alias.segs[0].finish = 'teal-orange'; assert.deepStrictEqual(GP.place(alias, ['teal']), [], 'teal-orange is the teal');
    for (const p of [[], ['none'], ['sepia'], null]) assert.deepStrictEqual(GP.place({ segs: segs() }, p), []);
    const kept = { segs: segs() }; kept.segs[2].finish = 'grain'; GP.place(kept, ['mono']); assert.strictEqual(kept.segs[2].finish, 'grain,mono', 'a finish already there stays under it');
    // the render's lock keeps a teal with its strength
    const tuned = { segs: [{ finish: { teal: { strength: 1.5 } } }] }; L.applyCut({ finishes: ['teal'] }, tuned, {}); assert.deepStrictEqual(tuned.segs[0].finish, { teal: { strength: 1.5 } });
  });

  if (spawnSync(PY, ['-c', 'import cv2, numpy']).status !== 0) { console.log('note: no Python with OpenCV here: the colour checks are skipped'); }
  else {
    // a bright office of our own: a light green wall lit from the top, a wooden shelf, a dark chair, a white shirt and a lit face, with a little grain
    const take = join(work, 'take.mp4'), still = join(work, 'office.png'), build = join(work, 'build');
    execFileSync(PY, ['-c', `
import cv2, numpy as np
h, w = 960, 540; y = np.linspace(0, 1, h)[:, None, None]
img = np.zeros((h, w, 3), np.float32); img[:] = np.array([95, 145, 105], np.float32) * (1.1 - 0.3 * y)  # BGR, a green wall in daylight
img[80:520, 0:110] = (60, 90, 120)                                         # a wooden shelf
img[560:960, 40:500] = (42, 40, 48)                                        # the dark chair
img[600:960, 150:390] = (232, 236, 238)                                    # a white shirt
cv2.ellipse(img, (270, 420), (95, 125), 0, 0, 360, (150, 185, 232), -1)    # the lit face
img += np.random.default_rng(1).normal(0, 4, img.shape)
cv2.imwrite(${JSON.stringify(still)}, np.clip(img, 0, 255).astype(np.uint8))`]);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', '3', '-i', still, '-vf', 'fps=24,format=yuv420p', '-c:v', 'libx264', take]);
    execFileSync('mkdir', ['-p', build]);
    const measure = (file, vf) => JSON.parse(execFileSync(PY, [join(ROOT, 'kit', 'grade_check.py'), 'measure', file, '--times', '0.5,1.5,2.5', ...(vf ? ['--vf', vf] : [])]).toString().trim().split('\n').pop()).all;
    const raw = measure(take);
    let cut, res;
    t('the colour match is held by blow-out, and by black only past the black the reference has itself', () => {
      assert.ok(raw.mean_l > 40, `a bright take: lightness ${raw.mean_l}`);
      cut = { segs: segs() }; res = GM.match({ python: PY, build, segs: cut.segs, shotStart: [0], targets: [REF2] });
      assert.ok(res.ok, JSON.stringify(res));
      const s = res.shots[0];
      assert.ok(s.strength >= 0.6, `strength ${s.strength}: a reference this dark has black of its own, so going dark is no clip (lap5e: 0.348)`);
      assert.ok(s.after < s.before * 0.5, `colour distance ${s.before} -> ${s.after}`);
      assert.ok(!/blow out/.test(GM.line(res)), GM.line(res));
      // a take full of white against a bright target blows out first, and the line says that
      const white = join(work, 'white.mp4'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xf4f4f0:s=540x960:d=3,format=yuv420p', '-vf', 'drawbox=x=0:y=700:w=540:h=260:color=0x606060@1:t=fill', '-c:v', 'libx264', white]);
      execFileSync('mkdir', ['-p', join(work, 'b2')]);
      const hot = GM.match({ python: PY, build: join(work, 'b2'), segs: [{ file: white, in: 0, out: 3 }], shotStart: [0], targets: [{ mean: [92, 0, 0], std: [30, 3, 3] }] });
      if (hot.ok && hot.shots[0].strength < GM.STRENGTH) assert.ok(/blow out/.test(GM.line(hot)) && hot.shots[0].limit === 'blow-out', GM.line(hot));
    });
    t('the picked teal is as strong as it needs to be and reaches the look: as dark as the reference, teal shadows, orange skin', () => {
      cut.segs.forEach(s => { s.finish = 'teal'; });
      const lines = GP.tune({ python: PY, build, cut, picked: ['teal'], target: REF2, match: res });
      assert.deepStrictEqual(GP.tune({ python: PY, build, cut: { segs: [{ ...cut.segs[0] }] }, picked: [], target: REF2 }), [], 'a teal nobody picked is the look\'s own');
      const g = cut.gradePick;
      assert.ok(g && g.reached === true, `${lines.join(' | ')} ${JSON.stringify(g)}`);
      assert.ok(GP.STRENGTHS.includes(g.strength) && cut.segs.every(s => s.finish.teal && s.finish.teal.strength === g.strength), JSON.stringify(cut.segs[0]));
      assert.ok(Math.abs(g.predicted.mean_l - REF2.mean[0]) <= GP.LIGHT && g.predicted.shadow_b <= GP.TEAL.shadow && g.predicted.split >= GP.TEAL.split, JSON.stringify(g.predicted));
      assert.ok(/^grade: teal and orange on all 5 shots/.test(lines[0]), lines[0]);
    });
    t('the judge measures the video made: the office as rendered reaches it, the same office ungraded does not, in plain words', () => {
      const vf = `lut3d=file='${join(build, cut.segs[0].lut)}':interp=tetrahedral,${B.finishChain(cut.segs[0].finish)}`, made = join(work, 'made.mp4');
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', take, '-vf', vf + ',format=yuv420p', '-c:v', 'libx264', made]);
      const rendered = { ...cut, segs: cut.segs.map(s => ({ ...s })) };
      const [row] = GP.rows({ python: PY, video: made, cut: rendered });
      assert.ok(row && row.id === 'grade' && row.ok === true, JSON.stringify(row));
      const [bad] = GP.rows({ python: PY, video: take, cut: rendered });
      assert.ok(bad && bad.ok === false && /lighter than the reference/.test(bad.fix) && /shadows are not teal/.test(bad.fix), JSON.stringify(bad));
      assert.deepStrictEqual(GP.rows({ python: PY, video: made, cut: { segs: segs() } }), [], 'nothing picked, nothing to check');
    });
    t('when it cannot reach the look, one plain line says what is off and what held it', () => {
      const c2 = { segs: segs() }; c2.segs.forEach(s => { s.finish = 'teal'; });
      const lines = GP.tune({ python: PY, build, cut: c2, picked: ['teal'], target: { mean: [8, 0, -12], std: [9, 3, 6] }, match: { shots: [{ strength: 0.4, limit: 'black' }] } });
      assert.strictEqual(c2.gradePick.reached, false, JSON.stringify(c2.gradePick));
      assert.ok(/does not reach the look: .*lighter than the reference/.test(lines[0]) && /held at 40% so no more of the picture goes black than in the reference/.test(lines[0]) && /Tell them in plain words/.test(lines[0]), lines[0]);
    });
    // lap5e's own frames, where this box has them (the owner's footage is never in the repo)
    const LAP = '/workspace/viral-concept/laps/lap5e', frames = existsSync(LAP) ? readdirSync(LAP).filter(f => /^f(0\.2|3\.6|6\.4|12\.2|14\.8)\.png$/.test(f)) : [];
    if (frames.length) t('lap5e\'s rendered frames read as light, with no teal in the shadows', () => {
      for (const f of frames) {
        const m = GP.misses(measure(join(LAP, f)), REF2).map(x => x.what);
        assert.ok(m.includes('lighter') && m.includes('shadows'), `${f}: ${m.join(', ')}`);
      }
    });
    else console.log('note: lap5e frames are not on this computer; the bright office stands in for them');
  }
  console.log(`\ngrade pick: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
