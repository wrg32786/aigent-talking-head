// The scripts that are billed on Modal refuse to run (exit 78) unless STUDIO_ALLOW_LIVE=1 is set. A shell that has
// STUDIO_CLOUD=modal for Studio is not consent to a bill: on 2026-12-16 a reviewer ran tests/cloud-render-live.mjs.
// Each run here would cost nothing even without the guard: the cloud is off for the render, and modal_tests.py is only
// imported, so a missing guard shows as exit 2 or exit 0, never as a bill.
// Run: node --test tests/live-scripts-refuse.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const env = { ...process.env, STUDIO_CLOUD: 'off' }; delete env.STUDIO_ALLOW_LIVE;
const run = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, env, encoding: 'utf8', timeout: 60000 });

test('cloud-render-live.mjs refuses without STUDIO_ALLOW_LIVE=1', () => {
  const r = run(process.execPath, [join(ROOT, 'tests', 'cloud-render-live.mjs')]);
  assert.equal(r.status, 78, r.stdout + r.stderr);
  assert.match(r.stdout, /STUDIO_ALLOW_LIVE=1/);
});

const PY = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const hasModal = run(PY, ['-c', 'import modal']).status === 0;
test('modal_tests.py refuses without STUDIO_ALLOW_LIVE=1', { skip: !hasModal && 'needs the modal package' }, () => {
  const r = run(PY, [join(ROOT, 'scripts', 'modal_tests.py')]);
  assert.equal(r.status, 78, r.stdout + r.stderr);
  assert.match(r.stderr, /STUDIO_ALLOW_LIVE=1/);
});
