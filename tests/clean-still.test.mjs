// Pictures over the video without somebody's video or a stranger in them (kit/clean-still.mjs, kit/still_check.py): a page loses its video with the play button and
// the faces, closes up, and keeps its header, name and text; its fine print and words nobody may see are left out; a headline on a picture stays readable; a picture that has one is not
// taken from the web, a README or a free library; and the storyboard says so when one is on a spot all the same.
// Run: node tests/clean-still.test.mjs   (npm run check runs it too; needs Chrome, ffmpeg and Python with OpenCV, and says so without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { findChrome } from '../kit/chrome.mjs';
import { safeLookup } from '../kit/repo-broll.mjs';
import { PY } from '../kit/logo-fetch.mjs';
import * as STILL from '../kit/clean-still.mjs';
import * as WEB from '../kit/web-media.mjs';
import * as FL from '../kit/studio/freelib.mjs';
import { capture, openPublic } from '../kit/capture.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'clean-still-')), F = f => join(work, f);
process.env.ATH_ASSETS = F('web'); process.env.STUDIO_DIR = F('studio');
const can = (() => { try { return !!findChrome(); } catch { return false; } })() && spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0 && spawnSync(PY, ['-c', 'import cv2'], { stdio: 'ignore' }).status === 0;
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
if (!can) { console.log('skipped: this test needs Chrome, ffmpeg and Python with OpenCV'); process.exit(0); }

const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
ff('-i', join(ROOT, 'docs', 'studio', 'comment-desktop.png'), '-vf', 'crop=240:200:455:185,scale=960:-2', '-frames:v', '1', F('face.jpg')); // a face from a picture of our own docs
ff('-f', 'lavfi', '-i', 'color=c=seagreen:s=600x400:d=1', '-frames:v', '1', F('plain.jpg'));
const play = w => `<svg style="position:absolute;left:50%;top:50%;width:${w}px;height:${Math.round(w * 0.7)}px;margin:${-Math.round(w * 0.35)}px 0 0 ${-w / 2}px" viewBox="0 0 100 70"><rect width="100" height="70" rx="12" fill="#202124"/><path d="M40 20 L40 50 L67 35 Z" fill="#fff"/></svg>`;
const css = '<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#fff;font:15px sans-serif;color:#202124}main,.p{padding:13px}.m{position:relative;height:188px;border-radius:10px;overflow:hidden}.m>div,.t>div{background:url(/plain.jpg) center/cover}.m>div{position:absolute;inset:0}.t{display:flex;gap:8px;margin-top:8px}.t>div{position:relative;width:60px;height:60px}.f{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:20px 0}img{max-width:100%}</style>';
const PAGES = {
  // built like the page that showed a stranger's "watch this" in a reel: no face is needed to see that it is a video
  '/academy': `${css}<header class="p"><b>The Elk Academy</b></header><main><h1>The Elk Academy</h1><div><div class="m" id="video"><div></div>${play(64)}<span>3:55</span></div><div class="t"><div>${play(38)}</div><div></div></div></div><div class="f"><div>Private</div><div><i>24</i> <span>members</span></div><div><b><span>$</span><span>9</span>/month</b><script>"$9"</script></div><div>By Sam</div></div><button>JOIN $9/month</button><p id="text">Run your business from the woods.</p></main>`,
  '/team': `${css}<main><h1>The team</h1><figure><img src="/face.jpg"><figcaption>Jane</figcaption></figure><img src="/plain.jpg" id="map"><p id="text">Say hello.</p></main>`,
  '/coach': `${css}<section style="background:url(/face.jpg) center/cover;color:#fff;height:260px" class="p"><h1 id="text">Coach Sam</h1></section>`,
  '/player': `${css}<main><h1>How it works</h1><iframe src="/youtube-player" id="video"></iframe><p id="text">Three steps.</p></main>`,
};
const site = createServer((q, r) => (/\.jpg/.test(q.url) ? r.writeHead(200, { 'content-type': 'image/jpeg' }).end(readFileSync(F(q.url.slice(1)))) : r.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[q.url] || 'x'))); await new Promise(ok => site.listen(0, '127.0.0.1', ok));
const pub = '93.184.216.34', real = safeLookup(), lookup = (h, o, cb) => (h === pub ? cb(null, '127.0.0.1', 4) : real(h, o, cb)), url = p => `http://${pub}:${site.address().port}${p}`;
// what is still seen on a page: the ids that take up room, and its words
async function after(path, o = {}) {
  const { browser, page } = await openPublic(url(path), { phone: true, lookup });
  try { const r = await STILL.page(page, o); return { ...r, ...(await page.evaluate(() => ({ ids: [...document.querySelectorAll('[id]')].filter(e => e.getBoundingClientRect().height > 0).map(e => e.id), text: document.body.innerText, h1: getComputedStyle(document.querySelector('h1').parentElement).backgroundColor, left: document.querySelector('h1').getBoundingClientRect().height > 0 }))) }; }
  finally { await browser.close(); }
}
const JPG = f => readFileSync(F(f));

