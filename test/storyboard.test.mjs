// The chat-first storyboard (kit/studio/storyboard.mjs): cards, times, dead air, pace, beats, music and thumbnails
// from a tiny job made here in a temp folder, plus the not-drafted and odd-file cases. No server, no network.
// Run: node --test test/storyboard.test.mjs   (needs ffmpeg for the fixture video; the no-ffmpeg case is tested too)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync, readdirSync, statSync, existsSync, utimesSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { storyboard, stillsPending } from '../kit/studio/storyboard.mjs';
import { sigOf } from '../kit/studio/board-preview.mjs';
import { newestVideo } from '../kit/motion/tools.mjs';
import { videoUrl } from '../kit/studio/web/src/studio/board.js';

const ROOT = mkdtempSync(join(tmpdir(), 'storyboard-test-'));
test.after(() => rmSync(ROOT, { recursive: true, force: true }));
const wj = (f, o) => writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o));
const allFiles = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? allFiles(join(d, e.name)) : [join(d, e.name)]));
const haveFf = spawnSync('ffmpeg', ['-version']).status === 0;

// words in clip time: line one, a 0.55 s pause inside it, then a 1.1 s pause before line two
const WORDS = [[0.2, 0.4, 'Hello'], [0.45, 0.7, 'there.'], [0.9, 1.1, 'This'], [1.65, 1.9, 'works.'], [3.0, 3.3, 'Bye']];
const BED = { id: 'bed-1', title: 'Test Bed', file: 'kit/music/bed-1.mp3' };

// jobs/<name>: clips/full.mp4 (4 s test picture and tone) with clips.json words, build/cut.json, choices.json
function job(name, cut, { video = true } = {}) {
  const jd = join(ROOT, 'jobs', name), clips = join(jd, 'clips'), build = join(jd, 'build');
  mkdirSync(clips, { recursive: true }); mkdirSync(build, { recursive: true });
  if (video) {
    if (haveFf) {
      const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=4:size=320x568:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-shortest', '-pix_fmt', 'yuv420p', join(clips, 'full.mp4')]);
      assert.equal(r.status, 0, 'ffmpeg made the fixture video: ' + (r.stderr || r.error));
    } else writeFileSync(join(clips, 'full.mp4'), 'not a video'); // card times still run; thumbs stay null
  }
  wj(join(clips, 'clips.json'), { clips: [{ file: 'full.mp4', words: WORDS }] });
  if (cut !== undefined) wj(join(build, 'cut.json'), cut);
  return { jd, build, clips };
}

