// Encode independent runs of base-grade pieces concurrently on a rented CPU.
// In: the kit's exact per-segment ffmpeg argument arrays, in timeline order.
// Out: one lossless elementary stream in the original order, with transition handles preserved.
'use strict';
const fs = require('node:fs');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const { pipeline } = require('node:stream/promises');

function groups(pieces) {
  const runs = [];
  pieces.forEach((piece, i) => {
    if (!i || !piece.handle) runs.push([]);
    runs[runs.length - 1].push({ ...piece, i });
  });
  return runs;
}
async function render(dir, pieces) {
  const waiting = groups(pieces);
  let failure;
  const claimed = async () => {
    while (waiting.length && !failure) {
      const run = waiting.shift();
      for (const { args, i } of run) {
        if (failure) return;
        const fd = fs.openSync(path.join(dir, 'picture-' + i), 'w');
        try {
          await new Promise((ok, no) => {
            const p = spawn('ffmpeg', ['-filter_complex_threads', '2', ...args], { stdio: ['ignore', fd, 'ignore'] });
            p.once('error', no); p.once('close', code => code === 0 ? ok() : no(Error('Base piece failed')));
          });
        } catch (e) { failure = e; } finally { fs.closeSync(fd); }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, Math.floor((os.availableParallelism?.() || 2) / 2))) }, claimed));
  if (failure) throw failure;
  for (let i = 0; i < pieces.length; i++) await pipeline(fs.createReadStream(path.join(dir, 'picture-' + i)),
    fs.createWriteStream(path.join(dir, 'all.h264'), { flags: i ? 'a' : 'w' }));
}
function joinPieces(dir, pieces) {
  const manifest = path.join(dir, 'base-pieces.json');
  fs.writeFileSync(manifest, JSON.stringify(pieces));
  execFileSync(process.execPath, [__filename, dir, manifest], { stdio: 'inherit' });
}
if (require.main === module) render(process.argv[2], JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))).catch(() => { process.exitCode = 1; });
module.exports = { groups, joinPieces };
