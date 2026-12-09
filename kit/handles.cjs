// A blend at a cut is made of real frames. kit/assemble.cjs held the last frame of the shot before for the length of the
// blend (tpad stop_mode=clone), so for 0.3 s after each cut the mouth was a still frame over new words. Now that shot goes on past its out point,
// read from its own file, for as much of the blend as plays after the cut: its handle, as editors call the frames kept past a cut for a
// transition (without one an editor's dissolve repeats frames, Premiere's "insufficient media" warning: the freeze). A shot whose file has no
// room there ends on a hard cut.
// In:  a piece of the cut ({ file, out }), the length of its file in seconds, and the blend at the cut after it ({ d, lead }: its length, and how
//      much of it plays before the cut, over the shot's own last frames)
// Out: frames(seg, fileLen, tr) the frames to read past the out point (0 when none are needed), or null when the file has too few: a hard cut;
//      lengthOf(file) the length of a file's picture, read once
'use strict';
const { execFileSync } = require('child_process');
const { basename } = require('node:path');
const { statSync } = require('node:fs');
const FPS = 24;
const needed = tr => Math.max(0,Math.ceil((tr.d - (tr.lead || 0))*FPS - 1e-6));
function frames(seg, fileLen, tr) {
  if (!tr) return 0;
  const need = needed(tr); if (need <= 0) return 0;
  return Math.floor((fileLen - +seg.out) * FPS + 1e-6) >= need ? need : null;
}
function shortage(seg, len, tr) {
  if (!tr?.m || tr.exit || frames(seg,len,tr) !== null) return null;
  if (!(len > 0)) return {drawn:'cut',fix:'Check the duration of '+basename(seg.file)+' before placing this blend.'};
  const need = needed(tr), available = Math.floor((len-seg.out)*FPS+1e-6);
  const missing = (need-available)/FPS, latestOut = Math.floor(len*FPS+1e-6)/FPS-need/FPS;
  const fix = latestOut > seg.in ? 'Move the out point to '+latestOut.toFixed(3)+' s or earlier.' : 'Use a shorter blend or a take with more footage.';
  return {drawn:'cut',missing,latestOut,fix:basename(seg.file)+' needs '+missing.toFixed(3)+' s more after the out point. '+fix};
}
const cache = new Map();
function lengthOf(file) {
  let st;
  try { st = statSync(file); } catch { return 0; }
  const key = st.size+':'+st.mtimeMs, cached = cache.get(file);
  if (cached?.key === key) return cached.len;
  for (const what of [['-select_streams', 'v:0', '-show_entries', 'stream=duration'], ['-show_entries', 'format=duration']]) {
    try { const v = +execFileSync('ffprobe', ['-v', 'error', ...what, '-of', 'csv=p=0', file]).toString().trim().split('\n')[0]; if (v > 0) { cache.set(file,{key,len:v}); return v; } } catch { /* the next way */ }
  }
  return 0;
}
module.exports = { FPS, frames, lengthOf, shortage };
