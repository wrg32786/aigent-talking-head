// A B-roll slot can cut in and out plain (fleet 50): the reference slot's moves rode onto any clip placed on that beat (a slide on the red page,
// a zoom entrance halfway through the grey drain), and Will stripped them for the whole job (cut.json brollPlainCuts). Ported per slot:
// plain: true on a slot (kit/studio/lane.mjs inserts) leaves out the reference slot's effects, takeover, entrance type and layer; its border
// and where it came from stay. A slot without it keeps them as before. The agent sets it with fill_slot; the slot API takes it.
// Run: node tests/broll-plain.test.mjs   (no server, no Chrome)
import assert from 'assert';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), LANE = await import('../kit/studio/lane.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const ref = k => ({ n: k, start: k * 3, end: k * 3 + 2, kind: 'full', fx: [{ fx: 'slide', side: 'left' }], takeover: true, type: 'zoom', layer: 'behind', border: { color: '#ffffff', w: 6 }, src: { stage: 'plan' } });
const spot = k => ({ n: k, start: k * 3, end: k * 3 + 3, seconds: 3, ref: { slot: ref(k) } }), bts = [spot(1), spot(2)];
const clipOf = id => ({ id, kind: 'video', seconds: 10 }), pathOf = c => `/x/${c.id}.mp4`;
await t('a plain slot cuts in and out: none of the reference slot\'s moves, its border and source kept', () => {
  const [a, b] = LANE.inserts({ 1: { clip: 'drain', plain: true }, 2: { clip: 'page' } }, bts, clipOf, pathOf);
  assert.deepStrictEqual(['fx', 'takeover', 'type', 'layer'].map(k => a[k]), [undefined, undefined, undefined, undefined], JSON.stringify(a));
  assert.deepStrictEqual([a.slot, a.border, a.src], [1, { color: '#ffffff', w: 6 }, { stage: 'plan' }]);
  assert.deepStrictEqual([b.fx, b.takeover, b.type, b.layer], [[{ fx: 'slide', side: 'left' }], true, 'zoom', 'behind'], 'a slot without it is as before');
});
await t('the agent and the slot API can set it', () => {
  const api = readFileSync(join(KIT, 'studio', 'broll-api.mjs'), 'utf8'), mcp = readFileSync(join(KIT, 'mcp.mjs'), 'utf8');
  assert.ok(/plain: true or false/.test(api) && /o\.plain \?\? \(prev\.clip === clipId && prev\.plain\)/.test(api), 'kept on the slot like span');
  assert.ok(/plain: \{ type: 'boolean'/.test(mcp) && /plain: a\.plain/.test(mcp), 'fill_slot takes it and sends it');
});
console.log(`\n${n} plain b-roll tests passed`);
