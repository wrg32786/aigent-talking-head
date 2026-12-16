// The whole effects pass on a picture of a person: the words are drawn again for the head after the push, and the person is cut out for the moments where they
// now meet (kit/fx.cjs, kit/fx-mask.cjs). Needs Chrome, FFmpeg and the effects' own Python (npm run effects:setup), which CI does not install, so kit/smoke.mjs
// leaves it out by name. Run: node --test test/fx-whole.test.mjs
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
const PL = require('../kit/placing.cjs'), SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs');
const chrome = (() => { try { return existsSync(findChrome()); } catch { return false; } })();
const captions = (flips, face) => 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', titleEntrance: 'none', titleFlicker: false, safeFrame: SA.frame(), exportFrame: X.frameOf('reels'), faceTrack: { fps: 8, size: [1080, 1920], zones: Array(25).fill(face) }, flips }) + ';\n';
const TITLE = { start: 0.2, end: 2.8, mode: 7, text: 'you|won\'t be', key: 'won\'t be', place: 'above', wordEdit: true, words: [[0.2, 0.4, 'you'], [0.4, 0.7, 'won\'t'], [0.7, 0.9, 'be']] };

test('the whole effects pass: the words are drawn again for the final picture, and the person is cut out wherever they now meet', { skip: chrome && PL.ready() ? false : 'this needs Chrome and the effects (npm run effects:setup)' }, t => {
  const jobs = mkdtempSync(join(tmpdir(), 'fx-face-')), b = join(jobs, 'j', 'build'), ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: b }); t.after(() => rmSync(jobs, { recursive: true, force: true })); mkdirSync(b, { recursive: true });
  // the kit's sample presenter, a little smaller in the frame, so a title fits over the head
  ff('-loop', '1', '-framerate', '24', '-t', '3', '-i', join(ROOT, 'showcase', 'source', 'presenter.jpg'), '-f', 'lavfi', '-i', 'sine=f=300:d=3', '-shortest', '-vf', 'scale=700:1244,pad=1080:1920:190:676:gray', '-pix_fmt', 'yuv420p', 'take.mp4');
  const face = [334, 1055, 726, 1489, 967];
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 3 }], tail: 0, grade: false, vignette: false, glitch: false, punch: false, hits: [], overlay: 'ovl/%04d.png', maskModel: 'mediapipe' }));
  writeFileSync(join(b, 'captions.js'), captions([TITLE], face)); writeFileSync(join(jobs, 'fx.json'), JSON.stringify({ effects: [{ fx: 'slow-push', start: 0.2, end: 2.8, zoom: 1.6, captions: 'on' }] }));
  const env = { ...process.env, STUDIO_CLOUD: 'off', NOSFX: '1', FX_MATTE: '', MASK_MODEL: '' }; execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: b, stdio: 'pipe', env }); const first = JSON.parse(readFileSync(join(b, 'layout.json'), 'utf8')).elements[0].final;
  const said = execFileSync(process.execPath, [join(KIT, 'fx.cjs'), '--name', 'j', '--jobs', jobs, '--plan', join(jobs, 'fx.json')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env, maxBuffer: 64 << 20 });
  assert.match(said, /the words are placed for the final picture/); const e = JSON.parse(readFileSync(join(b, 'layout.json'), 'utf8')).elements[0]; assert.notDeepEqual(e.final, first, 'the title has another place');
  t.diagnostic(`title ${JSON.stringify(first)} -> ${JSON.stringify(e.final)}${e.head ? ', behind the head' : ''}`); if (e.head) { assert.match(said, /cut-out is made for those moments too/); assert.match(said, /follows the effects on \d+ frames/); assert.ok(existsSync(join(b, 'fx', 'cut-mask.mkv'))); }
  // this head fills the frame in the end, so the short last line finds no free spot: the check of every frame says so, on the head the viewer sees
  assert.equal(JSON.parse(readFileSync(join(b, 'textflags.json'), 'utf8')).flags.some(f => f.check === 'head'), !!(e.head && e.head.why), JSON.stringify(e.head)); assert.ok(existsSync(join(jobs, 'j', 'reel-fx-v1.mp4')), said.slice(-400));
  assert.equal('mask' in JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')), false, 'the edit of the reel is not changed');
});
