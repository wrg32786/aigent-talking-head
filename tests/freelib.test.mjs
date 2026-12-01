// Free-library sourcing (kit/studio/freelib.mjs): recorded answers per provider (tests/fixtures/freelib; Openverse,
// Commons and NASA recorded from the live APIs on 29 Nov 2026, Pixabay and Pexels written in their API shape since
// they need a key). No network: every request goes to a fake fetch that serves the fixtures and logs the URL.
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TMP = mkdtempSync(join(tmpdir(), 'freelib-test-'));
process.env.STUDIO_DIR = join(TMP, 'state');
const FL = await import('../kit/studio/freelib.mjs');
const fx = n => JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'freelib', n + '.json'), 'utf8'));
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

// a fake fetch: answers by URL, logs every call
function fake(routes) {
  const calls = [];
  const f = async (url, o = {}) => { calls.push({ url: String(url), headers: o.headers || {} });
    for (const [re, body] of routes) if (re.test(String(url))) { const b = typeof body === 'function' ? body(String(url)) : body;
      if (b instanceof Uint8Array) return { ok: true, status: 200, body: new Blob([b]).stream(), json: async () => { throw new Error('not json'); } };
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(b)), body: null }; }
    return { ok: false, status: 404, json: async () => ({}) }; };
  f.calls = calls; return f;
}
const KEYS = { pixabay: 'PIXKEY123', pexels: 'PEXKEY456' };
const deps = (fetchImpl, extra = {}) => ({ fetchImpl, keyOf: id => KEYS[id] || null, cacheDir: join(TMP, 'cache-' + Math.random().toString(36).slice(2)), ...extra });

await ok('license ids: CC0, PD, PDM and CC BY are allowed; BY-SA, NC, ND, all rights reserved and unknown are not', () => {
  for (const [raw, id] of [['cc0', 'cc0'], ['CC0', 'cc0'], ['pdm', 'pdm'], ['Public domain', 'pd'], ['CC BY 4.0', 'cc-by'], ['CC BY 2.0', 'cc-by'], ['cc-by', 'cc-by'],
    ['CC BY-SA 4.0', 'cc-by-sa'], ['CC BY-NC 2.0', 'cc-by-nc'], ['CC BY-NC-ND 4.0', 'cc-by-nc'], ['CC BY-ND 3.0', 'cc-by-nd'], ['All rights reserved', 'all-rights-reserved'], ['', 'unknown'], ['GFDL', 'unknown']]) assert.strictEqual(FL.licenseId(raw), id, raw);
  for (const id of ['cc0', 'pd', 'pdm', 'cc-by', 'nasa', 'pixabay', 'pexels']) assert.ok(FL.allowed(id), id);
  for (const id of ['cc-by-sa', 'cc-by-nc', 'cc-by-nd', 'all-rights-reserved', 'unknown']) assert.ok(!FL.allowed(id), id);
});

await ok('Openverse: search reads license and author from the API; verify accepts CC BY and refuses BY-SA, NC, ND and unknown', async () => {
  const one = fx('openverse-one');
  const f = fake([[/\/v1\/images\/\?q=/, fx('openverse-search')], [/\/v1\/images\/[\w-]+\/$/, one]]), d = deps(f);
  const rs = await FL.search('openverse', 'mountain lake', { kind: 'photo' }, d);
  assert.ok(rs.length >= 2); assert.ok(rs.every(r => r.provider === 'openverse' && r.license && r.author));
  assert.ok(/license=cc0,pdm,by/.test(f.calls[0].url), 'the license filter is sent to the API');
  const r = rs.find(x => x.extId === one.id); const v = await FL.verify(r, d); assert.ok(v.ok, v.why); assert.strictEqual(v.license.id, 'cc-by');
  for (const lic of ['by-sa', 'by-nc', 'by-nd', 'something-new']) {
    const g = fake([[/\/v1\/images\/[\w-]+\/$/, { ...one, license: lic }]]), w = await FL.verify(r, deps(g));
    assert.ok(!w.ok, lic + ' must be refused'); assert.ok(/not one Studio may use/.test(w.why));
  }
});