test('a drafted job: cards, times, dead air, pace, beats, music and thumbnails', async () => {
  const { jd, build } = job('demo', {
    segs: [{ file: '../clips/full.mp4', in: 0, out: 2 }, { file: '../clips/full.mp4', in: 2.5, out: 3.5, transition: 'whip' }],
    inserts: [{ file: join(ROOT, 'jobs', 'demo', 'clips', 'full.mp4'), at: 0.5, dur: 1, place: 'top' }], // an absolute path
    bed: 'bed-1', beatSync: true, bedVol: 0.3,
  });
  wj(join(jd, 'choices.json'), { beats: [{ start: 0, end: 2, section: 'hook' }], titles: [{ text: 'HELLO', start: 0.2, end: 1, entrance: 'pop' }], graphics: [{ kind: 'stat', text: '42', start: 2.4, dur: 0.5 }], music: { bed: 'bed-1' } });
  wj(join(build, 'beat-grid.json'), { tempo_bpm: 120, beats: [0.5, 1, 1.5, 2, 2.5, 3] });
  wj(join(build, 'plan.resolved.json'), { effects: [{ fx: 'glow', start: 0.2, end: 0.6 }] });
  wj(join(jd, 'spoken-fx.json'), { effects: [{ id: 'zoom', name: 'Zoom', start: 2.6, end: 2.9 }] });
  const state = { job: 'demo', picks: { 'effect:glow': 'allow', 'transition:whip': 'allow' } };
  const catalog = { items: { 'effect:glow': { label: 'Soft glow' } }, beds: [BED] };

  storyboard(ROOT, state, catalog); // stills are made in the background
  for (let i = 0; i < 400 && stillsPending(); i++) await new Promise(r => setTimeout(r, 50));
  const b = storyboard(ROOT, state, catalog);
  assert.equal(b.ready, true);
  assert.equal(b.seconds, 3);
  assert.equal(b.words, 5);
  assert.deepEqual(b.seams, [{ at: 2, transition: 'whip' }]);
  // a card starts where its first word is shown: 0.06 s before it is heard, on the 24 fps grid (kit/word-onset)
  assert.deepEqual(b.cards.map(c => [c.n, c.start, c.end, c.said]), [[1, 0, 0.83, 'Hello there.'], [2, 0.83, 2.46, 'This works.'], [3, 2.46, 3, 'Bye']]);

  const [c1, c2, c3] = b.cards;
  assert.equal(c1.section, 'hook');
  assert.deepEqual(c1.titles, [{ text: 'HELLO', at: 0.2, end: 1, entrance: 'pop' }]);
  assert.deepEqual(c1.effects, [{ id: 'glow', at: 0.2, seconds: 0.4, label: 'Soft glow', placed: 'fx pass' }]);
  assert.deepEqual(c3.effects, [{ id: 'zoom', at: 2.6, seconds: 0.3, label: 'Zoom', placed: 'spoken' }]);
  assert.deepEqual(c3.graphics, [{ kind: 'stat', text: '42', at: 2.4 }]);
  assert.equal(c2.cutIn, 'whip');
  assert.equal(c1.cutIn, null);
  assert.equal(b.effectsPlaced, 2);
  assert.deepEqual(b.effectsPicked, ['glow']);

  // dead air: 0.55 s inside card 2, 0.6 s before card 3's first word; nothing over 0.5 s on card 1
  assert.deepEqual(c1.deadAir, []);
  // a pause belongs to the card its silence starts in
  assert.deepEqual(c2.deadAir, [{ at: 1.1, seconds: 0.55 }, { at: 1.9, seconds: 0.6 }]);
  assert.deepEqual(c3.deadAir, []);
  assert.equal(c1.wps, 4); // 2 words in 0.5 s
  assert.equal(c2.wps, 2); // 2 words in 1 s
  assert.deepEqual(b.pace, { wps: 1.67, longestPause: 0.6, pausesOver05: 2 });

  // beats land on the card they fall in (start included, end not)
  assert.deepEqual(b.cards.map(c => c.beats), [[0.5], [1, 1.5, 2], [2.5]]);

  assert.deepEqual(b.music, { bed: 'bed-1', title: 'Test Bed', file: BED.file, beatSync: true, volume: 0.3 });
  assert.equal(b.preview, null);

  // thumbnails: the B-roll's, a real file under jobs/demo/build/storyboard/. A card's is its first composited preview (kit/studio/board-preview.mjs,
  // since 12-08; tests/storyboard-card-still.test.mjs), so with no previews built here every card's is null, with or without ffmpeg
  assert.ok(b.cards.every(c => c.thumb === null), 'no previews built: no card thumb');
  if (haveFf) {
    const thumbs = [c1.broll[0].thumb];
    for (const t of thumbs) { assert.match(t, /^jobs\/demo\/build\/storyboard\/[\w-]+\.jpg$/); assert.ok(statSync(join(ROOT, t)).size > 0); }
    assert.deepEqual({ ...c1.broll[0], thumb: null }, { at: 0.5, seconds: 1, place: 'top', name: 'full.mp4', thumb: null });
    const made = allFiles(ROOT).filter(f => f.endsWith('.jpg'));
    assert.ok(made.length && made.every(f => f.startsWith(join(build, 'storyboard'))), 'no still outside build/storyboard/');

    // a second read gives the same board and does not make the stills again
    const before = made.map(f => statSync(f).mtimeMs);
    const FF = process.env.FFMPEG; process.env.FFMPEG = join(ROOT, 'no-ffmpeg-here');
    try { assert.deepEqual(storyboard(ROOT, state, catalog), b); } finally { if (FF === undefined) delete process.env.FFMPEG; else process.env.FFMPEG = FF; }
    assert.deepEqual(made.map(f => statSync(f).mtimeMs), before);
  } else {
    assert.ok(c1.broll[0] && c1.broll[0].name === 'full.mp4' && c1.broll[0].at === 0.5);
  }

  // a draft sample newer than the cut is the preview
  mkdirSync(join(build, 'samples'), { recursive: true }); writeFileSync(join(build, 'samples', 'draft.mp4'), 'x');
  const { stamp, ...preview } = storyboard(ROOT, state, catalog).preview; assert.deepEqual(preview, { file: 'jobs/demo/build/samples/draft.mp4', kind: 'draft sample', current: true });
  assert.equal(stamp, Math.round(statSync(join(ROOT, preview.file)).mtimeMs), 'with when it was written');
  // two quick renders write the same file: the page asks for the second at a new address, else its player keeps the first
  const quick = join(build, 'quick'), look = (words, later) => { const part = join(quick, 'part.mp4'), at = new Date(Date.now() + later); writeFileSync(part, words); utimesSync(part, at, at); renameSync(part, join(quick, 'quick.mp4')); return storyboard(ROOT, state, catalog).preview; };
  mkdirSync(quick, { recursive: true }); const one = look('one', 2000), two = look('two', 9000);
  assert.deepEqual([one.file, two.file], Array(2).fill('jobs/demo/build/quick/quick.mp4')); assert.notEqual(videoUrl(one), videoUrl(two));
  // a sample made after a quick render that still shows the draft does not take its place (Quick render makes no new file when nothing changed,
  // so the page would stay on the few seconds of the sample); a quick render from before the cut does give way to it
  const at = (f, later) => { const d = new Date(Date.now() + later); utimesSync(f, d, d); return storyboard(ROOT, state, catalog).preview; }, sample = join(build, 'samples', 'draft.mp4'), qf = join(quick, 'quick.mp4');
  assert.deepEqual((({ kind, current }) => [kind, current])(at(sample, 60000)), ['quick render', true]);
  assert.equal(at(qf, -3600e3).kind, 'draft sample');
  // the draft made again with the same result: newer files, the same signature, so the quick render is still the one of this draft
  writeFileSync(join(quick, 'quick.sig'), sigOf(build)); assert.deepEqual((({ kind, current }) => [kind, current])(storyboard(ROOT, state, catalog).preview), ['quick render', true]);
  // a change by hand is in no draft yet, so a quick render from before it is an older one
  writeFileSync(join(ROOT, 'jobs', 'demo', 'card-edits.json'), '{}'); assert.equal(storyboard(ROOT, state, catalog).preview.kind, 'draft sample');
});

