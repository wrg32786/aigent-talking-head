// A B-roll shot stays on its words after a new cut (kit/studio/broll-anchor.mjs). In Loop 4d "trim the pauses" took 0.74 s out at the end of the forest take:
// the elk on "bow hunting elk" and the Skool page on "the AIgent Academy" kept their spots and seconds, slid off their words, and the agent moved them back by
// hand and drafted again.
// Run: node tests/broll-anchor.test.mjs   (part of npm run check)
import assert from 'assert';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), BA = await import('../kit/studio/broll-anchor.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const said = (text, from, step = 0.3) => text.split(' ').map((word, i) => ({ start: +(from + i * step).toFixed(2), end: +(from + i * step + 0.25).toFixed(2), word }));
// the draft before the trim, and after it: everything from "I was out" on comes 0.74 s earlier, and the spots are cut again
const before = [...said('with just my phone and our business kept running the whole time', 1.5), ...said('I was out bow hunting elk', 5.63), ...said('We teach this and more in the AIgent Academy on Skool', 24.45)];
const after = [...said('with just my phone and our business kept running the whole time', 1.5), ...said('I was out bow hunting elk', 4.89), ...said('We teach this and more in the AIgent Academy on Skool', 23.71)];
const spots0 = [{ n: 1, start: 0, end: 5.63 }, { n: 2, start: 5.63, end: 10 }, { n: 11, start: 24.4, end: 27 }], spots1 = [{ n: 1, start: 0, end: 6.2 }, { n: 2, start: 6.2, end: 9.3 }, { n: 14, start: 23.6, end: 26.2 }];

await t('Loop 4d: the elk and the Skool page keep their words when the pauses are trimmed, on the spots that hold those words now', () => {
  const elk = { clip: 'br100a9012', place: 'full', at: 6.23, offset: 0.6 }, skool = { clip: 'br596646c7', place: 'top', at: 25.67, offset: 1.27 };
  elk.anchor = BA.mark(elk, before); skool.anchor = BA.mark(skool, before);
  assert.deepStrictEqual([elk.anchor, skool.anchor], [{ say: 'out bow hunting', nth: 1, delta: 0 }, { say: 'more in the', nth: 1, delta: 0.02 }]);
  const r = BA.follow({ 2: elk, 11: skool }, spots1, after);
  assert.deepStrictEqual(Object.keys(r.slots).map(Number), [1, 14]); assert.deepStrictEqual([r.slots[1].at, r.slots[1].offset, r.slots[14].at], [5.49, 5.49, 24.93]);
  assert.deepStrictEqual(r.moved.map(x => [x.from, x.to, x.say]), [[2, 1, 'out bow hunting'], [11, 14, 'more in the']]);
});
await t('a shot whose words are gone stays where it is, one stays off a spot that has a shot, and nothing moves when nothing changed', () => {
  const s = { clip: 'c', at: 6.23, anchor: { say: 'out bow hunting', nth: 1, delta: 0 } };
  assert.deepStrictEqual(BA.follow({ 2: s }, spots1, said('nothing like it here at all', 4)).moved, []);
  assert.deepStrictEqual(BA.follow({ 2: s, 1: { clip: 'other', at: 1 } }, spots1, after).moved, [], 'the spot has its own shot');
  assert.deepStrictEqual(BA.follow({ 2: s }, spots0, before).moved, []); assert.strictEqual(BA.mark({ at: 3 }, []), null);
});
await t('a trim that cuts the take into more parts numbers the spots up: a shot waits for the one on its new spot to move on, and both stay on their words', () => {
  // the elk on spot 2 and the page on spot 4; after the trim the elk's words are on spot 4 and the page's on spot 7. Read in order, the elk found spot 4 taken
  const b0 = [...said('I was out bow hunting elk', 5.9), ...said('We teach this in the AIgent Academy', 12)], b1 = [...said('I was out bow hunting elk', 5.2), ...said('We teach this in the AIgent Academy', 10.9)];
  const elk = { clip: 'elk', at: 6.2 }, page = { clip: 'page', at: 12.0 }; elk.anchor = BA.mark(elk, b0); page.anchor = BA.mark(page, b0);
  const r = BA.follow({ 2: elk, 4: page }, [{ n: 2, start: 3, end: 5 }, { n: 4, start: 5, end: 8 }, { n: 7, start: 10.5, end: 14 }], b1);
  assert.deepStrictEqual(Object.entries(r.slots).map(([k, v]) => [+k, v.clip, v.at, v.offset]), [[4, 'elk', 5.5, 0.5], [7, 'page', 10.9, 0.4]]);
  // two shots that want each other's spots both stay: nothing is lost
  const x = { clip: 'x', at: 1, anchor: { say: 'was out bow', nth: 1, delta: 0 } }, y = { clip: 'y', at: 5.6, anchor: { say: 'i was out', nth: 1, delta: -4.3 } };
  assert.deepStrictEqual(Object.keys(BA.follow({ 2: x, 4: y }, [{ n: 2, start: 0, end: 5 }, { n: 4, start: 5, end: 8 }], b1).slots).map(Number), [2, 4]);
});
await t('a title pinned to words lands on them after the trim too, and so does a page card, which is a shot', async () => {
  const WE = (await import('module')).createRequire(import.meta.url)('../kit/word-edits.cjs'), edits = { ...WE.EMPTY(), titles: [{ say: 'bow hunting elk', effect: ['titleBuild:word'] }] };
  const at = words => { const caps = { flips: [] }; WE.applyCaptions(caps, edits, words); return caps.flips.find(f => f.mode === 7).start; };
  assert.deepStrictEqual([at(before), at(after)], [6.53, 5.79], 'on "bow" before and after the 0.74 s that went');
});
await t('it is wired in: a shot is marked when it is placed, and every draft takes the shots along', () => {
  const src = readFileSync(join(ROOT, 'kit/studio/broll-api.mjs'), 'utf8'); assert.ok(src.includes('BA.mark(b.slots[n], saidIn(s.job))') && src.includes('BA.follow(j.slots, d.beats, saidIn(job))'));
});
console.log(`\nb-roll on its words: ${n} tests passed`);
