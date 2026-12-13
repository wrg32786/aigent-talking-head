// B-roll placed by time (take 3A 12-13): one long piece had 4 spots for 3 clips at fixed times, so each B-roll edge needed a word
// cut and a new draft. pins (kit/studio/lane.mjs spots) are times a clip was placed at: a spot starts exactly there, not moved to a
// caption end; placeAt gives the spot, the offset in it and span when the clip runs past the spot's end.
// Also: a plan answer from the beat plan carries its lines (a loop that rebuilt its decisions from the reply lost them after round 0).
// Run: node tests/broll-at.test.mjs   (no server, no Chrome)
import assert from 'assert';
import { mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
delete process.env.STUDIO_MODE;
const LANE = await import('../kit/studio/lane.mjs'), { ROOT } = await import('../kit/studio/core.mjs'), { plan } = await import('../kit/studio/beat-plan.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

// one 24 s piece, a caption every 1.5 s
const cut = { segs: [{ in: 0, out: 24 }] }, caps = { flips: Array.from({ length: 16 }, (_, i) => ({ start: i * 1.5, end: i * 1.5 + 1.4, text: 'word' + i, mode: 0 })) };
const clipOf = id => ({ id, kind: 'video', seconds: 20 }), pathOf = c => `/x/${c.id}.mp4`;
const want = [['a', 2.2, 2.5], ['b', 5, 4], ['c', 15.6, 3]]; // three clips at fixed times: a and b in one spot without pins, b runs over a spot edge

await t('pins: a spot starts exactly at each time a clip was placed, not at the nearest caption end', () => {
  const sp = LANE.spots(cut, caps, { pins: want.map(w => w[1]) });
  for (const [, at] of want) assert.ok(sp.some(s => s.start === at), `a spot starts at ${at}: ${JSON.stringify(sp.map(s => [s.start, s.end]))}`);
  assert.deepStrictEqual(LANE.spots(cut, caps).map(s => [s.start, s.end]), LANE.spots(cut, caps, { pins: [] }).map(s => [s.start, s.end]), 'no pins: as before');
});
await t('three clips at their own times on one long piece: each one insert at its time, for its length', () => {
  const sp = LANE.spots(cut, caps, { pins: want.map(w => w[1]) }), slots = {};
  for (const [clip, at, dur] of want) { const p = LANE.placeAt(sp, at, dur); assert.ok(p && !slots[p.beat], `its own spot: ${JSON.stringify(p)}`); slots[p.beat] = { clip, place: 'full', offset: p.offset, dur, ...(p.span ? { span: true } : {}) }; }
  assert.deepStrictEqual(LANE.inserts(slots, sp, clipOf, pathOf).map(x => [x.file.slice(3, 4), x.at, x.dur]), want);
});
await t('placeAt: the spot a time falls in, the offset in it, span only past its end', () => {
  const sp = [{ n: 1, start: 0, end: 5 }, { n: 2, start: 5, end: 8 }];
  assert.deepStrictEqual(LANE.placeAt(sp, 5, 2), { beat: 2, offset: 0 });
  assert.deepStrictEqual(LANE.placeAt(sp, 3.5, 3), { beat: 1, offset: 3.5, span: true });
  assert.strictEqual(LANE.placeAt(sp, 9, 1), null);
});
await t('beat plan: a plan answer carries its lines', () => {
  const job = 'broll-at-' + randomUUID(), dir = join(ROOT, 'jobs', job); mkdirSync(dir, { recursive: true });
  try {
    const skill = 'video-ai-skills/designing-with-type/SKILL.md', line = { n: 1, said: 'Look again', start: 0, end: 4 };
    const r = plan({ job, drafted: { at: Date.now() + 1000 } }, [line], { skills: [skill], beats: [{ n: 1, skill, source: 'transition:cut', why: 'Hold on the speaker.' }] });
    assert.ok(r.plan, 'the plan is saved'); assert.deepStrictEqual(r.lines, [line], 'the lines come back with it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
console.log(`\n${n} b-roll by time tests passed`);
