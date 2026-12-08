// Plan fidelity on the render itself (kit/plan-fidelity/rendered.cjs), lap5c: the storyboard looked right and the render did not. The page on the split came
// down over the eyes (the picture under it was pushed in after the page was placed), the name title stood half on the page, and the stars of that title stayed
// on into the next face shot. Replayed here on a pottery script, then on a real render of the shipped demo reel with a split page:
// - the three drifts are flags in plain words, and Studio puts right what it can in the build (the title ends at the page's cut, the camera move leaves the
//   page's span); a title up before the page, a title of the next line that comes in the last moment of the page, and a face under the page are no flags
// - with ffmpeg and Python: a split render whose picture was pushed in after the page was placed (as the effects pass did) is flagged from its own frames, and the
//   same render without the push is not
import {bookPlan} from './fixtures/book-plan.mjs';
import {setPlan} from '../kit/studio/notes.mjs';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), require = createRequire(import.meta.url);
const PFR = require('../kit/plan-fidelity/rendered.cjs'), R = require('../kit/rules.cjs'), AR = await import('../kit/studio/as-rendered.mjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok   ' + name); };

// a pottery studio's page on the split from 4.0 to 6.5 s; its name title comes with it at 4.6 s and runs on to 7.1 s
const page = { file: 'pages/page-harbor.jpg', at: 4, dur: 2.5, place: 'top', image: true, card: true, page: { name: 'Harbor Pottery Studio', url: 'https://harbor.example/about' } };
const cut = { segs: [{ file: 'take.mp4', in: 0, out: 9 }], tail: 0.3, inserts: [page] };
const box = (x, y, w, h) => [x / 1080, y / 1920, w / 1080, h / 1920];
const word = (w, at, a, b, bx, o = {}) => ({ w, a, b, full: [a + 2, b - 1], px: Math.round(bx[3] * 1920), color: '#f3c45d', box: bx, at, mode: 7, kind: 'title', ...o });
const shown = { fps: 24, frames: 216, words: [
  word('MUGS', 1.2, 29, 60, box(140, 420, 800, 180)), // a title of its own line, long before the page
  word('Harbor', 4.6, 110, 170, box(60, 265, 300, 70)), word('Pottery', 4.6, 112, 170, box(380, 265, 340, 70)), word('4.9', 4.6, 116, 170, box(620, 374, 150, 98)), // across the page's top edge, on to 7.1 s
  word('HANDMADE', 3.2, 77, 158, box(120, 1100, 840, 170)), // up before the page came: it hands over, it is no title of the page
  word('GLAZE', 6.3, 151, 190, box(150, 1150, 780, 170)), // the next line's big word, in the last moment of the page
  { w: 'we', a: 100, b: 120, full: [101, 119], px: 40, color: '#ffffff', box: box(400, 1500, 80, 40), at: 4.1, mode: 0, kind: 'caption' },
] };
// the card's note (kit/page-card.mjs): where the page's own picture lies in the panel
const note = { card: 'page', place: 'top', size: [1080, 960], content: [170, 312, 910, 645], picture: [0, 312, 1080, 859] };
// the face of the take on every moment (8 a second), and what the render's frames show: pushed up into the panel on three of the five frames read
const fz = { fps: 8, zones: Array.from({ length: 72 }, () => [520, 1010, 830, 1330, 880]) };

t('lap5c on a pottery script: the face under the page, a title half on the page, and its stars after the cut are three flags in plain words', () => {
  const asks = PFR.asks(cut, 24);
  assert.ok(asks.faces.length >= 3 && asks.faces.every(f => f >= 4 * 24 && f <= 6.5 * 24), 'the frames read lie inside the page: ' + asks.faces);
  const faces = Object.fromEntries(asks.faces.map((f, i) => [f, i % 2 ? [345, 747, 729, 1215, 894] : i === 0 ? [570, 1009, 818, 1319, 1118] : null]));
  const fl = PFR.flags({ cut, shown, faces, fz, note: () => note });
  const by = d => fl.filter(x => x.drift === d);
  assert.deepStrictEqual(fl.map(x => x.check), fl.map(() => 'plan'));
  assert.strictEqual(by('page-face').length, 1, JSON.stringify(fl));
  assert.match(by('page-face')[0].what, /Harbor Pottery Studio.*(face|eyes)/);
  assert.ok(by('page-face')[0].at >= 4 && by('page-face')[0].at < 6.5);
  assert.strictEqual(by('title-edge').length, 1, JSON.stringify(fl)); assert.match(by('title-edge')[0].what, /"Harbor Pottery 4\.9" .*half on the page/);
  const lg = by('linger'); assert.strictEqual(lg.length, 1, JSON.stringify(lg)); assert.match(lg[0].what, /"Harbor Pottery 4\.9".*6\.5 s.*7\.1 s/);
  assert.ok(!fl.some(x => /HANDMADE|GLAZE|MUGS/.test(x.what)), 'a title up before the page, and the next line\'s word, are not the page\'s');
  for (const x of fl) assert.ok(x.fix && !/\u2014/.test(x.what + x.fix), 'every flag says what Studio does, in plain words');
});

