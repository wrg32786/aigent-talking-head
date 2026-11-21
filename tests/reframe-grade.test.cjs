// kit/reframe.cjs and kit/grade-match.cjs (1.28.0): the per-shot reframe to a face target and the skin-protected
// grade match. The maths run with no tools; the parts that need Python with opencv (kit/framing.py,
// kit/grade_match.py) and ffmpeg skip with a note when those are missing.
// - cropFor: the zoom is the target face height over yours, the eye line and centre land on the target, the zoom is
//   held at the source's limit, a little extra zoom is allowed to reach the eye line, the face box stays inside
// - a take already as close as the target keeps zoom 1 (no eye line zoom, no shift, no punch by shot size, no camera
//   move); the top of the head and the chin stay in frame, and the zoom comes down when they would not
// - a landscape take (1920x1080 into 9:16) may zoom to 2.2, a 1080x1920 one to 3
// - steady: a locked-off take's small measure noise is taken out, a real move is kept
// - the Reel.md shot keys "face" and "lab" round trip, and reach the recipe's shot settings
// - end to end: a face measured by YuNet, cropped by ffmpeg with the crop cropFor gives, measures on the target
// - the grade: a cold take fitted to a warm target gets closer, skin moves less than the wall, nothing clips, one LUT
//   when the targets agree and one more for a shot that differs; assemble.cjs applies the LUT and the crop
// Run: node tests/reframe-grade.test.cjs   (npm run check runs it too)
'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const RF = require('../kit/reframe.cjs'), GM = require('../kit/grade-match.cjs'), RM = require('../kit/reelmd.cjs'), RC = require('../kit/recreate.cjs');
const ROOT = path.dirname(__dirname), KIT = path.join(ROOT, 'kit');
const PY = process.env.PYTHON || [path.join(ROOT, '.venv', 'Scripts', 'python.exe'), path.join(ROOT, '.venv', 'bin', 'python')].find(f => fs.existsSync(f)) || (process.platform === 'win32' ? 'py' : 'python3');
const hasPy = spawnSync(PY, ['-c', 'import cv2, numpy'], { stdio: 'ignore' }).status === 0;
const hasFf = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
let n = 0, skipped = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const skip = name => { skipped++; console.log('skip ' + name + ' (needs Python with opencv and ffmpeg)'); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (tolerance ${tol})`);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reframe-grade-'));

t('cropFor: a wide take is zoomed to the reference face height, eye line and centre', () => {
  const ours = { faceH: 0.082, eyeY: 0.58, cx: 0.55, y0: 0.55, y1: 0.63, x0: 0.5, x1: 0.6 }, target = { faceH: 0.164, eyeY: 0.32, cx: 0.48 };
  const c = RF.cropFor(ours, target, { maxZoom: 2.2 });
  near(c.zoom, 2, 0.001, 'zoom'); assert.ok(!c.clamped);
  near(c.got.faceH, 0.164, 0.001); near(c.got.eyeY, 0.32, 0.002); near(c.got.cx, 0.48, 0.002);
  assert.ok(c.punchX >= 0 && c.punchX <= 1 && c.punchY >= 0 && c.punchY <= 1);
  // the same maths kit/assemble.cjs does: a point p ends at p * z - (z - 1) * centre
  near(ours.eyeY * c.zoom - (c.zoom - 1) * c.punchY, 0.32, 0.002, 'eye line through the assembler crop');
});

t('cropFor: the zoom is held at the source limit and says so; never under 1', () => {
  const c = RF.cropFor({ faceH: 0.05, eyeY: 0.6, cx: 0.5 }, { faceH: 0.2, eyeY: 0.33, cx: 0.5 }, { maxZoom: 2.2 });
  assert.strictEqual(c.zoom, 2.2); assert.strictEqual(c.clamped, true); assert.strictEqual(c.want, 4);
  assert.ok(c.diff.faceH < 0, 'the face stays smaller than the target');
  const out = RF.cropFor({ faceH: 0.3, eyeY: 0.33, cx: 0.5 }, { faceH: 0.17, eyeY: 0.33, cx: 0.5 }, { maxZoom: 2.2 });
  assert.strictEqual(out.zoom, 1, 'we cannot zoom out of a take');
});

t('cropFor: a little extra zoom to reach the eye line, and the face box stays inside the frame', () => {
  const c = RF.cropFor({ faceH: 0.16, eyeY: 0.46, cx: 0.5, y0: 0.39, y1: 0.56, x0: 0.39, x1: 0.61 }, { faceH: 0.17, eyeY: 0.32, cx: 0.5 }, { maxZoom: 3 });
  assert.ok(c.zoom > 1.0625 && c.zoom <= 1.0625 * RF.EYE_EXTRA + 0.001, 'zoom ' + c.zoom);
  assert.ok(c.got.eyeY < 0.46, 'the eye line moved up: ' + c.got.eyeY);
  // a face already bigger than the target gets no more zoom for the eye line: that would only make it bigger still
  const close = RF.cropFor({ faceH: 0.24, eyeY: 0.46, cx: 0.55, y0: 0.37, y1: 0.61, x0: 0.4, x1: 0.7 }, { faceH: 0.17, eyeY: 0.32, cx: 0.5 }, { maxZoom: 3 });
  assert.strictEqual(close.zoom, 1); assert.strictEqual(close.got.faceH, 0.24); assert.strictEqual(close.got.eyeY, 0.46);
  const big = RF.cropFor({ faceH: 0.3, eyeY: 0.5, cx: 0.5, y0: 0.35, y1: 0.68, x0: 0.25, x1: 0.75 }, { faceH: 0.8, eyeY: 0.1, cx: 0.5 }, { maxZoom: 3 });
  const y0 = 0.35 * big.zoom - (big.zoom - 1) * big.punchY, y1 = 0.68 * big.zoom - (big.zoom - 1) * big.punchY, x0 = 0.25 * big.zoom - (big.zoom - 1) * big.punchX, x1 = 0.75 * big.zoom - (big.zoom - 1) * big.punchX;
  assert.ok(y0 >= RF.MARGIN - 0.002 && y1 <= 1 - RF.MARGIN + 0.002 && x0 >= RF.MARGIN - 0.002 && x1 <= 1 - RF.MARGIN + 0.002, `face box inside: ${[x0, y0, x1, y1].map(v => v.toFixed(3))}`);
});

t('cropFor: a take already closer than the target keeps zoom 1: no eye line zoom, no shift', () => {
  // a selfie close-up (face 0.213 of the frame, eyes at 0.455) against a look that wants 0.162 at 0.323
  const ours = { faceH: 0.213, eyeY: 0.455, cx: 0.567, y0: 0.37, y1: 0.583, x0: 0.44, x1: 0.69 }, target = { faceH: 0.162, eyeY: 0.323, cx: 0.5 };
  const c = RF.cropFor(ours, target, { maxZoom: 3 });
  assert.deepStrictEqual([c.zoom, c.punchX, c.punchY, c.closer], [1, 0.5, 0.5, true]);
  assert.deepStrictEqual(c.got, { faceH: 0.213, eyeY: 0.455, cx: 0.567 }, 'the framing is the take\'s own');
  // the same face height as the target, eyes lower than the target: still no zoom to lift them
  assert.strictEqual(RF.cropFor({ faceH: 0.18, eyeY: 0.5, cx: 0.5 }, { faceH: 0.18, eyeY: 0.3, cx: 0.5 }, { maxZoom: 3 }).zoom, 1);
  // you lean back for a moment (0.154 here) in a take that is closer on the whole: not pushed in either
  const lean = { faceH: 0.154, eyeY: 0.478, cx: 0.55, y0: 0.41, y1: 0.564 };
  assert.ok(RF.cropFor(lean, { faceH: 0.182, eyeY: 0.323, cx: 0.5 }, { maxZoom: 3 }).zoom > 1.15, 'on its own this moment would be zoomed');
  const held = RF.cropFor(lean, { faceH: 0.182, eyeY: 0.323, cx: 0.5 }, { maxZoom: 3, take: { faceH: 0.213, eyeY: 0.455, cx: 0.567 } });
  assert.deepStrictEqual([held.zoom, held.closer], [1, true]);
  // on the segments: the shot size punch (1.16 here) does not survive on a close take, with or without a face found
  const segs = [{ in: 0, out: 2, zoom: 1.16 }, { in: 2, out: 4, zoom: 1.3 }], take = { faceH: 0.213, eyeY: 0.455, cx: 0.567 };
  const r = RF.applyToSegs({ segs, shotStart: [0, 1], targets: [target, target], faces: [ours, null], takes: [take, take], maxZoom: 3 });
  assert.deepStrictEqual(segs.map(x => [x.zoom, x.closer]), [[1, true], [1, true]]); assert.strictEqual(r.shots[0].closer, true);
  assert.ok(r.lines.some(l => /already as close as the target/.test(l)), r.lines.join('|'));
});

t('cropFor headroom: the top of the head and the chin stay in frame; the zoom comes down when they would not', () => {
  const inFrame = (ours, c) => { const h = RF.headOf(ours); const top = h.crown * c.zoom - (c.zoom - 1) * c.punchY, chin = h.chin * c.zoom - (c.zoom - 1) * c.punchY; return [top, chin]; };
  // a wide take, the face low in the frame: zoomed to the target, the crown (half a face above the face box) kept in
  const wide = { faceH: 0.1, eyeY: 0.3, cx: 0.5, y0: 0.26, y1: 0.36, x0: 0.44, x1: 0.56 };
  const c = RF.cropFor(wide, { faceH: 0.22, eyeY: 0.12, cx: 0.5 }, { maxZoom: 3 });
  near(c.zoom, 2.2, 0.001, 'the face height is matched'); assert.ok(!c.headroom);
  { const [top, chin] = inFrame(wide, c); assert.ok(top >= RF.HEAD_MARGIN - 0.002 && chin <= 1 - RF.MARGIN + 0.002, `crown ${top}, chin ${chin}`); near(c.headTop, top, 0.002); }
  assert.ok(c.got.eyeY > 0.12, 'the eye line gives way to the headroom: ' + c.got.eyeY);
  // a big head: crown to chin is 0.45 of the frame, so 2.5x cannot hold it. The zoom is lowered to what does (0.95 / 0.45)
  const big = { faceH: 0.3, eyeY: 0.33, cx: 0.5, y0: 0.2, y1: 0.5, x0: 0.4, x1: 0.6 };
  const d = RF.cropFor(big, { faceH: 0.75, eyeY: 0.4, cx: 0.5 }, { maxZoom: 3 });
  near(d.zoom, 0.95 / 0.45, 0.002, 'lowered'); assert.strictEqual(d.headroom, true);
  { const [top, chin] = inFrame(big, d); assert.ok(top >= RF.HEAD_MARGIN - 0.002 && chin <= 1 - RF.MARGIN + 0.002, `crown ${top}, chin ${chin}`); }
  // the head already touches the top of your take: no zoom at all, however small the face is against the target
  const tight = { faceH: 0.12, eyeY: 0.1, cx: 0.5, y0: 0.05, y1: 0.17, x0: 0.42, x1: 0.58 };
  const e = RF.cropFor(tight, { faceH: 0.2, eyeY: 0.3, cx: 0.5 }, { maxZoom: 3 });
  assert.deepStrictEqual([e.zoom, e.headroom], [1, true]);
  const r = RF.applyToSegs({ segs: [{ in: 0, out: 2 }], shotStart: [0], targets: [{ faceH: 0.75, eyeY: 0.4, cx: 0.5 }], faces: [big], maxZoom: 3 });
  assert.ok(r.shots[0].headroom && r.lines.some(l => /top of your head stays in frame/.test(l)), r.lines.join('|'));
});

t('capMoves: no camera move on a take already as close as the target; a move is shortened where it would crop the head', () => {
  const segs = [
    { zoom: 1, punchY: 0.5, reframed: true, closer: true, push: 0.07, head: [0.26, 0.58] },
    { zoom: 1, punchY: 0.5, reframed: true, closer: true, bigPunch: true, head: [0.26, 0.58] },
    { zoom: 1.5, punchY: 0.6, reframed: true, push: 0.07, head: [0.22, 0.55] },   // crown at 0.03 after the crop: room for 2% more
    { zoom: 1.5, punchY: 0.6, reframed: true, bigPunch: true, head: [0.22, 0.55] },
    { zoom: 1.2, punchY: 0.5, reframed: true, push: -0.07, bigPunch: false, head: [0.3, 0.6] }, // plenty of room: kept
    { zoom: 1.12, push: 0.07 },                                                   // not reframed: not ours to change
  ];
  const lines = RF.capMoves(segs, { big: 0.12 });
  assert.ok(segs[0].push === undefined && segs[1].bigPunch === undefined, 'closer: no push in');
  assert.ok(segs[2].push > 0.01 && segs[2].push < 0.03, 'shortened: ' + segs[2].push); assert.strictEqual(segs[3].bigPunch, undefined);
  { const z = 1.5 * (1 + segs[2].push); assert.ok(0.22 * z - (z - 1) * 0.6 >= RF.HEAD_MARGIN - 1e-3, 'the crown is in at the end of the move'); }
  assert.strictEqual(segs[4].push, -0.07); assert.strictEqual(segs[5].push, 0.07);
  assert.ok(lines.some(l => /2 camera moves left out/.test(l)) && lines.some(l => /2 camera moves shortened or left out/.test(l)), lines.join('|'));
});

t('maxZoom: a 1920x1080 take into 9:16 may zoom to about 2.2, a 1080x1920 take to 3, a 4K one no further', () => {
  near(RF.maxZoom(1920, 1080), 2.2, 0.02); assert.strictEqual(RF.maxZoom(1080, 1920), 3); assert.strictEqual(RF.maxZoom(2160, 3840), 3); assert.strictEqual(RF.maxZoom(0, 0), 2.2);
});

t('steady and applyToSegs: measure noise is taken out, a shot with no target borrows the middle one, a faceless segment keeps its zoom', () => {
  const f = (h, e) => ({ faceH: h, eyeY: e, cx: 0.5 });
  const st = RF.steady([f(0.08, 0.58), f(0.083, 0.581), f(0.079, 0.579), f(0.15, 0.4), null]);
  assert.strictEqual(st[0].faceH, st[1].faceH); assert.strictEqual(st[1].faceH, st[2].faceH); assert.strictEqual(st[3].faceH, 0.15); assert.strictEqual(st[4], null);
  const segs = [{ in: 0, out: 2 }, { in: 2, out: 4, zoom: 1.16 }, { in: 4, out: 6 }, { in: 6, out: 8, zoom: 1 }];
  const r = RF.applyToSegs({ segs, shotStart: [0, 1, 3], targets: [f(0.16, 0.32), null, f(0.2, 0.33)], faces: [st[0], st[1], st[2], null], maxZoom: 2.2, fallback: RF.medianFace([f(0.16, 0.32), f(0.2, 0.33)]) });
  near(segs[0].zoom, 0.16 / st[0].faceH, 0.01); assert.ok(segs[0].reframed && segs[1].reframed && segs[2].reframed);
  assert.strictEqual(r.shots[1].borrowed, true); assert.strictEqual(r.shots[2], null); assert.strictEqual(segs[3].zoom, 1, 'no face: the old zoom stays');
  assert.deepStrictEqual(Object.keys(r.shots[0]).slice(0, 3), ['framing', 'target', 'crop']);
});

t('Reel.md: the shot keys face and lab round trip into the shot settings; shot sizes by face height', () => {
  assert.deepStrictEqual(RF.parseFace('0.18@0.36'), { faceH: 0.18, eyeY: 0.36, cx: 0.5 });
  assert.deepStrictEqual(RF.parseFace(RF.fmtFace({ faceH: 0.159, eyeY: 0.323, cx: 0.46 })), { faceH: 0.159, eyeY: 0.323, cx: 0.46 });
  assert.strictEqual(RF.fmtFace({ faceH: 0.18, eyeY: 0.36, cx: 0.51 }), '0.18@0.36'); assert.strictEqual(RF.parseFace('close-up'), null);
  assert.deepStrictEqual(GM.parseLab(GM.fmtLab({ mean: [34.22, 2.16, 9.53], std: [22.37, 6.17, 8.17] })), { mean: [34.2, 2.2, 9.5], std: [22.4, 6.2, 8.2] });
  assert.strictEqual(GM.parseLab('warm'), null);
  const rp = path.join(dir, 'Reel.md');
  fs.writeFileSync(rp, ['---', 'videomd: 1', 'name: ref', 'description: d', 'source:', '  file: ref.mp4', '  duration: 6', 'shots: 2', 'lang: en', 'x-reel: 1', '---', '', '# ref', '', '## Shots', '', '```videomd-timeline',
    '#01 0-3 | framing medium close-up | face 0.16@0.32 | lab 42,2,10~22,5,7', '#02 3-6 | framing close-up | cutaway on | face 0.25@0.36@0.44', '```', ''].join('\n'));
  const rec = RM.load(rp); assert.deepStrictEqual(RM.validate(rec).errs, []);
  const sh = RM.shotSettings(rec);
  assert.deepStrictEqual(sh[0].face, { faceH: 0.16, eyeY: 0.32, cx: 0.5 }); assert.deepStrictEqual(sh[0].lab, { mean: [42, 2, 10], std: [22, 5, 7] });
  assert.deepStrictEqual(sh[1].face, { faceH: 0.25, eyeY: 0.36, cx: 0.44 }); assert.strictEqual(sh[1].lab, undefined);
  assert.deepStrictEqual(['0.4', '0.25', '0.17', '0.09', '0.03'].map(h => RF.classOf(+h)), ['ECU', 'CU', 'MCU', 'MS', 'WS']);
  assert.deepStrictEqual(GM.pool([{ mean: [40, 2, 10], std: [20, 5, 7] }, null, { mean: [50, 4, 12], std: [22, 5, 7] }], [1, 9, 3]), { mean: [47.5, 3.5, 11.5], std: [21.5, 5, 7] });
});