try {
  await t('a page loses its video and the small ones under it, closes up, and keeps its header, name and text', async () => {
    const r = await after('/academy'); assert.deepStrictEqual(r.ids, ['text']); assert.ok(r.left && /Private/.test(r.text) && /By Sam/.test(r.text) && /Elk Academy/.test(r.text), r.text);
    // and its fine print, by itself: nobody has to ask for the price and the member count to go (kit/page-card.mjs has how a page is then shown)
    assert.ok(!/\$|24|members|JOIN/.test(r.text), r.text); assert.deepStrictEqual(r.out, ['the picture of a video, with its play button', 'its fine print']); assert.match((await after('/academy', { asIs: true })).text, /\$\s*9[\s\S]*JOIN \$9\/month/, 'as it is, when they asked to see it');
    assert.deepStrictEqual((await after('/player')).ids, ['text'], 'a player from a video site');
  });
  await t('words nobody may see are left out with the box they are in', async () => {
    const r = await after('/academy', { without: ['$', 'members'] }); assert.ok(!/\$|9|24|members|JOIN/.test(r.text) && /Private/.test(r.text) && /By Sam/.test(r.text) && /Elk Academy/.test(r.text), r.text);
  });
  await t("a stranger's face goes with its caption, a picture without one stays, and a headline on one stays readable", async () => {
    const r = await after('/team'); assert.deepStrictEqual(r.ids, ['map', 'text']); assert.ok(!/Jane/.test(r.text) && r.left);
    const c = await after('/coach'); assert.deepStrictEqual([c.ids, c.h1], [['text'], 'rgb(23, 24, 27)'], 'white letters on a dark plain color');
    assert.deepStrictEqual((await after('/coach', { asIs: true })).out, [], 'as it is, when they asked to see it');
  });
  await t('capture_page hands on what is left out, says what it took, and a part that is only a video is refused', async () => {
    let o; const io = { snap: async (u, out, x) => { o = x; writeFileSync(out, 'jpg'); return { final: u, title: 'T', gone: ["a stranger's face"] }; }, vault: async () => 'br1' };
    const r = await WEB.capturePage({ url: 'acme.test', phone: true, without: ['$'], dir: F('pages') }, io); assert.deepStrictEqual([o.without, r.taken_out], [['$'], ["a stranger's face"]]);
    await assert.rejects(WEB.snap(url('/academy'), F('v.jpg'), { selector: '#video', lookup, w: 400 }), /that part of the page is the picture of a video/);
    await WEB.snap(url('/academy'), F('p.jpg'), { phone: true, lookup }); assert.strictEqual(await STILL.still(F('p.jpg')), null);
  });
  await t('a scrolling capture is clean too, and an older one is taken again', async () => {
    const go = () => capture(url('/academy'), { phone: true, scroll: 0.5, lookup }), r = await go(), meta = join(r.dir, 'meta.json'); assert.strictEqual(await STILL.still(join(r.dir, 'shot.png')), null); assert.ok((await go()).cached);
    writeFileSync(meta, JSON.stringify({ ...JSON.parse(readFileSync(meta, 'utf8')), clean: undefined })); assert.ok(!(await go()).cached);
  });
  await t('a picture of a video or of a stranger is not taken from the web, unless they asked to see it, nor from a free library', async () => {
    const io = { get: async () => ({ body: JPG('face.jpg'), type: 'image/jpeg' }), vault: async () => 'br1' }; await assert.rejects(WEB.fetchImage({ url: 'https://x.test/a.jpg', dir: F('img') }, io), /stranger's face/); assert.ok(!existsSync(join(F('img'), 'a.jpg')));
    assert.ok((await WEB.fetchImage({ url: 'https://x.test/a.jpg', as_is: true, dir: F('img') }, io)).file); assert.ok((await WEB.fetchImage({ url: 'https://x.test/b.jpg', dir: F('img') }, { ...io, get: async () => ({ body: JPG('plain.jpg'), type: 'image/jpeg' }) })).file);
    const deps = { fetchImpl: async () => new Response(JPG('face.jpg')), add: () => assert.fail('never added'), tmpDir: F('dl'), env: { STUDIO_API_BASE_OPENVERSE: 'http://lib.test' } };
    await assert.rejects(FL.fetchAsset({ provider: 'openverse', extId: '1', kind: 'photo', url: 'http://lib.test/a.jpg' }, {}, deps), /stranger's face/);
  });
  await t('the storyboard says so when one is on a spot all the same: a play button in a clip, a face on a picture, never the faces of a video', async () => {
    const b = F('build'); mkdirSync(b); await WEB.snap(url('/academy'), F('build/old.jpg'), { phone: true, asIs: true, lookup }); ff('-loop', '1', '-i', F('build/old.jpg'), '-t', '2', '-pix_fmt', 'yuv420p', F('build/old.mp4')); ff('-loop', '1', '-i', F('face.jpg'), '-t', '2', '-vf', 'scale=640:-2', '-pix_fmt', 'yuv420p', F('build/face.mp4'));
    const x = (file, at) => ({ file, at, dur: 1, in: 0 }); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [], inserts: [x('old.mp4', 1), x('face.mp4', 3), x('../face.jpg', 5), x('../plain.jpg', 7), { ...x('../face.jpg', 9), own: true }] }));
    // a photo they dropped in themselves is theirs to show: Studio marks it, and it is never called a stranger
    const LANE = await import('../kit/studio/lane.mjs'), put = source => LANE.inserts({ 1: { clip: 'c' } }, [{ n: 1, start: 0, seconds: 3 }], id => ({ id, kind: 'image', source }), () => F('face.jpg'))[0].own;
    assert.deepStrictEqual(['upload', 'screen', 'capture', 'openverse', 'agent'].map(put), [true, true, undefined, undefined, undefined]);
    const f = await STILL.flags(b); assert.deepStrictEqual(f.map(q => [q.check, q.at, q.end, /video/.test(q.what), /capture_page/.test(q.fix)]), [['still', 1, 2, true, true], ['still', 5, 6, false, true]]); assert.deepStrictEqual(await STILL.flags(F('none')), []);
  });
  console.log(`${n} clean picture tests passed`);
} finally { site.closeAllConnections(); site.close(); rmSync(work, { recursive: true, force: true }); }