t('a face that stays under the page, and a page on its own, are no flags', () => {
  const asks = PFR.asks(cut, 24), faces = Object.fromEntries(asks.faces.map(f => [f, [570, 1009, 818, 1319, 1118]]));
  const quiet = { ...shown, words: shown.words.filter(w => w.at !== 4.6) };
  assert.deepStrictEqual(PFR.flags({ cut, shown: quiet, faces, fz, note: () => note }), []);
  // a moment with no face in the take itself is no face lost under the page
  const none = Object.fromEntries(asks.faces.map(f => [f, null])), empty = { fps: 8, zones: fz.zones.map(() => null) };
  assert.deepStrictEqual(PFR.flags({ cut, shown: quiet, faces: none, fz: empty, note: () => note }), []);
});

t('item 4: a title on the page is read against what is behind it on the render\'s own frames: gold on the white page is a flag, on a dark plate it is not', () => {
  const on = { ...shown, words: shown.words.map(w => (w.at === 4.6 ? { ...w, box: [w.box[0], w.box[1] + 120 / 1920, w.box[2], w.box[3]] } : w)) }; // moved wholly onto the page
  const inks = back => on.words.map(w => (w.at === 4.6 ? [0.3, w.color, back] : [0.3, w.color, '#203040']));
  const faces = Object.fromEntries(PFR.asks(cut, 24).faces.map(f => [f, [570, 1009, 818, 1319, 1118]]));
  const white = PFR.flags({ cut, shown: on, faces, fz, note: () => note, inks: inks('#fbfbfb') }).filter(x => x.drift === 'title-ink');
  assert.strictEqual(white.length, 1, JSON.stringify(white)); assert.match(white[0].what, /"Harbor Pottery 4\.9" reads at 1\.\d to 1 on the page at 4\.6 s/);
  assert.deepStrictEqual(PFR.flags({ cut, shown: on, faces, fz, note: () => note, inks: inks('#1a1a1a') }).filter(x => x.drift === 'title-ink'), [], 'on a dark plate it reads');
  assert.strictEqual(PFR.contrast('#f3c45d', '#ffffff') < 3 && PFR.contrast('#f3c45d', '#111111') > 7, true);
});

t('Studio puts right what it can: the title ends at the page\'s cut, the camera move leaves the page\'s span', () => {
  const b = mkdtempSync(join(tmpdir(), 'plan-rendered-')), build = join(b, 'build');
  try {
    mkdirSync(build);
    writeFileSync(join(build, 'cut.json'), JSON.stringify(cut));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ mode: 7, start: 1.2, end: 2.5, text: 'MUGS' }, { mode: 7, start: 4.6, end: 7.1, text: 'Harbor Pottery|4.9' }, { mode: 7, start: 6.3, end: 7.9, text: 'GLAZE' }] }) + ';\n');
    writeFileSync(join(b, 'fx.json'), JSON.stringify({ effects: [{ fx: 'slow-push', start: 4, end: 7 }, { fx: 'lean-in', start: 1, end: 2 }] }));
    const asks = PFR.asks(cut, 24), faces = Object.fromEntries(asks.faces.map(f => [f, null]));
    const fl = PFR.flags({ cut, shown, faces, fz, note: () => note }), log = PFR.fix(build, fl);
    assert.ok(log.some(l => /Harbor Pottery 4\.9.*6\.5 s/.test(l)), log.join('\n'));
    const caps = R.readCaptions(join(build, 'captions.js'));
    assert.strictEqual(caps.flips[1].end, 6.5, 'the title of the page ends at its cut');
    assert.strictEqual(caps.flips[2].end, 7.9, 'the next line keeps its title');
    const fx = JSON.parse(readFileSync(join(b, 'fx.json'), 'utf8')).effects;
    assert.ok(!fx.some(e => e.fx === 'slow-push' && e.start < 6.5 && e.end > 4), 'no camera move is left on the page: ' + JSON.stringify(fx));
    assert.ok(fx.some(e => e.fx === 'lean-in'), 'a camera move elsewhere stays');
    assert.deepStrictEqual(PFR.fix(build, fl), [], 'a second time there is nothing left to put right');
  } finally { rmSync(b, { recursive: true, force: true }); }
});

