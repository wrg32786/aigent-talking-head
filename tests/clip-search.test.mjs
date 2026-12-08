// Real footage of what a line says (kit/studio/clip-search.mjs): every free library with video is asked, for the whole phrase and then for fewer of its words, the right
// animal doing the right thing comes first, a photo only when there is no clip, and what was asked is said. National Park Service films are one of the libraries.
// No network: every request goes to a fake fetch. Run: node tests/clip-search.test.mjs   (npm run check runs it too; the download needs ffmpeg, and says so without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const TMP = mkdtempSync(join(tmpdir(), 'clip-search-')); process.env.STUDIO_DIR = join(TMP, 'state'); process.env.STUDIO_VAULT = join(TMP, 'vault');
const CL = await import('../kit/studio/clip-search.mjs'), FL = await import('../kit/studio/freelib.mjs'), V = await import('../kit/studio/vault.mjs'), WEB = await import('../kit/web-media.mjs');
let n = 0; const t = async (m, f) => { await f(); n++; console.log('ok ' + m); };

// what the libraries have. The park service finds titles by the root of a word, Commons finds words
const NPS = ['Elk Bugle Two', 'Bull elk ramming a car', 'Caldera Chats: Elk', 'Old Faithful Webcam: Elk'].map((title, i) => ({ identifier: `nps-video-yell-${i}`, title: `${title} (Yellowstone National Park, NPS video)`, creator: 'NPS/Sam', subject: ['Yellowstone National Park', 'National Park Service'], licenseurl: 'https://creativecommons.org/publicdomain/mark/1.0/' }));
const COMMONS = [['Grazing bull elk', 0.04, 'Public domain'], ['Elk herd film', 148, 'Public domain'], ['Elk close', 9, 'CC BY-SA 4.0']].map(([ObjectName, duration, lic], i) => ({ pageid: 100 + i, index: i, title: `File:${ObjectName}.webm`, imageinfo: [{ mime: 'video/webm', duration, width: 1920, height: 1080, url: `https://upload.wikimedia.org/${i}.webm`, extmetadata: { ObjectName: { value: ObjectName }, LicenseShortName: { value: lic } } }] }));
const ff = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0; if (ff) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:r=24:d=6', '-pix_fmt', 'yuv420p', join(TMP, 'elk.mp4')]);
const asked = []; let busy = 0, down = false;
const answer = o => ({ ok: true, status: 200, json: async () => o });
async function net(u) {
  const url = new URL(u), q = url.searchParams.get('q') || url.searchParams.get('gsrsearch') || ''; asked.push(`${url.hostname.split('.').slice(-2)[0]} ${q}`);
  if (down) return { ok: false, status: 500 }; if (busy) { busy--; return { ok: false, status: 429 }; }
  if (url.hostname === 'archive.org' && /\.mp4$/.test(url.pathname)) return new Response(readFileSync(join(TMP, 'elk.mp4')));
  if (/\/metadata\//.test(url.pathname)) return answer({ files: [{ name: 'a 480.mp4', height: '480', size: '10' }, { name: 'elk 1080.mp4', height: '1080', size: '20' }, { name: 'raw.mp4', height: '1080', size: '900000000' }, { name: 'x.jpg' }] });
  if (url.hostname === 'archive.org') { const id = q.match(/identifier:(nps-video-yell-\d)/), w = [...q.matchAll(/title:([a-z]+)\*/g)].map(m => m[1]); return answer({ response: { docs: NPS.filter(x => (id ? x.identifier === id[1] : w.every(r => new RegExp(`\\b${r}`, 'i').test(x.title)))) } }); }
  const want = q.replace(/filetype:\w+/, '').trim().toLowerCase().split(/\s+/), l = /filetype:video/.test(q) ? COMMONS.filter(x => want.every(w => x.title.toLowerCase().includes(w))) : [];
  return answer({ query: { pages: Object.fromEntries(l.map(x => [x.pageid, x])) } });
}
let c = 0; const deps = (o = {}) => ({ keyOf: () => null, fetchImpl: net, cacheDir: join(TMP, 'cache' + c++), tmpDir: join(TMP, 'dl'), add: V.add, pause: 1, ...o });

try {
  await t('a phrase is searched whole, then with fewer of its details, then for what it is', () => {
    assert.deepStrictEqual(CL.wider('bull elk bugling'), ['bull elk bugling', 'elk bugling', 'bull elk', 'elk']); assert.deepStrictEqual(CL.wider('coffee shop laptop'), ['coffee shop laptop', 'coffee shop', 'coffee laptop', 'shop laptop']); assert.deepStrictEqual(CL.wider('elk'), ['elk']);
  });
  await t('the exact phrase has nothing, and the bugling elk is found all the same: before one that does something else, a talk, a film, or a single picture', async () => {
    const r = await CL.find('bull elk bugling', {}, deps()); assert.deepStrictEqual(r.list.map(x => x.title), ['Elk Bugle Two', 'Bull elk ramming a car', 'Old Faithful Webcam: Elk', 'Elk herd film']); // no talk (it shows people), no 0.04 s, no license that cannot be used
    assert.ok(r.asked.some(a => a.library === 'National Park Service films' && a.words === 'elk bugling' && a.found === 1) && r.asked.some(a => a.library === 'Wikimedia Commons' && a.words === 'bull elk bugling' && a.found === 0));
    const s = CL.says(r.asked, deps()); assert.match(s, /^Asked Wikimedia Commons, National Park Service films and NASA .* for "bull elk bugling", "elk bugling", "bull elk" and "elk"\. No stock footage key is set/); assert.match(s, /720p/); assert.match(s, /pexels\.com\/api/); assert.ok(!/key/.test(CL.says(r.asked, deps({ keyOf: () => 'secret-token-value' }))), 'with a key, says() must not mention keys or leak the value'); assert.ok(!CL.says(r.asked, deps({ keyOf: () => 'secret-token-value' })).includes('secret-token-value'));
  });
  await t('alone, two of the words have to be there, and nothing else is being done in it', async () => assert.deepStrictEqual((await CL.find('bull elk bugling', { alone: true }, deps())).list.map(x => x.title), ['Elk Bugle Two']));
  await t('a busy library is asked once more, and one that does not answer is named', async () => {
    busy = 1; const d = deps(), one = () => FL.search('nps', 'elk bugle', { kind: 'video' }, d); assert.strictEqual((await one()).length, 1); const k = asked.length; await one(); assert.strictEqual(asked.length, k, 'kept for a day');
    const none = () => FL.search('nps', 'unicorn', { kind: 'video' }, d); await none(); const q = asked.length; await none(); assert.strictEqual(asked.length, q + 1, 'nothing found is asked again'); down = true; const r = await CL.find('elk', {}, deps()); down = false; assert.ok(!r.list.length); assert.match(CL.says(r.asked), /No answer from Wikimedia Commons and National Park Service films/);
  });
  await t('a photo is taken only when no library has a clip', async () => {
    const seen = [], search = async (p, q, o) => { seen.push(o.kind); return o.kind === 'photo' ? [{ provider: p, extId: p, kind: 'photo', title: 'Old mill', tags: [], license: { id: 'cc0' } }] : []; }, io = { search, verify: async x => ({ ok: true, result: x }), fetchAsset: async x => ({ id: x.extId }) };
    const r = await CL.get('old mill', {}, deps(), io); assert.deepStrictEqual([r.kind, r.item.id], ['photo', 'openverse']); assert.ok(seen.indexOf('photo') > seen.lastIndexOf('video') && seen.includes('video'));
    const none = await CL.get('old mill', { kind: 'video' }, deps(), io); assert.ok(!none.item && none.asked.length);
  });
  if (!ff) console.log('skipped: no ffmpeg for the download test');
  else await t('fetch_clip hands over the clip, a sheet of its frames with times, more finds, and where it looked', async () => {
    const r = await WEB.fetchClip({ query: 'bull elk bugling', dir: join(TMP, 'clips') }, { deps: deps() }); assert.deepStrictEqual([r.found, r.kind, r.title, r.seconds, r.license], [true, 'video', 'Elk Bugle Two', 6, 'Public Domain Mark 1.0'], JSON.stringify(r));
    assert.ok(existsSync(r.file) && existsSync(r.look) && /Asked/.test(r.asked) && r.others[0].title === 'Bull elk ramming a car' && /NPS\/Sam/.test(r.credit)); assert.strictEqual(V.get(r.clip).rights, 'licensed'); assert.ok(asked.some(a => /metadata|archive/.test(a)));
    assert.strictEqual((await WEB.fetchClip({ query: 'bull elk bugling', take: r.others[0].extId, dir: join(TMP, 'clips') }, { deps: deps() })).title, 'Bull elk ramming a car');
    const no = await WEB.fetchClip({ query: 'unicorn parade', dir: join(TMP, 'clips') }, { deps: deps() }); assert.ok(!no.found && /"unicorn parade"/.test(no.message), no.message);
  });
  console.log(`clip search: ${n} ok`);
} finally { rmSync(TMP, { recursive: true, force: true }); }
