// Run the registry's fixed command with local kit dependencies.
// In: stage, local input and destination, options and worker environment.
// Out: one completed result or a rejected promise.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
const exec = promisify(execFile), here = dirname(fileURLToPath(import.meta.url));
export function python(env) {
  const venv = resolve(here, '../../.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  return env.PYTHON || (existsSync(venv) ? venv : process.platform === 'win32' ? 'python' : 'python3');
}
export async function local(stage, src, dst, opts, env = process.env) {
  const dir = await mkdtemp(join(dirname(dst), '.stage-local-'));
  try {
    const file = join(dir, 'options.json');
    await writeFile(file, JSON.stringify(opts), { mode: 0o600 });
    await exec(python(env), [join(here, 'stage_task.py'), stage, resolve(src), resolve(dst), '@' + resolve(file)], {
      cwd: dir, env, timeout: 2400e3
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
}
