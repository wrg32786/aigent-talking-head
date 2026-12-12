// Studio on 127.0.0.1 against another web page in the member's browser, and a provider's own words kept off the page.
// 1. The local model list: only the page's own call, and LOCAL_LLM_API_KEY only to the configured server.
// 2. /files/ never serves Studio's private folder (keys.json, the session), whatever the spelling or a link to it.
// 5. /files/ serves every file sandboxed, so a page an agent wrote under jobs/ runs no script with Studio's origin.
// 3. Keys are saved and tested from Studio's own origin with the page's header only.
// 4. A provider's text never reaches the page, the chat or posts.json (Find models, a public link, a Buffer refusal): fixed words.
// Run: node --test tests/studio-local-security.test.mjs   (no network, no real keys: a local mock stands in)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDERS } from '../kit/studio/keys.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), TAG = 'sec' + process.pid;
const PRIV = join(ROOT, 'jobs', '.' + TAG), LINK = join(ROOT, 'jobs', TAG + '-link'), SPOT = join(ROOT, 'jobs', '.studio');
const SECRET = 'llm-secret-' + TAG, PROVIDER_TEXT = 'PROVIDER-SAYS-' + TAG;
// a clean environment for Studio and this test: a shell can hold real provider keys (PIXABAY_API_KEY made case 3 fail on a
// correct tree), and the in-process calls in case 4 must use the throwaway folder, never the member's jobs/.studio
for (const k of Object.keys(process.env)) if (/^(STUDIO_|ANTHROPIC_|OPENAI_|LOCAL_LLM_)/.test(k) || PROVIDERS.some(p => p.env.includes(k))) delete process.env[k];
process.env.STUDIO_DIR = PRIV;
const seen = [];   // every request the mock got: [port role, path, authorization]
const mock = http.createServer((req, res) => {
  const role = req.headers.host.endsWith(':' + mockB.address().port) ? 'other' : 'mine';
  seen.push([role, req.url, req.headers.authorization || '']);
  if (req.url === '/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'm1' }] })); }
  if (req.url.startsWith('/v1/chat') || req.url.startsWith('/v1/videos')) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: PROVIDER_TEXT } })); }
  if (req.url === '/bad/models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(PROVIDER_TEXT); }   // not JSON: the parser quotes it
  if (req.url === '/page.html') { res.writeHead(200, { 'content-type': 'application/x-' + PROVIDER_TEXT.toLowerCase() }); return res.end(); }
  if (req.url === '/graphql' || req.url === '/') { let b = ''; req.on('data', d => { b += d; }); return req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (/StudioOrgs/.test(b)) return res.end(JSON.stringify({ data: { account: { organizations: [{ id: 'org1', name: 'Org' }] } } }));
    if (/StudioChannels/.test(b)) return res.end(JSON.stringify({ data: { channels: [{ id: 'ch-li', name: 'li', service: 'linkedin' }] } }));
    if (/StudioCreatePost/.test(b)) return res.end(JSON.stringify({ data: { createPost: { __typename: 'MutationError', message: PROVIDER_TEXT } } }));
    res.end(JSON.stringify({ errors: [{ message: PROVIDER_TEXT + ' unauthorized' }] }));
  }); }
  res.writeHead(500); res.end(PROVIDER_TEXT);
});
const mockB = http.createServer((req, res) => mock.emit('request', req, res));
let url = '', port = 0, srv, A = '', B = '', linked = false;

test.before(async () => {
  await new Promise(r => mock.listen(0, '127.0.0.1', r)); await new Promise(r => mockB.listen(0, '127.0.0.1', r));
  A = `http://127.0.0.1:${mock.address().port}`; B = `http://127.0.0.1:${mockB.address().port}`;
  mkdirSync(PRIV, { recursive: true }); writeFileSync(join(PRIV, 'keys.json'), JSON.stringify({ pexels: 'never-served-' + TAG }));
  mkdirSync(SPOT, { recursive: true }); writeFileSync(join(SPOT, TAG + '.txt'), 'never-served-' + TAG);
  try { symlinkSync(PRIV, LINK, 'junction'); linked = true; } catch { /* no links on this machine: case 2 says so */ }
  srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT,
    env: { ...process.env, CI: '1', STUDIO_DIR: PRIV, STUDIO_CHAT: 'local', STUDIO_LOCAL_URL: A + '/v1', STUDIO_MODEL: 'm1', LOCAL_LLM_API_KEY: SECRET, STUDIO_AGENT_CLIENT: '' } });
  let out = ''; url = await new Promise((ok, bad) => { srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:(\d+))/); if (m) ok(m[1]); }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
  port = +url.split(':').pop();
});
test.after(() => { srv?.kill(); mock.close(); mockB.close(); for (const p of [LINK, PRIV, join(SPOT, TAG + '.txt')]) rmSync(p, { recursive: true, force: true }); });

const get = (path, headers = {}) => fetch(url + path, { headers });
const post = (path, body, headers = {}) => fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const PAGE = () => ({ 'x-studio-page': '1', origin: `http://127.0.0.1:${port}` });

