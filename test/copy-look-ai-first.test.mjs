// Copy the look reaches the draft in Studio's AI-first mode. It was used only in gated mode (or with a saved look), so about twenty drafts of one ad came back in
// the house style with no word about it. When the reference's style cannot be read, the draft says so; while it is still being read, the draft waits.
// No Chrome, no keys, no network: a stand-in reel, looks kept in a temp folder. Run: node --test test/copy-look-ai-first.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), STATE = mkdtempSync(join(tmpdir(), 'copy-look-')), JOB = 'copy-look-' + process.pid, TD = `teardown/studio-${JOB}-r1`;
Object.assign(process.env, { STUDIO_DIR: STATE, LOOKS_DIR: join(STATE, 'looks') }); delete process.env.STUDIO_MODE;
const C = await import('../kit/studio/core.mjs');

test('AI-first: a draft with Copy the look carries the reference\'s look, waits for it, or says it has none', async t => {
  mkdirSync(join(ROOT, TD), { recursive: true });
  t.after(() => { for (const d of [STATE, join(ROOT, TD), join(ROOT, 'jobs', JOB), join(ROOT, 'inbox', 'studio', JOB)]) rmSync(d, { recursive: true, force: true }); });
  writeFileSync(join(ROOT, TD, 'Reel.md'), ['---', 'videomd: 1', 'name: ref4', 'description: a 2-shot reference', 'source:', '  file: ref.mp4', '  duration: 6', 'shots: 2', 'lang: en', 'x-reel: 1', '---', '', '# ref4', '',
    '## Brand kit', '- preset: auto', '- theme: neutral', '- colors: #101010, #FF5A1F, #f0f0f0', '- fonts: theme', '- logo: none', '', '## Shots', '', '```videomd-timeline', '#01 0-3 | framing close-up | face 0.17@0.33 | lab 42,2,10~22,5,7', '#02 3-6 | framing medium shot | face 0.17@0.33 | lab 42,2,10~22,5,7', '```', ''].join('\n'));
  const base = C.defaultState(), clip = join(STATE, 'take.mp4'); writeFileSync(clip, Buffer.alloc(2048));
  const save = reference => writeFileSync(join(STATE, 'state.json'), JSON.stringify({ ...C.load(), job: JOB, pack: 'magazine', footage: [clip], reference: { ...base.reference, url: 'https://example.com/reel', status: 'ready', mode: 'look', out: TD, extracted: C.extract(join(ROOT, TD, 'Reel.md')), ...reference } }));
  save({});
  const env = { ...process.env, CI: '1', STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_CLOUD: 'off', STUDIO_PREVIEWS: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs' };
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env }); t.after(() => srv.kill('SIGKILL'));
  const url = await new Promise((ok, bad) => { let out = ''; const on = d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }; srv.stdout.on('data', on); srv.stderr.on('data', on); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no Studio line\n' + out)), 30000).unref(); });
  const api = async (p, body) => { const r = await fetch(url + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const draft = async () => { const d = await api('/api/draft', {}); if (d.error) return d; for (let i = 0; i < 200; i++) { const v = await api('/api/state'); if (v.task && v.task.status !== 'running') return { ...v, last: readFileSync(join(ROOT, 'jobs', JOB, 'fake-reel.log'), 'utf8').trim().split('\n').pop() }; await new Promise(r => setTimeout(r, 100)); } throw new Error('the draft did not end'); };

  let v = await draft(); assert.ok(!v.error, JSON.stringify(v).slice(0, 300)); assert.match(v.last, /--authored/, 'this is the AI-first draft');
  assert.match(v.last, new RegExp(`--style-look look-${JOB}( |$)`)); assert.ok(!/--recipe|--recut|--pack/.test(v.last), v.last); assert.ok(v.task.lines.some(l => /^Copy the look: we used the style of/.test(l)), v.task.lines.join(' | '));

  save({ out: null, extracted: null, status: 'running' }); v = await draft(); assert.equal(v.status, 409, JSON.stringify(v).slice(0, 300)); assert.match(v.error, /still being broken down\. Copy the look needs it/);
  save({ out: null, extracted: null, status: 'error' }); v = await draft(); assert.ok(!v.error, JSON.stringify(v).slice(0, 300)); assert.ok(!/--style-look/.test(v.last)); assert.ok(v.task.lines.some(l => /Copy the look is on, but we could not read the style of/.test(l)), v.task.lines.join(' | '));
  save({ mode: 'off' }); v = await draft(); assert.ok(!/--style-look/.test(v.last) && !v.task.lines.some(l => /Copy the look/.test(l)), v.last);
});
