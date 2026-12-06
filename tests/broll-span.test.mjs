// A B-roll slot may run over the spots after its own (fleet 8, 42: the band clip from 12.98 to 16.18 s was cut at the 13.94 s spot edge, so it
// was placed as two slots of one clip, the second starting 0.96 s in). span: true on a slot (kit/studio/lane.mjs): one insert, one continuous clip,
// until the next filled slot, the end of the clip or the end of the reel. Without it nothing changes. It stays on its words after a new cut.
// Run: node tests/broll-span.test.mjs   (no server, no Chrome)
import assert from 'assert';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), LANE = await import('../kit/studio/lane.mjs'), BA = await import('../kit/studio/broll-anchor.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const spot = (k, a, b) => ({ n: k, start: a, end: b, seconds: +(b - a).toFixed(2) }), bts = [spot(1, 0, 3), spot(2, 3, 6), spot(3, 6, 9), spot(4, 9, 12)];
const clipOf = id => ({ id, kind: id === 'still' ? 'image' : 'video', seconds: id === 'short' ? 4 : 20 }), pathOf = c => `/x/${c.id}.mp4`;
const ins = slots => LANE.inserts(slots, bts, clipOf, pathOf).map(x => [x.clip, x.at, x.dur, x.in]);

await t('without span a slot is held to its spot, as before', () => {
  assert.deepStrictEqual(ins({ 2: { clip: 'band', offset: 0.5, dur: 6 } }), [['band', 3.5, 2.5, 0]]);
  assert.deepStrictEqual(LANE.timing({ offset: 0.5, dur: 6 }, bts[1], clipOf('band')), LANE.timing({ offset: 0.5, dur: 6 }, bts[1], clipOf('band'), { slots: {}, beats: bts }));
});
await t('a span slot is one insert over the next spots, one continuous clip, up to the next filled slot', () => {
  assert.deepStrictEqual(ins({ 1: { clip: 'band', offset: 0.5, span: true }, 4: { clip: 'other', offset: 0.2 } }), [['band', 0.5, 8.7, 0], ['other', 9.2, 2.8, 0]]);
  assert.deepStrictEqual(ins({ 2: { clip: 'band', offset: 0.2, in: 1.5, span: true } }), [['band', 3.2, 8.8, 1.5]], 'to the end of the reel, from where the clip comes in');
});
await t('it ends with its clip, and a length set by hand still wins', () => {
  assert.deepStrictEqual(ins({ 1: { clip: 'short', offset: 0.5, span: true } }), [['short', 0.5, 4, 0]]);
  assert.deepStrictEqual(ins({ 1: { clip: 'band', offset: 0.5, span: true, dur: 5 } }), [['band', 0.5, 5, 0]]);
});
await t('no spot under a span slot is filled again by the picker', () => {
  const lane = { slots: { 1: { clip: 'band', offset: 0.5, span: true } }, beats: bts };
  assert.deepStrictEqual(bts.map(b => LANE.spanOver(lane, b, clipOf)), [null, 1, 1, 1]);
  assert.deepStrictEqual(bts.map(b => LANE.spanOver({ ...lane, slots: { 1: { clip: 'short', offset: 0.5, span: true } } }, b, clipOf)), [null, 1, null, null], 'a short clip leaves the later spots free');
  assert.deepStrictEqual(bts.map(b => LANE.spanOver({ slots: { 1: { clip: 'band', offset: 0.5 } }, beats: bts }, b, clipOf)), [null, null, null, null]);
});
await t('after a new cut it stays on its words and still runs to the next slot', () => {
  const said = (text, from) => text.split(' ').map((word, i) => ({ start: +(from + i * 0.3).toFixed(2), end: +(from + i * 0.3 + 0.25).toFixed(2), word }));
  const before = said('the band runs over two spots here', 0.5), after = said('the band runs over two spots here', 3.4); // a pause before it, trimmed in the other direction
  const band = { clip: 'band', place: 'full', at: 0.5, offset: 0.5, span: true }; band.anchor = BA.mark(band, before);
  const r = BA.follow({ 1: band, 4: { clip: 'other', offset: 0.2, at: 9.2 } }, bts, after);
  assert.ok(r.slots[2] && r.slots[2].span === true && r.slots[2].at === 3.4, JSON.stringify(r.slots));
  assert.deepStrictEqual(LANE.inserts(r.slots, bts, clipOf, pathOf).map(x => [x.clip, x.at, x.dur]), [['band', 3.4, 5.8], ['other', 9.2, 2.8]]);
});
await t('it is wired in: fill_slot and the slot API take span, the list shows its real length, and the picker leaves its spots alone', () => {
  const mcp = readFileSync(join(ROOT, 'kit/mcp.mjs'), 'utf8'), api = readFileSync(join(ROOT, 'kit/studio/broll-api.mjs'), 'utf8');
  assert.ok(/span: \{ type: 'boolean'/.test(mcp) && /'\/api\/broll\/slot', \{[^}]*span: a\.span/.test(mcp), 'the agent tool');
  assert.ok(api.includes("bad('span: true or false')") && /LANE\.timing\(sl, bt, c, \{ slots: b\.slots, beats: d\.beats \}\)/.test(api), 'the API keeps it, and list_broll times it on the lane');
  assert.ok(api.includes('LANE.spanOver(') && api.includes('!spanned(bt)') && api.includes('underOf(bt, d.beats) || spanned(bt)'), 'the picker skips the spots a span slot runs over');
});
console.log(`\nb-roll span: ${n} tests passed`);
