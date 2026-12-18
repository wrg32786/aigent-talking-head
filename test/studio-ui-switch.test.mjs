// The new Studio page (kit/studio/web/studio.html, built into kit/studio/public) is behind a switch, through a real
// throwaway Studio: without it / is the chat page, byte for byte as before; with /?ui=next, or STUDIO_UI=next for the
// server, / is the new page. /chat, /classic, /record, /memory and /connectors never change.
// Run: node --test test/studio-ui-switch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), PUB = join(ROOT, 'kit', 'studio', 'public');
const built = f => readFileSync(join(PUB, f), 'utf8');

// a Studio of its own: its own session folder, no cloud, no model, a free port. ui: STUDIO_UI for the server, or none
async function withStudio(ui, fn) {
  const STATE = mkdtempSync(join(tmpdir(), 'ui-switch-'));
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CLOUD: 'off', STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', CHROME_PATH: join(STATE, 'no-chrome') };
  delete env.STUDIO_UI; if (ui) env.STUDIO_UI = ui;
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  try {
    const url = await new Promise((ok, bad) => {
      let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); });
      srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no start\n' + out)), 20000);
    });
    await fn(async p => { const r = await fetch(url + p); return { status: r.status, type: r.headers.get('content-type') || '', body: await r.text() }; });
  } finally { srv.kill('SIGKILL'); rmSync(STATE, { recursive: true, force: true }); }
}

test('the new page is built, and every file it loads is there', () => {
  assert.ok(existsSync(join(PUB, 'studio.html')), 'kit/studio/public/studio.html (npm run studio:build)');
  const html = built('studio.html');
  assert.match(html, /<script type="module" crossorigin src="\/assets\/studio\.js"><\/script>/);
  for (const m of html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) assert.ok(existsSync(join(PUB, m[1])), 'studio.html points at a missing ' + m[1]);
  assert.doesNotMatch(html, /assets\/app\.js/, 'the new page does not load the step-by-step page');
  assert.doesNotMatch(built('chat.html'), /studio\.js|\?ui=next/, 'the chat page does not know about the new page');
});

test('without the switch: / is the chat page as before, and /?ui=next is the new page', async () => {
  const chat = built('chat.html'), next = built('studio.html'), classic = built('index.html');
  assert.notStrictEqual(chat, next);
  await withStudio(null, async get => {
    for (const p of ['/', '/?ui=', '/?ui=old', '/?ui=NEXT', '/?x=next', '/chat', '/chat.html', '/chat?ui=next', '/chat.html?ui=next']) {
      const r = await get(p); assert.strictEqual(r.status, 200, p); assert.match(r.type, /text\/html/, p); assert.strictEqual(r.body, chat, p + ' is the chat page');
    }
    for (const p of ['/?ui=next', '/?a=1&ui=next']) { const r = await get(p); assert.strictEqual(r.status, 200, p); assert.match(r.type, /text\/html/, p); assert.strictEqual(r.body, next, p + ' is the new page'); }
    for (const p of ['/classic', '/classic?ui=next', '/index.html', '/record', '/memory', '/connectors']) assert.strictEqual((await get(p)).body, classic, p + ' is the step-by-step page');
    const js = await get('/assets/studio.js'); assert.strictEqual(js.status, 200); assert.match(js.type, /javascript/);
    assert.strictEqual((await get('/assets/shared.css')).status, 200);
  });
});

test('STUDIO_UI=next: / is the new page; /chat and the step-by-step page stay', async () => {
  const chat = built('chat.html'), next = built('studio.html'), classic = built('index.html');
  await withStudio('next', async get => {
    for (const p of ['/', '/?ui=next', '/?ui=other']) assert.strictEqual((await get(p)).body, next, p);
    for (const p of ['/chat', '/chat.html', '/chat?ui=next']) assert.strictEqual((await get(p)).body, chat, p + ' is still the chat page');
    assert.strictEqual((await get('/classic')).body, classic);
  });
  // only the word next turns it on
  await withStudio('1', async get => { assert.strictEqual((await get('/')).body, chat, 'STUDIO_UI=1'); });
});
