// GETs that spend a provider's quota or start work answer only Studio's page or the member's agent (Titus, PR 189 gate 12-10, still
// open 2): another site could fire them from an image or a link. The stock search, the Buffer channels and the step sample are
// refused (403) with neither header and answered with either; a stock answer that is not JSON is never quoted back.
// Run: node tests/own-call.test.mjs   (a stand-in server state, no network, no keys)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), STATE = mkdtempSync(join(tmpdir(), 'studio-own-call-test-'));
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const keys = ['PEXELS_API_KEY', 'PIXABAY_API_KEY', 'BUFFER_API_KEY', 'BUFFER_ACCESS_TOKEN', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY'];
const env = { ...process.env, CI: '1', STUDIO_DIR: join(STATE, 'studio'), STUDIO_BROLL_LIBRARY: join(STATE, 'lib'), STUDIO_CLOUD: '', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(STATE, 'no-chrome'), ...Object.fromEntries(keys.map(k => [k, ''])) };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
let out = '';
try {
  const url = await new Promise((ok, bad) => { srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + '\n' + out))); });
  const get = (p, h = {}) => fetch(url + p, { headers: h }).then(r => r.status);
  const GETS = ['/api/broll/stock?provider=pexels&q=desk', '/api/post/channels', '/api/sample?step=start'];
  await t('another site\'s GET (no page or agent header) is refused before any work', async () => {
    for (const p of GETS) assert.strictEqual(await get(p), 403, p);
  });
  await t('the page and the agent are answered as before', async () => {
    for (const h of [{ 'x-studio-page': '1' }, { 'x-studio-agent': '1' }]) for (const p of GETS) assert.notStrictEqual(await get(p, h), 403, `${p} with ${Object.keys(h)[0]}`);
  });
  await t('a stock answer that is not JSON is never quoted', async () => {
    const BR = await import('../kit/studio/broll.mjs'), M = 'MARKER-own-call';
    const fetchImpl = async () => new Response(`<html>${M}</html>`, { status: 200, headers: { 'content-type': 'text/html' } });
    await assert.rejects(BR.searchStock('pexels', { query: 'desk' }, { env: { PEXELS_API_KEY: 'k' }, fetchImpl }), e => !String(e.message).includes(M) && /could not read/.test(e.message));
  });
} finally { srv.kill(); rmSync(STATE, { recursive: true, force: true }); }
console.log(`\n${n} own-call tests passed`);
