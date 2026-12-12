// A card you made (studio_make_scene, end: true) is the reel's end card inside the render, in place of the drawn one (row 975f27bf item 11:
// the Skool end card and its sounds were joined on after the render, outside Studio, so the finished video never showed in Studio).
// It lands after the ask's last word, the reel runs on under it for its seconds, its last frame holds, the held ask title hands over,
// the storyboard and the check after a render see it.
// Run: node --test tests/made-end-card.test.mjs
import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
process.env.SCENES_DIR = mkdtempSync(join(tmpdir(), 'made-end-card-'));
const SCN = require('../kit/scenes.cjs'), WE = require('../kit/word-edits.cjs'), EC = require('../kit/end-card.cjs'), R = require('../kit/rules.cjs');
test.after(() => rmSync(process.env.SCENES_DIR, { recursive: true, force: true }));

const W = 'Join for nine dollars.'.split(' ').map((word, i) => ({ start: +(10 + i * 0.4).toFixed(3), end: +(10.3 + i * 0.4).toFixed(3), word }));
const CARD = { name: 'Skool end card', kind: 'graphic', html: '<div class="c">JOIN $9/month</div>', css: '.c{position:absolute;inset:0;background:#f7f1e8}', seconds: 3.5, box: { x: 0, y: 0, w: 1, h: 1 } };

test('a made card saved with endCard is the end card: after the ask, the reel runs on under it, the checks see it', () => {
  const sc = SCN.save({ ...CARD, endCard: true }).scene;
  assert.strictEqual(sc.endCard, true, 'kept on the scene');
  assert.notStrictEqual(SCN.save(CARD).scene.id, sc.id, 'the same HTML as a plain graphic is its own scene, not the end card');

  const caps = { flips: [] }, edits = { ...WE.EMPTY(), graphics: [{ say: 'Join for nine dollars', graphic: sc.id }] };
  WE.applyCaptions(caps, edits, W);
  const c = caps.flips.find(f => f.scene === sc.id), last = W[W.length - 1];
  assert.ok(c, JSON.stringify(caps.flips));
  assert.strictEqual(c.start, +(last.end + EC.LAND).toFixed(3), 'lands after the ask\'s last word');
  assert.strictEqual(+(c.end - c.start).toFixed(3), 3.5, 'for its own seconds');
  assert.ok(c.html && !c.draw, 'drawn from its own HTML, not the drawn card');
  assert.ok(EC.isCard(c), 'known as the end card');
  assert.strictEqual(c.hold, true, 'it holds to the last frame with no fade out (Pheme, take 1 frames 742 to 745: the take showed through)');

  const cut = { segs: [{ file: 'take.mp4', in: 0, out: 12 }], tail: 0.3 };
  WE.applyCut(cut, edits, W);
  assert.strictEqual(+(12 + cut.tail).toFixed(3), +c.end.toFixed(3), 'the reel runs until the card ends');

  assert.match(EC.check(caps, 12.3), /end card of the plan ends at/, 'a render without the card is caught');
  assert.strictEqual(EC.check(caps, c.end), null);

  const held = { flips: [{ mode: 7, start: 9.9, end: 11.4, text: 'Join|$9', key: '$9', ask: 10, cta: true, words: W.map(w => [w.start, w.end, w.word]) }] };
  WE.applyCaptions(held, edits, W);
  R.holdCta(held, { segs: [{ file: 'take.mp4', in: 0, out: 12 }], tail: 0.3 });
  assert.strictEqual(held.flips[0].end, c.start, 'the held ask title stops where the card comes in');
});

test('one end card a reel: a made card wins over the drawn one, a second is left out with a warning, and the tail comes back when the card goes', () => {
  const A = SCN.save({ ...CARD, name: 'Card A', endCard: true }).scene, B = SCN.save({ ...CARD, name: 'Card B', html: '<div class="c">B</div>', endCard: true }).scene;
  const W2 = 'Join us now. Join for nine dollars.'.split(' ').map((word, i) => ({ start: +(8 + i * 0.4).toFixed(3), end: +(8.3 + i * 0.4).toFixed(3), word }));
  const edits = { ...WE.EMPTY(), graphics: [{ say: 'Join us now', graphic: 'end-card' }, { say: 'Join for nine dollars', graphic: A.id }, { say: 'Join us now', graphic: B.id }] };
  const caps = { flips: [] }, log = [];
  WE.applyCaptions(caps, edits, W2, log);
  const cards = caps.flips.filter(EC.isCard);
  assert.deepStrictEqual(cards.map(c => c.scene), [A.id], 'only the first made card: ' + JSON.stringify(cards.map(c => c.scene)));
  assert.strictEqual(log.filter(l => /^WARNING: .*left out: a reel has one end card/.test(l)).length, 2, log.join('\n'));

  const cut = { segs: [{ file: 'take.mp4', in: 0, out: 12 }], tail: 0.3 };
  WE.applyCut(cut, edits, W2); WE.applyCut(cut, edits, W2);
  assert.strictEqual(+(12 + cut.tail).toFixed(3), +cards[0].end.toFixed(3), 'the reel runs to the one card\'s end');
  WE.applyCut(cut, WE.EMPTY(), W2);
  assert.strictEqual(cut.tail, 0.3, 'taking the cards off gives the tail back');

  assert.match(WE.validate({ graphics: [{ say: 'Join us now', graphic: A.id }, { say: 'Join for nine dollars', graphic: B.id }] }).errs.join(' '), /one end card/, 'set_word_edits says no to two');
  assert.deepStrictEqual(WE.validate({ graphics: [{ say: 'Join for nine dollars', graphic: A.id }] }).errs, []);
});
