// A provider's answer cannot send the member's key elsewhere (Titus, PR 189 gate, 12-10): generation polling followed status_url,
// urls.get and response_url from the answer with the key attached. Now a follow-up address gets the key only on the provider's own
// site (its configured base); off it, Studio's own documented path (Higgsfield, Replicate), or nothing is sent (fal).
// Two local servers: the provider, and another origin its answers point at (another port is another origin).
// Run: node tests/gen-followup-origin.test.mjs   (no network, no keys)
import assert from 'assert';
import http from 'http';
import { rmSync } from 'fs';

const GEN = await import('../kit/studio/gen.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const listen = h => new Promise(ok => { const s = http.createServer(h); s.listen(0, '127.0.0.1', () => ok(s)); });
const json = (res, o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
const MP4 = Buffer.alloc(4096, 7);

const other = [], seen = [];   // every request the other origin got; every request the provider got
const elsewhere = await listen((req, res) => { other.push({ url: req.url, auth: req.headers.authorization || req.headers['x-goog-api-key'] || null });
  if (req.url.endsWith('.mp4')) { res.writeHead(200, { 'content-type': 'video/mp4' }); return res.end(MP4); }
  json(res, { status: 'completed', video: { url: `${O}/clip.mp4` } }); });
const O = `http://127.0.0.1:${elsewhere.address().port}`;
const provider = await listen((req, res) => { req.resume(); req.on('end', () => {
  seen.push({ method: req.method, url: req.url });
  // Higgsfield: a queued request whose status_url points at the other origin
  if (req.url === '/m/h' && req.method === 'POST') return json(res, { status: 'queued', request_id: 'r1', status_url: `${O}/requests/r1/status` });
  if (req.url === '/requests/r1/status') return json(res, { status: 'completed', video: { url: `${O}/clip.mp4` } });
  // Replicate: a prediction whose urls.get points at the other origin
  if (req.url === '/v1/models/o/n/predictions') return json(res, { id: 'p1', status: 'starting', urls: { get: `${O}/v1/predictions/p1` } });
  if (req.url === '/v1/predictions/p1') return json(res, { id: 'p1', status: 'succeeded', output: [`${O}/clip.mp4`] });
  // fal: status_url and response_url on the other origin
  if (req.url === '/fal-ai/x') return json(res, { request_id: 'f1', status_url: `${O}/fal-ai/x/requests/f1/status`, response_url: `${O}/fal-ai/x/requests/f1` });
  res.writeHead(404); res.end('{}'); }); });
const P = `http://127.0.0.1:${provider.address().port}`;
const env = { HF_API_KEY_ID: 'hf-id', HF_API_KEY_SECRET: 'hf-secret', REPLICATE_API_TOKEN: 'rep-secret', FAL_KEY: 'fal-secret',
  STUDIO_API_BASE_HIGGSFIELD: P, STUDIO_API_BASE_REPLICATE: P, STUDIO_API_BASE_FAL: P };
Object.assign(process.env, env); // the provider's base is read from process.env (kit/studio/keys.mjs baseOf): never the real provider from here
const made = [];
const run = r => GEN.run({ kind: 'video', prompt: 'a desk', seconds: 5, ...r }, {}, { env, pollMs: 1, timeoutMs: 5000 }).then(x => { made.push(x.file); return x; });
const keyed = () => other.filter(x => x.auth);

try {
  await t('Higgsfield: a status_url on another site gets no key; Studio polls the provider\'s own path', async () => {
    const x = await run({ provider: 'higgsfield', model: 'm/h' });
    assert.ok(x.file, 'the clip was made');
    assert.deepStrictEqual(keyed(), [], 'no request to the other origin carried a key: ' + JSON.stringify(other));
    assert.ok(seen.some(s => s.url === '/requests/r1/status'), 'polled on the provider');
  });
  await t('Replicate: a urls.get on another site gets no key; Studio polls the provider\'s own path', async () => {
    const x = await run({ provider: 'replicate', model: 'o/n' });
    assert.ok(x.file); assert.deepStrictEqual(keyed(), [], JSON.stringify(other)); assert.ok(seen.some(s => s.url === '/v1/predictions/p1'));
  });
  await t('fal: a status_url on another site is refused, nothing sent there, and the error never shows the key', async () => {
    await assert.rejects(run({ provider: 'fal', model: 'fal-ai/x' }), e => /outside its own site/.test(e.message) && !/fal-secret/.test(e.message));
    assert.deepStrictEqual(keyed(), [], JSON.stringify(other));
    assert.ok(!other.some(x => x.url.includes('/requests/f1')), 'the other origin was never asked');
  });
  await t('the finished file itself is fetched with no key, wherever it is', async () => {
    assert.ok(other.some(x => x.url === '/clip.mp4' && !x.auth));
  });
} finally { elsewhere.close(); provider.close(); for (const f of made) if (f) rmSync(f, { force: true }); }
console.log(`\n${n} generation follow-up origin tests passed`);
