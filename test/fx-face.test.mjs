// Words are placed, and checked, for the head the viewer sees: an effect that pushes in brings the head up into a title that was clear of it before
// (kit/fx-mask.cjs face). On an ad draft "won't" was mostly hidden during a push, and nothing said so.
// Run: node --test test/fx-face.test.mjs   (the page needs Chrome; the whole effects pass needs npm run effects:setup)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from '../kit/chrome.mjs';

const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const FM = require('../kit/fx-mask.cjs'), HF = require('../kit/head-front.cjs'), PL = require('../kit/placing.cjs'), SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs');
const chrome = (() => { try { return existsSync(findChrome()); } catch { return false; } })(), Z = [430, 760, 720, 1050, 690], still = n => Array(n).fill(Z);
// a push of k times onto the face, as effects/fx_runner.py writes it: from frame a to b
const push = (k, a, b, from = f => f) => ({ w: 1080, h: 1920, frames: Object.fromEntries(Array.from({ length: b - a }, (_, i) => [a + i, [from(a + i), k, 0, -575 * (k - 1), 0, k, -900 * (k - 1)]])) });

test('the face goes where the effect takes it: zoomed, frozen, or left alone', () => {
  const t = FM.face({ fps: 8, size: [1080, 1920], zones: still(17) }, push(1.5, 12, 36));
  assert.deepEqual(t.zones[0], Z); assert.deepEqual(t.zones[8], [358, 690, 793, 1125, 585]); assert.deepEqual(t.zones[12], Z, 'frame 36 is after the push'); assert.equal(t.size[0], 1080);
  // another size of picture, the same head
  const half = push(1.5, 12, 36); half.w = 540; half.h = 960; for (const r of Object.values(half.frames)) { r[3] /= 2; r[6] /= 2; } assert.deepEqual(FM.face({ fps: 8, zones: still(17) }, half).zones[8], t.zones[8]);
  // a frozen frame has the face of the frame it froze, also where the face was lost later
  const gone = [...still(5), ...Array(12).fill(null)], f = FM.face({ fps: 8, zones: gone }, push(1.1, 12, 36, () => 12)); assert.ok(f === null || f.zones[8]);
  assert.equal(FM.face({ fps: 8, zones: still(17) }, push(1.01, 12, 36)), null, 'a head that hardly moves needs no other place for its words'); assert.equal(FM.face(null, push(2, 0, 9)), null); assert.equal(FM.face({ fps: 8, zones: still(3) }, 'no such file'), null);
});

test('fxzones.js: the caption zones stay on the first line for who reads them there, and a new cut forgets the face', t => {
  const d = mkdtempSync(join(tmpdir(), 'fx-face-')); t.after(() => rmSync(d, { recursive: true, force: true })); const list = [{ start: 1, end: 2, fx: 'x', act: 'hide' }], f = join(d, 'fxzones.js');
  writeFileSync(f, FM.zones(list, { fps: 8, zones: [Z, null] })); const w = {}; new Function('window', readFileSync(f, 'utf8'))(w); assert.deepEqual([w.FXZONES, w.FXFACE.zones], [list, [Z, null]]);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8').split('\n')[0].replace(/^[^[]*|;\s*$/g, '')), list); assert.match(readFileSync(join(KIT, 'studio', 'judge.mjs'), 'utf8'), /'fxzones\.js'\), 'utf8'\)\.split\('\\n'\)\[0\]/);
  FM.clear(d); assert.equal(readFileSync(f, 'utf8'), FM.zones(list, null)); assert.equal(FM.zones(list, null), 'window.FXZONES=' + JSON.stringify(list) + ';\n', 'without a move the file is what it always was'); FM.clear(join(d, 'none'));
});

