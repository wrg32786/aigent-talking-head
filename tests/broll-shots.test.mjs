// The B-roll step's shot list (kit/studio/shots.mjs, kit/studio/web/src/ShotRow.jsx, POST /api/broll/shot):
// a removed shot stays removed when a new draft numbers the spots again (it is kept by time), Swap offers the clip
// that was on before and the plan's other picks with their source and license, and the rows have Swap and Remove,
// Put back on a removed one, no "Use it" and no terminal text.
import assert from 'assert';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SH = await import('../kit/studio/shots.mjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

await ok('a removed shot is found again by its time after the spots are numbered again', () => {
  const j = { removed: [{ start: 4.2, end: 6.8, clip: 'c1' }] };
  assert.ok(SH.removedAt(j, { n: 3, start: 4.2, end: 6.8 }));
  assert.ok(SH.removedAt(j, { n: 5, start: 4.0, end: 7.0 }), 'a re-draft moved it a little and renumbered it');
  assert.strictEqual(SH.removedAt(j, { n: 3, start: 9, end: 11 }), null, 'another shot is not removed');
  assert.strictEqual(SH.removedAt({}, { start: 1, end: 2 }), null);
});

await ok('Swap choices: the clip that was on first, then the plan\'s other picks, three at most, never the clip that is on', () => {
  const byId = { a: { id: 'a', name: 'Lake photo', source: 'commons', kind: 'image', license: { name: 'CC BY 4.0' }, author: { name: 'Jane' } }, card: { id: 'card', name: 'Key words', source: 'agent' } };
  const rs = { alt: [{ type: 'list', card: { kind: 'list', items: ['a', 'b'] } }, { type: 'icon', card: { kind: 'icon', icon: 'x' } }, { type: 'counter', card: { kind: 'counter', to: 3 } }] };
  const alts = SH.altOf({ clip: 'a', alt: ['card'] }, rs, byId, c => c.kind + ' card');
  assert.strictEqual(alts.length, 3); assert.strictEqual(alts[0].clip, 'card'); assert.strictEqual(alts[1].type, 'List'); assert.ok(!alts.some(x => x.clip === 'a'));
  assert.strictEqual(SH.srcLine(byId.a), 'Wikimedia Commons, CC BY 4.0, by Jane'); assert.strictEqual(SH.srcLine(byId.card), null);
  assert.deepStrictEqual(SH.keepAlt({ clip: 'a', alt: ['card'] }, 'card'), ['a'], 'after a swap the old clip is the first way back');
});

await ok('badges: a library find says Photo or Stock clip, a made card says its kind, your own clip says so', () => {
  assert.strictEqual(SH.typeLabel({ type: 'counter' }, { source: 'agent' }), 'Counter');
  assert.strictEqual(SH.typeLabel({ type: 'kinetic' }, { source: 'openverse', kind: 'image' }), 'Photo');
  assert.strictEqual(SH.typeLabel({ type: 'clip' }, { source: 'pexels', kind: 'video' }), 'Stock clip');
  assert.strictEqual(SH.typeLabel({ type: 'clip' }, { source: 'upload', kind: 'video' }), 'Your clip');
});

await ok('the rows: Swap and Remove on every shot, Put back on a removed one, labelled buttons, no "Use it"', () => {
  const src = readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', 'ShotRow.jsx'), 'utf8');
  for (const l of ['label="Swap"', 'label="Remove"', 'label="Put back"', 'label="Something else"']) assert.ok(src.includes(l), l);
  assert.ok(!/Use it/.test(src), 'nothing on the default path says Use it');
  assert.strictEqual((src.match(/<Button /g) || []).length, (src.match(/<Button [^>]*(label=)/g) || []).length, 'every button has a label');
  assert.ok(/aria-label=\{`Remove the shot/.test(src) && /aria-label=\{`Swap the shot/.test(src), 'buttons say which shot they act on');
});

await ok('no terminal text in the shot list, in the source or the built page', () => {
  const src = readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', 'ShotRow.jsx'), 'utf8'), strings = src.match(/(['"`])(?:(?!\1).)*\1|>[^<{}]+</g) || [];
  for (const s of strings) assert.ok(!/\bnpm |\bnode |\$ /.test(s), 'terminal text: ' + s);
  const app = readFileSync(join(ROOT, 'kit', 'studio', 'public', 'assets', 'app.js'), 'utf8'), i = app.indexOf('We added');
  assert.ok(i >= 0, 'the built page has the shot list'); const near = app.slice(Math.max(0, i - 3000), i + 3000);
  assert.ok(!/["'`](?:npm|node) [a-z]/.test(near), 'no command near the shot list in the bundle');
});

console.log(`broll-shots: ${n} ok`);
