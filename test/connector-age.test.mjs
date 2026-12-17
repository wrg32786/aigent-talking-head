// After an update of Studio, an agent that is still connected runs the old code: its connection says so (kit/studio/state-read.mjs ageNote)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { spawn } from 'child_process';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { ageNote as note, codeUpdatedAt as updatedAt } from '../kit/studio/state-read.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('a changed code file is seen, in kit and in kit/studio; other files do not count', () => {
  const dir = mkdtempSync(join(tmpdir(), 'age-'));
  try {
    mkdirSync(join(dir, 'studio'));
    const put = (f, t) => { writeFileSync(join(dir, f), ''); utimesSync(join(dir, f), t, t); };
    put('a.mjs', 1000); put('studio/b.cjs', 2000); put('notes.json', 9000);
    assert.equal(updatedAt(dir, 2000e3), 0);
    assert.equal(updatedAt(dir, 1500e3), 2000e3);
    put('a.mjs', 3000);
    assert.equal(updatedAt(dir, 2000e3), 3000e3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('it is said on top of the result, once in 15 minutes, and the result stays whole', () => {
  const r = { content: [{ type: 'text', text: 'x' }], structuredContent: { a: 1 } }, T = Date.now() + 1e9;
  assert.equal(note(r, { now: T, at: () => 0 }), r);
  const said = note(r, { now: T + 61e3, at: () => T });
  assert.match(said.content[0].text, /^Studio was updated at .*Reconnect/);
  assert.deepEqual([said.content[1], said.structuredContent.a, said.structuredContent.studioUpdated], [r.content[0], 1, said.content[0].text]);
  assert.equal(note(r, { now: T + 120e3 }), r);
  assert.notEqual(note(r, { now: T + 61e3 + 15 * 60e3 }), r);
});

// the real connection on stdio. old: its clock says it started long before the files it runs
const ask = old => new Promise((ok, no) => {
  const p = spawn(process.execPath, [...(old ? ['--import', 'data:text/javascript,process.uptime=()=>1e9'] : []), join(ROOT, 'kit', 'mcp.mjs')], { cwd: ROOT, stdio: ['pipe', 'pipe', 'ignore'] });
  const say = m => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n'); let out = '';
  p.on('error', no);
  p.stdout.on('data', d => {
    out += d;
    for (const l of out.split('\n').slice(0, -1)) { const m = JSON.parse(l); if (m.id === 2) { p.kill(); ok(m.result.content.map(c => c.text)); } }
  });
  say({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  say({ method: 'notifications/initialized' });
  say({ id: 2, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } });
});

test('the connection itself says it, and one that is up to date does not', async () => {
  const [old, fresh] = [await ask(true), await ask(false)];
  assert.match(old[0], /^Studio was updated at /);
  assert.deepEqual(old.slice(1), fresh);
  assert.deepEqual(fresh, ['unknown tool no_such_tool']);
});
