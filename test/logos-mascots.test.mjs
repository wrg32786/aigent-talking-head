// Real logos and matched mascots (kit/logo-fetch.mjs, kit/brand_art.py, the motion scenes that show them). Offline: the
// network is a table of made-up pages. node --test test/logos-mascots.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
process.env.STUDIO_DIR = mkdtempSync(join(tmpdir(), 'logos-'));
process.env.MOTION_DIR = join(process.env.STUDIO_DIR, 'motion');
const L = await import('../kit/logo-fetch.mjs');
const { findChrome } = await import('../kit/chrome.mjs');
const E = createRequire(import.meta.url)('../kit/motion/engine.cjs');
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
const noPy = spawnSync(L.PY, ['-c', 'import cv2, PIL'], { env: { ...process.env, PYTHONPATH: '' } }).status !== 0 && 'no python with cv2 and Pillow';
const py = code => { const p = spawnSync(L.PY, ['-c', `import sys; sys.dont_write_bytecode = True; sys.path.insert(0, ${JSON.stringify(KIT)})\nimport json, cv2, numpy as np, brand_art as B\nfrom PIL import Image, ImageDraw\n${code}`], { encoding: 'utf8', env: { ...process.env, PYTHONPATH: '' } }); assert.equal(p.status, 0, p.stderr); return JSON.parse(p.stdout.trim().split('\n').pop()); };

const PAGE = `<html><head><link rel="icon" sizes="32x32" href="/fav-32.png"><link rel="apple-touch-icon" sizes="180x180" href="/touch.png"><link rel="mask-icon" href="/mask.svg">
<link rel="icon" type="image/svg+xml" href="/icon.svg?v=1&amp;x=2"><meta property="og:image" content="https://acme.test/share.jpg"></head><body>
<a class="brand" href="/"><svg viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg></a><svg viewBox="0 0 9 9"><path d="M1 1"/></svg>
<img src="/img/acme-logo.png" alt="Acme logo"><img src="/partners/zed-logo.png" alt="Zed logo"><img alt="Globex logo" src="/g-logo.png"><img src="/img/logo-github.svg" alt=""><img src="/hero.jpg" alt="team">
<img src="/logos/microsoft.svg" alt=""></body></html>`;

