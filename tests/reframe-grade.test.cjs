// kit/reframe.cjs and kit/grade-match.cjs (1.28.0): the per-shot reframe to a face target and the skin-protected
// grade match. The maths run with no tools; the parts that need Python with opencv (kit/framing.py,
// kit/grade_match.py) and ffmpeg skip with a note when those are missing.
// - cropFor: the zoom is the target face height over yours, the eye line and centre land on the target, the zoom is
//   held at the source's limit, a little extra zoom is allowed to reach the eye line, the face box stays inside
// - a take already as close as the target (or closer) keeps zoom 1; the crown and the chin stay in the frame at the
//   zoom limit (headroom), and the result says it was held
// - a landscape take (1920x1080 into 9:16) may zoom to 2.2, a 1080x1920 one to 3
// - steady: a locked-off take's small measure noise is taken out, a real move is kept
// - the Reel.md shot keys "face" and "lab" round trip, and reach the recipe's shot settings
// - end to end: a face measured by YuNet, cropped by ffmpeg with the crop cropFor gives, measures on the target
// - the grade: a cold take fitted to a warm target gets closer, the colour of skin moves less than the wall's, nothing clips, one LUT
//   when the targets agree and one more for a shot that differs; assemble.cjs applies the LUT and the crop
// Run: node tests/reframe-grade.test.cjs   (npm run check runs it too)
'use strict';
const { left } = require('./fixtures/tools.cjs');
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

