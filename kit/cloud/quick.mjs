// Split the quick preview at even output frames and mux its one continuous soundtrack.
// In: the prepared small picture, overlay frame directories and finished audio.
// Out: the same preview file as Studio's local compositor, or false for a local retry.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import placement from './placement.cjs';
import backend from './backend.cjs';
import { dispatchParts } from './stages.mjs';
import { frameCount } from './render-chunks.mjs';
const here = fileURLToPath(import.meta.url);
export function quickParts(frames) {
  const count = Math.max(1, Math.min(8, Math.ceil(frames / 144)));
  const bounds = Array.from({ length: count }, (_, i) => 2 * Math.round(i * frames / (2 * count))).concat(frames);
  return bounds.slice(1).map((end, i) => ({ start: bounds[i], end }));
}
export function quickComposite(request) {
  const choice = backend.pick('composite');
  if (choice.name === 'local') return false;
  const reason = placement.short('composite', request.len);
  if (reason) { console.info(reason); return false; }
  return spawnSync(process.execPath, [here], { input: JSON.stringify(request), stdio: ['pipe','inherit','inherit'] }).status === 0;
}
async function run(spec) {
  const tmp = mkdtempSync(join(tmpdir(), 'studio-quick-'));
  try {
    const manifest = join(tmp, 'inputs.json'), input = join(tmp, 'input.zip'), outputs = join(tmp, 'parts');
    mkdirSync(outputs); writeFileSync(manifest, JSON.stringify(spec));
    execFileSync(process.env.PYTHON || 'python3', [fileURLToPath(new URL('./composite.py', import.meta.url)), manifest, input]);
    const parts = quickParts(frameCount(spec.picture));
    await dispatchParts('composite', backend.pick('composite').name, input, outputs, parts);
    for (const [i,p] of parts.entries()) if (frameCount(join(outputs,String(i))) !== p.end-p.start) throw Error('Incomplete chunk');
    writeFileSync(join(outputs,'chunks.txt'),parts.map((p,i) => `file '${i}'\nduration ${(p.end-p.start)/24}\n`).join(''));
    execFileSync('ffmpeg',['-v','error','-y','-f','concat','-i',join(outputs,'chunks.txt'),'-i',spec.sound,'-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','128k','-movflags','+faststart',spec.out],{stdio:'pipe'});
    if (frameCount(spec.out) !== parts.at(-1).end) throw Error('Incomplete preview');
  } finally { rmSync(tmp,{recursive:true,force:true}); }
}
if (process.argv[1] && resolve(process.argv[1]) === here) {
  let input=''; for await (const data of process.stdin) input+=data;
  try { await run(JSON.parse(input)); } catch { console.warn('The preview chunks did not come back complete. Studio is joining the preview here.'); process.exitCode=1; }
}
