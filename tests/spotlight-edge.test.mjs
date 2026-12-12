// The spotlight lights by a colour alpha in the soft edge, so the wall does not ring the person (effects/fx_runner.py light_matte; tests/test_spotlight_edge.py).
// Run: node tests/spotlight-edge.test.mjs   (needs a Python with numpy and OpenCV: the effects venv, the kit venv, or PYTHON; skips without)
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), bin = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';
const py = [join(ROOT, 'effects', '.venv', bin), join(ROOT, '.venv', bin), process.env.PYTHON].filter(p => p && (p === process.env.PYTHON || existsSync(p)))
  .find(p => spawnSync(p, ['-c', 'import numpy, cv2'], { stdio: 'ignore' }).status === 0);
if (!py) console.log('skip the spotlight edge test (needs a Python with numpy and OpenCV)');
else {
  const r = spawnSync(py, [join(ROOT, 'tests', 'test_spotlight_edge.py')], { cwd: ROOT, encoding: 'utf8', timeout: 120e3 });
  assert.strictEqual(r.status, 0, String(r.stderr).split('\n').slice(-15).join('\n'));
  console.log('ok the spotlight edge: the wall stays dark, the person stays lit, alike colours keep the cut-out');
}
