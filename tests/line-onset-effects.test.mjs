// Beat-timed effects (kit/line-graphics onsetAt, the planner's fires { at, snap: 'onset' }): an effect, a title or a graphic the plan puts on a line
// fires on the voice of its word. On a synthetic voice of tone bursts (tests/fixtures/tone-wav.mjs) whose transcript starts each phrase 0.3 s early, every planned
// effect with a said word starts one or two frames before that word's onset (Higgsfield 4.3: what says a word comes 0.06 s before it, on a frame), never after;
// the plan's own word index finds the same time; a reel with nothing put on a word is not changed by a byte.
// Run: node tests/line-onset-effects.test.mjs   (part of npm run check; needs ffmpeg, says so and skips without it)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { toneWav } from './fixtures/tone-wav.mjs';
const require = createRequire(import.meta.url), work = mkdtempSync(join(tmpdir(), 'onset-fx-'));
process.env.STUDIO_DIR = join(work, 'studio');
if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.log('skip: needs ffmpeg'); process.exit(0); }
const WO = require('../kit/word-onset/index.cjs'), CP = require('../kit/cutpoints.cjs'), SP = require('../kit/spoken.cjs'), WE = require('../kit/word-edits.cjs'), LG = require('../kit/line-graphics/index.cjs');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

// four phrases, each word its own burst 50 ms apart (one island a phrase), 0.6 s of silence between phrases
const LINES = ['Why is your bread always flat?', 'Try this.', 'It stays soggy and stuck.', 'Comment BREAD for the recipe.'], bursts = [], raw = []; let at = 0.4;
for (const l of LINES) { const ws = l.split(' '); ws.forEach((w, i) => { const a = +(at + i * 0.3).toFixed(3); bursts.push([a, a + 0.25]); raw.push([+(a - (i ? 0.05 : 0.3)).toFixed(3), +(a + 0.25).toFixed(3), w]); }); at += ws.length * 0.3 + 0.6; }
const build = join(work, 'build'); mkdirSync(build); const WAV = toneWav(join(work, 'voice.wav'), bursts, at + 0.5);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=black:s=180x320:r=24:d=${(at + 0.5).toFixed(2)}`, '-i', WAV, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(build, 'take.mp4')]);
const cut = { segs: [{ file: 'take.mp4', in: 0, out: +(at + 0.4).toFixed(2) }] }; writeFileSync(join(build, 'cut.json'), JSON.stringify(cut)); writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': raw }));
const words = SP.timeline(cut.segs, build), onset = WO.onsets(raw, CP.envelopeSync(join(build, 'take.mp4')));
let k = 0; const beats = LINES.map((said, i) => { const ws = words.slice(k, k + said.split(' ').length); k += ws.length; return { n: i + 1, start: ws[0].start - 0.05, end: ws[ws.length - 1].end + 0.05, said }; });

try {
  await t('every planned effect, title and graphic on a said word starts one or two frames before that word is heard, never after it', () => {
    const P = BP.suggest({ ...C.defaultState(), job: 'onset-fx' }, beats).beats, edits = BP.editsOf({ beats: P }), fx = WE.fxOf(edits, words), caps = { flips: [] }; WE.applyCaptions(caps, edits, words);
    const placed = [...fx.map(x => ({ start: x.start, what: x.fx })), ...caps.flips.filter(f => f.wordEdit || f.mode === 7).map(f => ({ start: f.at ?? f.start, what: f.scene || f.text }))];
    // effects keep 6 s apart, so one fits in these 8 s, but Studio suggests a presenter effect only where it can draw one (effects/.venv, C.effectsReady):
    // the CI runners have no renderer, so there it is the titles and graphics whose timing is checked
    assert.ok((C.effectsReady() ? fx.length >= 1 : fx.length === 0) && placed.length >= 4, JSON.stringify({ renderer: C.effectsReady(), placed }));
    for (const p of placed) { const w = words.findIndex(x => Math.abs(x.start - p.start) < 0.002); assert.ok(w >= 0, `${p.what} at ${p.start} is on no word`); const o = onset[w].onset;
      assert.ok(p.start <= o + 0.001 && o - p.start <= 0.085, `${p.what} starts at ${p.start}, its word is heard at ${o}`); }
    for (const b of P) for (const f of b.fires) { assert.strictEqual(f.snap, 'onset', JSON.stringify(f)); const w = LG.onsetAt(words, b, f.at); assert.ok(w && words[w.i].word.toLowerCase().startsWith(String(f.say).split(' ')[0].toLowerCase().replace(/[^a-z0-9$]/g, '').slice(0, 3)), JSON.stringify([f, w])); }
  });
  await t('the phrases start on their sound, not 0.3 s early as the transcript has them', () => {
    for (const b of beats) { const w = words.find(x => x.start >= b.start), i = words.indexOf(w); assert.ok(Math.abs(onset[i].onset - bursts[i][0]) < 0.04, `${w.word}: ${onset[i].onset} against ${bursts[i][0]}`); }
  });
  await t('a reel with nothing put on its words is not changed by a byte', () => {
    const caps = { flips: [{ start: 0.4, end: 1.9, text: 'Why is your bread always flat?', mode: 0 }], captionStyle: 'classic' }, was = JSON.stringify(caps);
    WE.applyCaptions(caps, WE.EMPTY(), words); assert.strictEqual(JSON.stringify(caps), was); assert.deepStrictEqual(WE.fxOf(WE.EMPTY(), words), []);
  });
  console.log(`\neffects on the voice: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
