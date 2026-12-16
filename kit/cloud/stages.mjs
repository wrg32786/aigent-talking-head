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
export const registry = Object.freeze({ page_motion: 'Eased public page scroll or zoom', brandmark: 'Lit brand mark in Blender', hyperframes: 'HyperFrames HTML composition render', motion: 'Looping storyboard preview', head_region: 'Sample presenter head and shoulders', picture: 'Graded picture chunks', composite: 'Chunked quick preview composite', judge: 'Rendered word, face and cut measurements', capture: 'Title and caption frames', base: 'The cut picture with its color grade', sound: 'Final sound mix', preview: 'Preview picture', smoke: 'Ten seconds of synthetic frames', frames: 'Every-frame measurements',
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
    try { return (await proc).stdout; } finally { lines.close(); } // its last line is the stage's answer (kitOf)
  } finally { await rm(temp, { recursive: true, force: true }); }
}
// Modal's assembly stages answer "<box> kit <digest>": the kit code the deployed app runs (kit/cloud/modal_stages.py). An app deployed before
// that answers no digest. A digest that is not this Studio's kit means the cloud would draw with older code (take 2, 12-12: a cloud deployed
// before a fix drew the fault again), so its result is not used: the stage runs here and says why, once in the log and once in the job's notes
export const kitOf = out => (String(out || '').match(/ kit ([a-f0-9]{64})\s*$/m) || [])[1] || null;
export const staleOf = (name, want, out) => { const got = kitOf(out); return want && got !== want ? `The Studio cloud runs older code (${got ? got.slice(0, 12) : 'deployed before Studio checked'}; this Studio is ${want.slice(0, 12)}), so the ${name} was made on this computer. Set the cloud up again in Setup to send it this version.` : null; };
export let staleKit = null; // the last refusal, for the caller's notes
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
  const { name: choice, why } = backend.pick(name, env); staleKit = null;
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
    const out = await dispatch(name, choice, src, result, options, env, progress);
    if (choice === 'modal' && (staleKit = staleOf(name, options.kit, out))) throw Error('stale kit');
    if (!(await stat(result)).size) throw Error('Empty result');
    await rename(result, dst);
    return true;
  } catch {
    console.warn(staleKit || (choice === 'modal' ? 'Modal' : 'The rented box') + ' did not finish this step: ' + (registry[name] || name).replace(/^./, c => c.toLowerCase()) + '. Studio does it on this computer.');
    return false;
  } finally { if (temp) await rm(temp, { recursive: true, force: true }); }
}
