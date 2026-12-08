// Execute one fixed media operation on a rented machine over SSH stdio or authenticated HTTP.
// In: stage name, options and one media stream.
// Out: the result stream, after successful processing.
import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { availableParallelism, tmpdir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { local, python } from './local.mjs';
import { registry } from './stages.mjs';
const exec = promisify(execFile);
export async function task(stage, options, input, output) {
  if (stage !== 'check' && !Object.hasOwn(registry, stage)) throw Error('Unknown operation');
  const py = python(process.env);
  if (stage === 'check') {
    const check = await exec(py, ['-c', 'import json, shutil, importlib.util as u; print(json.dumps({k:bool(u.find_spec(k)) for k in ["cv2","playwright","rea_video"]} | {k:bool(shutil.which(k)) for k in ["ffmpeg","ffprobe","chromium","google-chrome","nvidia-smi"]}))'], { timeout: 4000 });
    const deps = JSON.parse(check.stdout);
    output.end(JSON.stringify({ cores: availableParallelism(), gpu: deps['nvidia-smi'], deps }));
    return;
  }
  const root = await mkdtemp(join(tmpdir(), 'studio-media-'));
  try {
    let bytes = 0;
    const limit = new Transform({ transform(chunk, encoding, next) {
      bytes += chunk.length;
      next(bytes > 2 ** 31 ? Error('Input too large') : null, chunk);
    } });
    const src = join(root, 'input.mp4'), dst = join(root, 'result');
    await pipeline(input, limit, createWriteStream(src));
    await local(stage, src, dst, options, process.env, id => { if (stage === 'teardown') output.write('stage ' + id + '\n'); });
    if (stage === 'teardown') output.write('result\n');
    await pipeline(createReadStream(dst), output);
  } finally { await rm(root, { recursive: true, force: true }); }
}
// A single JSON line precedes the media bytes. The remainder of its last packet belongs to the video.
async function receive(stage, stream, output) {
  const chunks = [], iter = stream[Symbol.asyncIterator]();
  let bytes = 0;
  for (;;) {
    const { value, done } = await iter.next();
    if (done) throw Error('Missing options');
    const at = value.indexOf(10);
    bytes += at < 0 ? value.length : at;
    if (bytes > 16 * 1024 ** 2) throw Error('Options too large');
    chunks.push(at < 0 ? value : value.subarray(0, at));
    if (at < 0) continue;
    const options = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const media = Readable.from((async function* () { yield value.subarray(at + 1); yield* iter; })());
    return task(stage, options, media, output);
  }
}
const hash = s => createHash('sha256').update(s).digest();
export function worker(token) {
  if (!token) throw Error('Set STUDIO_REMOTE_TOKEN before starting the worker');
  let active = 0;
  return createServer(async (req, res) => {
    if (!timingSafeEqual(hash(req.headers.authorization || ''), hash('Bearer ' + token))) { res.writeHead(401).end(); return; }
    if (active >= 4) { res.writeHead(503).end(); return; }
    if (req.method !== 'POST') { res.writeHead(405).end(); return; }
    active++;
    try { await receive(req.url.slice(1), req, res); }
    catch { if (!res.headersSent) res.writeHead(422).end(); else res.destroy(); }
    finally { active--; }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opt = name => process.argv[2] === '--' + name ? process.argv[3] || '' : undefined;
  const stage = opt('stdio');
  if (stage !== undefined) {
    try { await receive(stage, process.stdin, process.stdout); }
    catch { process.exitCode = 1; }
  } else {
    worker(process.env.STUDIO_REMOTE_TOKEN).listen(Number(process.env.STUDIO_WORKER_PORT || 4758), '127.0.0.1',
      () => console.log('Studio worker is listening on loopback'));
  }
}
