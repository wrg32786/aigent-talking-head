// Probe a Studio stages backend and save it after a synthetic stage succeeds.
// In: --check or --remote URL, environment and prior scoped configuration.
// Out: a plain status summary and an atomic configuration update on setup.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import placement from './placement.cjs';
import backend from './backend.cjs';
import { python } from './local.mjs';
import { endpoint } from './remote.mjs';
import { dispatch } from './stages.mjs';
const exec = promisify(execFile);
async function checkCaptions(root, choice, env) {
  const video = join(root, 'captions.mp4');
  const fontDir = fileURLToPath(new URL('../fonts/', import.meta.url));
  const labels = ['FIRST LINE', 'SECOND LINE', 'THIRD LINE'];
  const filters = labels.map((label, i) =>
    `drawtext=fontfile=Anton-Regular.ttf:text='${label}':fontsize=42:fontcolor=white:x=(w-tw)/2:y=90:enable='between(t,${i * 2},${i * 2 + 1.99})'`);
  await exec('ffmpeg', ['-v','error','-f','lavfi','-i','color=navy:s=360x240:r=24:d=6',
    '-vf',filters.join(','),'-c:v','libx264','-threads','1',video], { cwd: fontDir });
  const counts = [];
  for (const machine of ['local', choice]) {
    const archive = join(root, machine + '.zip');
    await dispatch('teardown', machine, video, archive, { filename: 'captions.mp4', flags: ['--no-asr'] }, env);
    const script = "import json,sys,zipfile; b=json.loads(zipfile.ZipFile(sys.argv[1]).read('breakdown.json')); print(len(b['packaging']['text_cues']))";
    counts.push(Number((await exec(python(env), ['-c',script,archive])).stdout.trim()));
  }
  console.log(`Synthetic caption cues: ${counts[0]} locally and ${counts[1]} on the worker.`);
  if (counts.some(n => !Number.isInteger(n) || n < 2) || Math.abs(counts[0] - counts[1]) > 1)
    throw Error('Caption smoke mismatch');
}
async function setup() {
  if (process.argv.includes('--worker-deps')) {
    const kit = fileURLToPath(new URL('../../', import.meta.url));
    const py = join(kit, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    await exec(process.execPath, [join(kit, 'kit/setup.mjs'), '--only', 'python,rea'], { cwd: kit, timeout: 1800e3 });
    await exec(py, ['-m','pip','install','playwright'], {timeout: 900e3});
    console.log('Worker Python packages installed. The worker also uses system ffmpeg, ffprobe and Chromium.');
    return true;
  }
  const check = process.argv.includes('--check');
  const opt = name => {
    const i = process.argv.indexOf('--' + name);
    return i < 0 ? undefined : process.argv[i + 1] || '';
  };
  const remote = opt('remote');
  const env = { ...process.env };
  const config = backend.saved(env);
  if (remote !== undefined) {
    try { env.STUDIO_REMOTE = endpoint(remote).href; } catch { throw Error('Give --remote an SSH or HTTPS endpoint'); }
    env.STUDIO_CLOUD = 'remote';
  }
  const choice = backend.pick('setup', env);
  if (choice.name === 'local') { console.log('Studio will run locally. ' + choice.why); return check; }
  const app = env.STUDIO_STAGES_APP || config.app || 'aigent-studio-stages';
  if (!/^aigent-studio-stages(?:-[a-z0-9-]+)?$/.test(app)) throw Error('Choose a Studio stages app name');
  const root = await mkdtemp(join(tmpdir(), 'studio-setup-'));
  try {
    if (!check && choice.name === 'modal') {
      console.log('Building the Studio stages image on Modal.');
      for (const f of ['./modal_stages.py', './modal_hyperframes.py']) // the HyperFrames engine is its own app: no files volume, no network
        await exec(backend.python(env), ['-m','modal','deploy',fileURLToPath(new URL(f, import.meta.url))],
          { env: { ...env, STUDIO_STAGES_APP: app }, timeout: 1800e3, maxBuffer: 32 * 1024 ** 2 });
    }
    const output = join(root, 'result');
    await dispatch('check', choice.name, null, output, {}, env);
    if (choice.name === 'remote') {
      const machine = JSON.parse(await readFile(output, 'utf8'));
      console.log(`The rented box has ${machine.cores} available CPU cores. NVIDIA tooling ${machine.gpu ? 'was found' : 'was not found'}.`);
      const deps = machine.deps;
      if (!(deps.ffmpeg && deps.ffprobe && deps.cv2 && deps.rea_video && deps.playwright && (deps.chromium || deps['google-chrome']))) {
        console.log('Install the worker dependencies in the rented kit with npm run cloud:worker:setup.');
        return false;
      }
    } else console.log('The stages app is reachable on Modal.');
    if (!check) {
      const input = join(root, 'input'); await writeFile(input, '');
      await dispatch('smoke', choice.name, input, output, {}, env);
      const hashes = (await readFile(output, 'utf8')).split('\n').filter(line => /^0,/.test(line));
      if (hashes.length !== 240) throw Error('Incomplete smoke');
      await checkCaptions(root, choice.name, env);
      const target = backend.configFile(env);
      await mkdir(dirname(target), { recursive: true });
      const next = { backend: choice.name };
      if (choice.name === 'remote') next.remote = endpoint(env.STUDIO_REMOTE || config.remote).href;
      else next.app = app;
      const { randomUUID } = await import('node:crypto');
      const tmp = target + '.' + randomUUID();
      try { await writeFile(tmp, JSON.stringify(next), { mode: 0o600 }); await rename(tmp, target); }
      finally { await rm(tmp, { force: true }); }
      console.log('Ten seconds of synthetic footage passed. Studio saved this choice.');
    }
    for (const { label, where } of placement.describe(choice.name)) console.log(label + ' runs ' + where + '.');
    return true;
  } catch {
    console.log(choice.name === 'remote' ? 'The rented box did not complete the check. Run npm run setup:all in its kit and check the connection.' :
      'The Modal stages app did not complete the check. Check your Modal login and run npm run cloud:setup.');
    return false;
  } finally { await rm(root, { recursive: true, force: true }); }
}
try { if (!await setup()) process.exitCode = 1; } catch { console.error('Studio cloud setup could not finish. Check the endpoint and setup options.'); process.exitCode = 1; }