t('the last step of a render puts it right and makes the render again once; a render that follows the plan is left alone', () => {
  const name = `plan-refix-test-${process.pid}`, job = join(ROOT, 'jobs', name), build = join(job, 'build');
  try {
    mkdirSync(join(job, 'review'), { recursive: true }); mkdirSync(build);
    setPlan(name,bookPlan());
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ mode: 7, start: 4.6, end: 7.1, text: 'Harbor Pottery|4.9' }] }) + ';\n');
    writeFileSync(join(job, 'step.mjs'), `import { appendFileSync } from 'fs'; appendFileSync(${JSON.stringify(join(job, 'ran.txt'))}, process.argv[2] + '\\n');`);
    const fl = PFR.flags({ cut, shown, faces: {}, fz: { fps: 8, zones: [] }, note: () => note }).filter(x => x.drift === 'linger');
    const run = rows => { writeFileSync(join(job, 'review', 'judge-reel-v1.json'), JSON.stringify({ checks: rows })); return execFileSync(process.execPath, [join(ROOT, 'kit', 'plan-fidelity', 'refix.mjs'), '--name', name, '--steps', JSON.stringify([[`jobs/${name}/step.mjs`, ['render'], {}], [`jobs/${name}/step.mjs`, ['judge'], {}]])], { cwd: ROOT, encoding: 'utf8' }); };
    const out = run(PFR.rows(fl));
    assert.match(out, /plan on the render: titles: "Harbor Pottery 4\.9" ends at the cut of its shot at 6\.5 s/);
    assert.strictEqual(readFileSync(join(job, 'ran.txt'), 'utf8'), 'render\njudge\n', 'the render steps ran again, once each');
    assert.strictEqual(R.readCaptions(join(build, 'captions.js')).flips[0].end, 6.5);
    rmSync(join(job, 'ran.txt')); assert.strictEqual(run(PFR.rows([])), ''); assert.ok(!existsSync(join(job, 'ran.txt')), 'nothing to put right: no render again');
  } finally { rmSync(job, { recursive: true, force: true }); }
});

t('item 5: a title that came with a page or a B-roll shot ends at its cut, before anything is drawn: in a draft, a render and the storyboard', () => {
  const flips = () => [{ mode: 7, start: 1.2, end: 2.5, text: 'MUGS' }, { mode: 7, start: 3.2, end: 6.6, text: 'HANDMADE' }, { mode: 7, start: 4.6, end: 7.1, text: 'Harbor Pottery|4.9' },
    { mode: 7, start: 6.3, end: 7.9, text: 'GLAZE' }, { mode: 0, start: 4.1, end: 7.2, text: 'we fire every piece', words: [[4.1, 4.3, 'we']] }, { mode: 7, start: 9.2, end: 11.4, text: 'KILN' }];
  const clip = { file: 'kiln.mp4', at: 9, dur: 1.5, place: 'full' }, c2 = { ...cut, inserts: [page, clip] }, caps = { flips: flips() };
  const log = PFR.endAtCut(caps, c2);
  assert.deepStrictEqual(caps.flips.map(f => f.end), [2.5, 6.6, 6.5, 7.9, 7.2, 10.5], 'the page\'s title and the B-roll shot\'s title end at their cuts; the rest keep theirs');
  assert.ok(log.length === 2 && /"Harbor Pottery 4\.9" ends at the cut of its page at 6\.5 s/.test(log[0]) && /"KILN" ends at the cut of its B-roll shot at 10\.5 s/.test(log[1]), log.join('\n'));
  assert.deepStrictEqual(PFR.endAtCut(caps, c2), [], 'once is enough');
  // wired in: the fix after every draft and before every render (kit/plan-fidelity fix), and the storyboard's own picture of the draft (as-rendered)
  const b = mkdtempSync(join(tmpdir(), 'plan-cut-')); try {
    writeFileSync(join(b, 'cut.json'), JSON.stringify(c2)); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: flips() }) + ';\n');
    assert.deepStrictEqual(AR.asRendered(b).caps.flips.map(f => f.end), [2.5, 6.6, 6.5, 7.9, 7.2, 10.5], 'the storyboard draws it so');
    const PFI = require('../kit/plan-fidelity/index.cjs'); assert.ok(PFI.fix(b).some(l => /ends at the cut of its page/.test(l)), 'a draft and a render put it right with no plan too');
    assert.strictEqual(R.readCaptions(join(b, 'captions.js')).flips[2].end, 6.5);
  } finally { rmSync(b, { recursive: true, force: true }); }
});