test('what a page offers: its own logo, inline svg and icons, never a partner\'s logo', () => {
  const c = L.candidatesFrom(PAGE, 'https://acme.test/home', 'Acme'), urls = c.map(x => x.url || 'svg');
  assert.deepEqual(urls, ['https://acme.test/img/acme-logo.png', 'https://acme.test/icon.svg?v=1&x=2', 'svg', 'https://acme.test/touch.png', 'https://acme.test/mask.svg', 'https://acme.test/fav-32.png', 'https://acme.test/apple-touch-icon.png', 'https://acme.test/favicon.ico']);
  assert.match(c[2].svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.deepEqual(L.candidatesFrom('<meta property="og:image" content="/brand/logo.png">', 'https://acme.test', 'Acme')[0].method, 'share picture');
});

test('GitHub README and image search: badges and other names are left out', () => {
  const md = '![CI](https://img.shields.io/x.svg)\n<img src="docs/acme-logo.png" alt="Acme">\n![demo](demo.png)';
  assert.deepEqual(L.readmeLogos(md, 'https://raw.githubusercontent.com/a/b/HEAD/', 'Acme').map(x => [x.url.split('/').pop(), x.score]), [['acme-logo.png', 50], ['demo.png', 25]]);
  const row = (murl, t) => `<a class="iusc" m="{&quot;murl&quot;:&quot;${murl}&quot;,&quot;t&quot;:&quot;${t}&quot;}">`;
  assert.deepEqual(L.searchResults(row('https://x.test/cat.jpg', 'A cat') + row('https://x.test/1.png', 'Acme logo png'), 'Acme').map(x => x.url), ['https://x.test/1.png']);
});

// a made-up web: { url: [type, body] }; a picture's body is its facts
const world = (pages, log = []) => ({
  get: async url => { log.push(url); const p = pages[url]; if (!p) throw new Error('404 for ' + url); return { url, type: p[0], body: Buffer.from(typeof p[1] === 'string' ? p[1] : JSON.stringify(p[1])) }; },
  clean: async (src, out) => { const f = JSON.parse(readFileSync(src, 'utf8')); writeFileSync(out, 'png'); return { w: 300, h: 300, transparent: true, tone: 'light', ...f }; },
  raster: async (svg, png) => writeFileSync(png, JSON.stringify({ w: 1024, h: 1024 })),
});
const pic = f => ['image/png', f || {}], dir = () => mkdtempSync(join(process.env.STUDIO_DIR, 'l-'));

test('sources in order: the site, then GitHub, then an image search; svg and big pictures first', async () => {
  const site = { 'https://acme.test': ['text/html', PAGE], 'https://acme.test/img/acme-logo.png': pic({ w: 90, h: 90 }), 'https://acme.test/icon.svg?v=1&x=2': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>'], 'https://acme.test/touch.png': pic({ w: 180, h: 180 }) };
  let log = [], d = dir(), r = await L.fetchLogo({ name: 'Acme', url: 'acme.test', github: 'acme/acme', dir: d }, world(site, log));
  assert.equal(r.source, 'https://acme.test/icon.svg?v=1&x=2'); assert.equal(r.sure, true);
  assert.ok(!log.some(u => /github|bing/.test(u)), 'the site was enough');
  assert.deepEqual(readdirSync(d).sort(), ['acme.json', 'acme.png', 'acme.svg'], 'no leftovers');
  assert.doesNotMatch(readFileSync(r.svg, 'utf8'), /script/); assert.match(JSON.parse(readFileSync(join(d, 'acme.json'), 'utf8')).license, /trademark/i);
  // the site has only a tiny icon: GitHub's picture is used
  r = await L.fetchLogo({ name: 'Acme', github: 'https://github.com/acme/tool', dir: dir() }, world({ 'https://api.github.com/repos/acme/tool': ['application/json', { homepage: 'https://acme.test' }], 'https://acme.test': ['text/html', '<p>'], 'https://acme.test/favicon.ico': pic({ w: 16, h: 16 }), 'https://github.com/acme.png': pic() }));
  assert.equal(r.method, 'GitHub picture'); assert.equal(r.png && existsSync(r.png), true); assert.equal(r.svg, null);
  // nothing there either: the image search, and the answer says it is a guess
  const bing = 'https://www.bing.com/images/search?q=Acme%20%20logo&qft=+filterui:photo-transparent';
  r = await L.fetchLogo({ name: 'Acme', github: 'acme', dir: dir() }, world({ [bing]: ['text/html', '<a m="{&quot;murl&quot;:&quot;https://x.test/acme-logo.png&quot;}">'], 'https://x.test/acme-logo.png': pic() }));
  assert.equal(r.method, 'web image search'); assert.equal(r.sure, false);
});

test('a malformed inline svg is no logo: the next source is used', { skip: !findChrome() && 'no Chrome' }, async () => {
  const { raster, ...io } = world({ 'https://acme.test': ['text/html', '<a href="/"><svg viewBox="0 0 9 9"><path fill=red d="M0 0h9v9z"/></svg></a>'], 'https://github.com/acme.png': pic() });
  io.clean = async (src, out) => { writeFileSync(out, 'png'); return { w: 300, h: 300, transparent: true, tone: 'light' }; };
  assert.equal((await L.fetchLogo({ name: 'Acme', url: 'acme.test', github: 'acme', dir: dir() }, io)).method, 'GitHub picture');
  const good = { ...io, get: world({ 'https://acme.test': ['text/html', '<a href="/"><svg viewBox="0 0 9 9"><path fill="red" d="M0 0h9v9z"/></svg></a>'] }).get };
  const r = await L.fetchLogo({ name: 'Acme', url: 'acme.test', dir: dir() }, good); assert.equal(r.method, 'logo drawn in the site'); assert.ok(r.png);
});

test('no logo anywhere: a plain line for the person, and nothing is kept', async () => {
  const d = dir(), r = await L.fetchLogo({ name: 'Acme', github: 'acme', dir: d }, world({ 'https://github.com/acme.png': pic({ placeholder: true }) }));
  assert.equal(r.found, false); assert.equal(r.message, "Couldn't find the real logo for Acme online, using a drawn stand-in"); assert.deepEqual(readdirSync(d), []);
});

test('a solid background becomes clear, a photo keeps its own, and the picture is trimmed', { skip: noPy }, () => {
  const r = py(`
im = Image.new("RGB", (400, 300), (20, 40, 200)); d = ImageDraw.Draw(im); d.ellipse([100, 50, 300, 250], fill=(250, 240, 230))
im.save("${join(process.env.STUDIO_DIR, 'a.jpg')}", quality=85); out, f = B.clean(Image.open("${join(process.env.STUDIO_DIR, 'a.jpg')}")); a = np.array(out)
rng = np.random.default_rng(1); photo, g = B.clean(Image.fromarray(rng.integers(0, 255, (200, 200, 3), np.uint8)))
ident = Image.new("RGB", (420, 420), (240, 240, 240)); ImageDraw.Draw(ident).rectangle([100, 100, 200, 300], fill=(90, 160, 80))
print(json.dumps({"f": f, "corner": int(a[0, 0, 3]), "mid": a[a.shape[0] // 2, a.shape[1] // 2].tolist(), "photo": g, "ident": B.clean(ident)[1]["placeholder"]}))`);
  assert.ok(Math.abs(r.f.w - 201) < 6 && Math.abs(r.f.h - 201) < 6, JSON.stringify(r.f)); assert.equal(r.f.transparent, true); assert.equal(r.f.tone, 'light');
  assert.equal(r.corner, 0); assert.equal(r.mid[3], 255); assert.ok(r.mid[0] > 240);
  assert.equal(r.photo.transparent, false); assert.equal(r.ident, true);
});

const SPRITE = ['..aaaaaaaa..', '..abaaaaba..', 'aaaaaaaaaaaa', 'aaaaccccaaaa', '..aaaaaaaa..', '..aaaaaaaa..', '..a.a..a.a..', '..a.a..a.a..'];
test('a mascot comes back on its exact pixel grid from a blurred, compressed frame, as rects', { skip: noPy }, () => {
  const r = py(`
rows = ${JSON.stringify(SPRITE)}; col = {"a": (217, 120, 89), "b": (5, 5, 5), "c": (250, 250, 240)}
res = []
for s, bg in ((17, (30, 70, 140)), (26, (236, 238, 244))):
    f = np.zeros((1200, 1080, 3), np.uint8); f[:] = bg
    for j, row in enumerate(rows):
        for i, c in enumerate(row):
            if c != ".": f[400 + j * s:400 + (j + 1) * s, 300 + i * s:300 + (i + 1) * s] = col[c]
    f = cv2.GaussianBlur(f, (5, 5), 1.1); f = cv2.imdecode(cv2.imencode(".jpg", f, [cv2.IMWRITE_JPEG_QUALITY, 60])[1], 1)
    for bbox in (None, [270 / 1080, 370 / 1200, (12 * s + 60) / 1080, (8 * s + 60) / 1200]):
        o = B.rebuild(*B.cut_out(f, bbox)[:2]); main = int(np.bincount(o["cells"][o["cells"] >= 0]).argmax())
        L = B.lab(np.array(o["pal"], np.uint8)[None])[0][:, 0]
        res.append({"rows": ["".join("." if k < 0 else "a" if k == main else "b" if L[k] < 30 else "c" for k in row) for row in o["cells"]], "pal": o["pal"], "main": o["pal"][main], "like": o["like"][0]})
fr = B.frames_of(o["cells"], o["pal"]); print(json.dumps({"res": res, "frames": [x["name"] for x in fr], "svg": B.svg_of(fr, o["pal"]), "png": B.png_of(fr, o["pal"], 10).size}))`);
  for (const x of r.res) { assert.deepEqual(x.rows, SPRITE); assert.equal(x.pal.length, 3); x.main.forEach((v, i) => assert.ok(Math.abs(v - [217, 120, 89][i]) < 8, String(x.main))); assert.ok(x.like > 0.85, 'similarity ' + x.like); }
  assert.deepEqual(r.frames, ['open', 'blink', 'happy']); assert.deepEqual(r.png, [360, 80]);
  assert.match(r.svg, /viewBox="0 0 12 8"/); assert.match(r.svg, /<rect x="2" y="0" width="8" height="1" fill="#d\w{5}"\/>/, 'one rect per run'); assert.match(r.svg, /<view id="blink"/);
});

test('motion: a fetched logo and a matched mascot are drawn from the track\'s own assets', () => {
  const d = join(process.env.MOTION_DIR, 'assets'); mkdirSync(d, { recursive: true });
  for (const f of ['acme.svg', 'bot.svg']) writeFileSync(join(d, f), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><rect width="2" height="2"/></svg>');
  E.create({ name: 'lm', duration: 6 });
  E.upsertScene('lm', { id: 'logo', start: 0, end: 2, template: 'logo-reveal', params: { logo: join(d, 'acme.svg'), name: 'Acme' } });
  E.upsertScene('lm', { id: 'hop', start: 2, end: 4, template: 'mascot-hop', params: { mascot: join(d, 'bot.svg'), cards: [{ label: 'A', logo: join(d, 'acme.svg') }, { label: 'B' }, { label: 'C' }] } });
  const { track } = E.upsertScene('lm', { id: 'own', start: 4, end: 6, html: '<p>x</p>', mascots: [{ src: join(d, 'bot.svg'), move: 'idle', path: [[300, 600]] }, { src: 'asset:bot.svg', move: 'bounce' }] });
  assert.equal(track.scenes[0].params.logo, 'asset:acme.svg');
  const res = E.resolve(track), html = E.page(res, { assetsDir: join(E.trackDir('lm'), 'assets') });
  assert.deepEqual(res.warnings, []); assert.doesNotMatch(html, /asset:(acme|bot)/); assert.match(html, /data:image\/svg\+xml;base64,[\w+/=]+#blink/);
  const hop = res.scenes[1].anim.filter(a => a.sel === '.mc0' && a.from && a.from.x !== a.to.x); assert.equal(hop.length, 2, 'two hops over three cards');
  assert.ok(res.scenes[2].anim.some(a => a.sel === '.mc1 .mb' && a.to && a.to.sy === 1.035), 'it breathes');
  const stand = E.resolve({ ...track, scenes: [{ id: 's', start: 0, end: 1, template: 'logo-reveal', params: { name: 'Acme' } }] }).scenes[0].html; assert.match(stand, /mono1">A</, 'the stand-in without a logo');
  assert.throws(() => E.upsertScene('lm', { id: 'x', start: 0, end: 1, template: 'logo-reveal', params: { logo: '/etc/hostname' } }), /no picture/);
  assert.throws(() => E.upsertScene('lm', { id: 'x', start: 0, end: 1, html: '<p>x</p>', mascots: [{ src: 'asset:bot.svg', move: 'fly' }] }), /mascots/);
});

test('captions: no face to keep off while a full-screen insert covers the speaker', () => {
  const { coverZones } = createRequire(import.meta.url)('../kit/split.cjs'), z = [1, 2, 3, 4], zones = Array(16).fill(z);
  const up = ins => coverZones(zones, 8, [ins]).map(x => (x ? 1 : 0)).join('');
  assert.equal(up({ at: 0.5, dur: 0.5 }), '1111000011111111');
  assert.equal(up({ at: 0.5, dur: 1, fx: { in: 'fade' } }), '1111111000001111', 'your face still shows through a fade');
  assert.equal(up({ at: 0.5, dur: 0.5, place: 'top' }), '1'.repeat(16)); assert.equal(up({ at: 0.5, dur: 0.5, skip: true }), '1'.repeat(16));
});

test('the MCP tools are listed, and a teardown names the logos to fetch', async () => {
  const { TOOLS } = await import('../kit/motion/tools.mjs');
  assert.deepEqual(TOOLS.find(t => t.name === 'fetch_logo').inputSchema.required, ['name']);
  assert.deepEqual(TOOLS.find(t => t.name === 'match_mascot').inputSchema.required, ['times']);
  await assert.rejects(async () => TOOLS.find(t => t.name === 'match_mascot').direct({ times: [1], video: 'nope.mp4' }), /give teardown/);
  const { logosToFetch } = await import('../kit/studio/td-bank.mjs');
  const words = 'These are three free Claude plugins. The first is RTK. Next is UI UX Pro Max, and I love it.'.split(' ').map((w, i) => [i, i + 1, w]);
  assert.deepEqual(logosToFetch(words), ['Claude', 'RTK', 'UI UX Pro Max']);
});
