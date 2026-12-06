// The Studio MCP over HTTP (kit/studio/mcp-http.mjs, fleet 9: "the Studio MCP dropped mid-session while the server stayed up").
// The Studio server answers MCP at /mcp with the very tools of npm run mcp, one server per request, so an agent whose stdio pipe
// dropped goes on with the Studio that still runs: no handshake to lose. Another host and a cross-site page are refused.
// Run: node tests/mcp-http.test.mjs   (Studio on a free port, no Chrome)
import assert from 'assert';
import { spawn } from 'child_process';
import http from 'http';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'mcp-http-'));
const env = { ...process.env, STUDIO_DIR: join(work, 'studio'), STUDIO_PREVIEWS: 'off', CI: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: 'agent', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome') };
delete env.STUDIO_PORT; // the port comes from the server that answers, never from a default
process.env.STUDIO_DIR = env.STUDIO_DIR;
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
try {
  let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
  const connect = async (name = 'mcp-http-test') => { const c = new Client({ name, version: '1.0.0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url + '/mcp'))); return c; };
  const text = r => { assert.ok(!r.isError, JSON.stringify(r).slice(0, 400)); return JSON.parse(r.content[0].text); };

  await t('the same tools over HTTP as npm run mcp has on stdio', async () => {
    const web = await connect(), pipe = new Client({ name: 'stdio-test', version: '1.0.0' });
    await pipe.connect(new StdioClientTransport({ command: process.execPath, args: [join(KIT, 'mcp.mjs')], cwd: ROOT, env, stderr: 'ignore' }));
    try { const a = (await web.listTools()).tools, b = (await pipe.listTools()).tools; assert.ok(a.length > 50, a.length); assert.deepStrictEqual(a, b); } finally { await web.close(); await pipe.close(); }
  });

  await t('a tool over HTTP works on this Studio: what one call sets, the next reads back through the page\'s own API', async () => {
    const c = await connect('claude-code');
    try {
      text(await c.callTool({ name: 'studio_set_selections', arguments: { point: 'two doors, one ask' } }));
      assert.strictEqual(text(await c.callTool({ name: 'get_edit', arguments: {} })).point, 'two doors, one ask', 'get_edit asks this server, on the port it listens on');
      const CH = await import('../kit/studio/channel.mjs'); assert.strictEqual(CH.presence().name, 'Claude Code', 'the page names the agent from its handshake');
    } finally { await c.close(); }
  });

  await t('a dropped client goes on: a call with no handshake is answered, so nothing is lost when the pipe or the agent restarts', async () => {
    const r = await fetch(url + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_edit', arguments: {} } }) });
    assert.strictEqual(r.status, 200); const j = await r.json(); assert.strictEqual(j.id, 7); assert.strictEqual(JSON.parse(j.result.content[0].text).point, 'two doors, one ask');
  });

  await t('only this computer: another host, a cross-site page and anything but a POST are refused', async () => {
    const port = +new URL(url).port, ask = (method, headers) => new Promise((yes, no) => { const q = http.request({ host: '127.0.0.1', port, path: '/mcp', method, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } }, r => { r.resume(); yes(r.statusCode); }); q.on('error', no); q.end(method === 'POST' ? JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) : undefined); });
    assert.strictEqual(await ask('POST', { host: 'evil.example' }), 403, 'DNS rebinding: a page on another name that points here');
    assert.strictEqual(await ask('POST', { origin: 'http://evil.example' }), 403, 'a cross-site page');
    assert.strictEqual(await ask('GET', { origin: 'http://evil.example' }), 403, 'a cross-site stream');
    assert.strictEqual(await ask('GET', {}), 405, 'no stream: every call is a POST of its own');
    assert.strictEqual(await ask('POST', {}), 200, 'this computer');
  });
  console.log(`\n${n} MCP over HTTP tests passed`);
} finally { srv.kill(); rmSync(work, { recursive: true, force: true }); }
