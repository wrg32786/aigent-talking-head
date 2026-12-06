// Scenes (mode 39, kit/scenes.cjs) end on their frame when asked, keep their own frames when two start together, and start on the frame grid
// (fleet 49, 53): every scene faded out over its last 0.2 s, scenes were keyed by mode and start so two at one start shared frames (the
// two-doors behind scene started 0.5 ms early to stay apart), and a start a hair after the grid showed each frame one frame late.
// Run: node tests/scene-hold.test.mjs   (the drawn part needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const d = mkdtempSync(join(tmpdir(), 'scene-hold-')); process.env.SCENES_DIR = join(d, 'scenes');
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), SC = require('../kit/scenes.cjs'), WE = require('../kit/word-edits.cjs');
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const box = (color, x) => ({ name: `${color} box`, kind: 'graphic', seconds: 1, box: { x, y: 0.4, w: 0.3, h: 0.2 }, html: `<div style="position:absolute;inset:0;background:${color}"></div>` });
try {
  await t('a scene drawn as frames starts on the 24 fps grid, a drawn one where it was put; hold is kept with the scene and its flip', () => {
    assert.strictEqual(SC.onGrid(1.0001), 1); assert.strictEqual(SC.onGrid(2.03), 49 / 24);
    const { scene } = SC.save({ ...box('#ff0000', 0.1), hold: true }); assert.strictEqual(scene.hold, true);
    const f = SC.asFlip(scene, null, { start: 1.0001 }); assert.deepStrictEqual([f.start, f.hold], [1, true]);
    assert.strictEqual(SC.asFlip(SC.get('iris'), null, { start: 1.0001 }).start, 1.0001, 'an overlay the page draws itself has no frames to keep in step');
    assert.strictEqual(SC.key(3), '39#3');
  });
  await t('a scene pinned to a word with hold ends on its frame, and starts on the grid', () => {
    const { scene } = SC.save(box('#0000ff', 0.6)), said = [{ start: 0.5, end: 0.9, word: 'two' }, { start: 1.0001, end: 1.4, word: 'doors' }];
    const caps = { flips: [] }; WE.applyCaptions(caps, { titles: [], effects: [], cuts: [], shade: [], graphics: [{ say: 'doors', graphic: scene.id, hold: true }] }, said);
    const g = caps.flips.find(x => x.mode === 39); assert.ok(g, JSON.stringify(caps.flips)); assert.deepStrictEqual([g.start, g.hold], [1, true]);
  });
  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: two scenes that start together keep their own frames, and a held one is whole on its last frame', () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn scenes'); return 'skip'; }
    const red = SC.asFlip(SC.normal(box('#ff0000', 0.1)), null), blue = SC.asFlip(SC.normal({ ...box('#0000ff', 0.6), hold: true }), null);
    const b = join(d, 'build'); mkdirSync(b); writeFileSync(join(b, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ ...red, start: 1, end: 2 }, { ...blue, start: 1, end: 2 }] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3', '1.5,1.96'], { cwd: b, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0' } });
    const px = (f, x, y) => { const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(b, 'stills', f), '-vf', `crop=1:1:${x}:${y},format=rgba`, '-f', 'rawvideo', '-']); return [...raw]; };
    const [r1, b1] = [px('t1.50.png', 270, 960), px('t1.50.png', 810, 960)];
    assert.ok(r1[0] > 200 && r1[2] < 60 && b1[2] > 200 && b1[0] < 60, `each its own colour: ${r1} and ${b1}`);
    const [r2, b2] = [px('t1.96.png', 270, 960), px('t1.96.png', 810, 960)];
    assert.ok(b2[3] > 250, `the held one is whole on its last frame (alpha ${b2[3]})`); assert.ok(r2[3] < 200, `the other fades out as before (alpha ${r2[3]})`);
  });
  console.log(`\n${n} scene tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