t('the assembler takes the crop and the LUT per segment', () => {
  const src = fs.readFileSync(path.join(KIT, 'assemble.cjs'), 'utf8');
  assert.ok(/px = s\.punchX \?\? 0\.5/.test(src) && src.includes('(iw-ow)*${px}') && src.includes("x='(iw-iw/zoom)*${px}'"), 'punchX in every zoom path');
  assert.ok(!src.includes("x='(iw-iw/zoom)/2'"), 'no zoom path left centred');
  assert.ok(/lut3d=file=/.test(src) && src.indexOf('${fit}${lut}${zf}${segFinish}') > 0, 'the LUT goes on after the fit and under the finish');
});

if (hasPy && hasFf) {
  // a wide take made from the showcase presenter still: the picture small and low in a 9:16 frame
  const still = path.join(ROOT, 'showcase', 'source', 'presenter.jpg'), take = path.join(dir, 'take.mp4'), ref = path.join(dir, 'ref.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', '2', '-i', still, '-vf', 'scale=594:1056,pad=1080:1920:243:700:color=0x1d4a4f,fps=24,format=yuv420p', '-c:v', 'libx264', '-crf', '14', take]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', '2', '-i', still, '-vf', 'scale=1080:1920,eq=saturation=1.15,colorbalance=rm=0.12:bm=-0.12,fps=24,format=yuv420p', '-c:v', 'libx264', '-crf', '14', ref]);

  t('framing.py and the crop, end to end: your face lands on the reference face (within 1.5% of the frame)', () => {
    const [target] = RF.measure(PY, ref, [[0, 2]]), [ours] = RF.measure(PY, take, [[0, 2]]);
    assert.ok(target && ours, 'YuNet found the face on both sides');
    assert.ok(ours.faceH < target.faceH * 0.7, 'the take is wider: ' + ours.faceH + ' vs ' + target.faceH);
    const c = RF.cropFor(ours, target, { maxZoom: 3 }), z = c.zoom, w = Math.round(1080 * z / 2) * 2, h = Math.round(1920 * z / 2) * 2, out = path.join(dir, 'cropped.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', take, '-vf', `scale=${w}:${h},crop=1080:1920:(iw-ow)*${c.punchX}:(ih-oh)*${c.punchY}`, '-c:v', 'libx264', '-crf', '14', out]);
    const [got] = RF.measure(PY, out, [[0, 2]]);
    near(got.faceH, target.faceH, 0.015, 'face height'); near(got.eyeY, target.eyeY, 0.015, 'eye line'); near(got.cx, target.cx, 0.015, 'centre');
    const [nothing] = RF.measure(PY, take, [[0, 0.01]].map(() => [50, 51]));
    assert.strictEqual(nothing, null, 'no frame, no face');
  });

  t('reframeShots: segments get zoom, punchX and punchY, the plan gets the framing and the crop; no target, no change', () => {
    const build = path.join(dir, 'build'); fs.mkdirSync(build, { recursive: true });
    const segs = [{ file: '../take.mp4', in: 0, out: 1 }, { file: '../take.mp4', in: 1, out: 2, recut: true }], lines = [];
    const [target] = RF.measure(PY, ref, [[0, 2]]);
    const fr = RC.reframeShots({ segs, shotStart: [0, 1], targets: [target, null], build, python: PY, log: l => lines.push(l) });
    assert.ok(fr && fr[0] && fr[1] && fr[1].borrowed, JSON.stringify(fr));
    assert.ok(segs[0].zoom > 1.3 && segs[0].punchX != null && segs[0].punchY != null && segs[1].zoom === segs[0].zoom, JSON.stringify(segs));
    assert.ok(lines.some(l => /^reframe: 2 of 2 shots/.test(l)), lines.join('\n'));
    const segs2 = [{ file: '../take.mp4', in: 0, out: 2 }];
    assert.strictEqual(RC.reframeShots({ segs: segs2, shotStart: [0], targets: [null], build, python: PY, log: l => lines.push(l) }), null);
    assert.strictEqual(segs2[0].zoom, undefined); assert.ok(lines.some(l => /no face measured/.test(l)));
  });

  t('grade match: closer to the target, skin kept, nothing clipped, one LUT when the targets agree, the LUT applies in ffmpeg', () => {
    const build = path.join(dir, 'build'), [target] = GM.stats(PY, ref, [[0, 2]]), [mine] = GM.stats(PY, take, [[0, 2]]);
    assert.ok(target && mine && Array.isArray(target.mean), 'colour read on both sides');
    assert.deepStrictEqual(GM.stats(PY, ref, [[0, 1]]), [null], 'a span under 2 s is not read');
    const segs = [{ file: '../take.mp4', in: 0, out: 1 }, { file: '../take.mp4', in: 1, out: 2 }];
    const res = GM.match({ python: PY, build, segs, shotStart: [0, 1], targets: [target, null] });
    assert.ok(res.ok && res.single, JSON.stringify(res));
    assert.strictEqual(segs[0].lut, 'grade.cube'); assert.strictEqual(segs[1].lut, 'grade.cube'); assert.ok(!fs.existsSync(path.join(build, 'grade')), 'the work folder is gone'); assert.ok(res.shots[1].borrowed);
    assert.ok(res.shots[0].after < res.shots[0].before, `distance ${res.shots[0].before} -> ${res.shots[0].after}`);
    assert.ok(res.shots[0].strength <= GM.STRENGTH && res.shots[0].strength >= 0.3);
    const cube = fs.readFileSync(path.join(build, 'grade.cube'), 'utf8').trim().split('\n');
    assert.ok(cube.includes('LUT_3D_SIZE 33')); const rows = cube.filter(l => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).map(l => l.split(' ').map(Number));
    assert.strictEqual(rows.length, 33 ** 3); assert.ok(rows.every(r => r.every(v => v >= 0 && v <= 1)), 'every LUT value inside 0..1');
    // skin (a light skin tone) moves less than the teal wall: red fastest in a .cube, so index = r + 33 g + 33*33 b
    const at = (r, g, b) => rows[Math.round(r * 32) + 33 * Math.round(g * 32) + 33 * 33 * Math.round(b * 32)], moved = (c) => Math.hypot(...at(...c).map((v, i) => v - Math.round(c[i] * 32) / 32));
    assert.ok(moved([0.82, 0.6, 0.5]) < moved([0.12, 0.3, 0.3]), `skin ${moved([0.82, 0.6, 0.5]).toFixed(3)} against the wall ${moved([0.12, 0.3, 0.3]).toFixed(3)}`);
    assert.ok(/^grade: matched the reference with one LUT/.test(GM.line(res)) && /skin kept/.test(GM.line(res)), GM.line(res));
    // a shot whose target is another grade gets its own LUT
    const res2 = GM.match({ python: PY, build, segs, shotStart: [0, 1], targets: [target, { mean: [target.mean[0], target.mean[1] - 12, target.mean[2] - 20], std: target.std }] });
    assert.ok(res2.ok && !res2.single && segs[0].lut !== segs[1].lut && segs.every(x => /^grade(-shot-\d+)?\.cube$/.test(x.lut) && fs.existsSync(path.join(build, x.lut))), JSON.stringify(segs));
    assert.ok(/per shot/.test(GM.line(res2)));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', take, '-frames:v', '1', '-vf', `lut3d=file='${path.join(build, segs[0].lut).replace(/\\/g, '/')}':interp=tetrahedral`, path.join(dir, 'graded.png')]);
    assert.ok(fs.statSync(path.join(dir, 'graded.png')).size > 1000);
    assert.strictEqual(GM.match({ python: PY, build, segs, shotStart: [0, 1], targets: [null, null] }).ok, false, 'no target, no match');
  });

  t('the assembler renders a reframed, graded segment', () => {
    const build = path.join(dir, 'build');
    fs.writeFileSync(path.join(build, 'cut.json'), JSON.stringify({ segs: [{ file: '../take.mp4', in: 0, out: 1, zoom: 1.6, punchX: 0.4, punchY: 0.7, lut: 'grade.cube' }, { file: '../take.mp4', in: 1, out: 2, zoom: 1.8, punchX: 0.5, punchY: 0.75, lut: 'grade.cube', push: 0.07 }], tail: 0, punch: false, hits: [] }));
    execFileSync(process.execPath, [path.join(KIT, 'assemble.cjs'), 'base.mp4'], { cwd: build, stdio: 'pipe', env: { ...process.env, BASEONLY: '1' } });
    const d = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(build, 'base.mp4')]).toString().trim();
    near(d, 2, 0.1, 'length');
  });
} else for (const x of ['framing.py and the crop, end to end', 'reframeShots on segments', 'grade match and the LUT', 'the assembler renders a reframed, graded segment']) skip(x);

fs.rmSync(dir, { recursive: true, force: true });
console.log(`REFRAME AND GRADE PASS (${n} tests${skipped ? ', ' + skipped + ' skipped' : ''})`);
