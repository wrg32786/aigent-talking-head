// The brain bench (kit/brain-bench.mjs): the bar is reported in both modes (offline with nothing connected, and with
// an AI agent connected through a deterministic stub), the same every run, with the license row seeing the finds.
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BB = await import('../kit/brain-bench.mjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

await ok('both modes run on every fixture, and two runs are equal', () => {
  const a = BB.bench(), b = BB.bench();
  assert.deepStrictEqual(Object.keys(a.modes), ['offline', 'agent']);
  assert.strictEqual(a.runs.length, 2 * BB.fixtures().length);
  assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
});

await ok('offline places no finds; the stub agent places finds only on footage shots, all with a license we use', () => {
  const b = BB.bench(), off = b.runs.filter(r => r.mode === 'offline'), ag = b.runs.filter(r => r.mode === 'agent');
  assert.ok(off.every(r => r.found === 0));
  assert.ok(ag.some(r => r.found > 0), 'some fixture has a story or claim line to find footage for');
  assert.ok(ag.every(r => r.rows.find(x => x.id === 'licenses').ok));
  assert.strictEqual(ag.find(r => r.id === 'repo').found, 0, 'repo mode never searches');
});

await ok('repo mode is measured by the plan check only (it plans its own B-roll)', () => {
  const r = BB.measure(BB.fixtures().find(f => f.id === 'repo'), 'offline');
  assert.deepStrictEqual(r.rows.map(x => x.id), ['plan check', 'licenses']);
});

await ok('the agent never makes a measured row worse than offline', () => {
  const b = BB.bench();
  for (const f of BB.fixtures()) { const o = b.runs.find(r => r.id === f.id && r.mode === 'offline'), a = b.runs.find(r => r.id === f.id && r.mode === 'agent');
    for (const row of o.rows) if (row.ok) assert.ok(a.rows.find(x => x.id === row.id).ok, `${f.id} ${row.id}`); }
});

await ok('the bar (kit/brain.json): both modes gate the bench, or only the one it names', () => {
  const CFG = createRequire(import.meta.url)('../kit/brain.json'), was = CFG.decisions.bar; assert.strictEqual(was, 'both');
  const list = BB.fixtures().slice(0, 1), b = BB.bench({ list });
  assert.strictEqual(b.pass, b.modes.offline.pass && b.modes.agent.pass);
  try { CFG.decisions.bar = 'offline'; assert.strictEqual(BB.bench({ list }).pass, b.modes.offline.pass); assert.strictEqual(BB.bench({ list, modes: ['agent'] }).pass, true, 'a mode that does not gate is only reported'); }
  finally { CFG.decisions.bar = was; }
});
await ok('the punch-in row: under the rate only where the picture has no room for one', () => {
  for (const r of BB.bench().runs) { const x = r.rows.find(y => y.id === 'punches'); if (x && /no room/.test(String(x.value))) assert.ok(r.rows.find(y => y.id === 'shots').value >= 5, `${r.id}: only a busy picture has no room`); }
});
await ok('every type that is not vlog meets the measured bar in both modes', () => {
  // vlog offline is one shot short: its mix is your own clips and there are none. Listed in the scorecard, not hidden.
  assert.deepStrictEqual(BB.bench().runs.filter(r => !r.pass).map(r => `${r.id} ${r.mode} ${r.rows.filter(x => !x.ok).map(x => x.id)}`), ['vlog offline shots', 'vlog agent shots']);
});

await ok('the command writes a scorecard with both modes, and exits 1 while a row fails', () => {
  const out = mkdtempSync(join(tmpdir(), 'brain-bench-'));
  let code = 0; try { execFileSync(process.execPath, [join(ROOT, 'kit', 'brain-bench.mjs'), '--out', out], { stdio: 'pipe' }); } catch (e) { code = e.status; }
  const md = readFileSync(join(out, 'scorecard.md'), 'utf8'), j = JSON.parse(readFileSync(join(out, 'scorecard.json'), 'utf8'));
  assert.ok(md.includes('## offline') && md.includes('## agent') && md.includes('"bar": "both"'));
  assert.strictEqual(code, j.pass ? 0 : 1); assert.ok(!/\u2014/.test(md));
  rmSync(out, { recursive: true, force: true });
});

console.log(`brain-bench: ${n} ok`);
