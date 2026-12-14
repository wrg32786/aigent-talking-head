// Two processes saving Studio's state at once (CI check red in studio-reset, 12-13: ENOENT renaming state.json.tmp to state.json).
// kit/studio/core.mjs save() wrote one fixed tmp name, so the first rename moved the other process's file and the second found
// nothing. Now each write has a tmp of its own. Two children save 300 times each into one STUDIO_DIR; neither may fail, and the
// state left is whole JSON with no tmp files beside it.
// Run: node tests/state-save-race.test.mjs   (no server)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), DIR = mkdtempSync(join(tmpdir(), 'studio-save-race-'));
const core = pathToFileURL(join(ROOT, 'kit', 'studio', 'core.mjs')).href;
const child = () => new Promise(ok => {
  const p = spawn(process.execPath, ['--input-type=module', '-e', `const C = await import(${JSON.stringify(core)}); for (let i = 0; i < 300; i++) C.save(C.load());`], { env: { ...process.env, STUDIO_DIR: DIR, STUDIO_CLOUD: '' } });
  let err = ''; p.stderr.on('data', d => { err += d; }); p.on('close', code => ok({ code, err }));
});
try {
  const runs = await Promise.all([child(), child()]);
  for (const r of runs) assert.strictEqual(r.code, 0, 'a save failed: ' + r.err.split('\n').find(l => /Error/.test(l)));
  const s = JSON.parse(readFileSync(join(DIR, 'state.json'), 'utf8'));
  assert.ok(s.rev > 0, 'the state is whole and saved');
  assert.deepStrictEqual(readdirSync(DIR).filter(f => f.endsWith('.tmp')), [], 'no tmp left behind');
  console.log('ok two processes saving at once: no failed rename, whole state, no tmp left');
} finally { rmSync(DIR, { recursive: true, force: true }); }
