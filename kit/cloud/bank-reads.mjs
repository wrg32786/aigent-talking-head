// Run Studio's independent reference transcript cross-checks on the selected GPU worker.
// In: reference path, scratch directory, local Python interpreter and number of reads.
// Out: word arrays in attempt order, with the local reader covering failed worker calls.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import backend from './backend.cjs';
import { dispatch } from './stages.mjs';

const exec = promisify(execFile);
const reader = fileURLToPath(new URL('../studio/tx_chunks.py', import.meta.url));

export async function bankReads(video, scratch, python, tries = 3, env = process.env) {
  const folder = await mkdtemp(join(scratch, 'bank-reads-'));
  const words = async file => JSON.parse(await readFile(file, 'utf8')).words;
  const reads = Array(tries).fill(null);
  try {
    const modal = backend.pick('speech', env).name === 'modal';
    if (modal && !env.TX_PROMPT && !env.STUDIO_TX_SIGNOFF) {
      await Promise.all(reads.map(async (_, index) => {
        const file = join(folder, 'gpu-' + index);
        try {
          await dispatch('speech', 'modal', video, file, { bank: true, model: env.TX_MODEL || 'small.en' }, env);
          reads[index] = await words(file);
        } catch { /* retry this read using the local installation below */ }
      }));
    }
    for (let index = 0; index < reads.length; index++) {
      if (reads[index]) continue;
      const file = join(folder, 'cpu-' + index);
      try {
        await exec(python, [reader, video, file, '--chunk', '120'], { env: modal ? { ...env, STUDIO_CLOUD: 'off' } : env });
        reads[index] = await words(file);
      } catch { /* preserve successful reads if this attempt fails */ }
    }
    return reads;
  } finally { await rm(folder, { recursive: true, force: true }); }
}
