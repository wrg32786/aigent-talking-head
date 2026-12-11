// Dispatch fixed Studio media operations and publish only completed stage outputs.
// In: stage name, input media, destination, stage options.
// Out: true on delivery, false to use the caller's local implementation.
import { execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { mkdtemp, rm, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import placement from './placement.cjs';
import backend from './backend.cjs';
import { local } from './local.mjs';
import { remote } from './remote.mjs';
const exec = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
export const registry = Object.freeze({ page_motion: 'Eased public page scroll or zoom', brandmark: 'Lit brand mark in Blender', hyperframes: 'HyperFrames HTML composition render', motion: 'Looping storyboard preview', head_region: 'Sample presenter head and shoulders', picture: 'Graded picture chunks', composite: 'Chunked quick preview composite', judge: 'Rendered word, face and cut measurements', capture: 'Title and caption frames', base: 'Base grade', sound: 'Final sound mix', preview: 'Preview picture', smoke: 'Ten seconds of synthetic frames', frames: 'Every-frame measurements',
  extras: 'Reference graphics, camera and colour', reference_text: 'Reference text timeline', screen: 'Reference shot text, framing and colours', speech: 'Reference Whisper transcript', teardown: 'Reference shots, captions, camera and colour', still: 'One storyboard or review JPEG' });

// Warm one reference worker while the queue prepares the file. Do not delay Studio's request.
let lastWarm = -Infinity;
export function warmReference(env = process.env) {
  const config = backend.saved(env);
  if (Date.now() - lastWarm < 10000 || backend.pick('setup', env, config).name !== 'modal') return;
  lastWarm = Date.now();
  const app = env.STUDIO_STAGES_APP || config.app || 'aigent-studio-stages';
  void exec(backend.python(env), [join(here, 'modal_client.py'), app, 'warm', '', '', '{}'],
    { env, timeout: 8000 }).catch(() => {});
}

export async function dispatch(name, choice, src, dst, options = {}, env = process.env, progress) {
  if (!Object.hasOwn(registry, name) && name !== 'check') throw Error('Unknown stage');
  if (choice === 'local') return local(name, src, dst, options, env, progress);
  const config = backend.saved(env);
  if (choice === 'remote') return remote(env.STUDIO_REMOTE || config.remote, name, options, src, dst, env, progress);
  if (choice !== 'modal') throw Error('Unknown backend');
  const app = env.STUDIO_STAGES_APP || config.app || 'aigent-studio-stages';
  const temp = await mkdtemp(join(dirname(dst), '.stage-options-'));
  const file = join(temp, 'options.json');
  try {
    await writeFile(file, JSON.stringify(options), { mode: 0o600 });
    const proc = exec(backend.python(env), [join(here, 'modal_client.py'), app, name, src || '', dst, '@' + file], {
      env, timeout: name === 'check' ? 15000 : 2400e3
    });
    const lines = createInterface({ input: proc.child.stdout });
    lines.on('line', line => { if (line === 'stage captions' || line === 'stage camera') progress?.(line.slice(6)); });
    try { await proc; } finally { lines.close(); }
  } finally { await rm(temp, { recursive: true, force: true }); }
}
// Each part shares one source and writes its own numbered file. Wait for every writer before cleanup.
export async function dispatchParts(name, choice, src, dir, options, env = process.env) {
  if (choice === 'modal') return dispatch(name, choice, src, dir, options, env);
  let cursor = 0;
  const next = async () => {
    while (cursor < options.length) {
      const i = cursor++;
      await dispatch(name, choice, src, join(dir, String(i)), options[i], env);
    }
  };
  const results = await Promise.allSettled(Array.from({ length: Math.min(2, options.length) }, next));
  const failed = results.find(r => r.status === 'rejected');
  if (failed) throw failed.reason;
}
export async function attempt(name, src, dst, options = {}, env = process.env, progress) {
  const { name: choice, why } = backend.pick(name, env);
  if (choice === 'local') { console.info('Studio is processing here. ' + why); return false; }
  let temp;
  try {
    if (name === 'frames' || name === 'judge') {
      const probe = await exec('ffprobe', ['-v','error','-show_entries','format=duration','-of','csv=p=0',src], { timeout:5000 }).catch(() => null);
      const reason = placement.short(name, probe ? Number(probe.stdout.trim()) : NaN);
      if (reason) { console.info(reason); return false; }
    }
    temp = await mkdtemp(join(dirname(dst), '.stage-'));
    const result = join(temp, basename(dst));
    await dispatch(name, choice, src, result, options, env, progress);
    if (!(await stat(result)).size) throw Error('Empty result');
    await rename(result, dst);
    return true;
  } catch {
    console.warn((choice === 'modal' ? 'Modal' : 'The rented box') + ' did not return the ' + name + ' result. Studio is processing it here.');
    return false;
  } finally { if (temp) await rm(temp, { recursive: true, force: true }); }
}
