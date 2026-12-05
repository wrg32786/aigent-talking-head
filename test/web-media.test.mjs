// Real media from the internet for the agent (kit/web-media.mjs). Offline: the network, Chrome and the Vault are made up.
// node --test test/web-media.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
process.env.STUDIO_DIR = mkdtempSync(join(tmpdir(), 'web-media-')); process.env.STUDIO_OFFLINE = '1';
const W = await import('../kit/web-media.mjs'), FL = await import('../kit/studio/freelib.mjs');
const { openPublic } = await import('../kit/capture.mjs'), { safeLookup } = await import('../kit/repo-broll.mjs'), { findChrome } = await import('../kit/chrome.mjs');
const dir = () => mkdtempSync(join(process.env.STUDIO_DIR, 'd-'));
// a png of that size, as far as its first bytes go
const png = (w, h) => { const b = Buffer.alloc(64); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const world = (pages, links = {}) => { const io = { log: [], kept: [],
  get: async url => { io.log.push(url); const p = pages[url]; if (!p) throw new Error('404 for ' + url); return { url, type: p[0], body: Buffer.from(p[1]) }; },
  snap: async (url, out, o) => { io.log.push('snap ' + url); if (!(url in links)) throw new Error('no page ' + url); writeFileSync(out, 'jpg'); io.opts = o; return { final: url, title: 'Title of ' + url, links: links[url] }; },
  vault: async (file, m) => { io.kept.push(m); return 'br' + io.kept.length; } }; return io; };

test('web search: results with their real addresses; a blocked search falls back, and nothing found says so', async () => {
  const to = Buffer.from('https://acme.test/docs').toString('base64url');
  const bing = `<ol><li class="b_algo"><h2><a target="_blank" href="https://www.bing.com/ck/a?!&amp;&amp;p=1&amp;u=a1${to}&amp;ntb=1">Acme <strong>docs</strong> &#183; home</a></h2><p class="x">All about &quot;Acme&quot;</p></li><li><h2><a href="https://www.bing.com/help">Help</a></h2></li></ol>`;
  let r = await W.webSearch({ query: 'acme docs' }, world({ 'https://www.bing.com/search?q=acme%20docs': ['text/html', bing] }));
  assert.deepEqual(r.results, [{ title: 'Acme docs · home', url: 'https://acme.test/docs', text: 'All about "Acme"' }]);
  const ddg = '<h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Facme.test%2F&amp;rut=1">Acme</a></h2><a class="result__snippet" href="x">The site</a>';
  r = await W.webSearch({ query: 'acme' }, world({ 'https://html.duckduckgo.com/html/?q=acme': ['text/html', ddg] })); assert.deepEqual(r.results, [{ title: 'Acme', url: 'https://acme.test/', text: 'The site' }]);
  const img = (u, t) => `<a m="{&quot;murl&quot;:&quot;${u}&quot;,&quot;purl&quot;:&quot;https://p.test&quot;,&quot;t&quot;:&quot;${t}&quot;}">`;
  r = await W.webSearch({ query: 'acme', kind: 'images' }, world({ 'https://www.bing.com/images/search?q=acme': ['text/html', img('https://x.test/a.png', 'Acme app') + img('https://x.test/b.png', 'Snowman')] })); assert.deepEqual(r.results.map(x => x.url), ['https://x.test/a.png'], 'filler pictures are left out');
  r = await W.webSearch({ query: 'acme', kind: 'videos' }, world({ 'https://www.bing.com/videos/search?q=acme': ['text/html', '<div vrhm="{&quot;vt&quot;:&quot;Acme tour&quot;,&quot;murl&quot;:&quot;https://v.test/1&quot;,&quot;du&quot;:&quot;00:40&quot;}">'] })); assert.deepEqual(r.results, [{ title: 'Acme tour', url: 'https://v.test/1', length: '00:40' }]);
  r = await W.webSearch({ query: 'zzz' }, world({})); assert.deepEqual([r.results, /404/.test(r.why)], [[], true]);
  await assert.rejects(W.webSearch({ query: 'x', kind: 'maps' }, world({})), /kind/);
});

test('a picture: kept with its source and license, in the Vault, and only when it is a picture', async () => {
  const d = dir(), io = world({ 'https://x.test/My%20App.png?v=2': ['application/octet-stream', png(800, 600)], 'https://x.test/a.png': ['image/png', '<html>no</html>'], 'https://x.test/t.png': ['image/png', png(20, 20)], 'https://x.test/l.svg': ['image/svg+xml', '<svg><script>x</script><path/></svg>'] });
  const r = await W.fetchImage({ url: 'https://x.test/My%20App.png?v=2', dir: d }, io);
  assert.equal(r.file, join(d, 'my-app.png')); assert.equal(r.clip, 'br1'); assert.equal(io.kept[0].sourceUrl, 'https://x.test/My%20App.png?v=2'); assert.equal(io.kept[0].rights, 'public-page');
  const side = JSON.parse(readFileSync(join(d, 'my-app.json'), 'utf8')); assert.equal(side.source, 'https://x.test/My%20App.png?v=2'); assert.match(side.license, /belongs to its owner/);
  await assert.rejects(W.fetchImage({ url: 'https://x.test/a.png', dir: d }, io), /not a png/); await assert.rejects(W.fetchImage({ url: 'https://x.test/t.png', dir: d }, io), /too small/);
  const s = await W.fetchImage({ url: 'https://x.test/l.svg', name: 'Mark', dir: d }, io); assert.doesNotMatch(readFileSync(s.file, 'utf8'), /script/); assert.equal(s.clip, null);
  const two = await W.fetchImage({ url: 'https://x.test/My%20App.png?v=2', dir: d }, io); assert.equal(two.file, join(d, 'my-app-2.png'), 'the first one is kept');
});

test('a page as a picture, and never one on this computer', async () => {
  const io = world({}, { 'https://acme.test/x': [] }), r = await W.capturePage({ url: 'acme.test/x', full_page: true, dir: dir() }, io);
  assert.ok(existsSync(r.file)); assert.equal(io.opts.full, true); assert.equal(r.title, 'Title of https://acme.test/x');
  for (const url of ['http://localhost:4747/', 'http://127.0.0.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest', 'file:///etc/passwd']) await assert.rejects(W.snap(url, join(dir(), 'x.jpg')), /only public pages/, url);
});

test('a page cannot reach this computer through a redirect, in a frame or itself', { skip: !findChrome() && 'no Chrome' }, async () => {
  const hits = [], site = createServer((q, r) => {
    hits.push(q.headers.host + q.url);
    if (q.url === '/go') return r.writeHead(302, { location: `http://127.0.0.1:${site.address().port}/secret` }).end();
    r.writeHead(200, { 'content-type': 'text/html' }).end(q.url === '/' ? '<p>public</p><iframe src="/go"></iframe>' : 'secret');
  });
  await new Promise(ok => site.listen(0, '127.0.0.1', ok));
  // a public address that is really the made-up site; every other host is looked up as usual
  const pub = '93.184.216.34', at = `http://${pub}:${site.address().port}`, real = safeLookup(), lookup = (h, o, cb) => (h === pub ? cb(null, '127.0.0.1', 4) : real(h, o, cb));
  try {
    const { browser, ctx, page } = await openPublic(at + '/', { lookup });
    try {
      assert.equal(await page.textContent('p'), 'public'); assert.ok(hits.some(h => h.endsWith('/go')), 'the frame was asked for');
      await assert.rejects(ctx.request.get(at + '/go')); await assert.rejects(page.goto(`http://localhost:${site.address().port}/secret`));
    } finally { await browser.close(); }
    await assert.rejects(openPublic(at + '/go', { lookup }));
    assert.deepEqual(hits.filter(h => /secret/.test(h)), []);
  } finally { site.closeAllConnections(); site.close(); }
});

test('a tunnel is closed when the browser goes away, also to an address that never hangs up', async () => {
  // the far side takes the call and keeps it: the proxy waited for it, so a test or Studio never let go of the socket
  const net = await import('net'), { publicProxy } = await import('../kit/capture.mjs'), socks = [], far = net.createServer({ allowHalfOpen: true }, s => { socks.push(s); s.on('error', () => {}); });
  await new Promise(ok => far.listen(0, '127.0.0.1', ok));
  const proxy = await publicProxy((h, o, cb) => cb(null, '127.0.0.1', 4)), c = net.connect(proxy.address().port, '127.0.0.1', () => c.write(`CONNECT far.test:${far.address().port} HTTP/1.1\r\n\r\n`));
  try {
    c.on('error', () => {}); await new Promise(ok => c.once('data', ok)); c.end(); const closed = new Promise(ok => proxy.close(() => ok('closed'))); // the proxy is closed once nothing is connected to it
    assert.equal(await Promise.race([closed, new Promise(ok => setTimeout(() => ok('still open'), 3000))]), 'closed');
  } finally { c.destroy(); socks.forEach(s => s.destroy()); far.close(); }
});

test('a project\'s screenshots: its showcase pages, README pictures, home and repo page, with where each came from', async () => {
  const raw = 'https://raw.githubusercontent.com/acme/tool/HEAD/', pages = { 'https://api.github.com/repos/acme/tool': ['application/json', JSON.stringify({ homepage: 'acme.test' })],
    [raw + 'README.md']: ['text/plain', '![CI](https://img.shields.io/x.png)\n![The app](docs/app.png)\n![small](docs/small.png)\n![move](docs/demo.gif)'], [raw + 'docs/app.png']: ['image/png', png(1200, 800)], [raw + 'docs/small.png']: ['image/png', png(100, 100)] };
  const links = { 'https://acme.test': ['https://acme.test/demo/shop', 'https://acme.test/demo/shop#top', 'https://acme.test/demo/', 'https://other.test/demo/x', 'https://acme.test/pricing', 'https://acme.test/templates/broken'], 'https://acme.test/demo/shop': [], 'https://github.com/acme/tool': [] };
  const d = dir(), io = world(pages, links), r = await W.fetchScreenshots({ name: 'Acme Tool', github: 'acme/tool', dir: d }, io);
  assert.deepEqual(r.items.map(i => [i.what, i.source]), [['showcase', 'https://acme.test/demo/shop'], ['readme', raw + 'docs/app.png'], ['site', 'https://acme.test'], ['repo page', 'https://github.com/acme/tool']]);
  assert.deepEqual(readdirSync(join(d, 'acme-tool')).sort(), ['01.jpg', '02.png', '03.jpg', '04.jpg', 'sources.json'], 'no leftovers'); assert.equal(r.items[0].title, 'shop'); assert.equal(io.kept.length, 4);
  assert.ok(r.tried.some(t => /broken/.test(t.url)), 'a page that failed is listed, the rest is kept');
  const one = await W.fetchScreenshots({ name: 'Acme Tool', github: 'acme/tool', count: 1, dir: d }, world(pages, links)); assert.equal(one.images.length, 1);
  assert.equal((await W.fetchScreenshots({ name: 'Acme Tool', github: 'acme/tool', dir: d }, world({}))).found, false); assert.ok(existsSync(one.images[0]), 'a fetch that fails keeps the last set');
  const no = await W.fetchScreenshots({ name: 'Nobody', dir: dir() }, world({})); assert.equal(no.found, false); assert.match(no.message, /give its url or github/);
});

test('free footage: the license is asked of the library, and a file it may not use is passed over', async () => {
  const page = (id, title, lic, ext = 'webm') => ({ pageid: id, index: id, title: `File:${title}.${ext}`, imageinfo: [{ url: `https://upload.wikimedia.org/${id}.${ext}?utm_source=x`, thumburl: `https://thumb.wikimedia.org/${id}.jpg?utm_source=x`, mime: 'application/ogg', descriptionurl: 'https://commons.wikimedia.org/' + id, extmetadata: { LicenseShortName: { value: lic }, ObjectName: { value: title } } }] });
  const all = { 1: page(1, 'ocean waves one', 'CC BY-SA 4.0'), 2: page(2, 'ocean waves two', 'CC0', 'ogv') }, got = [], d = dir();
  const fetchImpl = async url => { url = String(url); const id = (url.match(/pageids=(\d)/) || [])[1]; got.push(url);
    return url.includes('api.php') ? { ok: true, json: async () => ({ query: { pages: id ? { [id]: all[id] } : all } }) } : { ok: true, url, headers: new Map(), body: new Response('video').body }; };
  const kept = join(d, 'kept.webm'), deps = { fetchImpl, cacheDir: dir(), tmpDir: dir(), env: {}, add: (f, m) => { writeFileSync(kept, readFileSync(f)); return { id: 'br9', name: m.title, license: m.license, sourceUrl: m.sourceUrl }; } };
  const r = await W.fetchClip({ query: 'ocean waves', dir: d }, { deps, pathOf: () => kept });
  assert.equal(r.found, true); assert.equal(r.clip, 'br9'); assert.equal(r.license, 'CC0'); assert.equal(readFileSync(r.file, 'utf8'), 'video'); assert.match(r.credit, /ocean waves two/);
  assert.ok(got.some(u => u.startsWith('https://upload.wikimedia.org/2.ogv')), 'the film itself, not its thumbnail'); assert.ok(!got.some(u => u.startsWith('https://upload.wikimedia.org/1.')), 'share-alike is never downloaded');
});
