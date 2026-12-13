// Nothing a provider or a site chose reaches the page, a log or the disk (PR 189's rule, Titus's gate 12-10, still open 3): a
// generation error kept the provider's prose, a direct download kept the server's status text and content type, and yt-dlp and
// instaloader errors kept the site's words. Now each is a status number or a sentence of our own; the words the fallbacks key on
// (ffmpeg, a status number) stay. Every far-side answer here carries MARKER, and no message may.
// Run: node tests/provider-prose.test.mjs   (local servers only, no network)
import assert from 'assert';
import http from 'http';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const M = 'MARKER-9f3c';
const listen = h => new Promise(ok => { const s = http.createServer(h); s.listen(0, '127.0.0.1', () => ok(s)); });
const srv = await listen((req, res) => { req.resume(); req.on('end', () => {
  if (req.url.startsWith('/estimate/')) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ detail: `${M} <script>alert(1)</script>` })); }
  if (req.url === '/gone.mp4') { res.writeHead(404, `${M} status text`, { 'content-type': 'text/plain' }); return res.end(M); }
  if (req.url === '/page.mp4') { res.writeHead(200, { 'content-type': `text/${M}; x=${M}` }); return res.end(M); }
  res.writeHead(404); res.end(); }); });
const BASE = `http://127.0.0.1:${srv.address().port}`;
Object.assign(process.env, { STUDIO_API_BASE_HIGGSFIELD: BASE }); // the provider's base is read from process.env: never the real one
const GEN = await import('../kit/studio/gen.mjs'), F = await import('../kit/studio/fetch.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const clean = e => { assert.ok(!String(e && e.message).includes(M), 'the far side\'s words got through: ' + (e && e.message)); return true; };
const dir = mkdtempSync(join(tmpdir(), 'provider-prose-'));

try {
  await t('a generation error is the provider\'s status number only', async () => {
    await assert.rejects(GEN.estimate({ provider: 'higgsfield', kind: 'video', prompt: 'a desk', model: 'm/x' }, {}, { env: { HF_API_KEY_ID: 'i', HF_API_KEY_SECRET: 's' } }), e => clean(e) && /500/.test(e.message));
  });
  await t('a direct download names the status number, not the server\'s reason text', async () => {
    await assert.rejects(F.download(`${BASE}/gone.mp4`, join(dir, 'a.mp4')), e => clean(e) && /404/.test(e.message));
  });
  await t('a direct link to something else is not named by its content type', async () => {
    await assert.rejects(F.download(`${BASE}/page.mp4`, join(dir, 'b.mp4')), e => clean(e) && /not a video file/.test(e.message));
  });
  await t('what yt-dlp or instaloader printed comes back in our own words, keeping what the fallbacks key on', () => {
    const said = s => F.plainSaid(`ERROR: [youtube] abc: ${s} ${M}`, 'yt-dlp');
    for (const s of ['Sign in to confirm you are not a bot', 'Private video', 'Video unavailable', 'HTTP Error 429: Too Many Requests', 'Unsupported URL', 'something new']) assert.ok(!said(s).includes(M), said(s));
    assert.match(said('HTTP Error 403: Forbidden'), /403/, 'the whole-download fallback keys on 403');
    assert.match(said('Forbidden'), /403|Forbidden/i, 'and on a bare Forbidden, as main did');
    assert.match(said('You have requested merging of multiple formats but ffmpeg is not installed'), /ffmpeg/, 'and on ffmpeg');
    assert.strictEqual(F.plainSaid('', 'instaloader'), 'instaloader could not download it');
  });
} finally { srv.close(); rmSync(dir, { recursive: true, force: true }); }
console.log(`\n${n} provider prose tests passed`);