test("a supplied empty-room clip (plate-user.mp4) is newest in the job folder and is still never taken for the video", async () => {
  const jd = join(ROOT, 'jobs', 'plated'), quick = join(jd, 'build', 'quick'), at = (f, later) => { const d = new Date(Date.now() + later); writeFileSync(f, 'x'); utimesSync(f, d, d); };
  mkdirSync(quick, { recursive: true }); writeFileSync(join(jd, 'build', 'cut.json'), readFileSync(join(ROOT, 'jobs', 'demo', 'build', 'cut.json')));
  const look = () => storyboard(ROOT, { job: 'plated' }, null).preview;
  at(join(quick, 'quick.mp4'), 2000); at(join(jd, 'plate-user.mp4'), 400e3); at(join(jd, 'base.mp4'), 400e3); // more than the two minutes in which a known name wins anyway
  assert.equal(look().file, 'jobs/plated/build/quick/quick.mp4');
  at(join(jd, 'reel-v1.mp4'), 200e3); assert.deepEqual((({ file, kind }) => [file, kind])(look()), ['jobs/plated/reel-v1.mp4', 'render'], 'a finished video still counts');
  // compare_scene's own pick (kit/motion/tools.mjs): the same rule
  assert.equal(newestVideo(jd), join(jd, 'reel-v1.mp4'));
  for (let i = 0; i < 400 && stillsPending(); i++) await new Promise(r => setTimeout(r, 50)); // the cards' stills are made in the background: done before the folder goes
});