await ok('Commons: the license comes from extmetadata; CC0 and CC BY pass, CC BY-SA is refused', async () => {
  const s2 = fx('commons-search2'), f = fake([[/generator=search/, s2]]), d = deps(f);
  const rs = await FL.search('commons', 'city street night', { kind: 'photo' }, d);
  const pages = Object.values(s2.query.pages);
  for (const r of rs) {
    const pg = pages.find(p => String(p.pageid) === r.extId), g = fake([[/pageids=/, { query: { pages: { [pg.pageid]: pg } } }]]), v = await FL.verify(r, deps(g));
    const short = pg.imageinfo[0].extmetadata.LicenseShortName.value;
    if (/SA/.test(short)) assert.ok(!v.ok, `${short} must be refused`); else if (!FL.peopleIn(r)) assert.ok(v.ok, `${short}: ${v.why}`);
  }
  const one = fx('commons-one'), r1 = { provider: 'commons', extId: String(Object.keys(one.query.pages)[0]), kind: 'photo' };
  const v1 = await FL.verify(r1, deps(fake([[/pageids=/, one]])));
  assert.ok(v1.ok || /people/.test(v1.why), v1.why); if (v1.ok) assert.strictEqual(v1.license.id, 'cc-by');
});

await ok('NASA: only for space, earth, flight and science words; items naming people or insignia are skipped', async () => {
  const f = fake([[/\/search\?q=/, fx('nasa-search')]]), d = deps(f);
  assert.deepStrictEqual(await FL.search('nasa', 'coffee cup', { kind: 'photo' }, d), []); assert.strictEqual(f.calls.length, 0, 'no request off topic');
  const rs = await FL.search('nasa', 'rocket launch', { kind: 'photo' }, d); assert.ok(rs.length); assert.strictEqual(f.calls.length, 1);
  assert.ok(rs.every(r => r.license.id === 'nasa'));
  const item = fx('nasa-search').collection.items[0], withCrew = { ...item, data: [{ ...item.data[0], keywords: [...item.data[0].keywords, 'astronaut'] }] };
  const g = fake([[/nasa_id=/, { collection: { items: [withCrew] } }]]), v = await FL.verify(rs[0], deps(g));
  assert.ok(!v.ok && /people/.test(v.why), 'an astronaut is a person');
});

await ok('a file host that is not the provider\'s is refused before any download', async () => {
  assert.ok(FL.hostOk('commons', 'https://upload.wikimedia.org/a.jpg')); assert.ok(!FL.hostOk('commons', 'https://evil.example.com/a.jpg'));
  assert.ok(FL.hostOk('pixabay', 'https://cdn.pixabay.com/x.mp4')); assert.ok(!FL.hostOk('pixabay', 'https://pixabay.com.evil.io/x.mp4'));
  const f = fake([]); let added = 0;
  await assert.rejects(FL.fetchAsset({ provider: 'commons', extId: '1', kind: 'photo', url: 'https://evil.example.com/a.jpg' }, {}, deps(f, { add: () => { added++; } })), /not on Wikimedia Commons/);
  assert.strictEqual(f.calls.length, 0); assert.strictEqual(added, 0);
  // a redirect that ends off the library's hosts, and a file type Studio cannot place, are refused too
  const away = async () => ({ ok: true, status: 200, url: 'https://evil.example.com/a.jpg', body: new Blob([new Uint8Array(4)]).stream() });
  await assert.rejects(FL.fetchAsset({ provider: 'commons', extId: '1', kind: 'photo', url: 'https://upload.wikimedia.org/a.jpg' }, {}, deps(away, { add: () => { added++; } })), /not on Wikimedia Commons/);
  await assert.rejects(FL.fetchAsset({ provider: 'commons', extId: '1', kind: 'photo', url: 'https://upload.wikimedia.org/a.tif' }, {}, deps(fake([[/a\.tif/, new Uint8Array(4)]]), { add: () => { added++; } })), /not a kind of file/);
  assert.strictEqual(added, 0);
});

await ok('NASA: the large file is taken before the original, for video and photo', () => {
  const v = ['a~orig.mp4', 'a~medium.mp4', 'a~large.mp4', 'a~thumb.jpg'];
  assert.strictEqual(FL.nasaPick(v, 'video'), 'a~large.mp4'); assert.strictEqual(FL.nasaPick(v.slice(0, 2), 'video'), 'a~medium.mp4'); assert.strictEqual(FL.nasaPick(['a~orig.mp4'], 'video'), 'a~orig.mp4');
  assert.ok(/~large\.jpg$/.test(FL.nasaPick(fx('nasa-asset').collection.items.map(x => x.href), 'photo'))); assert.strictEqual(FL.nasaPick([], 'video'), null);
});

