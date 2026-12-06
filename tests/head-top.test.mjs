// The real top of the head, hair or a tall hat (kit/head_top.py, called by kit/placing.cjs face). Loop 4e: at camp the red brush word MISSED, under the gold
// NEVER, sat on a tall hat: the face track put the crown where a bare head ends, so nothing knew the word was on the hat and it stayed in front of it.
// - the measure: on a mask, the top of the person over the middle of the face; a crown only goes up, and never past 1.6 face heights
// - a take where the hat is tall: the sample presenter with a tall hat drawn on, through the face pass and this one: the crown is at the hat's top; bare, it
//   moves no more than the hair
// - the page: NEVER with MISSED under it, placed over the measured crown, is above the hat or behind the person, never in front on the hat
// Run: node tests/head-top.test.mjs   (part of npm run check; needs the effects set up, ffmpeg and Chrome, and says what it skipped)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'head-top-'));
const SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs'), { findChrome } = await import('../kit/chrome.mjs');
const FX = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const mp = existsSync(FX) && spawnSync(FX, ['-c', 'import mediapipe, cv2'], { stdio: 'ignore' }).status === 0, ff = spawnSync('ffmpeg', ['-version']).status === 0;
const py = (code, ...args) => JSON.parse(execFileSync(FX, ['-c', `import sys, json\nsys.path.insert(0, ${JSON.stringify(KIT)})\n${code}`, ...args], { env: { ...process.env, PYTHONUTF8: '1' } }).toString().trim().split('\n').pop());

try {
  if (!mp) console.log('skipped the measure: the effects are not set up (npm run effects:setup)');
  if (mp) await t('the measure: the top of the person over the middle of the face, a gap ends it, a crown only goes up and never past 1.6 face heights', () => {
    const r = py(`import numpy as np, head_top as H
z = [300, 800, 700, 1200, 700]
m = np.zeros((1920, 1080), bool); m[600:1920, 330:750] = True       # a bare head from 600
hat = m.copy(); hat[380:600, 400:680] = True                          # a tall hat from 380
lamp = m.copy(); lamp[200:300, 450:600] = True                        # a lamp over the head, apart from it
fz = {'fps': 8, 'zones': [list(z), list(z), None, list(z)]}
raised = H.raise_crowns(fz, {0: 380.0, 3: 100.0})
low = {'fps': 8, 'zones': [list(z)]}; H.raise_crowns(low, {0: 750.0})
print(json.dumps([H.top_of(m, z), H.top_of(hat, z), H.top_of(lamp, z), H.top_of(np.zeros((640, 360), bool), z), [q and q[4] for q in fz['zones']], raised, low['zones'][0][4]]))`);
    assert.deepStrictEqual(r.slice(0, 4), [600, 380, 600, null], 'bare, hat, a lamp apart from the head, nobody');
    assert.deepStrictEqual(r[4], [380, 380, null, 160], 'held a second, and never past 1.6 face heights over the face'); assert.deepStrictEqual(r[5], [3, 540]); assert.strictEqual(r[6], 700, 'never lowered');
  });
  let hatTop = null, zone = null;
  if (mp && ff) await t('a take where the hat is tall: the crown is at the top of the hat; bare, it moves no more than the hair', () => {
    const out = py(`import cv2, numpy as np, facezone as FZ
im = cv2.imread(${JSON.stringify(join(ROOT, 'showcase', 'source', 'presenter.jpg'))})
det = cv2.FaceDetectorYN.create(FZ.YUNET, '', (FZ.AW, FZ.AH), 0.6); _, f = det.detect(cv2.resize(im, (FZ.AW, FZ.AH))); x0, y0, x1, y1, crown = FZ.zone_of(f[0])
cx, fw, fh = (x0 + x1) / 2, x1 - x0, y1 - y0; brim = int(crown + 0.1 * fh); top = int(brim - 0.5 * fh)
hat = im.copy(); cv2.fillPoly(hat, [np.array([[cx - 0.55 * fw, brim], [cx + 0.55 * fw, brim], [cx + 0.32 * fw, top], [cx - 0.32 * fw, top]], np.int32)], (52, 74, 60))
cv2.rectangle(hat, (int(cx - 0.75 * fw), brim - 14), (int(cx + 0.75 * fw), brim + 10), (40, 58, 48), -1)
cv2.imwrite(sys.argv[1], im); cv2.imwrite(sys.argv[2], hat)
print(json.dumps({'crown': crown, 'top': top, 'zone': [x0, y0, x1, y1, crown]}))`, join(work, 'bare.png'), join(work, 'hat.png'));
    const measured = name => { const d = join(work, name); mkdirSync(d); execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', '8', '-t', '2', '-i', join(work, `${name}.png`), '-pix_fmt', 'yuv420p', join(d, 'base.mp4')]);
      execFileSync(FX, [join(KIT, 'facezone.py'), 'base.mp4', 'facezone.json'], { cwd: d, stdio: 'pipe' }); const before = JSON.parse(readFileSync(join(d, 'facezone.json'), 'utf8')).zones.find(Boolean);
      execFileSync(FX, [join(KIT, 'head_top.py'), 'base.mp4', 'facezone.json'], { cwd: d, stdio: 'pipe' }); const fz = JSON.parse(readFileSync(join(d, 'facezone.json'), 'utf8')); return { before, after: fz.zones.find(Boolean), heads: fz.heads }; };
    const hat = measured('hat'), bare = measured('bare');
    assert.ok(hat.heads.raised > 0 && Math.abs(hat.after[4] - out.top) < 40, `the hat's top is at ${out.top}: the crown was ${Math.round(hat.before[4])}, now ${hat.after[4]}`);
    assert.ok(bare.before[4] - bare.after[4] < 80, `bare, the crown moved ${Math.round(bare.before[4] - bare.after[4])} px`);
    hatTop = out.top; zone = out.zone;
  });
  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped the page: no Chrome'); }
  if (chrome) await t('the page: NEVER with MISSED under it, over a tall hat, stands above the hat or goes behind the person, never in front on it', () => {
    // the face of the HEAD IN FRONT test, and a hat as tall as the one drawn above (0.6 of the face over the crown)
    const Z = [493.5, 766.2, 878.4, 1157.2, 692.1], top = Math.round(Z[4] - 0.6 * (Z[3] - Z[1])), hatBox = { x0: Z[0], x1: Z[2], y0: top, y1: Z[4] };
    const draw = crown => { const d = join(work, 'p' + crown); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
      const f = { start: 0.2, end: 2.8, text: 'Never|missed', stack: 'italic-over', place: 'above', phrase: true, snap: false, mode: 7, build: 'word', words: [[0.2, 0.33, 'Never'], [0.35, 0.48, 'missed']] };
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, safeFrame: SA.frame(), exportFrame: X.frameOf('reels'), faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => [...Z.slice(0, 4), crown]) }, flips: [f] }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', '1.6'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0', FRAMECHECK: '1' } });
      return JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')).elements[0]; };
    const on = (b, h) => b.x0 < h.x1 && b.x1 > h.x0 && b.y0 < h.y1 && b.y1 > h.y0;
    const was = draw(Z[4]), now = draw(top), fb = e => e.final || e.box;
    assert.ok(on(fb(was), hatBox) && !was.head, `before: the title stood in front on the hat (Loop 4e): ${JSON.stringify([fb(was), was.head])}`);
    assert.ok(!on(fb(now), hatBox) || !!now.head, `now: above the hat or behind the person: ${JSON.stringify([fb(now), now.head, hatBox])}`);
  });
  console.log(`\nthe top of the head: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
