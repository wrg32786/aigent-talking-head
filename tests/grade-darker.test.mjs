// "Darker, stronger teal and orange" changes the grade, never an effect over the picture (lap5f item 1). The agent darkened the reel by laying
// the moody effect over the whole video: the effects pass draws that after the plain reel is finished, so reel-v1 kept the lighter grade and
// only reel-fx-v1 was dark, with two sparkle sounds nobody asked for. And the teal they picked was left soft: a take 5 points lighter than the
// second reel was called "as dark as the reference", because the teal's own strength only moves colour (it even lifts the shadows).
//   1. plain words set the grade: darker, stronger, moodier, lighter, softer, much darker, as the reference; nothing else is a grade ask
//   2. the darkness is part of the shot's own finish (kit/beats.cjs finishChain): the plain reel, the effects copy and the quick preview all
//      draw it; a number only, held to its range
//   3. Studio keeps the level (s.grade) and passes it to every draft and every render; reel.cjs tunes the shots to it, also on a render
//   4. the tool for it (set_grade) says darker, stronger and moodier are its words and never an effect; the moody effect says so too; a mood
//      effect laid over most of the reel is refused with the tool to use
//   5. a bright take reaches the reference's darkness by itself (within GP.NEAR), with teal shadows and orange skin kept; darker when they
//      ask is darker again, stronger is the next teal strength, and a render with the same ask measures nothing again
// Run: node tests/grade-darker.test.mjs
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, copyFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), ROOT = join(import.meta.dirname, '..'), work = mkdtempSync(join(tmpdir(), 'grade-darker-'));
process.env.STUDIO_DIR = join(work, 'studio'); process.env.LOOKS_DIR = join(work, 'looks'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const GP = require('../kit/grade-pick.cjs'), GM = require('../kit/grade-match.cjs'), B = require('../kit/beats.cjs');
const PY = process.env.PYTHON || [join(ROOT, '.venv', 'bin', 'python'), join(ROOT, '.venv', 'Scripts', 'python.exe')].find(f => existsSync(f)) || 'python3';
const read = f => readFileSync(join(ROOT, f), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const REF2 = { mean: [17, 2.8, -5.9], std: [20.8, 7.7, 13.3] }; // the second reel of lap5e and lap5f, as its breakdown measured it
const segs = file => [0, 1, 2, 3, 4].map(i => ({ file, in: i * 0.6, out: i * 0.6 + 0.6 }));

try {
  t('plain words set the grade: darker, stronger, moodier, lighter, softer, much darker, as the reference', () => {
    assert.strictEqual(typeof GP.words, 'function', 'kit/grade-pick.cjs reads a grade ask in plain words (words)');
    assert.deepStrictEqual(GP.words('go on all of it, darker stronger teal and orange to match the second reel'), { dark: 1, strength: 1 });
    assert.deepStrictEqual(GP.words('moodier'), { dark: 1, strength: 0 });
    assert.deepStrictEqual(GP.words('much darker please'), { dark: 2, strength: 0 });
    assert.deepStrictEqual(GP.words('a bit lighter'), { dark: -1, strength: 0 });
    assert.deepStrictEqual(GP.words('softer colour'), { dark: 0, strength: -1 });
    assert.deepStrictEqual(GP.words('put it back as the reference'), { reset: true });
    for (const x of ['make the titles bigger', 'highlights on the word', '', null]) assert.strictEqual(GP.words(x), null, String(x));
    assert.deepStrictEqual(GP.parsePush('dark=1,strength=-1'), { dark: 1, strength: -1 });
    assert.deepStrictEqual(GP.parsePush('dark=9,strength=x'), { dark: 3, strength: 0 }, 'numbers only, held to the range');
    assert.deepStrictEqual(GP.parsePush('dark=1;rm -rf'), { dark: 0, strength: 0 }, 'anything but a whole number is left out');
    assert.strictEqual(GP.pushArg({ dark: 2, strength: 0 }), 'dark=2,strength=0');
  });

  t('the darkness is part of the shot\'s own finish, so every copy of the reel draws it', () => {
    const c = B.finishChain({ teal: { strength: 0.5, dark: 0.1 } });
    assert.ok(/^colorbalance=[^,]+,curves=all='0\/0 0\.5\/0\.400 1\/1'$/.test(c), c);
    assert.strictEqual(B.finishChain({ teal: { strength: 0.5, dark: "0.1'[x]drawtext" } }), B.finishChain({ teal: { strength: 0.5 } }), 'no text reaches the filters');
    assert.ok(B.finishChain({ warm: { dark: 9 } }).endsWith("0.5/0.150 1/1'"), 'held to its range');
    assert.ok(B.finishChain({ teal: { dark: -0.1 } }).endsWith("0.5/0.600 1/1'"), 'under 0 is lighter');
    assert.strictEqual(B.finishChain('teal'), B.finishChain({ teal: {} }), 'no darkness, no curve');
  });

  const C = await import('../kit/studio/core.mjs'), GA = await import('../kit/studio/grade-ask.mjs');
  t('Studio keeps the level and every draft and render gets it', () => {
    const s = C.defaultState(); s.job = 'grade-test';
    assert.ok(!C.compose(s).args.includes('--grade'), 'nothing asked, nothing passed');
    const r = GA.set(s, 'darker, stronger teal and orange');
    assert.deepStrictEqual(s.grade, { dark: 1, strength: 1 }); assert.ok(/darker/.test(r.say) && /stronger/.test(r.say), r.say);
    GA.set(s, 'darker'); assert.deepStrictEqual(s.grade, { dark: 2, strength: 1 }, 'each ask is a step from where it is');
    const a = C.compose(s).args; assert.strictEqual(a[a.indexOf('--grade') + 1], 'dark=2,strength=1');
    GA.set(s, 'as the reference'); assert.deepStrictEqual(s.grade, { dark: 0, strength: 0 });
    assert.strictEqual(C.compose(s).args[C.compose(s).args.indexOf('--grade') + 1], 'dark=0,strength=0', 'back to the reference is said too, so a render undoes a darker draft');
    assert.throws(() => GA.set(s, 'bigger titles'), /darker, lighter, stronger, softer/);
    C.freshSession(s, { job: 'next' }); assert.strictEqual(s.grade, undefined, 'a new video starts at the reference again');
    assert.ok(/args\.push\(\.\.\.GA\.args\(s\)\)/.test(read('kit/studio/server.mjs').split('function renderSteps')[1].split('\nfunction ')[0]), 'the render passes it too (kit/studio/server.mjs renderSteps)');
    const reel = read('kit/reel.cjs');
    assert.ok(/const VALUED = new Set\([^\]]*'grade'/.test(reel) && /GP\.grade\(\{[^}]*push: GP\.parsePush\(opt\('grade'\)\)/.test(reel), 'the draft tunes the shots to it (kit/reel.cjs)');
    assert.ok(/flag\('rebuild'\)\) \{[^\n]*GP\.retune\([^\n]*GP\.parsePush\(opt\('grade'\)\)/.test(reel.split("let cut = JSON.parse(fs.readFileSync(path.join(build, 'cut.json')")[0]), 'a render tunes them again before it reads the cut');
  });

  t('the tool says darker, stronger and moodier are the grade, never an effect; a mood effect over most of the reel is refused', () => {
    const [tool] = GA.tools({ seen: () => {}, agentName: () => 'test' }).filter(x => x.name === 'set_grade');
    assert.ok(tool, 'set_grade is a tool'); for (const w of ['darker', 'stronger', 'moodier', 'never', 'effect']) assert.ok(tool.description.toLowerCase().includes(w), w);
    assert.ok(/\.\.\.GradeAsk\.tools\(/.test(read('kit/mcp.mjs')), 'kit/mcp.mjs lists it');
    const moody = JSON.parse(read('effects/catalog.json')).effects.find(e => e.name === 'moody');
    assert.ok(/set_grade/.test(moody.use.avoid) && /whole video/.test(moody.use.avoid), moody.use.avoid);
    const words = 'They write our content build our courses and post our reels aigent-os is their operating system We teach this'.split(' ').map((w, i) => ({ word: w, start: i * 0.8, end: i * 0.8 + 0.5 }));
    const lap5f = { effects: [{ say: 'They', effect: 'moody', fields: { grade: 'moody' }, seconds: 7 }, { say: 'We', effect: 'moody', fields: { grade: 'moody' }, seconds: 7.3 }] };
    assert.throws(() => GA.guardMood(lap5f, words, 14.34), /set_grade/);
    assert.doesNotThrow(() => GA.guardMood({ effects: [{ say: 'aigent-os', effect: 'moody', seconds: 3 }] }, words, 14.34), 'a low point of a few seconds is the effect\'s own use');
    assert.doesNotThrow(() => GA.guardMood({ effects: [{ say: 'They', effect: 'slow-push', seconds: 12 }] }, words, 14.34), 'only a mood');
    assert.ok(/GA\.guardMood\(/.test(read('kit/studio/memory-tools.mjs')), 'set_word_edits runs the guard (kit/studio/memory-tools.mjs placeOnWords)');
  });

  if (spawnSync(PY, ['-c', 'import cv2, numpy']).status !== 0) console.log('note: no Python with OpenCV here: the colour checks are skipped');
  else {
    // a bright office of our own, as in tests/grade-pick.test.mjs
    const take = join(work, 'take.mp4'), still = join(work, 'office.png'), build = join(work, 'build'); mkdirSync(build);
    execFileSync(PY, ['-c', `
import cv2, numpy as np
h, w = 960, 540; y = np.linspace(0, 1, h)[:, None, None]
img = np.zeros((h, w, 3), np.float32); img[:] = np.array([95, 145, 105], np.float32) * (1.1 - 0.3 * y)
img[80:520, 0:110] = (60, 90, 120); img[560:960, 40:500] = (42, 40, 48); img[600:960, 150:390] = (232, 236, 238)
cv2.ellipse(img, (270, 420), (95, 125), 0, 0, 360, (150, 185, 232), -1)
img += np.random.default_rng(1).normal(0, 4, img.shape)
cv2.imwrite(${JSON.stringify(still)}, np.clip(img, 0, 255).astype(np.uint8))`]);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', '3', '-i', still, '-vf', 'fps=24,format=yuv420p', '-c:v', 'libx264', take]);
    const draft = () => { const cut = { segs: segs('../take.mp4') }; const m = GM.match({ python: PY, build, segs: cut.segs, shotStart: [0], targets: [REF2] }); cut.segs.forEach(s => { s.finish = 'teal'; }); return { cut, m }; };
    let auto;
    t('a bright take reaches the reference\'s darkness by itself, its teal and orange kept', () => {
      const { cut, m } = draft(), lines = GP.grade({ python: PY, build, cut, picked: ['teal'], target: REF2, match: m }), g = cut.gradePick;
      assert.ok(g && g.reached === true, `${lines.join(' | ')} ${JSON.stringify(g)}`);
      assert.ok(Math.abs(g.predicted.mean_l - REF2.mean[0]) <= GP.NEAR, `lightness ${g.predicted.mean_l}, the reference ${REF2.mean[0]}: within ${GP.NEAR}`);
      assert.ok(g.predicted.shadow_b <= GP.TEAL.shadow && g.predicted.split >= GP.TEAL.split, JSON.stringify(g.predicted));
      assert.ok(cut.segs.every(s => s.finish.teal && s.finish.teal.strength === g.strength && (s.finish.teal.dark || 0) === (g.dark || 0)), JSON.stringify(cut.segs[0]));
      auto = g;
    });
    t('a saved teal look matches its measured luma without a separate finish lock', () => {
      const {cut,m}=draft(), target={...REF2,luma:auto.predicted.luma,shadowB:auto.predicted.shadow_tint};
      GP.grade({python:PY,build,cut,target,match:m});
      assert.ok(Math.abs(cut.gradePick.predicted.luma-target.luma)<=.10*target.luma);
    });
    t('darker when they ask is darker again, stronger is the next teal, and the same ask on a render measures nothing again', () => {
      const d = draft(); GP.grade({ python: PY, build, cut: d.cut, picked: ['teal'], target: REF2, match: d.m, push: { dark: 1, strength: 0 } });
      assert.ok(d.cut.gradePick.predicted.mean_l <= auto.predicted.mean_l - 2.5, `darker: ${d.cut.gradePick.predicted.mean_l} after ${auto.predicted.mean_l}`);
      assert.ok(d.cut.gradePick.reached !== false || !d.cut.gradePick.misses.includes('darker'), 'darker than the reference is what they asked for, not a miss');
      const k = draft(); GP.grade({ python: PY, build, cut: k.cut, picked: ['teal'], target: REF2, match: k.m, push: { dark: 0, strength: 1 } });
      assert.strictEqual(GP.STRENGTHS.indexOf(k.cut.gradePick.strength), Math.min(GP.STRENGTHS.length - 1, GP.STRENGTHS.indexOf(auto.strength) + 1), JSON.stringify(k.cut.gradePick));
      assert.deepStrictEqual(GP.retune({ python: PY, build, cut: d.cut, push: { dark: 1, strength: 0 } }), [], 'the ask of the draft: nothing to do');
      const lines = GP.retune({ python: PY, build, cut: d.cut, push: { dark: 0, strength: 0 } });
      assert.ok(lines.length && Math.abs(d.cut.gradePick.predicted.mean_l - auto.predicted.mean_l) <= 1.5, `back to the reference on a render: ${lines.join(' | ')}`);
      // a grade nobody picked (a look's own warm) is made darker on its own finish when they ask
      const w = { segs: segs('../take.mp4').map(s => ({ ...s, finish: 'warm' })) };
      const wl = GP.grade({ python: PY, build, cut: w, picked: [], target: null, push: { dark: 1, strength: 0 } });
      assert.ok(w.segs.every(s => s.finish.warm && s.finish.warm.dark > 0), `${wl.join(' | ')} ${JSON.stringify(w.segs[0])}`);
      assert.deepStrictEqual(GP.grade({ python: PY, build, cut: { segs: segs('../take.mp4') }, picked: [], target: null, push: null }), [], 'nothing picked, nothing asked: nothing changes');
    });
    // lap5f's own take and its colour match, where this computer has them (the owner's footage is never in the repo)
    const J = '/workspace/th-lap/jobs/video-2026-12-06', TAKE = join(J, '.media', 'full-9431165-1796554956626.mp4');
    if (existsSync(TAKE) && existsSync(join(J, 'build', 'grade.cube'))) t('lap5f\'s office reaches the second reel\'s darkness (it was left 5 lighter and called as dark)', () => {
      const b = join(work, 'lap5f'); mkdirSync(b); copyFileSync(join(J, 'build', 'grade.cube'), join(b, 'grade.cube'));
      const cut = { segs: [[0, 6.083], [6.083, 7.06], [7.06, 10.98], [10.98, 12.1], [12.1, 14.34]].map(([a, z]) => ({ file: TAKE, in: a, out: z, finish: 'teal', lut: 'grade.cube' })) };
      GP.grade({ python: PY, build: b, cut, picked: ['teal'], target: REF2, match: null });
      assert.ok(cut.gradePick.predicted.mean_l <= REF2.mean[0] + GP.NEAR, JSON.stringify(cut.gradePick));
    });
    else console.log('note: lap5f\'s take is not on this computer; the bright office stands in for it');
  }
  console.log(`\ngrade darker: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
