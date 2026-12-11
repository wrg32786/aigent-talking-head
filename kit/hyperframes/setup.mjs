// npm run hyperframes:setup: install the pinned HyperFrames CLI into kit/hyperframes/runtime (gitignored) and fetch the
// headless Chrome it renders with, so the plugged-in AI can check and render compositions on this computer.
// Heavy renders still go to Modal when Studio's cloud is set up; this is for local checks, snapshots and small renders.
// In:  nothing (the version is kit/hyperframes/pin.json); --check only reports
// Out: the CLI's doctor report, or the step that failed and how to fix it
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { quiet } from './engine.mjs';

const H = createRequire(import.meta.url)('./index.cjs');
const win = process.platform === 'win32';

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: quiet(process.env), shell: win && /^npm/.test(cmd), ...opts });
  if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ' failed (exit ' + r.status + ')');
}

export function setup({ checkOnly = false } = {}) {
  if (!H.nodeOk()) throw new Error('HyperFrames needs Node ' + H.PIN.node + ' or newer (this is ' + process.versions.node + '). Install Node 22 LTS or later, or render on Modal instead.');
  if (!checkOnly) {
    mkdirSync(H.RUNTIME, { recursive: true });
    const pkg = join(H.RUNTIME, 'package.json');
    if (!existsSync(pkg)) writeFileSync(pkg, JSON.stringify({ name: 'studio-hyperframes-runtime', private: true, type: 'module' }, null, 1) + '\n');
    console.log('Installing hyperframes@' + H.PIN.version + ' into kit/hyperframes/runtime ...');
    run(win ? 'npm.cmd' : 'npm', ['i', '--no-audit', '--no-fund', '--save-exact', H.PIN.package + '@' + H.PIN.version], { cwd: H.RUNTIME });
  }
  const st = H.status();
  if (!st.installed) throw new Error(st.fix);
  const cli = st.node ? [process.execPath, [st.bin]] : [st.bin, []];
  if (!checkOnly) { console.log('Fetching the render browser (hyperframes browser ensure) ...'); run(cli[0], [...cli[1], 'browser', 'ensure']); }
  run(cli[0], [...cli[1], 'doctor']);
  return st;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const st = setup({ checkOnly: process.argv.includes('--check') }); console.log('HyperFrames ready: ' + st.bin + ' (' + st.from + ')'); }
  catch (e) { console.error(e.message); process.exit(1); }
}
