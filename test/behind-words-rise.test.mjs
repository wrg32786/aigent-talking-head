// A big word that rises into its place behind the person comes up whole. The line that keeps a word in front from crossing the face cut it off flat at the eyebrows, on both
// sides of the head, until it stood still. In front that line stays.
// Run: node --test test/behind-words-rise.test.mjs   (the page needs Chrome, the pixels ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from '../kit/chrome.mjs';

const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), SA = createRequire(import.meta.url)('../kit/safe-areas/index.cjs');
const chrome = (() => { try { return existsSync(findChrome()); } catch { return false; } })(), ff = spawnSync('ffmpeg', ['-version']).status === 0;

test('a word behind the person rises whole; one in front still comes up from the brow line', { skip: chrome && ff ? false : 'this needs Chrome and ffmpeg' }, t => {
  let brow = 1500; // first far below, to see where the settled word ends: fonts differ a little from one computer to the next
  const below = (layer, more = {}) => { const d = mkdtempSync(join(tmpdir(), 'rise-')); t.after(() => rmSync(d, { recursive: true, force: true })); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    const title = { start: 0.5, end: 3, mode: 7, text: 'you feel|behind', key: 'behind', phrase: true, build: 'line', entrance: 'blur-rise', layer, wordEdit: true, lock: { at: [0.5, 0.3], width: 0.8 }, words: [[0.5, 0.7, 'you'], [0.7, 0.9, 'feel'], [1, 1.3, 'behind']] };
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', titleFlicker: false, authoredPlan: true, safeFrame: SA.frame(), faceTrack: { fps: 8, size: [1080, 1920], zones: Array(33).fill([380, brow, 700, brow + 280, brow - 160]) }, flips: [title], ...more }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', '1.08'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0' } });
    const f = ['stills-titles', 'stills-front'].map(x => join(d, x, 't1.08.png')).filter(existsSync); let n = 0, all = 0;
    for (const p of f) { const px = execFileSync('ffmpeg', ['-v', 'error', '-i', p, '-vf', 'scale=1080:1920,format=rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }); for (let i = 3; i < px.length; i += 4) if (px[i] > 24) { all++; if (Math.floor(i / 4 / 1080) > brow) n++; } }
    assert.ok(all > 5000, 'the word is on its way in'); if (brow === 1500) brow = Math.ceil(JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')).elements.find(e => e.kind === 'title').final.y1) + 12; return n; };
  below('front');
  const behind = below('behind'), front = below('front'), nobody = below('behind', { personMask: false }); t.diagnostic(`px under the brow line at ${brow}: behind ${behind}, in front ${front}, behind with nobody cut out ${nobody}`);
  assert.ok(behind > 1500, 'the foot of the word is there too'); assert.equal(front, 0); assert.equal(nobody, 0, 'with no cut-out it would cross the face');
});