test('1. the model list: only the page asks, and the local key goes only to the configured server', async () => {
  const n = seen.length;
  assert.equal((await get('/api/llm/models?base=' + encodeURIComponent(B + '/v1'))).status, 403, 'another page cannot fire it');
  assert.equal(seen.length, n, 'and nothing was sent');
  assert.equal((await get('/api/llm/models?base=' + encodeURIComponent(B + '/v1'), { 'x-studio-page': '1' })).status, 200);
  assert.deepEqual(seen.at(-1), ['other', '/v1/models', ''], 'a server named in the request gets no key');
  assert.equal((await get('/api/llm/models', { 'x-studio-page': '1' })).status, 200);
  assert.deepEqual(seen.at(-1), ['mine', '/v1/models', 'Bearer ' + SECRET], 'the configured server gets it');
});

test('2. /files/ never serves the private folder: its own name, another case, backslashes or a link', async t => {
  if (process.platform === 'win32') assert.ok(linked, 'a junction needs no rights on Windows, so the link case always runs here');
  else if (!linked) t.diagnostic('no link could be made on this machine: the link spelling was NOT checked');
  const tries = [`/files/jobs/.${TAG}/keys.json`, `/files/jobs/.STUDIO/${TAG}.txt`, `/files/jobs/.studio/${TAG}.txt`, `/files/jobs%5C.studio%5C${TAG}.txt`, ...(linked ? [`/files/jobs/${TAG}-link/keys.json`] : [])];
  for (const p of tries) {
    const r = await get(p), body = await r.text();
    assert.ok(!body.includes('never-served-' + TAG), `${p} served the private file (${r.status})`);
    assert.notEqual(r.status, 200, p);
  }
  writeFileSync(join(ROOT, 'jobs', TAG + '-ok.txt'), 'served-' + TAG);
  try { assert.equal(await (await get(`/files/jobs/${TAG}-ok.txt`)).text(), 'served-' + TAG, 'an ordinary job file is still served'); }
  finally { rmSync(join(ROOT, 'jobs', TAG + '-ok.txt'), { force: true }); }
});

test('3. keys are saved and tested only from Studio\'s origin with the page header', async () => {
  const saved = async () => (await (await get('/api/keys')).json()).keys.find(k => k.id === 'pixabay').from;
  for (const [why, h] of [['no origin, no header', {}], ['the header without an origin', { 'x-studio-page': '1' }], ['Studio\'s origin without the header', { origin: `http://127.0.0.1:${port}` }], ['another local port', { 'x-studio-page': '1', origin: `http://localhost:${port + 1}` }],
    ['[::1] at this port (Studio listens on 127.0.0.1 only)', { 'x-studio-page': '1', origin: `http://[::1]:${port}` }], ['localhost at this port', { 'x-studio-page': '1', origin: `http://localhost:${port}` }]]) {
    assert.equal((await post('/api/keys', { id: 'pixabay', value: 'pix-' + TAG }, h)).status, 403, why);
    assert.equal((await post('/api/keys/test', { id: 'pixabay' }, h)).status, 403, why + ' (test)');
  }
  assert.equal(await saved(), null, 'nothing was saved');
  assert.equal((await post('/api/keys', { id: 'pixabay', value: 'pix-' + TAG }, PAGE())).status, 200);
  assert.equal(await saved(), 'settings');
  assert.equal((await post('/api/keys', { id: 'pixabay', remove: true }, PAGE())).status, 200);
  const r = await new Promise((ok, bad) => http.get({ host: '127.0.0.1', port, path: '/', headers: { host: `localhost:${port}` } }, ok).on('error', bad)); r.resume();
  assert.equal(r.statusCode, 302); assert.equal(r.headers.location, `http://127.0.0.1:${port}/`, 'the page opened at localhost moves to the address whose Origin it trusts');
});

test('4. a provider\'s error text never reaches the page, the chat or a Buffer result', async () => {
  const KEYS = await import('../kit/studio/keys.mjs'), P = await import('../kit/studio/post.mjs');
  const env = { ...process.env, STUDIO_API_BASE_PEXELS: A, STUDIO_API_BASE_BUFFER: A, BUFFER_API_KEY: 'buf-' + TAG };
  const t1 = await KEYS.test('pexels', { value: 'k-' + TAG, env });
  assert.equal(t1.error, 'Pexels answered 500.');
  const t2 = await KEYS.test('openai', { value: 'k-' + TAG, env: { ...env, STUDIO_API_BASE_OPENAI: 'http://127.0.0.1:9' } });
  assert.match(t2.error, /^Could not reach OpenAI \([A-Z_]+|it did not answer in time|no answer\)\.$/);
  await assert.rejects(P.gql('query { x }', undefined, { key: 'buf-' + TAG, env, tries: 1 }), e => e.message === 'Buffer did not accept the key.');
  const chat = await (await post('/api/chat', { text: 'calmer please' })).json();
  assert.ok(chat.reply && /local answered 500/.test(chat.reply), chat.reply);
  const models = await (await get('/api/llm/models?base=' + encodeURIComponent(A + '/bad'), { 'x-studio-page': '1' })).json();
  assert.equal(models.error, `${A}/bad: it answered 200 with no model list. Is Ollama, LM Studio or your llama.cpp server running?`, 'Find models: no piece of an answer that is not JSON');
  const pub = await P.checkPublic(A + '/page.html', { env });
  assert.equal(pub.error, 'The link does not open a video file. Buffer needs a direct link to the file.');
  const JOB = TAG + '-post', hist = join(ROOT, 'jobs', JOB, 'post', 'posts.json');
  let saved = '';
  try {
    const out = await P.send({ job: JOB, url: 'https://example.com/reel.mp4', channels: ['ch-li'], caption: 'hello', checkLink: false }, { env });
    assert.equal(out.results[0].error, 'Buffer did not create the post.');
    saved = readFileSync(hist, 'utf8'); assert.match(saved, /Buffer did not create the post\./, 'the refusal is in posts.json');
  } finally { rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); }
  for (const s of [t1.error, t2.error, chat.reply, JSON.stringify(chat), models.error, pub.error, saved]) assert.ok(!String(s).includes(PROVIDER_TEXT), 'provider text reached us: ' + String(s).slice(0, 200));
});

