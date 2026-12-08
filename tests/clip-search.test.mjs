// Real footage of what a line says (kit/studio/clip-search.mjs): every free library with video is asked, for the whole phrase and then for fewer of its words, the right
// animal doing the right thing comes first, a photo only when there is no clip, and what was asked is said. National Park Service films are one of the libraries.
// No network: every request goes to a fake fetch. Run: node tests/clip-search.test.mjs   (npm run check runs it too; the download needs ffmpeg, and says so without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const TMP = mkdtempSync(join(tmpdir(), 'clip-search-')); process.env.STUDIO_DIR = join(TMP, 'state'); process.env.STUDIO_VAULT = join(TMP, 'vault');
const CL = await import('../kit/studio/clip-search.mjs'), FL = await import('../kit/studio/freelib.mjs'), V = await import('../kit/studio/vault.mjs'), WEB = await import('../kit/web-media.mjs');
let n = 0; const t = async (m, f) => { await f(); n++; console.log('ok ' + m); };

// what the libraries have. The park service finds titles by the root of a word, Commons finds words
const NPS = ['Elk Bugle Two', 'Bull elk ramming a car', 'Caldera Chats: Elk', 'Old Faithful Webcam: Elk'].map((title, i) => ({ identifier: `nps-video-yell-${i}`, title: `${title} (Yellowstone National Park, NPS video)`, creator: 'NPS/Sam', subject: ['Yellowstone National Park', 'National Park Service'], licenseurl: 'https://creativecommons.org/publicdomain/mark/1.0/' }));
const COMMONS = [['Grazing bull elk', 0.04, 'Public domain'], ['Elk herd film', 148, 'Public domain'], ['Elk close', 9, 'CC BY-SA 4.0']].map(([ObjectName, duration, lic], i) => ({ pageid: 100 + i, index: i, title: `File:${ObjectName}.webm`, imageinfo: [{ mime: 'video/webm', duration, width: 1920, height: 1080, url: `https://upload.wikimedia.org/${i}.webm`, extmetadata: { ObjectName: { value: ObjectName }, LicenseShortName: { value: lic } } }] }));
const ff = !process.env.CI && spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0; if (ff) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:r=24:d=6', '-pix_fmt', 'yuv420p', join(TMP, 'elk.mp4')]);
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
  await t('exact action first, then native crop coverage, aspect and enough seconds, with unknown NPS metadata last in its group', async () => {
    const subject = 'bull elk bugling';
    const clip = (extId, w, h, seconds, title = subject) => ({ provider: 'commons', kind: 'video', license: { id: 'pd' }, extId, title, w, h, seconds });
    const items = [clip('partial-4k', 2160, 3840, 8, 'Bull elk'), clip('unknown', null, null, null),
      clip('720', 720, 1280, 8), clip('wide', 3840, 2160, 8), clip('short', 1080, 1920, 2), clip('vertical', 1080, 1920, 4)];
    items[1].provider = 'nps';
    const search = async p => items.filter(r => r.provider === p);
    const r = await CL.find(subject, {}, deps(), search);
    assert.deepStrictEqual(r.list.map(x => x.extId), ['vertical', 'short', 'wide', '720', 'unknown', 'partial-4k']);
    assert.deepStrictEqual([...new Set(r.asked.map(a => a.words))], [subject]);
    const fallback = await CL.find(subject, {}, deps(), async p => ['partial-4k', '720'].map(id => items.find(x => x.extId === id)).filter(x => x.provider === p));
    assert.deepStrictEqual(fallback.list.map(x => x.extId), ['720', 'partial-4k']);
    assert.ok(fallback.asked.some(a => a.words === 'elk bugling'));
    const wide = await CL.find(subject, { frame: { w: 1920, h: 1080 }, duration: 8 }, deps(), search);
    assert.strictEqual(wide.list[0].extId, 'wide');
  });
  await t('Pexels keeps the animal in a spoken query and rejects unrelated bull footage', async () => {
    const asked = [];
    const d = deps({keyOf: id => id.toLowerCase().includes('pexels') ? true : null, fetchImpl: async url => {
      if (!url.includes('pexels.com')) return answer({});
      asked.push(new URL(url).searchParams.get('query'));
      return answer({videos:['bull-market','bull-wapiti-bugling'].map((slug,i) => ({
        id:i+1,alt:'Outdoor footage',url:'https://www.pexels.com/video/'+slug+'/',
        duration:5,video_files:[{width:1080,height:1920,file_type:'video/mp4',link:'https://videos.pexels.com/example.mp4'}]
      }))});
    }});
    const result = await CL.find('I was out bow hunting elk',{},d);
    assert.equal(asked[0],'bull elk bugling');
    assert.deepStrictEqual(result.list.map(r => r.extId),['2']);
  });
  await t('Pexels search and license verification use the smallest MP4 covering both dimensions of this frame', async () => {
    const subject = 'desert highway', video = { id: 6, alt: subject, duration: 6, video_files: [[2160, 3840], [1080, 1200], [1080, 1920], [720, 1280]].map(([width, height]) =>
      ({ width, height, file_type: 'video/mp4', link: `https://videos.pexels.com/${width}x${height}.mp4` })) };
    const d = deps({ keyOf: () => 'fixture', fetchImpl: async url => answer(url.includes('/search') ? { videos: [video] } : video) });
    for (const [frame, size] of [[undefined, '1080x1920'], [{ w: 720, h: 1280 }, '720x1280'], [{ w: 4320, h: 7680 }, '2160x3840']]) {
      const { results: [r] } = await CL.libraries({ query: subject, kind: 'video', frame }, d);
      assert.ok(r.url.endsWith(size + '.mp4'));
      assert.strictEqual((await FL.verify(r, d)).result.url, r.url);
    }
  });
  await t('a selected library and id survive a broader query and a higher-ranked alternative', async () => {
    const subject = 'bull elk bugling', hit = { extId: 'one', kind: 'video', license: { id: 'pd' }, title: subject, w: 1080, h: 1920, seconds: 6 };
    const search = async (p, q) => p === 'commons' ? [{ ...hit, provider: p }] : p === 'nps' && q === 'elk bugling' ? [{ ...hit, provider: p, title: 'Elk Bugle One' }] : [];
    const io = { search, verify: async r => ({ ok: true, result: r }), fetchAsset: async r => ({ id: r.provider + ':' + r.extId }) };
    const r = await CL.get(subject, { kind: 'video', take: 'nps:one' }, deps(), io);
    assert.strictEqual(r.item.id, 'nps:one');
    assert.strictEqual((await CL.get(subject, { kind: 'video', take: 'nps:missing' }, deps(), io)).item, null);
  });
  await t('approving a specific clip puts its id and source interval in the edit', async () => {
    const { mount } = await import('../kit/studio/broll-api.mjs'), C = await import('../kit/studio/core.mjs');
    const s = { ...C.defaultState(), job: 'elk' }, build = join(TMP, 'jobs', s.job, 'build');
    mkdirSync(build, { recursive: true });
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ in: 0, out: 8 }] }));
    const items = ['Elk in Autumn', 'Elk Bugle One'].map((name, i) => ({ id: 'elk' + i, name, file: i + '.mp4', kind: 'video', seconds: 45, source: 'nps' }));
    writeFileSync(join(V.dir(), 'vault.json'), JSON.stringify({ items }));
    const api = mount({ ROOT: TMP, C: { ...C, load: () => s, draftIsCurrent: () => true }, update: fn => { fn(s); return s; },
      readBody: async req => req.body, json: () => true, chromeOk: () => false });
    const post = (path, body) => api.route('/api/broll/' + path, 'POST', new URL('http://localhost/'), { headers: {}, body }, {});
    await post('ideas', { ideas: [{ beat: 1, idea: 'The bugling elk', clip: 'elk1', in: 3, dur: 1, query: 'elk' }] });
    await post('suggest', { fill: true });
    await post('idea', { beat: 1 });
    const previous = process.env.STUDIO_MODE;
    try {
      for (const [mode,duration] of [['ai-first',1],['gated',1.08]]) {
        process.env.STUDIO_MODE = mode;
        const [insert] = api.plan(s,{dry:true}).inserts;
        assert.deepStrictEqual([insert.clip,insert.in,insert.dur],['elk1',3,duration],mode);
      }
    } finally { if (previous === undefined) delete process.env.STUDIO_MODE; else process.env.STUDIO_MODE = previous; }
    await post('ideas', { ideas: [{ beat: 1, clip: 'elk1', query: 'elk' }] });
    writeFileSync(join(V.dir(), 'vault.json'), JSON.stringify({ items: items.slice(0, 1) }));
    await assert.rejects(post('idea', { beat: 1 }), /chosen for this spot is unavailable/);
  });
  await t('failed searches report distinct safe reasons', async () => {
    const search = async p => { throw new Error(p === 'nps' ? 'provider answered 429 at https://example.invalid/private' : 'request timed out'); };
    const r = await CL.find('elk', {}, deps(), search);
    assert.deepStrictEqual([...new Set(r.asked.map(a => a.why))], ['Search timed out', 'HTTP 429']);
    assert.ok(CL.says(r.asked).includes('HTTP 429'));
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
