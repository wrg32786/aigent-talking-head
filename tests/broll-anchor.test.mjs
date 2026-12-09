// A B-roll shot stays on its words after a new cut (kit/studio/broll-anchor.mjs). In Loop 4d "trim the pauses" took 0.74 s out at the end of the forest take:
// the cod on "fly fishing cod" and the Skool page on "the AIgent Academy" kept their spots and seconds, slid off their words, and the agent moved them back by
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
const before = [...said('with just my radio and our business kept growing the whole time', 1.5), ...said('I was out fly fishing cod', 5.63), ...said('We teach this and more in the AIgent Academy on Skool', 24.45)];
const after = [...said('with just my radio and our business kept growing the whole time', 1.5), ...said('I was out fly fishing cod', 4.89), ...said('We teach this and more in the AIgent Academy on Skool', 23.71)];
const spots0 = [{ n: 1, start: 0, end: 5.63 }, { n: 2, start: 5.63, end: 10 }, { n: 11, start: 24.4, end: 27 }], spots1 = [{ n: 1, start: 0, end: 6.2 }, { n: 2, start: 6.2, end: 9.3 }, { n: 14, start: 23.6, end: 26.2 }];

await t('Loop 4d: the cod and the Skool page keep their words when the pauses are trimmed, on the spots that hold those words now', () => {
  const cod = { clip: 'br100a9012', place: 'full', at: 6.23, offset: 0.6 }, skool = { clip: 'br596646c7', place: 'top', at: 25.67, offset: 1.27 };
  cod.anchor = BA.mark(cod, before); skool.anchor = BA.mark(skool, before);
  assert.deepStrictEqual([cod.anchor, skool.anchor], [{ say: 'out fly fishing', nth: 1, delta: 0 }, { say: 'more in the', nth: 1, delta: 0.02 }]);
  const r = BA.follow({ 2: cod, 11: skool }, spots1, after);
  assert.deepStrictEqual(Object.keys(r.slots).map(Number), [1, 14]); assert.deepStrictEqual([r.slots[1].at, r.slots[1].offset, r.slots[14].at], [5.49, 5.49, 24.93]);
  assert.deepStrictEqual(r.moved.map(x => [x.from, x.to, x.say]), [[2, 1, 'out fly fishing'], [11, 14, 'more in the']]);
});
await t('a shot whose words are gone stays where it is, one stays off a spot that has a shot, and nothing moves when nothing changed', () => {
  const s = { clip: 'c', at: 6.23, anchor: { say: 'out fly fishing', nth: 1, delta: 0 } };
  assert.deepStrictEqual(BA.follow({ 2: s }, spots1, said('nothing like it here at all', 4)).moved, []);
  assert.deepStrictEqual(BA.follow({ 2: s, 1: { clip: 'other', at: 1 } }, spots1, after).moved, [], 'the spot has its own shot');
  assert.deepStrictEqual(BA.follow({ 2: s }, spots0, before).moved, []); assert.strictEqual(BA.mark({ at: 3 }, []), null);
});
await t('a trim that cuts the take into more parts numbers the spots up: a shot waits for the one on its new spot to move on, and both stay on their words', () => {
  // the cod on spot 2 and the page on spot 4; after the trim the cod's words are on spot 4 and the page's on spot 7. Read in order, the cod found spot 4 taken
  const b0 = [...said('I was out fly fishing cod', 5.9), ...said('We teach this in the AIgent Academy', 12)], b1 = [...said('I was out fly fishing cod', 5.2), ...said('We teach this in the AIgent Academy', 10.9)];
  const cod = { clip: 'cod', at: 6.2 }, page = { clip: 'page', at: 12.0 }; cod.anchor = BA.mark(cod, b0); page.anchor = BA.mark(page, b0);
  const r = BA.follow({ 2: cod, 4: page }, [{ n: 2, start: 3, end: 5 }, { n: 4, start: 5, end: 8 }, { n: 7, start: 10.5, end: 14 }], b1);
  assert.deepStrictEqual(Object.entries(r.slots).map(([k, v]) => [+k, v.clip, v.at, v.offset]), [[4, 'cod', 5.5, 0.5], [7, 'page', 10.9, 0.4]]);
  // two shots that want each other's spots both stay: nothing is lost
  const x = { clip: 'x', at: 1, anchor: { say: 'was out fly', nth: 1, delta: 0 } }, y = { clip: 'y', at: 5.6, anchor: { say: 'i was out', nth: 1, delta: -4.3 } };
  assert.deepStrictEqual(Object.keys(BA.follow({ 2: x, 4: y }, [{ n: 2, start: 0, end: 5 }, { n: 4, start: 5, end: 8 }], b1).slots).map(Number), [2, 4]);
});
await t('a title pinned to words lands on them after the trim too, and so does a page card, which is a shot', async () => {
  const WE = (await import('module')).createRequire(import.meta.url)('../kit/word-edits.cjs'), edits = { ...WE.EMPTY(), titles: [{ say: 'fly fishing cod', effect: ['titleBuild:word'] }] };
  const at = words => { const caps = { flips: [] }; WE.applyCaptions(caps, edits, words); return caps.flips.find(f => f.mode === 7).start; };
  assert.deepStrictEqual([at(before), at(after)], [6.53, 5.79], 'on "fly" before and after the 0.74 s that went');
});
await t('the whole path on a draft folder: after a pause is trimmed, the cod, the Skool capture and a pinned title start on their words in the cut that is rendered', async () => {
  // the words of the take on its own clock (build/words.json), read as every draft reads them (kit/spoken.cjs), with the spots and inserts the render gets (kit/studio/lane.mjs)
  const { mkdtempSync, writeFileSync, rmSync } = await import('fs'), { tmpdir } = await import('os'), req = (await import('module')).createRequire(import.meta.url), SPK = req('../kit/spoken.cjs'), WE = req('../kit/word-edits.cjs'), LANE = await import('../kit/studio/lane.mjs');
  const build = mkdtempSync(join(tmpdir(), 'broll-anchor-')), take = [...said('with just my radio and our business kept growing the whole time', 1.5), ...said('I was out fly fishing cod', 5.63), ...said('We teach this and more in the AIgent Academy on Skool', 9.4)];
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'clip-001.mp4': take.map(w => [w.start, w.end, w.word]) }));
  try {
    // captions as the draft groups them, on the reel's clock; the trim takes 0.5 s of the pause before "I was out" out of the cut
    const caps = words => ({ flips: [[0, 12], [12, 18], [18, 22], [22, 29]].map(([a, z]) => ({ mode: 0, start: words[a].start, end: words[z - 1].end, text: words.slice(a, z).map(w => w.word).join(' ') })) });
    // two parts (the lines picked); the trim cuts the first in two, so the spots are numbered up: the cod goes from spot 1 to 2 while the page on 2 goes on to 3
    const cut0 = { segs: [{ file: 'clip-001.mp4', in: 0, out: 8 }, { file: 'clip-001.mp4', in: 9.2, out: 14 }] }, cut1 = { segs: [{ file: 'clip-001.mp4', in: 0, out: 5.1 }, { file: 'clip-001.mp4', in: 5.6, out: 8 }, { file: 'clip-001.mp4', in: 9.2, out: 14 }] };
    const w0 = SPK.timeline(cut0.segs, build), w1 = SPK.timeline(cut1.segs, build), at = (w, x, k = 0) => w.filter(q => q.word === x)[k].start, b0 = LANE.spots(cut0, caps(w0)), b1 = LANE.spots(cut1, caps(w1));
    assert.ok(Math.abs(at(w1, 'fly') - (at(w0, 'fly') - 0.5)) < 0.01 && b1.length === b0.length + 1, 'the trim moved the words after it 0.5 s earlier, and the spots after it are numbered up');
    // placed on the first draft as fill_slot does it: at a time in its spot, marked with the words said there
    const put = (clip, t) => { const bt = b0.find(x => t >= x.start && t < x.end), sl = { clip, place: clip === 'page' ? 'top' : 'full', offset: +(t - bt.start).toFixed(2), at: +t.toFixed(2) }; sl.anchor = BA.mark(sl, w0); return [bt.n, sl]; };
    const slots = Object.fromEntries([put('cod', at(w0, 'out') - 0.1), put('page', at(w0, 'the', 1))]);
    const clipOf = id => (id === 'page' ? { id, kind: 'image', from: { what: 'page' }, name: 'The AIgent Academy', sourceUrl: 'https://www.skool.com/the-aigent-academy' } : { id, kind: 'image' });
    const ins = s => Object.fromEntries(LANE.inserts(s, b1, clipOf, c => c.id).map(x => [x.clip, x])), was = ins(slots), now = ins(BA.follow(slots, b1, w1).slots);
    assert.ok(!was.cod || Math.abs(was.cod.at - (at(w1, 'out') - 0.1)) > 0.3, 'without following its words the cod is off them after the trim (Loop 4d)');
    assert.deepStrictEqual([now.cod.at, now.page.at], [+(at(w1, 'out') - 0.1).toFixed(2), +at(w1, 'the', 1).toFixed(2)], 'both shots follow their spoken anchors');
    assert.deepStrictEqual([now.page.file, now.page.place], ['page','top'], 'the capture and its placement survive the trim');
    if (process.env.STUDIO_MODE === 'gated') {
      assert.equal(now.page.page.name, 'The AIgent Academy', 'legacy capture keeps its page card');
    } else {
      assert.equal(now.page.fit, 'whole', 'the editor keeps the whole captured image');
      assert.equal(now.page.page, undefined, 'the captured pixels reach the render');
    }
    // a title pinned to "fly fishing cod" (the plan's titles are pinned the same way, kit/studio/beat-plan.mjs editsOf) starts on "fly" in the trimmed cut
    const c1 = caps(w1); WE.applyCaptions(c1, { ...WE.EMPTY(), titles: [{ say: 'fly fishing cod', effect: ['titleBuild:word'] }] }, w1); assert.strictEqual(c1.flips.find(f => f.mode === 7).start, at(w1, 'fly'));
  } finally { rmSync(build, { recursive: true, force: true }); }
});
await t('it is wired in: a shot is marked when it is placed, and every draft takes the shots along', () => {
  const src = readFileSync(join(ROOT, 'kit/studio/broll-api.mjs'), 'utf8'); assert.ok(src.includes('BA.mark(b.slots[n], saidIn(s.job))') && src.includes('BA.follow(j.slots, d.beats, saidIn(job))'));
});
console.log(`\nb-roll on its words: ${n} tests passed`);
