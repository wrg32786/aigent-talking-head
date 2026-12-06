// When each word is heard, and when what says it comes on screen (kit/word-onset, Higgsfield section 4 and brief26 B1), on a synthetic voice: tone bursts at
// known times (tests/fixtures/tone-wav.mjs). The recogniser gives a phrase's first word the pause before it (up to 0.57 s early in Higgsfield's take). Now:
// - speech islands: gaps under 70 ms merged, islands under 60 ms dropped; the first word of each starts at its island's first sound
// - a word inside a phrase starts where the voice rises after a dip of 9 dB, held to -0.10 to +0.25 s of the transcript; no dip, no move; order kept 0.06 s apart
// - what says a word comes on frame_snap(onset - 0.06) on the reel's 24 fps grid, through the one clock every caption, title, graphic and B-roll anchor reads
//   (kit/spoken.cjs wordsReader and timeline, kit/autocaption.mjs); the audio and the cut are not touched
// Run: node tests/word-onset.test.mjs   (part of npm run check; needs ffmpeg to read the wav, says so and skips without it)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { toneWav } from './fixtures/tone-wav.mjs';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'word-onset-'));
const WO = require('../kit/word-onset/index.cjs'), CP = require('../kit/cutpoints.cjs'), SP = require('../kit/spoken.cjs');
if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.log('skip: the word timing test needs ffmpeg'); process.exit(0); }
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const onGrid = x => Math.ceil(x * 24 - 1e-9) / 24 - x < 0.0011; // a frame's time, to the millisecond below it
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (more than ${tol} s apart)`);

// the voice: three phrases with silence round them (0.50, 1.40, 2.35), one heard 0.57 s after the recogniser says (3.50), a phrase with a 50 ms dip inside it
// (4.20, the second part from 4.55), a long one whose dip comes late (6.00 to 7.00, the dip from 6.70 to 6.74), and one where two words come close (7.50)
const WAV = toneWav(join(work, 'tones.wav'), [[0.5, 0.9], [1.4, 1.8], [2.35, 2.8], [3.5, 3.9], [4.2, 4.5], [4.55, 4.9], [6.0, 6.7], [6.74, 7.0], [7.5, 7.9]], 9.5);
const env = CP.envelopeSync(WAV);
const W = [[0.32, 0.88, 'You'], [1.22, 1.78, 'think'], [2.17, 2.78, 'AI'], [2.93, 3.88, 'for'], [4.0, 4.38, 'all'], [4.4, 4.88, 'nine'], [5.4, 5.6, 'gap'], [6.0, 6.38, 'just'], [6.4, 6.98, 'gives'], [7.32, 7.5, 'a'], [7.44, 7.88, 'month']];
const O = WO.onsets(W, env), at = word => O[W.findIndex(w => w[2] === word)];

try {
  await t('speech islands: each burst is one island from its first sound, and a 50 ms gap is merged', () => {
    const I = WO.islands(env); [0.5, 1.4, 2.35, 3.5, 4.2, 6.0, 7.5].forEach((s, k) => near(I[k][0], s, 0.02, `island ${k + 1}`));
    assert.strictEqual(I.length, 7, JSON.stringify(I)); near(I[4][1], 4.9, 0.03, 'the island of 4.20 runs on over its 50 ms gap to 4.90');
  });
  await t('brief26 B1: words that start 0.18 s early are heard within 0.04 s of their bursts', () => { for (const [w, s] of [['You', 0.5], ['think', 1.4], ['AI', 2.35]]) { near(at(w).onset, s, 0.04, w); assert.strictEqual(at(w).how, 'island'); } });
  await t('Higgsfield 4.1: a phrase\'s first word 0.57 s early ("for all nine") starts on its island too', () => near(at('for').onset, 3.5, 0.04, 'for'));
  await t('a word inside a phrase starts where the voice rises after its dip, and a late rise is held to 0.25 s', () => {
    near(at('nine').onset, 4.55, 0.04, 'nine'); assert.strictEqual(at('nine').how, 'dip'); near(at('gives').onset, 6.4 + 0.25, 0.005, 'gives, held'); near(at('all').onset, 4.2, 0.01, 'all is the island\'s first'); assert.strictEqual(at('all').how, 'island');
  });
  await t('a word with no sound under it keeps its start, and two words 0.12 s apart keep their order, 0.06 s apart at the least', () => {
    assert.deepStrictEqual([at('gap').onset, at('gap').how], [5.4, 'kept']); near(at('a').onset, 7.5, 0.04, 'a'); assert.ok(at('month').onset >= at('a').onset + 0.06 - 1e-9, JSON.stringify([at('a'), at('month')]));
    assert.ok(O.every((o, i) => !i || o.onset > O[i - 1].onset), 'every start in order');
  });
  await t('on screen: 0.06 s before it is heard, on the 24 fps grid', () => {
    assert.strictEqual(WO.LEAD, 0.06); assert.deepStrictEqual(WO.heard(W, env).slice(0, 3).map(w => w[0]), O.slice(0, 3).map(o => +(o.onset - 0.06).toFixed(3)));
    assert.strictEqual(WO.show(1.371), 1.375); assert.strictEqual(WO.show(2.2958), 2.291); assert.strictEqual(WO.show(-0.02), 0); assert.ok(onGrid(WO.show(2.2958)) && onGrid(WO.show(6.04)), 'a frame\'s time');
  });
  await t('through the one clock: the words of a cut and its captions start on frame_snap(onset - 0.06); the cut and the sound are not touched', () => {
    const build = join(work, 'build'); mkdirSync(build); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=180x320:r=24:d=9.5', '-i', WAV, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(build, 'take.mp4')]);
    const cut = { segs: [{ file: 'take.mp4', in: 0.2, out: 3.2 }, { file: 'take.mp4', in: 3.3, out: 5.0 }] }; writeFileSync(join(build, 'cut.json'), JSON.stringify(cut)); writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': W }));
    const tl = SP.timeline(cut.segs, build), want = (o, a, off) => WO.show(o.onset - 0.06 - a + off);
    assert.deepStrictEqual(tl.slice(0, 3).map(w => w.start), [want(at('You'), 0.2, 0), want(at('think'), 0.2, 0), want(at('AI'), 0.2, 0)]);
    assert.strictEqual(tl.find(w => w.word === 'for').start, want(at('for'), 3.3, 3.0), 'a word of the second piece, on the reel\'s clock');
    assert.ok(tl.every(w => onGrid(w.start)), 'every start on a frame');
    assert.deepStrictEqual(SP.timeline(cut.segs, build).map(w => w.start), tl.map(w => w.start), 'read again, the same');
    const before = readFileSync(join(build, 'cut.json'), 'utf8'); execFileSync(process.execPath, [join(ROOT, 'kit', 'autocaption.mjs'), '--out', 'captions.js', '--force'], { cwd: build, stdio: 'pipe' });
    const caps = {}; new Function('window', readFileSync(join(build, 'captions.js'), 'utf8'))(caps); const f = caps.CAPTIONS.flips.find(x => x.mode === 0 && /You/.test(x.text));
    assert.strictEqual(f.start, tl[0].start, `the first caption comes on with "You": ${JSON.stringify(f).slice(0, 200)}`); assert.strictEqual(readFileSync(join(build, 'cut.json'), 'utf8'), before, 'the cut is the same: the voice is not moved');
  });
  await t('lap3: a title comes up when its first word is said, never after it; the title before it hands over, and every draft and render does it', () => {
    // render 1 of lap3: the ask title started at 13.475, behind the title before it, while "Comment" is said at 13.166 (the judge: "some words come late")
    const flips = [{ mode: 7, start: 11.791, end: 13.475, text: 'Want two weeks away too', words: [[11.791, 11.975, 'Want'], [12, 12.205, 'two']] }, { mode: 7, start: 13.475, end: 99, text: 'Comment|SUCCESS', words: [[13.166, 13.525, 'Comment'], [13.583, 13.795, 'SUCCESS']] },
      { mode: 7, start: 14.03, end: 15, text: 'on time', words: [[14, 14.2, 'on'], [14.3, 14.5, 'time']] }, { mode: 0, start: 13.1, end: 13.6, text: 'Comment', words: [[13.166, 13.525, 'Comment']] }];
    const log = WO.onTime(flips); assert.deepStrictEqual(flips.map(f => [f.start, f.end]), [[11.791, 13.166], [13.166, 99], [14.03, 15], [13.1, 13.6]], 'a frame late is on time, and a caption is left alone');
    assert.deepStrictEqual(log, ['titles: "Comment SUCCESS" comes up on its first word, 0.31 s sooner']); assert.deepStrictEqual(WO.onTime(flips), [], 'a second pass changes nothing');
    const short = [{ mode: 7, start: 1, end: 1.4, text: 'a', words: [[1, 1.2, 'a']] }, { mode: 7, start: 1.4, end: 3, text: 'b c', words: [[1.2, 1.3, 'b'], [1.6, 1.8, 'c']] }]; WO.onTime(short);
    assert.deepStrictEqual(short.map(f => [f.start, f.end]), [[1, 1.2], [1.2, 3]], 'the title before keeps its own words up');
    const src = readFileSync(join(ROOT, 'kit', 'reel.cjs'), 'utf8'); assert.strictEqual((src.match(/\.\.\.WO\.into\(build\)/g) || []).length, 2, 'after every draft and before every render');
  });
  console.log(`\nwords on their onsets: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
