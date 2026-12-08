// Restore a cloud reference package before Studio maps it into Reel.md.
// In: rea-video arguments, package directory and Studio's stage reporter.
// Out: true when the complete package is available.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import backend from './backend.cjs';
export const remoteReader = () => backend.pick('teardown').name !== 'local';
import { attempt } from './stages.mjs';
const exec = promisify(execFile);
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
