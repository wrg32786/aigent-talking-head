// A typed chat line (brief26 A1; kit/line-graphics typed-line.cjs and typed-chat.cjs, kit/scenes.cjs typed-chat, the planner through kit/script-sense): when a
// line says what someone types, a chat box types those words as they are said, the last letter on the last word's start, the send button pressed, then it goes.
// Run: node tests/line-typed-chat.test.mjs   (part of npm run check; the frames need Chrome and the kit's Python, and say so without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'typed-chat-'));
process.env.STUDIO_DIR = join(work, 'studio');
const TC = require('../kit/line-graphics/typed-chat.cjs'), LG = require('../kit/line-graphics/index.cjs'), WE = require('../kit/word-edits.cjs'), SCN = require('../kit/scenes.cjs'), SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const LINES = ['Stop guessing what to post.', 'You just type one line.', 'It plans the whole week for you.', 'Comment WEEK and I send it.'], beats = LINES.map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said }));
// the words of the second line on the reel's clock, as kit/spoken.cjs gives them (the onsets of kit/word-onset)
const WORDS = LINES.flatMap((l, k) => l.split(' ').map((w, i) => ({ start: +(k * 3 + 0.2 + i * 0.32).toFixed(3), end: +(k * 3 + 0.2 + i * 0.32 + 0.28).toFixed(3), word: w })));

try {
  await t('the plan: "you just type one line" gets the typed chat line on "one line", with why', () => {
    const P = BP.suggest({ ...C.defaultState(), job: 'typed-chat-test' }, beats).beats, f = P[1].fires.find(x => x.id === 'graphic:typed-chat');
    assert.ok(f, JSON.stringify(P[1].fires)); assert.strictEqual(f.say, 'one line'); assert.match(f.why, /a small mock of that screen doing the thing: the line types in as it is said/);
    assert.strictEqual(P[1].sense.class, 'screen-action'); assert.deepStrictEqual(['Most people type one line and hope,', 'just ask it to plan your week', 'I write every day'].map(LG.typedOf), ['one line', 'plan your week', 'every day']);
    assert.ok(!P.some((b, i) => i !== 1 && b.fires.some(x => x.id === 'graphic:typed-chat')), 'only on the line that types');
  });
  let flip;
  await t('the typing follows the voice: it starts on the first word of the phrase and its last letter lands on the last word\'s start', () => {
    const caps = { flips: [] }; WE.applyCaptions(caps, { ...WE.EMPTY(), graphics: [{ say: 'one line', graphic: 'typed-chat' }] }, WORDS); flip = caps.flips.find(f => f.mode === 39);
    const one = WORDS.find(w => w.word === 'one' && w.start > 3), line = WORDS.find(w => /^line/.test(w.word) && w.start > 3);
    assert.deepStrictEqual([flip.draw, flip.text, flip.typed], ['typed-chat', 'one line', [one.start, line.start]]); assert.ok(flip.start < one.start && flip.end > line.start + 0.5, 'the box is up before and after');
    const o = { ...flip, start: flip.start }, at = x => TC.shown(o, x), done = [...Array(200)].map((_, k) => flip.start + k * 0.01).find(x => at(x) === 'one line'.length);
    assert.strictEqual(at(one.start - 0.01), 0, 'nothing typed before the first word'); assert.ok(Math.abs(done - line.start) <= 0.1, `typed out at ${done}, the last word starts at ${line.start}`);
    for (let x = flip.start, last = 0; x < flip.end; x += 1 / 24) { const k = at(x); assert.ok(k >= last); last = k; }
  });
  await t('where: inside the safe area, left of the app\'s buttons, never on the face, under it or above it as the face moves', () => {
    const R = SA.rect(), b = SCN.BUILT['typed-chat'].box, x0 = b.x * 1080, x1 = (b.x + b.w) * 1080, h = b.h * 1920;
    for (const z of [{ x0: 493, y0: 766, x1: 878, y1: 1157 }, { x0: 380, y0: 520, x1: 700, y1: 880 }, { x0: 300, y0: 900, x1: 760, y1: 1250 }, null]) {
      const y = TC.placeY(b.y * 1920, h, z), box = { x0, y0: y, x1, y1: y + h };
      assert.ok(box.x0 >= R.x0 && box.x1 <= R.x1 && box.y0 >= R.y0 && box.y1 <= R.y1, `inside the safe area: ${JSON.stringify([box, R])}`); assert.ok(box.x1 <= 1080 - 200, 'left of the button column');
      if (z) assert.ok(box.y1 <= z.y0 || box.y0 >= z.y1, `off the face: ${JSON.stringify([box, z])}`); assert.ok(box.y1 <= 1290, 'over the captions');
    }
  });
  let chrome = true; try { findChrome(); } catch { chrome = false; } const py = spawnSync(PY, ['-c', 'import PIL'], { stdio: 'ignore' }).status === 0;
  if (!chrome || !py) console.log('skipped the frames: no Chrome or no Python with Pillow');
  else await t('on drawn frames the typed words grow, letter after letter, and the box goes after the send', () => {
    const d = join(work, 'b'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', titleEntrance: 'none', safeFrame: SA.frame(), exportFrame: X.frameOf('reels'), faceTrack: { fps: 8, zones: Array.from({ length: 80 }, () => [493, 766, 878, 1157, 692]) }, flips: [flip] }) + ';\n');
    const T = [flip.typed[0] - 0.05, (flip.typed[0] + flip.typed[1]) / 2, flip.typed[1] + 0.05, flip.end + 0.2].map(x => +x.toFixed(2));
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '9', T.join(',')], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0' } });
    const ink = T.map(x => +execFileSync(PY, ['-c', 'import sys, numpy as np\nfrom PIL import Image\na=np.array(Image.open(sys.argv[1]).convert("RGBA")).astype(int)\nprint(int(((a[...,3]>200)&(a[...,:3].max(-1)<90)).sum()))', join(d, 'stills', `t${x.toFixed(2)}.png`)]).toString());
    assert.ok(ink[0] < ink[1] && ink[1] < ink[2], `the typed words grow: ${ink}`); assert.strictEqual(ink[3], 0, 'after the send the box is gone');
  });
  await t('a line that types fifteen words gets no box, and the plan says why in plain words', () => {
    const long = ['Stop guessing what to post.', 'You type the name the price the deadline the audience the tone the offer and the hook.', 'Comment WEEK and I send it.'];
    const P = BP.suggest({ ...C.defaultState(), job: 'typed-chat-test' }, long.map((said, i) => ({ n: i + 1, start: i * 4, end: i * 4 + 3.8, said }))).beats;
    assert.ok(!P[1].fires.some(x => x.id === 'graphic:typed-chat')); assert.deepStrictEqual(P[1].notes, ['It types 15 words, more than a chat box shows, so this line has none.']);
  });
  console.log(`\nthe typed chat line: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