const captions = flips => 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', titleEntrance: 'none', titleFlicker: false, safeFrame: SA.frame(), exportFrame: X.frameOf('reels'), faceTrack: { fps: 8, size: [1080, 1920], zones: still(33) }, flips }) + ';\n';
const TITLE = { start: 0.2, end: 2.8, mode: 7, text: 'you|won\'t be', key: 'won\'t be', place: 'above', wordEdit: true, words: [[0.2, 0.4, 'you'], [0.4, 0.7, 'won\'t'], [0.7, 0.9, 'be']] };
test('on the page: a title clear of the head before the push stands clear of it, or behind it and readable, after the push', { skip: chrome ? false : 'no Chrome on this machine' }, t => {
  const draw = face => { const d = mkdtempSync(join(tmpdir(), 'fx-face-')); t.after(() => rmSync(d, { recursive: true, force: true })); writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), captions([TITLE])); writeFileSync(join(d, 'fxzones.js'), FM.zones([], face));
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', '1.6'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0', FRAMECHECK: '1' } });
    const j = f => JSON.parse(readFileSync(join(d, f), 'utf8')), e = j('layout.json').elements[0]; return { e, b: e.final, flags: j('textflags.json').flags.filter(f => f.check === 'head') }; };
  const after = FM.face({ fps: 8, zones: still(33) }, push(1.9, 5, 68)), H = HF.head(after.zones[12]), lost = b => { const x = Math.min(b.x1, H.x1) - Math.max(b.x0, H.x0), y = Math.min(b.y1, H.y1) - Math.max(b.y0, H.y0); return x > 0 && y > 0 ? x * y / ((b.x1 - b.x0) * (b.y1 - b.y0)) : 0; };
  const was = draw(null), now = draw(after); t.diagnostic(`the head hides ${(lost(was.b) * 100).toFixed(0)}% of the title placed for the old head, ${(lost(now.b) * 100).toFixed(0)}% now`);
  assert.ok(lost(was.b) > 0.08, 'placed for the head before the push, the push reaches it: ' + JSON.stringify(was.b)); assert.ok(lost(now.b) < lost(was.b) && (lost(now.b) < 0.02 || now.e.head), JSON.stringify(now.e)); assert.deepEqual(now.flags, []);
});

test('the whole effects pass: the words are drawn again for the final picture, and the person is cut out wherever they now meet', { skip: chrome && PL.ready() ? false : 'this needs Chrome and the effects (npm run effects:setup)' }, t => {
  const jobs = mkdtempSync(join(tmpdir(), 'fx-face-')), b = join(jobs, 'j', 'build'), ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: b }); t.after(() => rmSync(jobs, { recursive: true, force: true })); mkdirSync(b, { recursive: true });
  // the kit's sample presenter, a little smaller in the frame, so a title fits over the head
  ff('-loop', '1', '-framerate', '24', '-t', '3', '-i', join(ROOT, 'showcase', 'source', 'presenter.jpg'), '-f', 'lavfi', '-i', 'sine=f=300:d=3', '-shortest', '-vf', 'scale=700:1244,pad=1080:1920:190:676:gray', '-pix_fmt', 'yuv420p', 'take.mp4');
  const face = [334, 1055, 726, 1489, 967];
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 3 }], tail: 0, grade: false, vignette: false, glitch: false, punch: false, hits: [], overlay: 'ovl/%04d.png', maskModel: 'mediapipe' }));
  writeFileSync(join(b, 'captions.js'), captions([TITLE]).replace(JSON.stringify(still(33)), JSON.stringify(Array(25).fill(face)))); writeFileSync(join(jobs, 'fx.json'), JSON.stringify({ effects: [{ fx: 'slow-push', start: 0.2, end: 2.8, zoom: 1.6, captions: 'on' }] }));
  const env = { ...process.env, STUDIO_CLOUD: 'off', NOSFX: '1', FX_MATTE: '', MASK_MODEL: '' }; execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: b, stdio: 'pipe', env }); const first = JSON.parse(readFileSync(join(b, 'layout.json'), 'utf8')).elements[0].final;
  const said = execFileSync(process.execPath, [join(KIT, 'fx.cjs'), '--name', 'j', '--jobs', jobs, '--plan', join(jobs, 'fx.json')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env, maxBuffer: 64 << 20 });
  assert.match(said, /the words are placed for the final picture/); const e = JSON.parse(readFileSync(join(b, 'layout.json'), 'utf8')).elements[0]; assert.notDeepEqual(e.final, first, 'the title has another place');
  t.diagnostic(`title ${JSON.stringify(first)} -> ${JSON.stringify(e.final)}${e.head ? ', behind the head' : ''}`); if (e.head) { assert.match(said, /cut-out is made for those moments too/); assert.match(said, /follows the effects on \d+ frames/); assert.ok(existsSync(join(b, 'fx', 'cut-mask.mkv'))); }
  // this head fills the frame in the end, so the short last line finds no free spot: the check of every frame says so, on the head the viewer sees
  assert.equal(JSON.parse(readFileSync(join(b, 'textflags.json'), 'utf8')).flags.some(f => f.check === 'head'), !!(e.head && e.head.why), JSON.stringify(e.head)); assert.ok(existsSync(join(jobs, 'j', 'reel-fx-v1.mp4')), said.slice(-400));
  assert.equal('mask' in JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')), false, 'the edit of the reel is not changed');
});
