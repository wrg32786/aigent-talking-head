// HEAD IN FRONT (kit/head-front.cjs). Whenever a word of a title or a caption lies on the head of the person, the head and the hat are in front of it, and a
// word the head would hide too much of moves off the head instead. In Loop 4c the red brush word HERE lay across the cap and the forehead, and on the split
// screen at 0:28.5 the head was cut off under the page on the top half.
// - the rule: the head and hat as one box, what happens to the words of a title, the times the cut-out is needed for, and the check of every frame
// - on drawn frames: BACK HERE on the cap is drawn under the person and HERE alone does not send it away; a short word, and a stack the head would hide too
//   much of, move off the head and stay in the safe area; a locked title on the head goes behind and is named; nothing happens under B-roll, with no
//   cut-out, or with the switch off
// - a split screen in the quick preview: with the light cut-out the head stands over the panel
// Run: node tests/head-front.test.mjs   (the frames need Chrome; the split screen needs ffmpeg and the effects set up; part of npm run check)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'headfront-'));
const HF = require('../kit/head-front.cjs'), SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs'), LK = require('../kit/look.cjs'), PL = require('../kit/placing.cjs'), SPL = require('../kit/split.cjs');
const { CHECKS } = await import('../kit/word-checks.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
// the owner's head at 0:17.9 of Loop 4c, cap and all (kit/facezone.py: x0, y0, x1, y1, crown), and the words as boxes
const ZONE = [493.5, 766.2, 878.4, 1157.2, 692.1], z = { t: 1, x0: ZONE[0], y0: ZONE[1], x1: ZONE[2], y1: ZONE[3], crown: ZONE[4] }, w = (text, x0, y0, x1, y1, o = {}) => ({ text, box: { x0, y0, x1, y1 }, ...o });

try {
  await t('the head and the hat are one box: from the crown down to the chin, as wide as the face is tracked', () => {
    const H = HF.head(ZONE); assert.deepStrictEqual(H, { x0: 493.5, x1: 878.4, y0: 692.1, y1: 1157.2 }, 'as wide as the face is tracked, up to the crown');
    assert.deepStrictEqual(HF.head(z), H); assert.strictEqual(HF.head(null), null); assert.strictEqual(HF.head([400, 500, 600, 800, 0]).y0, 500, 'no crown found: the face as it is');
  });
  await t('a title on the head goes behind it while it can be read: not a short word, not without its first letter, not behind the face, not more of it than a big word can lose', () => {
    // BACK above the cap, the brush word HERE across the cap: behind, and it stays where it is
    assert.deepStrictEqual(HF.plan([w('BACK', 420, 430, 900, 640), w('HERE', 470, 600, 930, 748)], [z]), { on: true, move: false, why: null, word: null, share: 0.108 });
    assert.deepStrictEqual(HF.plan([w('BACK', 420, 300, 900, 500)], [z]), { on: false, move: false, why: null, word: null, share: 0 }, 'over the head and clear of it: nothing happens');
    const short = HF.plan([w('BUILD', 300, 560, 640, 700), w('OUR', 660, 640, 860, 740)], [z]); assert.deepStrictEqual([short.move, short.why, short.word], [true, 'short', 'OUR']);
    const first = HF.plan([w('BACK', 420, 530, 900, 740), w('HERE', 500, 700, 960, 848)], [z]); assert.deepStrictEqual([first.move, first.why, first.word], [true, 'first', 'HERE']);
    // HyperFrames' measure (FINDINGS item 2): a big word reads 30 to 55 percent behind the head. The 22 percent NEWSLETTER over the cap, which the kit
    // used to move off, stays behind now; three quarters of it behind the head is too much
    const was = HF.plan([w('NEWSLETTER', 380, 600, 1000, 760)], [z]); assert.deepStrictEqual([was.move, was.share], [false, 0.224]); assert.strictEqual(HF.MOST, 0.55);
    const most = HF.plan([w('NEWSLETTER', 470, 700, 900, 880)], [z]); assert.deepStrictEqual([most.move, most.why], [true, 'most']); assert.ok(most.share > HF.MOST);
    assert.strictEqual(HF.plan([w('NEWSLETTER', 470, 700, 900, 880)], [z], 0.8).move, false, 'a reel that hides more lets more be hidden (cut.json behindMax)');
    assert.strictEqual(HF.plan([w('NEWSLETTER', 380, 600, 1000, 760)], [z], 0.22).move, true, 'and a reel that hides less keeps it off the head');
    // the face stays clear: a word that reaches behind the face from the eyes down moves off, however little of it the head hides
    const F = HF.face(z); assert.ok(Math.abs(F.y0 - (766.2 + 0.35 * (1157.2 - 766.2))) < 1e-6 && F.x0 === 493.5 && F.y1 === 1157.2);
    const eyes = HF.plan([w('HUNTING', 380, 820, 1000, 980)], [z]); assert.deepStrictEqual([eyes.move, eyes.why, eyes.word], [true, 'face', 'HUNTING']); assert.ok(eyes.share < HF.MOST, 'not for how much is hidden');
    assert.deepStrictEqual([HF.reads(0.1), HF.reads(0.33), HF.reads(0.22), HF.reads(0.7), HF.reads(0)], ['floats', 'reads', null, null, null], 'the cover a big word reads at, as HyperFrames measured it');
    // a word counts while it is up, the head where it is at that moment, and with no face there is nothing to do
    assert.strictEqual(HF.plan([w('OUR', 660, 640, 860, 740, { from: 2, to: 3 })], [z]).on, false); assert.strictEqual(HF.plan([w('OUR', 660, 640, 860, 740)], [{ ...z, x0: 100, x1: 300 }]).on, false);
    assert.deepStrictEqual(HF.plan([w('OUR', 660, 640, 860, 740)], []), { on: false, move: false, why: null, word: null, share: 0 }); assert.strictEqual(HF.plan([], [z]).on, false);
  });
  await t('Loop 4d: the head hid "ni" of MINI, the small line under WAVELINK, while the title as a whole lost 2 percent; now the title moves off the head', () => {
    // the face of the forest take at 7.3 s, and the words where the draft put them (measured on the storyboard picture of a replay of the session)
    const f4d = { t: 7.3, x0: 430, y0: 695, x1: 747, y1: 1022, crown: 638 }, W = [w('with only a', 276, 300, 804, 356), w('Wavelink', 187, 374, 897, 562), w('Mini', 464, 594, 614, 664)];
    assert.deepStrictEqual(HF.plan(W, [f4d]), { on: true, move: true, why: 'part', word: 'Mini', share: 0.019 }); assert.strictEqual(HF.plan(W.slice(0, 2), [f4d]).move, false, 'without MINI nothing is on the head');
    // a small word that loses less, and a big one that loses a third (HERE, above), stay behind the head
    assert.strictEqual(HF.plan([W[0], W[1], w('Mini', 464, 594, 614, 644)], [f4d]).move, false);
    // what an agent asks with layer: front is said back before the draft (set_word_edits)
    const said = HF.asked([{ say: 'Wavelink Mini', layer: 'front', words: [{ word: 'Mini', layer: 'front' }] }, { say: 'Claude' }]); assert.ok(said.length === 1 && /^"Wavelink Mini": front puts it in front of everything else, never of the head/.test(said[0]), said.join());
    assert.match(readFileSync(join(KIT, 'mcp.mjs'), 'utf8'), /head-front\.cjs'\)\.asked\(\(a\.edits \|\| \{\}\)\.titles\)/, 'the answer of set_word_edits has it');
  });
  await t('the cut-out is asked for at the times of the titles that went behind the head, with the ones the draft had', () => {
    const lay = { elements: [{ start: 1, end: 3, head: { share: 0.1 } }, { start: 3.2, end: 5 }, { start: 9, end: 99, head: { share: 0.2 } }] };
    assert.deepStrictEqual(HF.windows(lay, 12, [[4.9, 6]]), [[0.9, 3.1], [4.9, 6], [8.9, 12]]); assert.deepStrictEqual(HF.windows(null, 12, [[1, 2]]), [[1, 2]]); assert.deepStrictEqual(HF.windows({ elements: [] }, 12), []);
  });
  await t('the check of every frame names a word in front of the head, and one the head hides too much of', () => {
    // ink: the part of a word's box that is in the asked box, as the page counts it
    const inFace = (q, Z) => Math.max(0, Math.min(q.box.x + q.box.w, Z.x1) - Math.max(q.box.x, Z.x0)) * Math.max(0, Math.min(q.box.y + q.box.h, Z.y1) - Math.max(q.box.y, Z.y0)) * 0.5;
    const q = (word, x, y, ww, h, o = {}) => ({ kind: 'title', alpha: 1, el: '7@17.3#0', start: 17.3, w: word, say: ['back', 'here'], box: { x, y, w: ww, h, px: h }, ...o });
    const run = (L, zone = z, o = {}, frames = 12) => { const c = HF.start({ fps: 24, inFace, ...o }); for (let f = 0; f < frames; f++) c.frame(f, f / 24, L, zone); return c.end(); }, what = (...a) => run(...a).map(x => x.what);
    const on = [q('BACK', 420, 430, 480, 210), q('HERE', 470, 600, 460, 148)];
    assert.deepStrictEqual(what(on), ['the word "HERE" lies on the head, in front of it']); const f = run(on)[0]; assert.deepStrictEqual([f.check, f.at, f.words, f.start], ['head', 0, ['HERE'], 17.3]); assert.match(f.fix, /behind it by itself/);
    assert.deepStrictEqual(what(on.map(x => ({ ...x, back: true }))), [], 'behind the head, with BACK clear of it and a third of HERE gone: as the reels have it');
    const low = [q('BACK', 420, 530, 480, 210, { back: true }), q('HERE', 500, 700, 460, 148, { back: true })];
    assert.deepStrictEqual(what(low), ['the first letter of "HERE" is behind the head'], 'one thing is said of a title: the word that cannot be read');
    assert.deepStrictEqual(what([q('OUR', 660, 640, 200, 100, { back: true })]), ['the short word "OUR" is behind the head, where a word of 3 letters or fewer cannot be read']);
    assert.deepStrictEqual(what([q('NEWSLETTER', 380, 640, 620, 160, { back: true, say: ['newsletter'] })]), [], 'the head hides 42 percent of it, inside what a big word can lose');
    const wide = [q('NEWSLETTER', 470, 700, 430, 180, { back: true, say: ['newsletter'] })]; assert.deepStrictEqual(what(wide), ['the head hides 90 percent of the title "newsletter", where 55 is the most a big word can lose and be read']);
    assert.deepStrictEqual(what([q('HUNTING', 380, 820, 620, 160, { back: true, say: ['hunting'] })]), ['"HUNTING" is behind the face from the eyes down, where a title crowds the face']);
    assert.match(run([q('HUNTING', 380, 820, 620, 160, { back: true })])[0].fix, /clear of the face from the eyes down/);
    // MINI of Loop 4d: a small word under a big one, a third of it behind the head, though the title loses little
    assert.deepStrictEqual(what([q('WAVELINK', 187, 374, 710, 188, { back: true, say: ['wavelink', 'mini'] }), q('MINI', 464, 594, 150, 70, { back: true, say: ['wavelink', 'mini'] })], { ...z, x0: 430, x1: 747, y0: 695, y1: 1022, crown: 638 }), ['the head hides 37 percent of the small word "MINI", where 12 is the most a small word can lose and be read']);
    assert.match(run(wide)[0].fix, /Move the title up, down or to the side/); assert.deepStrictEqual(what(wide, z, { most: 0.9 }), [], 'the share is the one of the look');
    // a caption counts too; a ring is behind the head on purpose; nothing under B-roll or a card (no face), where nobody can be cut out, or for a blink
    assert.deepStrictEqual(what([q('running', 560, 800, 300, 70, { kind: 'caption', el: '0@3#4' })]), ['the word "running" lies on the head, in front of it']);
    assert.deepStrictEqual([what([q('HERE', 470, 600, 460, 148, { ring: true })]), what(on, null), what(on, z, { headFront: false }), what(on, z, {}, 4)], [[], [], [], []]);
  });
  await t('it is a check of the legibility gate, it is drawn into the page, and its switch and its share come through the look', () => {
    assert.strictEqual(CHECKS.HeadFront, 'head-front.cjs'); assert.match(readFileSync(join(KIT, 'overlay-files.mjs'), 'utf8'), /DRAWS = \[[^\]]*'head-front\.cjs'/);
    const d = join(work, 'look'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [], behindMax: 0.3 })); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [], headFront: false }) + ';\n');
    const o = LK.open(d); assert.deepStrictEqual([o.look.words.headFront, o.look.words.behindMax, 'headFront' in o.caps], [false, 0.3, false]);
    writeFileSync(join(d, 'look.json'), JSON.stringify({ from: 'reference', captions: {}, cut: {}, transitions: [] })); LK.seal(d); assert.strictEqual(LK.open(d).look.words.headFront, false, 'a look copied from a reel does not take the switch back');
    // only thin calls in the three big files: the rule itself is in the module
    for (const [f, most] of [['overlay.html', 9], ['reel.cjs', 3], ['studio/quick-render.mjs', 3]]) { const lines = readFileSync(join(KIT, f), 'utf8').split('\n').filter(l => /HeadFront\.|head-front\.cjs|\bHF\./.test(l) && !/^\s*\/\//.test(l)); assert.ok(lines.length >= 1 && lines.length <= most, `${f}: ${lines.length} lines call the module`); }
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  let pil = true; try { execFileSync(PY, ['-c', 'from PIL import Image']); } catch { pil = false; console.log('skipped: no Pillow to read the frames'); }
  const ink = (png, box) => +execFileSync(PY, ['-c', 'import sys,json\nfrom PIL import Image\nb=json.loads(sys.argv[2])\na=Image.open(sys.argv[1]).convert("RGBA").crop(b).getchannel("A")\nprint(sum(a.histogram()[129:]))', png, JSON.stringify(box.map(Math.round))]).toString();
  const draw = (flips, more = {}, zone = ZONE) => { const d = join(work, 'd' + Math.random().toString(36).slice(2)), words = f => f.text.split(/[ |]/).map((x, i) => [+(f.start + i * 0.15).toFixed(2), +(f.start + 0.13 + i * 0.15).toFixed(2), x]); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, safeFrame: SA.frame(), exportFrame: X.frameOf('reels'), faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => zone) }, ...more, flips: flips.map(f => ({ phrase: true, snap: false, mode: 7, build: 'word', words: words(f), ...f })) }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', '1.6'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0', FRAMECHECK: '1' } });
    const j = f => JSON.parse(readFileSync(join(d, f), 'utf8')), e = j('layout.json').elements[0], b = [e.final.x0, e.final.y0, e.final.x1, e.final.y1];
    return { e, b, flags: j('textflags.json').flags.map(f => [f.check, f.what]), front: ink(join(d, 'stills-front', 't1.60.png'), b), under: ink(join(d, 'stills-titles', 't1.60.png'), b) }; };
  const R = SA.rect(), safe = b => b[0] >= R.x0 - 1 && b[2] <= R.x1 + 1 && b[1] >= R.y0 - 1 && b[3] <= R.y1 + 1, H = HF.head(ZONE), onHead = b => b[0] < H.x1 && b[2] > H.x0 && b[1] < H.y1 && b[3] > H.y0;
  const BRUSH = { start: 0.2, end: 2.8, text: 'Back here', stack: 'italic-over', place: 'above', y: 640 };
  if (chrome && pil) await t('on the frames: BACK HERE on the cap is drawn under the person, all of it, with nothing to flag and nothing moved off', () => {
    const a = draw([BRUSH]); assert.ok(a.e.head && a.e.head.share > 0.02 && a.e.head.share <= HF.MOST && !a.e.head.why, JSON.stringify(a.e)); assert.ok(onHead(a.b) && safe(a.b), 'it stays on the cap, in the safe area: ' + a.b);
    assert.ok(a.under > 20000 && a.front === 0, `every letter is on the layer under the person: ${a.under} there, ${a.front} in front`); assert.deepStrictEqual(a.flags, []);
    // the same title clear of the head is in front, as it always was
    const up = draw([{ ...BRUSH, y: undefined }]); assert.ok(!up.e.head && !onHead(up.b) && up.front > 20000 && up.under === 0, JSON.stringify([up.e.head, up.b, up.front, up.under]));
  });
  if (chrome && pil) await t('legibility first: a short word and a stack the head would hide too much of move off the head, inside the safe area; a locked one goes behind and is named', () => {
    const job = draw([{ start: 0.2, end: 2.8, text: 'build our|job', key: 'job', place: 'above', y: 700, wordEdit: true }]); assert.match(job.e.action, /head/); assert.ok(!job.e.head && !onHead(job.b) && safe(job.b) && job.front > 5000 && job.under === 0, JSON.stringify([job.e, job.front, job.under])); assert.deepStrictEqual(job.flags, []);
    const stack = draw([{ start: 0.2, end: 2.8, text: 'newsletter|never|missed a send', key: 'newsletter', lines: 'stack', wordEdit: true, build: 'line', place: 'above', size: 230 }]); assert.match(stack.e.action, /head/); assert.ok(!stack.e.head && !onHead(stack.b) && safe(stack.b), JSON.stringify(stack.e)); assert.deepStrictEqual(stack.flags, []);
    // locked low, across the eyes: the face stays clear by its own rule (a third behind the cap alone reads, FINDINGS item 2)
    const lock = draw([{ ...BRUSH, y: undefined, lock: { at: [0.62, 0.45], width: 0.5 } }]); assert.ok(lock.e.action === 'locked' && lock.e.head && lock.e.head.why && lock.under > 5000 && lock.front === 0, JSON.stringify([lock.e, lock.front, lock.under]));
    assert.ok(lock.flags.length >= 1 && lock.flags.every(f => f[0] === 'head' && /behind the head|behind the face from the eyes down|the head hides \d+ percent of the title/.test(f[1])), JSON.stringify(lock.flags));
  });
  if (chrome && pil) await t('on the frames: Loop 4d, WAVELINK with MINI under it on the cap moves off the head, and nothing is left to flag', () => {
    const a = draw([{ start: 0.2, end: 2.8, text: 'with only a|Wavelink|Mini', key: 'Wavelink', place: 'above', y: 522, wordEdit: true }], {}, [430, 695, 747, 1022, 638]);
    assert.match(a.e.action, /head/, JSON.stringify(a.e)); assert.ok(!a.flags.some(f => f[0] === 'head'), JSON.stringify(a.flags)); assert.ok(safe(a.b), 'inside the safe area: ' + a.b);
  });
  if (chrome && pil) await t('never on B-roll, never where nobody can be cut out, and the look can switch it off: the title is drawn in front, and nothing is flagged', () => {
    for (const [why, more] of [['B-roll covers the person', { cover: [[0, 4]] }], ['no cut-out of the person', { personMask: false }], ['headFront: false', { headFront: false }]]) { const a = draw([BRUSH], more); assert.ok(!a.e.head && a.front > 20000 && a.under === 0, `${why}: ${JSON.stringify([a.e.head, a.front, a.under])}`); assert.deepStrictEqual(a.flags, [], why); }
  });
  if (chrome && pil) await t('a close-up: a title that reaches onto the hair goes behind the head, and it is not made smaller or hidden for that', () => {
    // the kit's sample presenter: eyebrows at 585, the crown at 449, and the app's top bar ends at 250
    const P = [222.3, 584.9, 827.6, 1255.1, 448.8], a = draw([{ start: 0.2, end: 2.8, text: 'They write our|content', key: 'content', wordEdit: true, place: 'above' }], {}, P);
    assert.ok(a.e.head && !a.e.head.why && a.e.head.share <= HF.MOST && a.under > 5000 && a.front === 0 && safe(a.b) && !/hide|head/.test(a.e.action) && !(a.e.move && a.e.move.s < 1), JSON.stringify([a.e, a.front, a.under])); assert.deepStrictEqual(a.flags, []);
    // a stack that the head would hide half of has no room over this head: it goes under the chin, small, where before it was hidden for as long as it touched the face
    const st = draw([{ start: 0.2, end: 2.8, text: 'newsletter|never|missed', key: 'newsletter', lines: 'stack', wordEdit: true, build: 'line', place: 'above' }], {}, P); assert.match(st.e.action, /head/); assert.ok(!st.e.head && safe(st.b) && st.b[1] > 1255 && !st.e.hide.length && st.front > 3000, JSON.stringify(st.e)); assert.deepStrictEqual(st.flags, []);
  });

  const FF = spawnSync('ffmpeg', ['-version']).status === 0, JOB = `headfront-test-${process.pid}`, jd = join(ROOT, 'jobs', JOB);
  await t('a split screen in the quick preview: with the light cut-out the head stands over the page on the top half, as in the render', async () => {
    if (!FF || !PL.ready()) { console.log('skipped: this needs ffmpeg and the effects set up (npm run effects:setup)'); return 'skip'; }
    const QR = await import('../kit/studio/quick-render.mjs'), b = join(jd, 'build'), ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]); mkdirSync(b, { recursive: true });
    try {
      // the kit's sample presenter as a take of three seconds, and a plain magenta page for the top half
      ff('-loop', '1', '-framerate', '24', '-t', '3', '-i', join(ROOT, 'showcase', 'source', 'presenter.jpg'), '-f', 'lavfi', '-i', 'sine=f=300:d=3', '-shortest', '-vf', 'scale=540:960', '-pix_fmt', 'yuv420p', join(b, 'take.mp4')); ff('-f', 'lavfi', '-i', 'color=c=0xff00ff:s=1080x960', '-frames:v', '1', join(b, 'page.png'));
      writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 3 }], tail: 0, grade: false, vignette: false, glitch: false, punch: false, hits: [], inserts: [{ file: 'page.png', at: 0.6, dur: 1.8, in: 0, place: 'top', image: true, fit: 'cover' }] })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
      const said = [], P = QR.stage(b, x => said.push(x)); if (said.some(x => /light cutout did not run/.test(x))) { console.log('skipped: the person could not be cut out here: ' + said.join(' | ')); return 'skip'; }
      // the frame in the middle of the split: over the seam the top half is the page, but for the head of the person, which stands on it
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1.5', '-i', P.picture, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }), [W, Ht] = QR.SIZE, seam = SPL.layout({ place: 'top' }, { crown: 400, cx: 540 }).seam / 2;
      const page = (x, y) => { const i = (y * W + x) * 3; return raw[i] > 200 && raw[i + 1] < 90 && raw[i + 2] > 200; }; let head = 0, top = 0;
      for (let y = Math.round(seam - 60); y < seam - 6; y++) for (let x = 0; x < W; x++) if (!page(x, y)) head++; for (let y = 20; y < 120; y++) for (let x = 0; x < W; x++) if (!page(x, y)) top++;
      assert.strictEqual(raw.length, W * Ht * 3); assert.ok(top < 400, `the top of the frame is the page: ${top} other points`); assert.ok(head > 1500, `over the seam the head is in front of the page: ${head} points of it (none with the head cut off)`);
    } finally { rmSync(jd, { recursive: true, force: true }); }
  });
  console.log(`\nhead in front: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
