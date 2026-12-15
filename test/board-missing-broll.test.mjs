// A placed B-roll clip whose file is gone (moved, renamed or deleted outside Studio) is left out of the board and the render
// (kit/studio/broll-run.mjs applyLane). Render refuses with the reason (render-preflight, PR 262); the card it sat on says it too,
// so the board never shows the take there in silence (take 2 card 7, 12-12).
// Run: node --test test/board-missing-broll.test.mjs   (needs nothing but node: the clips are stand-in files)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'board-gone-'));
process.env.STUDIO_DIR = join(work, 'studio'); process.env.SCENES_DIR = join(work, 'scenes'); process.env.STUDIO_PREVIEWS = 'off';
const C = await import('../kit/studio/core.mjs'), AR = await import('../kit/studio/as-rendered.mjs'), { storyboard } = await import('../kit/studio/storyboard.mjs');
const JOB = `board-gone-${process.pid}`, jd = join(ROOT, 'jobs', JOB), b = join(jd, 'build');
test.after(() => { rmSync(work, { recursive: true, force: true }); rmSync(jd, { recursive: true, force: true }); });

test('a card over a B-roll clip whose file is gone says so; a card whose clip is there says nothing', () => {
  mkdirSync(b, { recursive: true }); writeFileSync(join(b, 'take.mp4'), 'x'); const here = join(work, 'here.mp4'); writeFileSync(here, 'x');
  const words = 'look at this page. it has a map and then we go'.split(' ').map((w, i) => [0.1 + i * 0.5, 0.45 + i * 0.5, w]); // two cards: 0 to 2.04 and 2.04 to 6
  writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': words })); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 6 }], tail: 0 }));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [] }) + ';\n');
  AR.keepLane(b, { inserts: [{ file: here, at: 0.5, dur: 1, in: 0, place: 'full', beat: 1, clip: 'a' }, { file: join(work, 'renamed by hand.mp4'), at: 3.4, dur: 1, in: 0, place: 'full', beat: 2, clip: 'b' }], skipped: [] });
  const cards = storyboard(ROOT, { ...C.defaultState(), job: JOB }, null).cards, at = t => cards.find(c => t >= c.start && t < c.end);
  assert.deepEqual(at(0.5).broll.map(x => x.at), [0.5], 'the clip that is there is on its card');
  assert.deepEqual(at(3.4).broll, [], 'the gone clip is not drawn');
  assert.deepEqual(at(3.4).missing, ['The B-roll clip at 3.4 s is missing: renamed by hand.mp4. Put the file back or pick another clip there.'], JSON.stringify(cards.map(c => [c.start, c.end, c.missing])));
  assert.deepEqual(cards.filter(c => c !== at(3.4)).flatMap(c => c.missing || []), [], 'no other card says it');
});

test('the board page shows the sentence on the card', () => {
  for (const f of ['kit/studio/web/static/chat.html', 'kit/studio/public/chat.html']) assert.match(readFileSync(join(ROOT, f), 'utf8'), /for\(const m of c\.missing\|\|\[\]\)tags\.push\(`<span class="tag" style="background:var\(--bad-bg\)" role="status">\$\{esc\(m\)\}<\/span>`\)/, f);
});
