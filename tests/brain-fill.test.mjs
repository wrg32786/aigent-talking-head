// Where a brain shot's picture comes from (kit/studio/brain-fill.mjs): the stage order, offline with no wait, the
// agent asked without waiting, Studio's own search with its strict bar, the built-in floor, and a late pick that
// replaces the built-in and keeps it for Swap. Nothing here touches the network or Chrome.
import assert from 'assert';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const TMP = mkdtempSync(join(tmpdir(), 'brain-fill-test-'));
process.env.STUDIO_DIR = join(TMP, 'state');
const FILL = await import('../kit/studio/brain-fill.mjs');
const FL = await import('../kit/studio/freelib.mjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

const BUILT = { id: 'card1', source: 'agent' };
const shot = (o = {}) => ({ beat: 3, kind: 'photo', query: 'mountain lake', card: { kind: 'kinetic', words: ['lake'] }, ...o });
const hit = { provider: 'openverse', extId: 'a1', title: 'Mountain lake at dawn', tags: ['lake', 'mountain'], license: { id: 'cc0' } };
const ctx = (o = {}) => ({ online: true, agentLive: false, autoSearch: true, builtin: async () => BUILT, deps: { keyOf: () => null },
  search: async () => [hit], verify: async r => ({ ok: true, license: r.license, result: r }), fetchAsset: async r => ({ id: 'found-' + r.extId, source: r.provider }), ...o });

await ok('stage order: a Vault item over the bar wins before any search', async () => {
  const item = { id: 'v1', file: 'items/v1/lake.jpg', name: 'mountain lake', kind: 'image', tags: ['mountain', 'lake'], rights: 'mine', addedAt: new Date().toISOString(), width: 1080, height: 1920 };
  let searched = 0;
  const brief = { subject: 'mountain lake', shot: 'photo', things: ['mountain', 'lake'], seconds: 3, line: 'we hiked to a mountain lake' };
  const r = await FILL.resolve(shot({ brief }), ctx({ items: [item], search: async () => { searched++; return [hit]; } }));
  assert.strictEqual(r.stage, 'vault', JSON.stringify(r.tried)); assert.strictEqual(r.item.id, 'v1'); assert.strictEqual(searched, 0);
  const weak = await FILL.resolve(shot({ brief: { ...brief, subject: 'desert road', things: ['desert', 'road'], line: 'the desert road' } }), ctx({ items: [item] }));
  assert.strictEqual(weak.tried[0].stage, '1'); assert.strictEqual(weak.stage, 'search', 'a Vault miss goes on to the search');
});

await ok('no agent, network up: Studio\'s own search places a find that passes the two-stem bar and the license check', async () => {
  const r = await FILL.resolve(shot(), ctx());
  assert.strictEqual(r.stage, 'search'); assert.strictEqual(r.item.id, 'found-a1');
  assert.deepStrictEqual(r.tried.map(t => t.stage), ['1', '2b']);
});

await ok('the strict bar: one matching word, a match in the tags only, people, or a refused license leave the built-in', async () => {
  for (const o of [{ search: async () => [{ ...hit, title: 'lake', tags: [] }] }, { search: async () => [{ ...hit, title: 'roadside shrine' }] }, { search: async () => [{ ...hit, tags: ['lake', 'mountain', 'woman'] }] }, { verify: async () => ({ ok: false, why: 'CC BY-SA' }) }, { search: async () => [{ ...hit, url: 'https://evil.example.com/a.jpg' }] }]) {
    const r = await FILL.resolve(shot(), ctx(o)); assert.strictEqual(r.stage, 'builtin'); assert.strictEqual(r.item, BUILT);
  }
});

await ok('a download that fails is one find lost: the next result is tried', async () => {
  const two = [hit, { ...hit, extId: 'a2' }];
  const r = await FILL.resolve(shot(), ctx({ search: async () => two, fetchAsset: async x => { if (x.extId === 'a1') throw new Error('download failed'); return { id: 'found-' + x.extId, source: x.provider }; } }));
  assert.strictEqual(r.stage, 'search'); assert.strictEqual(r.item.id, 'found-a2');
});

await ok('a find already placed on another shot of this video is skipped: the next result is taken', async () => {
  const two = [hit, { ...hit, extId: 'a2' }], deps = { keyOf: () => null, findByExt: (p, id) => (id === 'a1' ? { id: 'found-a1' } : null) };
  const r = await FILL.resolve(shot(), ctx({ search: async () => two, deps, used: new Set(['found-a1']) }));
  assert.strictEqual(r.item.id, 'found-a2');
  const free = await FILL.resolve(shot(), ctx({ search: async () => two, deps, used: new Set() })); assert.strictEqual(free.item.id, 'found-a1');
});

await ok('offline: stage 2 is skipped with no wait and the built-in is placed', async () => {
  let searched = 0; const t0 = Date.now();
  const r = await FILL.resolve(shot(), ctx({ online: false, search: async () => { searched++; return []; } }));
  assert.ok(Date.now() - t0 < 50); assert.strictEqual(searched, 0); assert.strictEqual(r.stage, 'builtin');
  assert.ok(r.tried.some(t => t.stage === '2' && t.why === 'offline'));
});

await ok('an agent is live: it is asked, nothing waits for it, and the built-in stands meanwhile', async () => {
  const asked = []; let searched = 0;
  const r = await FILL.resolve(shot(), ctx({ agentLive: true, askAgent: s => asked.push(s.beat), search: async () => { searched++; return [hit]; } }));
  assert.strictEqual(r.stage, 'builtin'); assert.strictEqual(r.research, 'asked'); assert.deepStrictEqual(asked, [3]); assert.strictEqual(searched, 0);
});

await ok('autoSearch off: no search without an agent', async () => {
  let searched = 0; const r = await FILL.resolve(shot(), ctx({ autoSearch: false, search: async () => { searched++; return [hit]; } }));
  assert.strictEqual(r.stage, 'builtin'); assert.strictEqual(searched, 0);
});

await ok('a slow library is cut off at the timeout and the built-in is placed', async () => {
  const r = await FILL.resolve(shot(), ctx({ timeoutMs: 50, search: () => new Promise(() => {}) }));
  assert.strictEqual(r.stage, 'builtin'); assert.ok(r.tried.some(t => /no answer/.test(t.why || '')));
});

await ok('a drawn shot that does not want footage never searches', async () => {
  let searched = 0; const r = await FILL.resolve(shot({ kind: 'counter' }), ctx({ search: async () => { searched++; return [hit]; } }));
  assert.strictEqual(r.stage, 'builtin'); assert.strictEqual(searched, 0);
});

await ok('a late research pick replaces the built-in and keeps it first in alt for Swap', () => {
  const s = FILL.landLate({ clip: 'card1', place: 'full', alt: ['x'] }, 'found-a1');
  assert.strictEqual(s.clip, 'found-a1'); assert.deepStrictEqual(s.alt, ['card1', 'x']); assert.strictEqual(s.place, 'full');
  assert.deepStrictEqual(FILL.landLate(null, 'f').alt, []);
});

await ok('footageFor: story and claim lines with 2 concrete words want footage; numbers, lists, how-to and contrast stay drawn', () => {
  const nq = t => t.split(' ').filter(w => w.length > 3).join(' ');
  assert.deepStrictEqual(FILL.footageFor({ cls: 'story', layout: 'cutaway', fill: { card: {} } }, 'we drove across the desert highway', nq), { kind: 'photo', query: 'drove across desert' });
  assert.strictEqual(FILL.footageFor({ cls: 'story', layout: 'takeover', fill: {} }, 'desert highway sunset', nq).kind, 'clip');
  for (const cls of ['number', 'list', 'howto', 'contrast']) assert.strictEqual(FILL.footageFor({ cls, fill: {} }, 'desert highway sunset', nq), null, cls);
  assert.strictEqual(FILL.footageFor({ cls: 'story', fill: { clip: 'v1' } }, 'desert highway', nq), null, 'a Vault clip already fills it');
  assert.strictEqual(FILL.footageFor({ cls: 'story', fill: {} }, 'so yeah', nq), null, 'nothing concrete to search');
});

await ok('get_broll_research lists only footage shots, the libraries usable now, and the license rules in two lines', () => {
  const r = FILL.research([shot(), shot({ beat: 4, kind: 'counter' }), shot({ beat: 5, kind: 'clip' })], { type: 'story', deps: { keyOf: id => (id === 'pixabay' ? 'k' : null) } });
  assert.deepStrictEqual(r.beats.map(b => [b.beat, b.kind]), [[3, undefined], [5, undefined]], 'a clip comes first for each');
  assert.strictEqual(r.rules.length, 2); assert.strictEqual(r.contentType, 'story');
  assert.deepStrictEqual(r.providers.photo, ['openverse', 'commons', 'nasa', 'pixabay']); assert.deepStrictEqual(r.providers.video, ['pixabay', 'commons', 'nps', 'nasa']);
  assert.deepStrictEqual(r.stock.set, ['pixabay']); assert.strictEqual(r.stock.warning, null);
  assert.ok(!JSON.stringify(r).includes('"k"'));
  const none = FILL.research([shot()], { deps: { keyOf: () => null } });
  assert.deepStrictEqual(none.stock.set, []);
  assert.match(none.stock.warning, /720p/);
  assert.match(none.stock.setup, /pexels\.com\/api/);
});

await ok('the provider order follows the spec: no-key first; Pixabay leads video only with a key', () => {
  assert.deepStrictEqual(FL.usable('video', { keyOf: () => null }), ['commons', 'nps', 'nasa']);
  assert.deepStrictEqual(FL.usable('photo', { keyOf: () => null }), ['openverse', 'commons', 'nasa']);
});

rmSync(TMP, { recursive: true, force: true });
console.log(`brain-fill: ${n} ok`);