test('8. serveFile sandboxes by default: a route that names no headers, a 404 and a 416 are sandboxed; Studio\'s own page is not', async () => {
  const bank = join(PRIV, 'teardowns', TAG); mkdirSync(bank, { recursive: true }); writeFileSync(join(bank, 'frame.png'), 'not really a png');
  writeFileSync(join(ROOT, 'jobs', TAG + '-r.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  try {
    const pic = await get(`/api/teardowns/bank/${TAG}/file/frame.png`);
    assert.equal(pic.status, 200); assert.equal(pic.headers.get('content-security-policy'), 'sandbox', 'a route that names no headers');
    const missing = await get(`/files/jobs/${TAG}-none.svg`);
    assert.equal(missing.status, 404); assert.equal(missing.headers.get('content-security-policy'), 'sandbox', '404');
    const range = await get(`/files/jobs/${TAG}-r.svg`, { range: 'bytes=999999-' });
    assert.equal(range.status, 416); assert.equal(range.headers.get('content-security-policy'), 'sandbox', '416');
    const page = await get('/');
    assert.equal(page.status, 200); assert.equal(page.headers.get('content-security-policy'), null, 'Studio\'s own page runs its scripts');
  } finally { rmSync(bank, { recursive: true, force: true }); rmSync(join(ROOT, 'jobs', TAG + '-r.svg'), { force: true }); }
});

test('7. /api/brand serves a brand mark sandboxed: an SVG someone added runs no script with Studio\'s origin', async () => {
  const dir = join(PRIV, 'brands'); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, TAG + '-mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>fetch("/api/state")</script></svg>');
  try {
    for (const name of [TAG + '-mark.svg', 'kit/example/skool-logo.svg']) {
      const r = await get('/api/brand?name=' + encodeURIComponent(name));
      assert.equal(r.status, 200, name);
      assert.equal(r.headers.get('content-security-policy'), 'sandbox', name);
      assert.match(r.headers.get('content-type'), /^image\/svg\+xml/, name);
    }
  } finally { rmSync(join(dir, TAG + '-mark.svg'), { force: true }); }
});

test('6. /files/ serves video and audio unsandboxed (Chrome plays nothing under sandbox) and unsniffed; a page or SVG stays sandboxed', async () => {
  const files = { mp4: 'video', webm: 'video', mp3: 'audio', svg: 'page', html: 'page' };
  for (const x of Object.keys(files)) writeFileSync(join(ROOT, 'jobs', `${TAG}-m.${x}`), '<script>fetch("/api/state")</script>');
  try {
    for (const [x, kind] of Object.entries(files)) for (const h of [{}, { range: 'bytes=0-7' }]) {
      const r = await get(`/files/jobs/${TAG}-m.${x}`, h), at = `${x} ${JSON.stringify(h)}`;
      assert.ok([200, 206].includes(r.status), at + ' ' + r.status);
      if (kind === 'page') { assert.equal(r.headers.get('content-security-policy'), 'sandbox', at); continue; }
      assert.equal(r.headers.get('content-security-policy'), null, at);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', at);
      assert.match(r.headers.get('content-type'), new RegExp('^' + kind + '/'), at);
    }
  } finally { for (const x of Object.keys(files)) rmSync(join(ROOT, 'jobs', `${TAG}-m.${x}`), { force: true }); }
});

test('5. /files/ serves every page sandboxed: a page written under jobs/ runs no script with Studio\'s origin', async () => {
  const f = join(ROOT, 'jobs', TAG + '-page.html');
  writeFileSync(f, '<script>fetch("/api/state")</script>');
  try {
    for (const h of [{}, { range: 'bytes=0-7' }]) {
      const r = await get(`/files/jobs/${TAG}-page.html`, h);
      assert.ok([200, 206].includes(r.status), String(r.status));
      assert.equal(r.headers.get('content-security-policy'), 'sandbox', JSON.stringify(h));
    }
  } finally { rmSync(f, { force: true }); }
});
