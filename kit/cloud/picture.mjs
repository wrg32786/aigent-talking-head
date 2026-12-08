// Send the existing graded-picture chunk specifications through the stages transport.
// In: render-chunks staging folder and its trusted, assembled part specifications.
// Out: numbered H.264 picture parts ready for the existing seam checks and mux.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dispatchParts } from './stages.mjs';
import look from '../look.cjs';
import backend from './backend.cjs';
const exec = promisify(execFile);
export async function picture(job) {
  const manifest = JSON.parse(await readFile(join(job,'job.json'),'utf8'));
  const pkg = join(job,'picture.zip'), out = join(job,'out');
  await mkdir(out);
  await writeFile(join(job, 'styles.json'), JSON.stringify(look.assemblyStyles(job)));
  await exec(process.env.PYTHON || 'python3', [fileURLToPath(new URL('./picture_task.py', import.meta.url)),job,pkg]);
  const t = Date.now(), choice = backend.pick('picture').name;
  await dispatchParts('picture',choice,pkg,out,manifest.chunks.map(c => ({ index:c.k })));
  const secs = (Date.now()-t)/1000;
  let bytes = 0;
  for (const c of manifest.chunks) {
    const src = join(out,String(c.k)); bytes += (await stat(src)).size;
    await rename(src,src+'.mp4');
  }
  return { backend:choice, chunks:manifest.chunks.map(c => ({ k:c.k, secs })), upload_s:null,
    up_bytes:(await stat(pkg)).size, down_bytes:bytes };
}