t('no reference: a small, far-off face is framed with headroom, a closer take stays as filmed', () => {
  // scenario F of the v1.32.0 retest: seated in the bottom third, the face 4% of the frame height
  const c = RF.subjectCrop({ faceH: 0.04, eyeY: 0.64, cx: 0.52 }, 3);
  assert.ok(c && c.zoom === 3, 'held at what the source holds: ' + JSON.stringify(c));
  near(c.got.faceH, 0.12, 0.001); assert.ok(c.got.eyeY > 0.2 && c.got.eyeY < 0.46, 'the eye line sits in the upper part: ' + c.got.eyeY);
  assert.ok(c.headTop >= RF.HEADROOM - 1e-6, 'the top of the head stays in the frame: ' + c.headTop);
  near(c.got.cx, 0.5, 0.03, 'centred on the face');
  const b = RF.subjectCrop({ faceH: 0.075, eyeY: 0.45, cx: 0.5 }, 3); near(b.got.faceH, RF.SUBJECT.faceH, 0.03);
  for (const f of [{ faceH: 0.1, eyeY: 0.6, cx: 0.3 }, { faceH: 0.22, eyeY: 0.4, cx: 0.5 }, null]) assert.strictEqual(RF.subjectCrop(f, 3), null);
  assert.strictEqual(RF.subjectCrop({ faceH: 0.04, eyeY: 0.64, cx: 0.5 }, 1), null, 'a source with no room to zoom is left alone');
  // no Python (or no face): nothing is touched
  const segs = [{ file: 'none.mp4', in: 0, out: 2 }];
  RC.frameSubject({ segs, build: dir, python: path.join(dir, 'no-python'), log: () => {} }); assert.deepStrictEqual(segs, [{ file: 'none.mp4', in: 0, out: 2 }]);
  // any edit with no reference shots and no Look, a recipe without --recut too
  assert.ok(/if \(!authored && !RECUT && !flag\('no-reframe'\)\) RC\.frameSubject/.test(fs.readFileSync(path.join(KIT, 'reel.cjs'), 'utf8')));
});
t('no reference: the move-in is decided once for the whole edit, so no cut jumps between framed and as filmed', () => {
  // two files either side of the "small" line, with noisy measures: one crop, the same on every segment
  const mk = () => ['a.mp4', 'a.mp4', 'b.mp4', 'b.mp4', 'b.mp4'].map((file, i) => ({ file, in: i, out: i + 1 }));
  const seen = { 'a.mp4': [{ faceH: 0.101, eyeY: 0.6, cx: 0.5 }, { faceH: 0.104, eyeY: 0.61, cx: 0.51 }], 'b.mp4': [{ faceH: 0.097, eyeY: 0.6, cx: 0.5 }, { faceH: 0.099, eyeY: 0.59, cx: 0.49 }, { faceH: 0.098, eyeY: 0.6, cx: 0.5 }] };
  const lines = [], run = (segs, faces = seen) => { RC.frameSubject({ segs, build: dir, python: 'x', log: l => lines.push(l), measure: (py, f) => faces[path.basename(f)] }); return segs; };
  const segs = run(mk()), crop = s => [s.zoom, s.punchX, s.punchY, s.reframed, s.framed, s.punchRoom].join();
  assert.ok(segs[0].zoom > 1.4 && Array.isArray(segs[0].head) && segs[0].reframed && segs[0].framed, JSON.stringify(segs[0]));
  assert.strictEqual(new Set(segs.map(crop)).size, 1, 'the same zoom and centre on every cut');
  assert.strictEqual(lines.length, 1); assert.ok(!/--|npm /.test(lines[0]), 'the log line has no command: ' + lines[0]);
  // the middle face on the other side of the line: the whole edit stays as filmed
  const far = run(mk(), { 'a.mp4': seen['a.mp4'], 'b.mp4': [{ faceH: 0.12, eyeY: 0.5, cx: 0.5 }, { faceH: 0.12, eyeY: 0.5, cx: 0.5 }, { faceH: 0.12, eyeY: 0.5, cx: 0.5 }] });
  assert.deepStrictEqual(far, mk());
});
t('no reference: the zoom punch stays on a framed take where the source has room, and the head box follows the framing', () => {
  const face = { faceH: 0.075, eyeY: 0.45, cx: 0.5 };
  assert.strictEqual(RF.subjectCrop(face, 3).punchRoom, true); assert.strictEqual(RF.subjectCrop(face, 2.1).punchRoom, false, 'no room past what the source holds');
  const asm = fs.readFileSync(path.join(KIT, 'assemble.cjs'), 'utf8').match(/^const zoomOf = .*$/m)[0];
  const own = new Function('PZ', asm + ';return zoomOf')(0.1), zoomOf = (s, i) => own({ look: {}, ...s }, i);
  near(zoomOf({ zoom: 2, punchRoom: true }, 1), 2.2, 1e-9); assert.strictEqual(zoomOf({ zoom: 2, punchRoom: true }, 2), 2);
  assert.strictEqual(zoomOf({ zoom: 2, punchRoom: false }, 1), 2); assert.strictEqual(zoomOf({ zoom: 1.8, reframed: true }, 1), 1.8, 'a reference framing is never punched');
  near(zoomOf({}, 1), 1.1, 1e-9); assert.strictEqual(zoomOf({}, 0), 1);
  // beat sync does not delay that punch: it would open on the raw framing
  const B = require('../kit/beats.cjs'), cut = { punch: true, segs: [{ file: 'a.mp4', in: 0, out: 2 }, { file: 'a.mp4', in: 2, out: 4, zoom: 2, reframed: true, framed: true, punchRoom: true }] };
  const r = B.applySync(cut, { flips: [] }, { beats: [0.5, 2.06], downbeats: [], tempo_bpm: 120 }); assert.strictEqual((r.cut || r).segs[1].punchDelay, undefined);
  // a head measured small and low on the take as filmed, as it sits in the framed picture
  const hw = { head_w: 0.1, head_cx: 0.5, head_cy: 0.6, head_top: 0.55 }, on = RF.headOn(hw, { framed: true, zoom: 2, punchX: 0.5, punchY: 0.8 });
  near(on.head_w, 0.2, 1e-9); near(on.head_cx, 0.5, 1e-9); near(on.head_cy, 0.4, 1e-9); near(on.head_top, 0.3, 1e-9);
  assert.strictEqual(RF.headOn(hw, { zoom: 1.8, reframed: true }), hw, 'a reference framing is left as it was'); assert.strictEqual(RF.headOn(null, { framed: true, zoom: 2 }), null);
  assert.strictEqual((fs.readFileSync(path.join(KIT, 'reel.cjs'), 'utf8').match(/RF\.headOn\(JSON\.parse\(execFileSync\(fxPy, \[path\.join\(KIT, 'teardown\.py'\), 'headwidth'/g) || []).length, 2, 'both head measures in reel.cjs go through the framing');
});
t('beat sync: a reframed shot\'s zoom is its framing, never a punch to delay (it would open on the raw framing and snap in)', () => {
  const B = require('../kit/beats.cjs'), grid = { beats: [0.5, 2.06, 4.05], downbeats: [], tempo_bpm: 120 };
  const cut = { segs: [{ file: 'a.mp4', in: 0, out: 2 }, { file: 'a.mp4', in: 2, out: 4, zoom: 1.8, reframed: true, punchDelay: 0.06 }, { file: 'a.mp4', in: 4, out: 6, zoom: 1.2 }] };
  const r = B.applySync(cut, { flips: [] }, grid).cut || B.applySync(cut, { flips: [] }, grid);
  assert.strictEqual(r.segs[1].punchDelay, undefined, 'no delay on the reframed shot, and an older one is cleared');
  assert.ok(r.segs[2].punchDelay > 0, 'a real punch still lands on the beat');
});
t('colour reader: a graphics box on a wide reference is masked where it sits in the 9:16 crop', () => {
  if (spawnSync(PY, ['-c', 'import numpy']).status !== 0) { left('no Python with numpy for the graphics box'); return; }
  const out = execFileSync(PY, ['-c', 'import json, grade_match as g; print(json.dumps([g.crop_box([0.4, 0.4, 0.2, 0.2], 16 / 9), g.crop_box([0.1, 0.2, 0.3, 0.4], None)]))'], { cwd: path.join(__dirname, '..', 'kit'), encoding: 'utf8' });
  const [wide, same] = JSON.parse(out);
  near(wide[0], 0.184, 0.002, 'left edge'); near(wide[2], 0.632, 0.002, 'width'); near(wide[1], 0.4, 1e-6, 'top unchanged');
  near(same[0], 0.1, 1e-6, 'no size known: the box as given');
});
t('grade line: a clip that could not be matched is said, not hidden behind "matched"', () => {
  const l = GM.line({ ok: true, single: false, luts: 2, skin: 0.5, partial: 'no frames', shots: [{ lut: 'a', strength: 0.8, before: 9, after: 3 }, { lut: 'b', strength: 0.8, before: 8, after: 3 }] });
  assert.ok(/one clip was not matched and keeps its own colour \(no frames\)/.test(l), l);
});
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

t('cropFor: a take already as close as the target, or closer, is left as filmed (zoom 1, no shift)', () => {
  // the t7 case: a selfie close-up (face 0.216 of the frame) against a medium close-up look (0.162 to 0.182)
  for (const th of [0.162, 0.182, 0.216, 0.22]) {
    const c = RF.cropFor({ faceH: 0.216, eyeY: 0.455, cx: 0.577, y0: 0.36, y1: 0.576, x0: 0.42, x1: 0.73 }, { faceH: th, eyeY: 0.323, cx: 0.5 }, { maxZoom: 3 });
    assert.deepStrictEqual([c.zoom, c.punchX, c.punchY, c.clamped], [1, 0.5, 0.5, false], 'target ' + th);
    assert.strictEqual(c.got.faceH, 0.216); assert.strictEqual(c.got.eyeY, 0.455);
  }
  // a face only a little bigger than the target used to get up to 15% of zoom for the eye line: not any more
  const near1 = RF.cropFor({ faceH: 0.171, eyeY: 0.47, cx: 0.56 }, { faceH: 0.162, eyeY: 0.323, cx: 0.5 }, { maxZoom: 3 });
  assert.strictEqual(near1.zoom, 1, 'want ' + near1.want);
  // a clearly wider take is still zoomed
  assert.ok(RF.cropFor({ faceH: 0.12, eyeY: 0.4, cx: 0.5 }, { faceH: 0.162, eyeY: 0.323, cx: 0.5 }, { maxZoom: 3 }).zoom > 1.3);
  // through applyToSegs: every segment of a close take keeps zoom 1 and nothing is marked held
  const segs = [{ in: 0, out: 5 }, { in: 5, out: 9 }], face = { faceH: 0.216, eyeY: 0.455, cx: 0.577 };
  const r = RF.applyToSegs({ segs, shotStart: [0, 1], targets: [{ faceH: 0.162, eyeY: 0.323, cx: 0.5 }, { faceH: 0.182, eyeY: 0.323, cx: 0.5 }], faces: [face, face], maxZoom: 3 });
  assert.deepStrictEqual(segs.map(s => [s.zoom, s.punchX, s.punchY]), [[1, 0.5, 0.5], [1, 0.5, 0.5]]); assert.ok(r.shots.every(s => !s.clamped) && !r.lines.length);
});

t('cropFor: headroom is kept at the zoom limit: the crown and the chin stay in the frame, and the result says it was held', () => {
  // where the top of the head (the face box top less CROWN of its height) and the chin end up after the crop
  const ends = (o, c) => { const fh = o.y1 - o.y0, top = Math.max(0, o.y0 - fh * RF.CROWN), bot = Math.min(1, o.y1 + fh * RF.CHIN); return [top * c.zoom - (c.zoom - 1) * c.punchY, bot * c.zoom - (c.zoom - 1) * c.punchY]; };
  const inside = (o, c, msg) => { const [a, b] = ends(o, c); assert.ok(a >= RF.HEADROOM - 0.002 && b <= 1 - RF.HEADROOM + 0.002, `${msg}: crown ${a.toFixed(3)}, chin ${b.toFixed(3)}, zoom ${c.zoom}`); };
  // the target asks for a face that fills the frame: the zoom stops where the head still fits, well under the source limit
  const o1 = { faceH: 0.2, eyeY: 0.45, cx: 0.5, y0: 0.37, y1: 0.57, x0: 0.4, x1: 0.6 }, c1 = RF.cropFor(o1, { faceH: 0.9, eyeY: 0.3, cx: 0.5 }, { maxZoom: 5 });
  inside(o1, c1, 'head fits'); near(c1.zoom, (1 - 2 * RF.HEADROOM) / (0.2 * (1 + RF.CROWN + RF.CHIN)), 0.002); assert.ok(c1.zoom < 5 && c1.clamped && c1.held === 'headroom');
  // at the source limit with a high eye-line target: the zoom is the limit, the zoom centre gives way so the crown stays in
  const o2 = { faceH: 0.1, eyeY: 0.3, cx: 0.5, y0: 0.26, y1: 0.36, x0: 0.44, x1: 0.56 }, c2 = RF.cropFor(o2, { faceH: 0.4, eyeY: 0.1, cx: 0.5 }, { maxZoom: 2.2 });
  assert.strictEqual(c2.zoom, 2.2); assert.strictEqual(c2.clamped, true); inside(o2, c2, 'crown kept at the limit');
  assert.ok(c2.got.eyeY > 0.1, 'the eye line stops short of the target rather than cropping the head: ' + c2.got.eyeY);
  // a low eye-line target (the reference's speaker sat in the bottom third): a 16:9 take is framed with the eyes about a
  // third down, not under an empty wall with the head at the bottom edge
  const o3 = { faceH: 0.083, eyeY: 0.575, cx: 0.55, y0: 0.549, y1: 0.634, x0: 0.496, x1: 0.609 }, c3 = RF.cropFor(o3, { faceH: 0.217, eyeY: 0.753, cx: 0.5 }, { maxZoom: RF.maxZoom(1920, 1080) });
  inside(o3, c3, 'low target');
  assert.ok(c3.zoom > 1.5 && c3.got.eyeY >= 0.33 && c3.got.eyeY <= 0.385, 'eyes about a third down: ' + c3.got.eyeY);
  assert.ok(c3.headTop >= RF.HEADROOM && c3.headTop < c3.got.eyeY, 'the crown stays in the frame: ' + c3.headTop);
  // the match score measures against the eye line we aim for, not the reference's low one (the plan keeps the raw target)
  const fp = require('../kit/fidelity.cjs').framingPart([{ face: { faceH: 0.217, eyeY: c3.got.eyeY }, faceTarget: { faceH: 0.217, eyeY: 0.753 } }]);
  assert.ok(fp.score >= 90 && fp.shots[0].eyeY.target === RF.EYE_THIRD, 'a low reference scores well when ours sits in the band: ' + fp.note);
  const sh = RF.applyToSegs({ segs: [{ in: 0, out: 4 }], shotStart: [0], targets: [{ faceH: 0.217, eyeY: 0.753, cx: 0.5 }], faces: [o3], maxZoom: RF.maxZoom(1920, 1080) }).shots[0];
  assert.strictEqual(sh.target.eyeY, 0.753, 'the plan keeps where the reference really sat');
  assert.strictEqual(RF.eyeAim(0.4), 0.4, 'a reference inside the band is matched as it is'); near(RF.eyeAim(0.46), 0.44, 1e-9, 'no jump just under the band');
  assert.ok(RF.cropFor(o3, { faceH: 0.217, eyeY: 0.02, cx: 0.5 }, { maxZoom: 2.2 }).got.eyeY >= RF.EYE_BAND[0] - 0.005, 'and never jammed against the top');
  // a head that already touches the top of your take keeps that edge: no zoom pushes it further out
  const o4 = { faceH: 0.2, eyeY: 0.14, cx: 0.5, y0: 0.06, y1: 0.26, x0: 0.4, x1: 0.6 }, c4 = RF.cropFor(o4, { faceH: 0.3, eyeY: 0.33, cx: 0.5 }, { maxZoom: 3 });
  assert.ok(c4.zoom > 1 && c4.punchY === 0, `anchored to the top: zoom ${c4.zoom}, punchY ${c4.punchY}`);
  // with room to spare nothing is held, and applyToSegs says why a shot was held
  assert.ok(!RF.cropFor({ faceH: 0.082, eyeY: 0.58, cx: 0.55 }, { faceH: 0.164, eyeY: 0.32, cx: 0.48 }, { maxZoom: 2.2 }).clamped);
  const r = RF.applyToSegs({ segs: [{ in: 0, out: 4 }], shotStart: [0], targets: [{ faceH: 0.9, eyeY: 0.3, cx: 0.5 }], faces: [o1], maxZoom: 5 });
  assert.strictEqual(r.shots[0].clamped, true); assert.strictEqual(r.shots[0].held, 'headroom'); assert.ok(/top of your head/.test(r.lines[0]), r.lines[0]);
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

t('a close take: a segment with no face found is held at zoom 1 like the ones beside it, and no camera move pushes in on it', () => {
  const f = { faceH: 0.30, eyeY: 0.4, cx: 0.5 }, target = { faceH: 0.17, eyeY: 0.33, cx: 0.5 };
  const segs = [{ zoom: 1.16 }, { zoom: 1.16, push: 0.07 }, { zoom: 1.16, bigPunch: true }, { zoom: 1.16 }];
  const res = RF.applyToSegs({ segs, shotStart: [0], targets: [target], faces: [f, null, f, f], takes: [f, f, f, f], maxZoom: 2.2 });
  assert.ok(segs.every(s => s.zoom === 1 && s.reframed && s.closer), JSON.stringify(segs));
  assert.ok(res.shots[0] && res.shots[0].crop.zoom === 1);
  const lines = RF.capMoves(segs, { big: 0.12 });
  assert.ok(segs.every(s => !s.push && !s.bigPunch) && /left out on 2 segments/.test(lines.join('\n')), lines.join(' | ') + JSON.stringify(segs));
  // without the take's middle face (an older caller) a faceless segment keeps what it had
  const old = [{ zoom: 1.16 }, { zoom: 1.16, push: 0.07 }];
  RF.applyToSegs({ segs: old, shotStart: [0], targets: [target], faces: [f, null], maxZoom: 2.2 });
  assert.ok(old[1].zoom === 1.16 && old[1].push === 0.07 && !old[1].reframed);
  // a moment you lean back in a close take is not pushed in either
  const lean = RF.cropFor({ faceH: 0.14, eyeY: 0.4, cx: 0.5 }, target, { maxZoom: 2.2, take: f });
  assert.ok(lean.zoom === 1 && lean.closer);
});

t('capMoves: a move on a reframed shot is shortened, and a big punch left out, where the head would leave the frame', () => {
  const ours = { faceH: 0.2, eyeY: 0.25, cx: 0.5, y0: 0.17, y1: 0.37, x0: 0.4, x1: 0.6 }, target = { faceH: 0.3, eyeY: 0.3, cx: 0.5 };
  const segs = [{ push: 0.3 }, { bigPunch: true }, { push: -0.3 }, { push: 0.02 }];
  RF.applyToSegs({ segs, shotStart: [0], targets: [target], faces: [ours, ours, ours, ours], maxZoom: 3 });
  assert.ok(segs.every(s => s.zoom > 1.2 && Array.isArray(s.head) && !s.closer), JSON.stringify(segs));
  const z = segs[0].zoom, py = segs[0].punchY, [top, bot] = segs[0].head, at = (p, k) => p * k - (k - 1) * py;
  const lines = RF.capMoves(segs, { big: 0.2 });
  for (const s of segs) { const k = z * (1 + Math.abs(s.push || 0)); assert.ok(at(top, k) >= Math.min(RF.HEADROOM, top) - 2e-3 && at(bot, k) <= 1 - Math.min(RF.HEADROOM, 1 - bot) + 2e-3, `the head stays in at the closest point of the move: ${JSON.stringify(s)}`); }
  assert.ok(segs[0].push > 0.05 && segs[0].push < 0.3 && !segs[1].bigPunch && segs[2].push < -0.05 && segs[2].push > -0.3 && segs[3].push === 0.02, JSON.stringify(segs));
  assert.ok(/shortened or left out/.test(lines.join('\n')), lines.join(' | '));
  // a shot with room keeps its move, and a segment that was not reframed is never touched
  const roomy = [{ reframed: true, zoom: 1.2, punchY: 0.4, head: [0.3, 0.5], push: 0.07 }, { zoom: 1.16, push: 0.07, bigPunch: true }];
  assert.ok(!RF.capMoves(roomy).length && roomy[0].push === 0.07 && roomy[1].push === 0.07 && roomy[1].bigPunch);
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
  assert.ok(/B\.lutFilter\(cube\)/.test(src) && src.indexOf('${fit}${lut}${zf}${segFinish}') > 0, 'the LUT goes on after the fit and under the finish');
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
    const cube = fs.readFileSync(path.join(build, 'grade.cube'), 'utf8').trim().split(/\r?\n/); // Python writes CRLF on Windows
    assert.ok(cube.includes('LUT_3D_SIZE 33')); const rows = cube.filter(l => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).map(l => l.split(' ').map(Number));
    assert.strictEqual(rows.length, 33 ** 3); assert.ok(rows.every(r => r.every(v => v >= 0 && v <= 1)), 'every LUT value inside 0..1');
    // the colour of skin (a light skin tone) moves less than the teal wall's; its lightness goes with the room (lap5e): red fastest in a .cube, so
    // index = r + 33 g + 33*33 b. moved: how far a and b of Lab go
    const at = (r, g, b) => rows[Math.round(r * 32) + 33 * Math.round(g * 32) + 33 * 33 * Math.round(b * 32)];
    const lab = c => { const [R, G, B] = c.map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)), f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), Y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
      return [116 * Y - 16, 500 * (f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047) - Y), 200 * (Y - f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883))]; };
    const moved = c => { const x = lab(at(...c)), y = lab(c.map(v => Math.round(v * 32) / 32)); return Math.hypot(x[1] - y[1], x[2] - y[2]); };
    assert.ok(moved([0.82, 0.6, 0.5]) < moved([0.12, 0.3, 0.3]), `skin ${moved([0.82, 0.6, 0.5]).toFixed(3)} against the wall ${moved([0.12, 0.3, 0.3]).toFixed(3)}`);
    assert.ok(/^grade: matched the reference with one LUT/.test(GM.line(res)) && /skin kept/.test(GM.line(res)), GM.line(res));
    // a shot whose target is another grade gets its own LUT
    const res2 = GM.match({ python: PY, build, segs, shotStart: [0, 1], targets: [target, { mean: [target.mean[0], target.mean[1] - 12, target.mean[2] - 20], std: target.std }] });
    assert.ok(res2.ok && !res2.single && segs[0].lut !== segs[1].lut && segs.every(x => /^grade(-shot-\d+)?\.cube$/.test(x.lut) && fs.existsSync(path.join(build, x.lut))), JSON.stringify(segs));
    assert.ok(/per shot/.test(GM.line(res2)));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', take, '-frames:v', '1', '-vf', require('../kit/beats.cjs').lutFilter(path.join(build, segs[0].lut)), path.join(dir, 'graded.png')]);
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
