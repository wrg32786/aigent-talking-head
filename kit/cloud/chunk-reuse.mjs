// A whole render on one cloud machine (kit/cloud/modal_whole.py) puts its picture together up to three times: the reel, the reel again when a
// word was hard to read, and the reel with its effects. Most time chunks (kit/cloud/render-chunks.mjs) come out the same each time; those are
// made once. A chunk is the same when everything makeChunk() reads for it is: its part of the cut, its text frames, its stretch of the
// picture, the masks, the B-roll, and the captions and theme files.
// In:  the job folder stage() made, and one chunk's spec
// Out: key(job, S) -> a hash of all of that; take() and keep() copy a finished chunk from and to the folder STUDIO_CHUNKS names
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
const FPS = 24, sha = x => createHash('sha1').update(x).digest('hex');

// every file in a tar by name and content, whatever order and dates it was packed with
export function tarSum(f) {
  const fd = openSync(f, 'r'), h = Buffer.alloc(512), rows = [];
  try {
    for (let at = 0; readSync(fd, h, 0, 512, at) === 512 && h[0];) {
      const size = parseInt(h.toString('latin1', 124, 136), 8) || 0, name = h.toString('utf8', 0, 100).replace(/\0.*$/s, ''), body = Buffer.alloc(size);
      if (size && readSync(fd, body, 0, size, at + 512) !== size) throw Error('a cut-off tar: ' + f);
      if (h[156] !== 53) rows.push(name + ' ' + String.fromCharCode(h[156] || 48) + ' ' + sha(body)); // 53: a folder
      at += 512 + Math.ceil(size / 512) * 512;
    }
  } finally { closeSync(fd); }
  return sha(rows.sort().join('\n'));
}

// the picture's packets, hashed as they are in the file (nothing is decoded), and the hash of the stretch a chunk reads: from the keyframe at or
// before its first frame to the next keyframe at or after its last (the picture has closed groups, kit/assemble.cjs BASEONLY). Without the headers
// a keyframe can carry (NAL 6 to 9): a join writes them into the copied parts of the effects' picture (effects/fx_windows.py); they are in head
export function packets(f) {
  const opt = { maxBuffer: 1 << 28, encoding: 'utf8' }, j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_data_hash', 'md5', '-show_entries', 'packet=pts_time,flags:stream=extradata_hash', '-of', 'json', f], opt));
  const sums = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v:0', '-c', 'copy', '-bsf:v', 'filter_units=remove_types=6-9', '-f', 'framehash', '-hash', 'md5', '-'], opt).split(/\r?\n/).filter(l => l && l[0] !== '#').map(l => l.split(',').pop().trim());
  if (sums.length !== j.packets.length) throw Error(`${sums.length} hashes for ${j.packets.length} packets`);
  return { head: (j.streams[0] || {}).extradata_hash || '', rows: j.packets.map((p, i) => ({ n: Math.round(+p.pts_time * FPS), key: p.flags.startsWith('K'), sum: sums[i] })) };
}
export function stretch({ head, rows }, a, b) {
  const keys = rows.filter(r => r.key).map(r => r.n), from = Math.max(...keys.filter(k => k <= a)), to = Math.min(Infinity, ...keys.filter(k => k >= b));
  return sha(head + rows.filter(r => r.n >= from && r.n < to).map(r => r.n - a + ' ' + r.sum).join('\n'));
}

const same = f => { const s = statSync(f); return [realpathSync(f), s.size, s.mtimeMs]; };
export function key(job, S, pk) {
  const at = n => join(job, n), text = f => (existsSync(at(f)) ? readFileSync(at(f), 'utf8') : '');
  let caps = text('captions.js'); try { const c = JSON.parse(caps.replace(/^\s*window\.CAPTIONS\s*=\s*/, '').replace(/;\s*$/, '')); delete c.boost; caps = JSON.stringify(c); } catch { /* as it is written */ } // "boost" is drawn into the text frames
  return sha(JSON.stringify([S.a, S.b, S.cut, S.env, S.faces || 0, tarSum(at(S.tar)), stretch(pk, S.a, S.b), Object.entries(S.masks).map(([k, f]) => [k, same(at(f))]), S.cut.inserts.map(s => same(at(s.file))), caps, text('theme.js')]));
}
export const take = (k, dst, dir = process.env.STUDIO_CHUNKS) => { const f = dir && join(dir, k + '.mp4'); if (!f || !existsSync(f)) return false; copyFileSync(f, dst); return true; };
export const keep = (k, src, dir = process.env.STUDIO_CHUNKS) => { if (!dir) return; mkdirSync(dir, { recursive: true }); const f = join(dir, k + '.mp4'); copyFileSync(src, f + '.part'); renameSync(f + '.part', f); };
