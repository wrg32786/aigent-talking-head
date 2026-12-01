// Credits for free-library B-roll (kit/studio/broll.mjs credits and creditsJson, kit/publish-kit.mjs creditBlock):
// one line per find with where it is used, a "Credit required when you post" block for CC BY, credits.json with the
// same facts, and the publish kit's copy carrying that block.
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const TMP = mkdtempSync(join(tmpdir(), 'credits-test-'));
process.env.STUDIO_DIR = join(TMP, 'state');
const BR = await import('../kit/studio/broll.mjs');
const PK = await import('../kit/publish-kit.mjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

const by = { id: 'a', name: 'Mountain lake', source: 'commons', extId: '99', author: { name: 'Jane Doe' }, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Lake.jpg', license: { id: 'cc-by', name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0' }, query: 'mountain lake', checkedAt: '2026-11-29T10:00:00Z', by: 'agent:claude' };
const cc0 = { id: 'b', name: 'Desert road', source: 'openverse', extId: 'x1', author: { name: 'A B' }, sourceUrl: 'https://flickr.com/x', license: { id: 'cc0', name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' }, by: 'studio' };
const mine = { id: 'c', name: 'my clip', source: 'upload', license: { name: 'Your own footage', url: null } };

await ok('credits.txt: one line per find in the spec form with Used at, and a CC BY block of its own', () => {
  const t = BR.credits([by, cc0, mine], 'job1', { at: { a: 12.4, b: 65 } });
  assert.ok(t.includes('"Mountain lake" by Jane Doe (https://commons.wikimedia.org/wiki/File:Lake.jpg), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0). Used at 0:12.'), t);
  assert.ok(t.includes('"Desert road" by A B (https://flickr.com/x), CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). Used at 1:05.'));
  const blk = t.slice(t.indexOf(BR.CREDIT_HEAD)); assert.ok(t.includes(BR.CREDIT_HEAD)); assert.ok(blk.includes('Mountain lake') && !blk.includes('Desert road'), 'only CC BY in the block');
  assert.ok(t.includes('my clip (upload)'), 'other clips keep their old lines');
  assert.ok(!/\u2014/.test(t));
});

await ok('no free-library find: credits.txt is as before (no block, no rights line)', () => {
  const t = BR.credits([mine], 'job1'); assert.ok(!t.includes(BR.CREDIT_HEAD)); assert.ok(!/may need more rights/.test(t));
});

await ok('credits.json: the same facts, machine readable, with the license, who picked it and the block', () => {
  const j = BR.creditsJson([by, cc0], 'job1', { at: { a: 12.4 } });
  assert.strictEqual(j.items.length, 2); assert.strictEqual(j.items[0].creditRequired, true); assert.strictEqual(j.items[1].creditRequired, false);
  assert.strictEqual(j.items[0].at, 12.4); assert.strictEqual(j.items[0].by, 'agent:claude'); assert.strictEqual(j.items[0].license.id, 'cc-by');
  assert.strictEqual(j.block.length, 1); assert.ok(j.block[0].startsWith('"Mountain lake"'));
});

await ok('the publish kit finds the block beside the reel and puts it in the copy text', () => {
  const job = join(TMP, 'jobs', 'job1'); mkdirSync(job, { recursive: true });
  writeFileSync(join(job, 'credits.json'), JSON.stringify(BR.creditsJson([by], 'job1')));
  const block = PK.creditBlock(join(job, 'reel.mp4')); assert.strictEqual(block.length, 1);
  const copy = PK.copyOf({ title: 'Lake day', description: 'A walk.' }); copy.credits = block;
  const txt = PK.copyText(copy); assert.ok(txt.includes('Credit required when you post')); assert.ok(txt.includes('Jane Doe'));
  assert.deepStrictEqual(PK.creditBlock(join(TMP, 'nowhere', 'r.mp4')), []);
});

rmSync(TMP, { recursive: true, force: true });
console.log(`credits: ${n} ok`);
