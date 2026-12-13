// Package only the files used by a base grade, preview or audio mix.
// In: build/cut.json, render settings and source media.
// Out: the original assemble.cjs output and its sound record.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import rules from '../rules.cjs';
import look from '../look.cjs';
import { attempt, staleKit } from './stages.mjs';
import * as NOTES from '../studio/notes.mjs';
const exec = promisify(execFile);
const archive = fileURLToPath(new URL('./assembly_archive.py', import.meta.url));
const settings = ['BASEONLY','SAMPLE_FAST','SAMPLE_MUTE','SAMPLE_SCALE','SPLIT_NO_MASK','SPLIT_AS_MASKED','REEL_EFFORT','NOSFX','NOBED','BEDVOL','BEDNOFADE','MASK_MODEL','OVL_OFF'];
export async function assembleStage(stage, build, out, env = process.env) {
  const dir = await mkdtemp(join(tmpdir(), 'studio-assembly-'));
  try {
    const files = new Map();
    const asset = name => {
      const src = resolve(build, name);
      if (!files.has(src)) {
        if (!/^[.](mp[34]|mov|m4[av]|mkv|avi|webm|og[gv]|wav|aac|flac|cube|png|jpe?g|webp)$/i.test(extname(src))) throw Error('Unpackaged media type');
        files.set(src, 'media/' + files.size + extname(src).toLowerCase());
      }
      return files.get(src);
    };
    const spec = look.portableAssembly(build, asset), { cut } = spec;
    for (const s of cut.segs) s.file = asset(s.file);
    const opts = Object.fromEntries(settings.filter(k => env[k]).map(k => [k, env[k]]));
    if (env.BASE) opts.BASE = asset(env.BASE);
    if (stage === 'base' || stage === 'sound') {
      for (const k of ['inserts','overlay','titles','panels','mask','headMask','person']) delete cut[k];
    } else {
      if (cut.overlay || cut.titles || cut.panels) throw Error('This preview uses overlay frames');
      for (const s of cut.inserts || []) if (s.file && !s.skip) s.file = asset(s.file);
      const mask = rules.maskSpec(cut);
      if (mask.file) cut.mask = asset(mask.file);
      if (mask.person) cut.person = asset(mask.person);
      if (cut.headMask) cut.headMask = asset(cut.headMask);
    }
    if (cut.bed && !rules.isBed(cut.bed)) cut.bed = asset(cut.bed);
    for (const s of Object.values(cut.sounds || {})) s.file = asset(s.file);
    spec.opts = opts;
    for (const [k, file] of [['faces','facezone.json'],['hits','sfx-hits.json']]) {
      if (existsSync(join(build, file))) spec[k] = JSON.parse(await readFile(join(build, file), 'utf8'));
    }
    if (env.FX_HITS) spec.fx = JSON.parse(await readFile(resolve(build, env.FX_HITS), 'utf8'));
    const manifest = join(dir, 'manifest');
    await writeFile(manifest, JSON.stringify({ spec, files: [...files] }));
    const input = join(dir, 'input'), result = join(dir, 'result'), py = env.PYTHON || 'python3';
    await exec(py, [archive, 'pack', manifest, input]);
    // this Studio's kit, packed as a deploy packs it (kit/cloud/runtime.py): the cloud's result is used only when it ran the same code
    const kit = await exec(py, ['-c', 'import sys, tempfile, pathlib; sys.path.insert(0, sys.argv[1]); from runtime import pack; print(pack(pathlib.Path(sys.argv[2]), tempfile.mkdtemp())[1])', dirname(fileURLToPath(import.meta.url)), resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')]).then(r => r.stdout.trim(), () => '');
    if (!/^[a-f0-9]{64}$/.test(kit)) { console.warn(`Studio could not read its own kit to check the cloud against, so the ${stage} is made on this computer.`); return false; } // never the cloud unchecked
    if (!await attempt(stage, input, result, { kit }, env)) { const job = basename(dirname(resolve(build))); if (staleKit && basename(dirname(dirname(resolve(build)))) === 'jobs') NOTES.log(job, { kind: 'render', text: staleKit }); return false; }
    await exec(py, [archive, 'result', result, dir]);
    const tmp = await mkdtemp(join(dirname(resolve(out)), '.assembled-'));
    try {
      await copyFile(join(dir, 'out.mp4'), join(tmp, 'out.mp4'));
      if (existsSync(join(dir, 'sound.json'))) {
        await copyFile(join(dir, 'sound.json'), join(tmp, 'sound.json'));
        await rename(join(tmp, 'sound.json'), out.replace(/\.[^./\\]+$/, '') + '.sounds.json');
      }
      await rename(join(tmp, 'out.mp4'), out);
    } finally { await rm(tmp, { recursive: true, force: true }); }
    return true;
  } catch { console.warn('Studio could not transfer this assembly. It will run here.'); return false; }
  finally { await rm(dir, { recursive: true, force: true }); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await assembleStage(process.argv[2], process.cwd(), resolve(process.argv[3])) ? 0 : 2;
}
