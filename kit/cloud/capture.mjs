// Capture the already prepared overlay page in parallel. File-backed assets follow the page to each worker.
// In: hydrated Playwright page, frame times and layer passes.
// Out: the same named transparent PNGs that the local capture loop produces.
import { mkdtemp, readFile, writeFile, mkdir, rm, copyFile, stat } from 'node:fs/promises';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import placement from './placement.cjs';
import backend from './backend.cjs';
import { dispatchParts } from './stages.mjs';
const exec = promisify(execFile);
const helper = fileURLToPath(new URL('./capture_task.py', import.meta.url));
export function batches(times, count = 4) {
  const size = Math.max(1, Math.ceil(times.length / count));
  return Array.from({ length: Math.ceil(times.length / size) }, (_, i) => ({ start: i * size, times: times.slice(i * size, (i + 1) * size) }));
}
async function matches(page, file, time, layer) {
  const png = (await readFile(file)).toString('base64');
  return page.evaluate(async ({ png, time, layer }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    window.seek(time, layer);
    const original = document.getElementById('c');
    if (image.width !== original.width || image.height !== original.height) return false;
    const canvas = document.createElement('canvas');
    canvas.width = 216; canvas.height = 384;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const sample = frame => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const a = sample(original), b = sample(image);
    let signal = 0, error = 0;
    for (let i = 0; i < a.length; i += 4) {
      const x = a[i + 3], y = b[i + 3];
      signal += 4 * Math.max(x,y);
      error += Math.abs(x-y);
      for (let j = 0; j < 3; j++) error += Math.abs(a[i+j]*x-b[i+j]*y)/255;
    }
    return error <= signal * .025;
  }, { png, time, layer });
}
export async function capture({ page, times, passes, name, root, only, warm }) {
  const choice = backend.pick('capture');
  if (choice.name === 'local') return false;
  const reason = placement.short('capture', times.length * passes.length);
  if (reason) { console.info(reason); return false; }
  const tmp = await mkdtemp(join(tmpdir(), 'studio-capture-'));
  try {
    await warm();
    const urls = await page.evaluate(() => performance.getEntriesByType('resource').map(e => e.name));
    const allowedScripts = new Set(['overlay.html','captions.js','look.js','fonts.js','fxzones.js','lockover.js','gfx.js']);
    const assets = {};
    const devtools = await page.context().newCDPSession(page);
    const { frameTree } = await devtools.send('Page.getResourceTree');
    const resources = new Map(frameTree.resources.map(r => [r.url, r]));
    const sources = [page.url(), ...new Set([...urls, ...resources.keys()].filter(u => !/^(data|blob):/.test(u)))];
    let n = 0;
    for (const url of sources) {
      if (!url.startsWith('file:')) {
        const parsed = new URL(url);
        if (parsed.username || parsed.password || (parsed.search && parsed.hostname !== 'fonts.googleapis.com')) throw Error('Private asset');
        const resource = resources.get(url);
        if (!/^https?:/.test(url) || !['Font', 'Stylesheet', 'Image'].includes(resource?.type)) throw Error('External asset');
        if (resource.failed || resource.canceled) continue;
        const { content, base64Encoded } = await devtools.send('Page.getResourceContent', { frameId: frameTree.frame.id, url });
        const path = join(tmp, 'resource-' + n++);
        await writeFile(path, content, base64Encoded ? 'base64' : 'utf8');
        assets[url] = path;
        continue;
      }
      const path = fileURLToPath(url), ext = extname(path);
      if (/\/(?:vault|\.config|\.git)\//i.test(path)) throw Error('Private asset');
      if (!(/^[.](ttf|woff2?|otf|png|jpe?g|svg|webp|gif)$/i.test(ext) || (dirname(path) === resolve(root) && allowedScripts.has(path.split('/').pop())))) throw Error('Unpackaged resource');
      try { if ((await stat(path)).isFile()) assets[url] = path; } catch { /* optional generated scripts */ }
    }
    const input = join(tmp, 'page.zip'), manifest = join(tmp, 'files.json'), py = process.env.PYTHON || 'python3';
    await writeFile(manifest, JSON.stringify({ page: page.url(), assets }));
    await exec(py, [helper, 'pack', manifest, input]);
    const parts = batches(times, Math.min(6, Math.ceil(times.length / 48)));
    const outputs = join(tmp, 'outputs'); await mkdir(outputs);
    await dispatchParts('capture', choice.name, input, outputs, parts.map(part => ({ ...part, layers: passes.map(p => p[1]), warm: only ? times : [] })));
    for (const [i, part] of parts.entries()) {
      const dir = join(tmp, String(i)); await mkdir(dir);
      await exec(py, [helper, 'unpack', join(outputs, String(i)), dir]);
      for (const [, layer] of passes) for (let k = 0; k < part.times.length; k++) {
        if (!(await stat(join(dir, layer + '-' + (part.start + k) + '.png'))).size) throw Error('Missing frame');
      }
    }
    for (const [i, part] of parts.entries()) for (const [, layer] of passes) {
      const k = Math.floor(part.times.length / 2);
      if (!await matches(page, join(tmp, String(i), layer + '-' + (part.start+k) + '.png'), part.times[k], layer)) throw Error('The title looks different in the cloud browser');
    }
    for (const [folder, layer] of passes) {
      const dest = join(root, folder);
      if (!only) await rm(dest, { recursive: true, force: true });
      await mkdir(dest, { recursive: true });
      for (const [i, part] of parts.entries()) for (let k = 0; k < part.times.length; k++) {
        const index = part.start + k;
        await copyFile(join(tmp, String(i), layer + '-' + index + '.png'), join(dest, name(index)));
      }
    }
    return true;
  } catch (err) { const reason = ['Private asset', 'External asset', 'Unpackaged resource', 'Capture incomplete', 'The title looks different in the cloud browser'].includes(err.message) ? err.message : 'Incomplete page snapshot'; console.warn(reason + '. Studio is drawing the frames here.'); return false; }
  finally { await rm(tmp, { recursive: true, force: true }); }
}