// ---------- a real render, replayed: the demo reel's speaker under a page on the split ----------
const hasFf = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const PY = [join(ROOT, '.venv', 'bin', 'python'), join(ROOT, 'effects', '.venv', 'bin', 'python')].find(p => existsSync(p) && spawnSync(p, ['-c', 'import cv2; cv2.FaceDetectorYN'], { stdio: 'ignore' }).status === 0);
if (hasFf && PY) t('a split render pushed in after the page was placed is flagged from its own frames; the same render without the push is not', () => {
  const b = mkdtempSync(join(tmpdir(), 'plan-rendered-r-'));
  try {
    const ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'pipe' }), enc = ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p'];
    ff(['-ss', '16', '-t', '3', '-i', join(ROOT, 'kit', 'example', 'demo-reel', 'demo-reel.mp4'), '-vf', 'scale=1080:1920,fps=24', ...enc, '-c:a', 'aac', join(b, 'base.mp4')]);
    // the effects pass's push-in: the same picture, closer, from its foot, so the face rises
    ff(['-i', join(b, 'base.mp4'), '-vf', 'crop=720:1280:180:640,scale=1080:1920', ...enc, '-c:a', 'copy', join(b, 'pushed.mp4')]);
    // a page: a white ground with a dark bar and lines of text
    ff(['-f', 'lavfi', '-i', 'color=c=white:s=1080x960,drawbox=x=0:y=300:w=1080:h=90:c=0x222222:t=fill,drawbox=x=60:y=470:w=700:h=60:c=0x333333:t=fill,drawbox=x=60:y=580:w=420:h=40:c=0xf3b33d:t=fill', '-frames:v', '1', join(b, 'page.jpg')]);
    execFileSync(PY, [join(ROOT, 'kit', 'facezone.py'), 'base.mp4', 'facezone.json'], { cwd: b, stdio: 'pipe' });
    const c = { segs: [{ file: 'base.mp4', in: 0, out: 3 }], tail: 0, inserts: [{ file: 'page.jpg', at: 0.5, dur: 2, place: 'top', image: true, card: true, page: { name: 'Harbor Pottery Studio' } }] };
    writeFileSync(join(b, 'cut.json'), JSON.stringify(c));
    const fzr = JSON.parse(readFileSync(join(b, 'facezone.json'), 'utf8')), asks = PFR.asks(c, 24);
    const env = { ...process.env, NOBED: '1', NOSFX: '1', MASK_WARNED: '1', STUDIO_CLOUD: '' };
    const read = file => { writeFileSync(join(b, 'ask.json'), JSON.stringify({ words: [], cuts: [], faces: asks.faces })); return JSON.parse(execFileSync(PY, [join(ROOT, 'kit', 'judge_frames.py'), file, join(b, 'ask.json')], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').pop()).faces; };
    execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'pushed-out.mp4'], { cwd: b, env: { ...env, BASE: join(b, 'pushed.mp4') }, stdio: 'pipe' });
    execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'plain-out.mp4'], { cwd: b, env: { ...env, BASE: join(b, 'base.mp4') }, stdio: 'pipe' });
    const bad = PFR.flags({ cut: c, shown: { fps: 24, words: [] }, faces: read(join(b, 'pushed-out.mp4')), fz: fzr, note: () => null });
    assert.strictEqual(bad.filter(x => x.drift === 'page-face').length, 1, 'the pushed render covers the face: ' + JSON.stringify(bad));
    const good = PFR.flags({ cut: c, shown: { fps: 24, words: [] }, faces: read(join(b, 'plain-out.mp4')), fz: fzr, note: () => null });
    assert.deepStrictEqual(good, [], 'the render as placed keeps the face under the page: ' + JSON.stringify(good));
  } finally { rmSync(b, { recursive: true, force: true }); }
}); else console.log('skip the replayed render (needs ffmpeg and Python with OpenCV)');

console.log(`\n${n} plan on the render tests passed`);