test('no ffmpeg: thumbs are null, the rest of the board is there', () => {
  job('noff', { segs: [{ file: '../clips/full.mp4', in: 0, out: 3.5 }] }, { video: false });
  writeFileSync(join(ROOT, 'jobs', 'noff', 'clips', 'full.mp4'), 'not a video');
  const FF = process.env.FFMPEG; process.env.FFMPEG = join(ROOT, 'no-ffmpeg-here');
  let b; try { b = storyboard(ROOT, { job: 'noff' }, null); } finally { if (FF === undefined) delete process.env.FFMPEG; else process.env.FFMPEG = FF; }
  assert.equal(b.ready, true);
  assert.equal(b.cards.length, 3);
  assert.ok(b.cards.every(c => c.thumb === null && c.beats === null));
  assert.deepEqual(b.music, { bed: 'none' });
});

test('not drafted, and missing or odd files, never throw', () => {
  assert.deepEqual(storyboard(ROOT, null, null), { ready: false, why: 'no video open yet' });
  assert.equal(storyboard(ROOT, {}, null).ready, false);
  assert.equal(storyboard(ROOT, { job: 'nope' }, null).ready, false); // no job folder
  job('empty', { segs: [] }, { video: false });
  const e = storyboard(ROOT, { job: 'empty' }, null);
  assert.equal(e.ready, false); assert.match(e.why, /not drafted yet/);
  job('junk', 'this is not json', { video: false });
  assert.equal(storyboard(ROOT, { job: 'junk' }, null).ready, false);
  job('str', '"a string"', { video: false });
  assert.equal(storyboard(ROOT, { job: 'str' }, null).ready, false);

  // a job name that points outside jobs/ is refused, and nothing is written there
  assert.equal(storyboard(ROOT, { job: '../escape' }, null).ready, false);
  assert.equal(storyboard(ROOT, { job: '..' }, null).ready, false);
  assert.ok(!existsSync(join(ROOT, 'escape')) && !existsSync(join(ROOT, 'build')));

  // segs with no words (no clips.json), a pad, a missing clip, junk entries, odd inserts and odd choices
  const { jd, build } = job('odd', {
    segs: [null, 7, { in: 0, out: 1 }, { file: 'gone.mp4', in: 0, out: 1, pad: 0.5 }, { file: 'gone2.mp4', in: 1, out: 2 }, { file: 'bad.mp4', in: 3, out: 2 }],
    inserts: [null, { at: 0.2 }, { file: '/nowhere/abs.mp4', at: 0.2, dur: 1 }, { file: 'x.mp4' }, { file: 'nodur.mp4', at: 1 }],
  }, { video: false });
  rmSync(join(jd, 'clips'), { recursive: true });
  wj(join(jd, 'choices.json'), { beats: 'x', titles: [null, { text: 'T' }], graphics: {}, cards: [3], music: null });
  wj(join(build, 'beat-grid.json'), { beats: 'nope' });
  wj(join(build, 'plan.resolved.json'), []);
  wj(join(jd, 'spoken-fx.json'), { effects: [null, 'x'] });
  const o = storyboard(ROOT, { job: 'odd', picks: null, music: { bed: 'upload' } }, {});
  assert.equal(o.ready, true);
  assert.equal(o.seconds, 2.5); // 1 + 0.5 pad + 1
  assert.equal(o.words, 0);
  assert.deepEqual(o.pace, { wps: 0, longestPause: 0, pausesOver05: 0 });
  assert.equal(o.cards.length, 1);
  const c = o.cards[0];
  assert.deepEqual([c.start, c.end, c.said, c.thumb, c.wps, c.deadAir, c.beats], [0, 2.5, '', null, 0, [], null]);
  assert.deepEqual(c.broll, [{ at: 0.2, seconds: 1, place: 'full', name: 'abs.mp4', thumb: null }, { at: 1, seconds: 0, place: 'full', name: 'nodur.mp4', thumb: null }]);
  assert.deepEqual(o.seams, [{ at: 1.5, transition: 'cut' }]);

  // words in a shape the reader does not know: no words, still a board
  const w = job('oddwords', { segs: [{ file: '../clips/full.mp4', in: 0, out: 2 }] }, { video: false });
  wj(join(w.clips, 'clips.json'), { clips: [{ file: 'full.mp4', words: [{ start: 0, end: 1, word: 'hi' }, 5] }] });
  const ow = storyboard(ROOT, { job: 'oddwords' }, null);
  assert.equal(ow.ready, true); assert.equal(ow.words, 0);
});
