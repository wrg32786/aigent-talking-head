// Restore a cloud reference package before Studio maps it into Reel.md.
// In: rea-video arguments, package directory and Studio's stage reporter.
// Out: true when the complete package is available.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rename, rm, stat, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, rmSync } from 'node:fs';
import backend from './backend.cjs';
export const remoteReader = () => backend.pick('teardown').name !== 'local';
import { attempt } from './stages.mjs';
const exec = promisify(execFile);
export function startReferenceReads(video, out, frameFile, { reuse, speech, model, fps }) {
  const framesReady = (reuse && existsSync(frameFile)) || attempt('frames', video, frameFile);
  const modal = backend.pick('teardown').name === 'modal';
  const speechFile = join(out, '.whisper-' + process.pid + '.json');
  const speechReady = modal && !(reuse && existsSync(join(out, 'speech.json'))) && speech &&
    attempt('speech', video, speechFile, { model });
  const raw = join(out, 'screen-text.raw.json');
  if (!reuse) rmSync(raw, { force: true });
  const textReady = modal && !reuse && fps > 0 && fps <= 12 && attempt('reference_text', video, raw, { fps });
  return { framesReady, speechReady, speechFile, textReady };
}
export async function cloudTeardown(args, pkg, report) {
  if (args.includes('--vlm')) return false;
  const tmp = await mkdtemp(join(dirname(pkg), '.reference-'));
  try {
    const archive = join(tmp, 'package.zip'), next = join(tmp, 'next');
    const seen = new Set();
    const stage = id => { if (!seen.has(id)) { seen.add(id); report(id); } };
    if (!await attempt('teardown', args[1], archive, { filename: basename(args[1]), flags: args.filter(x => ['--no-ocr','--no-asr'].includes(x)) }, process.env, stage)) return false;
    await exec(process.env.PYTHON || 'python3', [fileURLToPath(new URL('./unpack.py', import.meta.url)), archive, next]);
    const old = await stat(pkg).catch(() => null);
    if (old) await rename(pkg, join(tmp, 'previous'));
    try { await rename(next, pkg); } catch (err) {
      if (old) await rename(join(tmp, 'previous'), pkg);
      throw err;
    }
    stage('captions'); stage('camera');
    return true;
  } catch { console.warn('The reference package could not be opened. Studio is reading the reference here.'); return false; }
  finally { await rm(tmp, { recursive: true, force: true }); }
}

export function readScreen(video, file, shots) {
  return backend.pick('screen').name === 'modal' && attempt('screen', video, file, { shots });
}

export async function referenceExtras(video, out, breakdown, titles) {
  if (backend.pick('extras').name !== 'modal') return false;
  const tmp = await mkdtemp(join(out, '.extras-'));
  try {
    const archive = join(tmp, 'extras.zip'), next = join(tmp, 'next');
    const options = { breakdown: { shots: breakdown.shots, packaging: { text_cues: breakdown.packaging?.text_cues } }, titles };
    if (!await attempt('extras', video, archive, options)) return false;
    await exec(process.env.PYTHON || 'python3', [fileURLToPath(new URL('./unpack.py', import.meta.url)), archive, next, 'extras.json']);
    const data = JSON.parse(await readFile(join(next, 'extras.json'), 'utf8'));
    if (data.shots.length !== breakdown.shots.length) return false;
    if (data.sheet) {
      data.sheet = join(out, 'contact.jpg');
      await rename(join(next, 'contact.jpg'), data.sheet);
    }
    await writeFile(join(out, 'extras.json'), JSON.stringify(data));
    return true;
  } catch { return false; }
  finally { await rm(tmp, { recursive: true, force: true }); }
}
