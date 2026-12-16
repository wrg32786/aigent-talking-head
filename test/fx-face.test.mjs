// Words are placed, and checked, for the head the viewer sees: an effect that pushes in brings the head up into a title that was clear of it before
// (kit/fx-mask.cjs face). On an ad draft "won't" was mostly hidden during a push, and nothing said so.
// The whole effects pass: test/fx-whole.test.mjs. Run: node --test test/fx-face.test.mjs   (the page needs Chrome)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from '../kit/chrome.mjs';

const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const FM = require('../kit/fx-mask.cjs'), HF = require('../kit/head-front.cjs'), SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs');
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

test('a person model that is missing or stops does not stop the render: the word is still drawn, with the cut-out there is', t => {
  const d = mkdtempSync(join(tmpdir(), 'fx-face-')); t.after(() => rmSync(d, { recursive: true, force: true })); writeFileSync(join(d, 'layout.json'), JSON.stringify({ elements: [{ kind: 'title', start: 1, end: 2, head: 0.4 }] }));
  const said = [], was = console.warn; console.warn = x => said.push(x); t.after(() => { console.warn = was; });
  const follow = edit => FM.follow({ build: d, edit, moves: join(d, 'fx', 'moves.json'), before: 'base.mp4', after: 'fx.mp4', python: join(d, 'no-python') });
  assert.deepEqual(JSON.parse(follow({}).env.FX_MASKS), { titles: 'ovlt/%04d.png', mask: null }, 'no cut-out at all: the layer with the word is still laid on');
  const own = follow({ titles: 'ovlt/%04d.png', mask: 'mask.mkv' }); assert.deepEqual(own, { env: {}, moved: 0, off: [] }, 'the edit keeps its own cut-out');
  assert.equal(said.length, 2); assert.match(said[0], /^WARNING: the person cut-out could not be made .* 0\.9 to 2\.1 s$/);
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
