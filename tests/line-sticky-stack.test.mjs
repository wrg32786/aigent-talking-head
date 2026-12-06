// Sticky words stacked (brief26 A3; kit/line-graphics sticky-stack.cjs, fired by kit/script-sense on a list of short beats): one beat a line, each on its word's
// onset, then all of it held together before it leaves, off the face and inside the safe area, the hero word as script sense picked it.
// Run: node tests/line-sticky-stack.test.mjs   (part of npm run check; the frames need Chrome and the kit's Python, and say so without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'sticky-'));
process.env.STUDIO_DIR = join(work, 'studio');
const LG = require('../kit/line-graphics/index.cjs'), WE = require('../kit/word-edits.cjs'), SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const LINES = ['Why do you still look the same after a year in the gym?', "Here's the fix.", 'Squat, push, pull, and rest.', 'Track every set.', 'Comment PLAN for mine.'];
// the words on the reel's clock (kit/spoken.cjs, on the onsets of kit/word-onset), each line in its own three seconds
const WORDS = LINES.flatMap((l, k) => l.split(' ').map((w, i) => ({ start: +(k * 3 + 0.2 + i * 0.4).toFixed(3), end: +(k * 3 + 0.2 + i * 0.4 + 0.33).toFixed(3), word: w })));
const ZONE = [493.5, 766.2, 878.4, 1157.2, 692.1];

try {
  let fire, flip;
  await t('the plan: a run of short beats gets the sticky stack, one line a beat, with why', () => {
    const P = BP.suggest({ ...C.defaultState(), job: 'sticky-test' }, LINES.map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.6, said }))).beats;
    fire = P[2].fires.find(f => f.id === 'titleBuild:built-list'); assert.ok(fire, JSON.stringify(P[2].fires));
    assert.deepStrictEqual([fire.say, fire.fields.text, P[2].sense.class], ['Squat push pull and rest', 'Squat|push|pull|and rest', 'list']); assert.match(fire.why, /each item joining under the last on its spoken word/);
    assert.deepStrictEqual(['Flour, water, salt, and time.', 'Who you are, who it\'s for, and what great looks like.', 'I like cats.'].map(x => (LG.stickyOf(x) || {}).text || null), ['Flour|water|salt|and time', null, null], 'only short beats');
  });
  await t('each beat comes up on its own word\'s onset, and all of it stays up together at least 0.4 s after the last', () => {
    const caps = { flips: [] }; WE.applyCaptions(caps, BP.editsOf({ beats: [{ n: 3, said: LINES[2], fires: [fire] }] }), WORDS); flip = caps.flips.find(f => f.mode === 7);
    const said = WORDS.filter(w => w.start >= 6 && w.start < 9);
    assert.deepStrictEqual([flip.build, flip.text, flip.lines], ['built-list', 'Squat|push|pull|and rest', 'stack']);
    flip.words.forEach((w, k) => assert.ok(Math.abs(w[0] - said[k].start) <= 0.05, `${w[2]} at ${w[0]}, said at ${said[k].start}`));
    assert.ok(flip.end - said.at(-1).start >= 0.4, `held ${(flip.end - said.at(-1).start).toFixed(2)} s after the last beat`); assert.strictEqual(flip.key, 'Squat', 'the hero of the list leads');
  });
  let chrome = true; try { findChrome(); } catch { chrome = false; } const py = spawnSync(PY, ['-c', 'import PIL, numpy'], { stdio: 'ignore' }).status === 0;
  if (!chrome || !py) console.log('skipped the frames: no Chrome or no Python with Pillow and numpy');
  else await t('on drawn frames the stack grows beat by beat, stays whole while it is held, and keeps off the face inside the safe area', () => {
    const d = join(work, 'b'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', titleEntrance: 'none', titleFlicker: false, safeFrame: SA.frame(), exportFrame: X.frameOf('reels'), faceTrack: { fps: 8, zones: Array.from({ length: 120 }, () => ZONE) }, flips: [flip] }) + ';\n');
    const w = flip.words.map(x => x[0]), T = [w[1] - 0.1, w[2] + 0.15, w[4] + 0.3, flip.end - 0.15].map(x => +x.toFixed(2));
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '12', T.join(',')], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0' } });
    const ink = T.map(x => +execFileSync(PY, ['-c', 'import sys, numpy as np\nfrom PIL import Image\na=np.array(Image.open(sys.argv[1]).convert("RGBA"))\nprint(int((a[...,3]>200).sum()))', join(d, 'stills', `t${x.toFixed(2)}.png`)]).toString());
    assert.ok(ink[0] < ink[1] && ink[1] < ink[2], `it grows: ${ink}`); assert.ok(Math.abs(ink[3] - ink[2]) <= ink[2] * 0.05, `held whole: ${ink}`);
    const L = JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')), e = (L.elements || []).find(x => x.kind === 'title'), b = e.final || e.box, R = SA.rect();
    assert.ok(b.y1 <= ZONE[1] || b.y0 >= ZONE[3] || b.x1 <= ZONE[0] || b.x0 >= ZONE[2], `off the face: ${JSON.stringify(b)}`); assert.ok(b.x0 >= R.x0 - 1 && b.x1 <= R.x1 + 1 && b.y0 >= R.y0 - 1, `inside the safe area: ${JSON.stringify([b, R])}`);
  });
  console.log(`\nsticky words stacked: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
