// What the storyboard shows is what the render makes: every word is in the same place, because both place words with kit/placing.cjs, in the
// same safe area and with the face read once. And only what changed is made again.
// Run: node tests/placing.test.mjs   (needs ffmpeg, Chrome and Python with OpenCV; it says so and skips without them)
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), require = createRequire(import.meta.url), PL = require('../kit/placing.cjs'), R = require('../kit/rules.cjs');
const work = mkdtempSync(join(tmpdir(), 'placing-')); process.env.STUDIO_DIR = join(work, 'studio');
const AR = await import('../kit/studio/as-rendered.mjs'), QR = await import('../kit/studio/quick-render.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0; let CHROME = false; try { CHROME = existsSync(findChrome()); } catch {}
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); }, json = f => JSON.parse(readFileSync(f, 'utf8'));

await (async () => {
  const build = join(work, 'jobs', 'p', 'build'); mkdirSync(build, { recursive: true });
  // a picture's signature: only what is under everything else counts
  await t('a change to words, B-roll, sounds or effects keeps the picture, and with it your face and your cutout', () => {
    const cut = { segs: [{ file: 'a.mp4', in: 0, out: 2 }], inserts: [], hits: [] }, sig = PL.pictureSig(cut, build);
    for (const x of [{ inserts: [{ file: 'b.mp4', at: 1, dur: 1 }] }, { hits: [[1, 2]] }, { bed: 'x' }, { mask: 'mask.mkv' }, { export: 'reels' }]) assert.strictEqual(PL.pictureSig({ ...cut, ...x }, build), sig, JSON.stringify(x));
    for (const x of [{ segs: [{ file: 'a.mp4', in: 0, out: 1.9 }] }, { grade: false }, { segs: [{ ...cut.segs[0], transition: 'iris' }] }]) assert.notStrictEqual(PL.pictureSig({ ...cut, ...x }, build), sig, JSON.stringify(x));
  });
  await t('the cutout is kept by shot: a change in one shot, or one that moved, costs only what is new', () => {
    const seg = (a, b, o) => ({ file: 'a.mp4', in: a, out: b, ...o }), cut = { segs: [seg(0, 2), seg(5, 7), seg(8, 9, { transition: 'iris' })], tail: 0 }, A = PL.frameIds(cut, build), B = PL.frameIds({ ...cut, segs: [seg(0, 1.5), ...cut.segs.slice(1)] }, build), bed = PL.frameIds({ ...cut, bed: 'x', inserts: [{ file: 'b.mp4', at: 1, dur: 1 }] }, build);
    assert.strictEqual(A.length, 120); assert.deepStrictEqual(bed, A, 'what goes over the picture changes nothing'); assert.notStrictEqual(A[10][0], B[10][0], 'the first shot was cut shorter'); assert.deepStrictEqual([B[36], B[70]], [A[48], A[82]], 'the second is the same shot, half a second earlier'); assert.ok(A.slice(96, 103).every(x => x === null) && A[110], 'inside a drawn transition it is neither shot');
    if (!FF || !CV) { left('no ffmpeg or no Python with OpenCV for the real cutout script'); return; }
    // the real cutout script with a stand-in for the model: how many frames it has to look at
    const d = join(work, 'mask'); mkdirSync(d); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=24:d=2', '-pix_fmt', 'yuv420p', join(d, 'base.mp4')]); writeFileSync(join(d, 'cut.json'), '{}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS={"flips":[]};');
    writeFileSync(join(d, 'run.py'), `import sys, json, runpy, types
sys.path.insert(0, ${JSON.stringify(KIT)})
import numpy as np, mask_refine as R
a = np.zeros((1920, 1080), np.float32); a[600:1900, 300:800] = 1
R.matte_session = lambda m='': types.SimpleNamespace(passes=0, provider='a stand-in', close=lambda: None)
R.matte_raw_boxed = lambda s, rgb, box=None: (a, None)
R.cached_weights = lambda m: 'x'; R.avail_gb = lambda *q: 99
sys.modules['rembg'] = types.ModuleType('rembg')
sys.argv = ['mask.py', 'base.mp4', 'mask.mkv', '--windows', '0-1.9', '--model', 'fast', '--ids', 'ids.json']
runpy.run_path(${JSON.stringify(join(KIT, 'mask.py'))}, run_name='__main__')
`);
    const go = ids => { writeFileSync(join(d, 'ids.json'), JSON.stringify(ids)); const r = spawnSync(existsSync(PL.FXPY) ? PL.FXPY : PY, ['run.py'], { cwd: d, encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' }, maxBuffer: 1 << 26 }); assert.strictEqual(r.status, 0, (r.stdout + r.stderr).slice(-1500)); const m = json(join(d, 'mask.json')); return [m.birefnet_frames, m.cached_frames, m.kept_frames, / ready in /.test(r.stdout), execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, 'mask.mkv'), '-f', 'md5', '-']).toString()]; };
    const ids = (x, y) => [...Array(24).keys()].map(n => [x, n]).concat([...Array(24).keys()].map(n => [y, n])), first = go(ids('a', 'b')); assert.ok(first[0] >= 6 && first[1] === 0, JSON.stringify(first)); const again = go(ids('a', 'c')); assert.ok(again[0] > 0 && again[0] < first[0] && again[1] > 0, `only the second shot is new: ${JSON.stringify([first, again])}`); assert.strictEqual(go(ids('c', 'a'))[0] < again[0], true, 'the same shots the other way round');
    const x = go(ids('a', 'c')), y = go(ids('a', 'c')); assert.deepStrictEqual([y[0], y[1], y[2], y[3]], [0, 0, 46, false], 'nothing changed: the finished cutout is kept, and the model is not even loaded'); assert.strictEqual(y[4], x[4], 'and it is the same cutout'); assert.ok(x[0] === 0 && !x[3], 'every frame was there already');
  });
  await t('a box on your picture stays where it was put, in the safe area and off your face; with no free spot it fills the frame', () => {
    const X = require('../kit/exports.cjs'), at = z => ({ fps: 8, zones: Array(40).fill(z) }), small = at([420, 780, 680, 1080, 730]), close = at([120, 260, 960, 1640, 200]), caps = f => ({ exportFrame: X.frameOf('reels'), flips: f ? [f] : [] }), panel = { mode: 11, slot: 3, start: 1, end: 2, src: '/a/skool.jpg', w: 0.599, y: 0.844 }, pip = { file: 'b.mp4', at: 1, dur: 1, place: 'pip' };
    const rect = (x, y, w, h) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2], hits = (r, z) => r[0] < z[2] && r[2] > z[0] && r[1] < z[3] && r[3] > z[1], inSafe = r => r[0] >= 59 && r[2] <= 961 && r[1] >= 219 && r[3] <= 1501;
    // the Skool panel of Loop 3: under his chin there was no room above the app's buttons, so it went on his face
    for (const fz of [small, at([300, 900, 780, 1400, 820])]) { const c = caps({ ...panel }), cut = { inserts: [] }; PL.insets(c, cut, fz); const f = c.flips[0], w = f && f.w * 1080, r = f && rect((f.x ?? 0.5) * 1080, f.y * 1920, w, (w - 16) * 0.6 + 16); assert.ok(f && inSafe(r) && !hits(r, fz.zones[0]), JSON.stringify([f, r])); }
    { const c = caps({ ...panel }), cut = { inserts: [] }, said = PL.insets(c, cut, close); assert.deepStrictEqual([c.flips.length, cut.inserts[0].place, cut.inserts[0].file, cut.inserts[0].image], [0, 'full', '/a/skool.jpg', true]); assert.match(said[0], /no spot off your face, so it fills the frame/); }
    { const cut = { inserts: [{ ...pip, pipW: 400, pipX: 100, pipY: 300 }] }; PL.insets(caps(), cut, small); assert.deepStrictEqual([cut.inserts[0].pipX, cut.inserts[0].pipY, cut.inserts[0].pipW], [100, 300, 400], 'a free spot that was asked for is kept'); }
    { const cut = { inserts: [{ ...pip, pipW: 460, pipX: 320, pipY: 800 }] }; PL.insets(caps(), cut, small); const s = cut.inserts[0], h = Math.round(s.pipW * 9 / 32) * 2, r = [s.pipX, s.pipY, s.pipX + s.pipW + 8, s.pipY + h + 8]; assert.ok(s.place === 'pip' && inSafe(r) && !hits(r, small.zones[0]), 'asked for on the face: next to it. ' + r); }
    { const cut = { inserts: [{ ...pip }] }; assert.ok(PL.insets(caps(), cut, close).length); assert.deepStrictEqual([cut.inserts[0].place, cut.inserts[0].pipW], ['full', undefined]); }
  });
  await t('the storyboard sees the safe area and the effects of the next render', () => {
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 2 }] })); writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS={"flips":[]};');
    assert.strictEqual(AR.asRendered(build).caps.exportFrame, undefined); AR.keepAhead(build, { size: 'reels,feed45', effects: [{ fx: 'moody', start: 0, end: 1, grade: 'bw' }] });
    assert.deepStrictEqual([AR.asRendered(build).caps.exportFrame.name, AR.ahead(build).effects[0].fx], ['reels', 'moody']); assert.ok(!/exportFrame/.test(readFileSync(join(build, 'captions.js'), 'utf8')), 'the draft stays as it was');
  });
  if (!FF || !CHROME || !CV) return console.log('skip: no ffmpeg, Chrome or Python with OpenCV for the render next to the storyboard');

  // ---------- a tiny draft, with what moved words in Loop 3 ----------
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), secs = 4.2, said = 'I spent two weeks in the dunes aigent-os is their operating system'.split(' ').map((w, i) => [+(0.1 + i * 0.33).toFixed(2), +(0.4 + i * 0.33).toFixed(2), w]), at = (a, b) => said.slice(a, b).map(x => [...x]);
  ff('-f', 'lavfi', '-i', `testsrc2=s=270x480:r=24:d=${secs}`, '-f', 'lavfi', '-i', `sine=f=300:d=${secs}`, '-shortest', '-pix_fmt', 'yuv420p', join(build, 'take.mp4')); ff('-f', 'lavfi', '-i', 'color=c=blue:s=270x480:r=24:d=1', '-pix_fmt', 'yuv420p', join(build, 'roll.mp4'));
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': said }));
  const cut = { segs: [[0, 1.1], [1.1, 2.35], [2.35, 3.2], [3.2, 4.2]].map(([a, b]) => ({ file: 'take.mp4', in: a, out: b })), inserts: [{ file: 'roll.mp4', at: 3.4, dur: 0.5 }], tail: 0, vignette: false, glitch: false }, title = (a, b, o) => ({ mode: 7, phrase: true, snap: false, build: 'pile', start: said[a][0], end: o.end, text: at(a, b).map(x => x[2]).join(' '), words: at(a, b), ...o });
  const cap = { mode: 39, scene: 'ref-c', html: '<b>{{text}}</b>', css: 'b{position:absolute;inset:0;text-align:center;font:700 36px Arial;color:#fff}', seconds: 2, x: 0.1, y: 0.835, w: 0.8, h: 0.05, layer: 'front' };
  const caps = { captionStyle: 'one-word', runningCaptions: false, fonts: 'anton', titleLayer: 'front', titleEntrance: 'none', titleFlicker: false, everyWord: false, lockup: { heroColor: '#d1fc00', partnerColor: '#ffffff' }, flips: [title(0, 7, { end: 2.3, key: 'dunes', each: [{ i: 6, n: 1, place: 'above', size: 'huge' }, { i: 0, n: 2, place: [-1.4, 0.75], angle: -30, curve: 40 }] }), title(7, 12, { end: 4.2, key: 'operating', each: [{ i: 3, n: 1, place: 'chest', size: 'medium' }, { i: 4, n: 1, place: 'chest', size: 'medium' }] }), { ...cap, start: 0.1, end: 2.3, text: 'I spent two weeks in the dunes' }] };
  const setCaps = c => writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(c) + ';\n'); writeFileSync(join(build, 'cut.json'), JSON.stringify(cut)); setCaps(caps); AR.keepAhead(build, { size: 'reels', effects: [] });
  // the face as it was read off this picture (a test picture has none)
  const face = { fps: 8, zones: Array.from({ length: 36 }, () => [420, 780, 680, 1080, 730]) }; const as = PL.timed(structuredClone(cut), structuredClone(caps), build); writeFileSync(join(build, 'placing.json'), JSON.stringify({ sig: PL.pictureSig(as.cut, build, as.caps), face })); // the closing title is held, so the reel is a little longer
  const preview = () => { writeFileSync(join(build, 'storyboard', 'cards.json'), JSON.stringify([{ n: 1, start: 0, end: 2.3, cuts: [] }, { n: 2, start: 2.3, end: 4.2, cuts: [] }])); execFileSync(process.execPath, [join(KIT, 'studio', 'board-preview.mjs'), build], { stdio: 'pipe' }); };
  const words = d => json(join(d, 'shown.json')).words.filter(w => w.full).map(w => ({ w: w.w, a: w.a, box: w.box })), board = join(build, 'storyboard');

  await t('every word of the storyboard is where the render draws it', () => {
    preview(); const p = words(board), L = json(join(board, 'layout.json')); assert.strictEqual(L.export, 'reels'); assert.ok(p.length > 12, JSON.stringify(p));
    const r = spawnSync(process.execPath, [join(KIT, 'reel.cjs'), '--rebuild', '--name', 'p', '--jobs', join(work, 'jobs'), '--export', 'reels', '--no-mask', '--no-beat-sync', '--sfx', 'off'], { encoding: 'utf8', env: { ...process.env, PYTHON: PY, REEL_EFFORT: 'quick' }, maxBuffer: 1 << 26 }); assert.strictEqual(r.status, 0, (r.stdout + r.stderr).slice(-2500));
    const q = words(build), apart = (x, y) => Math.max(...x.box.map((v, i) => Math.abs(v - y.box[i]) * (i % 2 ? 1920 : 1080))), off = p.map(x => { const l = q.filter(z => z.w === x.w && Math.abs(z.a - x.a) < 4).map(y => apart(x, y)); return { w: x.w, by: l.length ? Math.min(...l) : 'not there' }; }); // in pixels of the frame, to the nearest one with the same letters
    assert.ok(off.every(x => x.by <= 8), 'pixels apart: ' + JSON.stringify(off)); assert.deepStrictEqual(json(join(build, 'textflags.json')).flags, json(join(board, 'textflags.json')).flags);
    const S = R.readCaptions(join(build, 'captions.js')).exportFrame.safe; for (const x of p) assert.ok(x.box[1] * 1920 >= S.top - 4 && (x.box[1] + x.box[3]) * 1920 <= 1920 - S.bottom + 4, `${x.w} is inside the safe area: ${x.box}`);
    assert.ok(!existsSync(join(build, 'base.mp4')), 'the face was read for the storyboard, so the render did not read it again');
  });

  await t('only what changed is made again', () => {
    const keep = join(build, 'quick', 'keep'), made = () => Object.fromEntries(readdirSync(keep).map(f => [f, statSync(join(keep, f)).mtimeMs])), a = made(); assert.ok(Object.keys(a).some(f => /^pc-/.test(f)) && existsSync(join(build, 'placing.json')));
    const c = R.readCaptions(join(build, 'captions.js')); c.flips.find(f => f.key === 'dunes').color = '#ffffff'; setCaps(c); preview(); assert.deepStrictEqual(made(), a, 'other words: no picture is made again');
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ ...json(join(build, 'cut.json')), inserts: [{ file: 'roll.mp4', at: 3.5, dur: 0.5 }] })); preview(); const b = made(), same = Object.keys(b).filter(f => a[f] === b[f]); assert.ok(same.length >= 2 && same.length < Object.keys(b).length, 'other B-roll: only its piece: ' + JSON.stringify([a, b])); assert.ok(json(join(build, 'placing.json')).face, 'the face is still the same one');
  });
})().finally(() => rmSync(work, { recursive: true, force: true }));
console.log(`\n${n} placing tests passed`);