await ok('a search within 24 h comes from the disk cache and makes no request; after 24 h it asks again', async () => {
  const f = fake([[/\/v1\/images\/\?q=/, fx('openverse-search')]]), cd = join(TMP, 'cache-fixed'); let now = 1e12;
  const d = deps(f, { cacheDir: cd, now: () => now });
  await FL.search('openverse', 'mountain lake', {}, d); now += 23 * 3600e3; await FL.search('openverse', 'mountain lake', {}, d);
  assert.strictEqual(f.calls.length, 1, 'second search is a cache hit');
  now += 2 * 3600e3; await FL.search('openverse', 'mountain lake', {}, d); assert.strictEqual(f.calls.length, 2, 'stale after 24 h');
});

await ok('keys are sent only to their own host, and never to the no-key libraries', async () => {
  const f = fake([[/pixabay\.com\/api\//, fx('pixabay-search')], [/api\.pexels\.com/, fx('pexels-search')], [/openverse/, fx('openverse-search')], [/commons/, fx('commons-search')], [/nasa/, fx('nasa-search')]]), d = deps(f);
  for (const p of ['pixabay', 'pexels', 'openverse', 'commons', 'nasa']) await FL.search(p, 'rocket launch lake', { kind: 'photo' }, d);
  for (const c of f.calls) {
    const h = new URL(c.url).hostname, all = c.url + JSON.stringify(c.headers);
    assert.strictEqual(all.includes(KEYS.pixabay), h === 'pixabay.com', `pixabay key at ${h}`);
    assert.strictEqual(all.includes(KEYS.pexels), h === 'api.pexels.com', `pexels key at ${h}`);
  }
  await assert.rejects(FL.search('pixabay', 'x y', {}, deps(f, { keyOf: () => null })), /key/);
});

await ok('people: a result whose title or tags name a person is flagged and refused by Studio\'s own pick', async () => {
  const f = fake([[/pixabay\.com\/api\//, fx('pixabay-search')]]), rs = await FL.search('pixabay', 'lake', {}, deps(f));
  assert.strictEqual(rs.find(r => r.extId === '102').people, true); assert.strictEqual(rs.find(r => r.extId === '101').people, null);
});

await ok('use_found_asset takes only an id that came from a search, checks the license again and downloads from the library\'s host', async () => {
  FL.forget();
  const one = fx('openverse-one'), bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]); const added = [];
  const f = fake([[/\/v1\/images\/\?q=/, fx('openverse-search')], [/\/v1\/images\/[\w-]+\/$/, one], [/staticflickr\.com/, bytes]]);
  const d = deps(f, { add: (file, m) => { added.push(m); return { id: 'br1', name: m.title, source: m.source, license: m.license, author: m.author, sourceUrl: m.sourceUrl }; } });
  const no = await FL.useFound({ provider: 'openverse', extId: one.id }, d); assert.ok(no.refused && /search_free_library/.test(no.why));
  assert.ok(!f.calls.length, 'nothing is asked for an id we never handed out');
  await FL.search('openverse', 'mountain lake', {}, d);
  const r = await FL.useFound({ provider: 'openverse', extId: one.id, by: 'agent:claude' }, d);
  assert.ok(!r.refused, r.why); assert.strictEqual(r.license.id, 'cc-by'); assert.ok(/CC BY/.test(r.credit));
  assert.strictEqual(added[0].source, 'openverse'); assert.strictEqual(added[0].by, 'agent:claude'); assert.ok(added[0].checkedAt); assert.strictEqual(added[0].query, 'mountain lake');
});

await ok('online: STUDIO_OFFLINE=1 says no at once', async () => {
  const t0 = Date.now(); assert.strictEqual(await FL.online({ env: { STUDIO_OFFLINE: '1' } }), false); assert.ok(Date.now() - t0 < 50);
});

rmSync(TMP, { recursive: true, force: true });
console.log(`freelib: ${n} ok`);
