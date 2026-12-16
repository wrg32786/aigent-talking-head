// How a reel ends: on moving picture. The closing title stands for two seconds, and speech usually ends before that, so the last frame used to be held: a face that
// freezes. The take goes on after the last word, so its own picture is used, without a sound, as far as it is good. A file that is cut off or damaged at its end
// says it is longer than it is; its last good frame is found when it is probed. Where the take has no more, the reel ends there.
// In: a take, or a build whose cut.json asks for a longer end ("tail", "holdLast") and its captions (an end card)
// Out: where the take really ends; and the last piece with the seconds of its own picture that follow ("more"), and no tail that would stand still
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const r3 = x => +(+x).toFixed(3), ff = (...a) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
const seen = new Map(); // a file is only looked at once while it stays the same
// how alike two frames are when one is a copy of the other, as a share of full brightness. Somebody who holds a pose still breathes and blinks: on the owner's office
// take two frames in the middle of a sentence were 0.0009 apart, so ffmpeg's own 0.001 called a pose a frozen file
const SAME = 0.0001;

// { says: how long the file says it is, end: where its last good, moving frame is over, why: null, 'cut off' or 'stands still' }
function good(file) {
  let st; try { st = fs.statSync(file); } catch { return null; } const key = `${file}|${st.size}|${Math.round(st.mtimeMs)}`; if (seen.has(key)) return seen.get(key);
  const p = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration,r_frame_rate:format=duration', '-of', 'json', file], { encoding: 'utf8' }); let j = null; try { j = JSON.parse(p.stdout); } catch { /* said below */ }
  const v = j && (j.streams || [])[0], says = +((v && v.duration) || ((j || {}).format || {}).duration || 0); if (!v || !says) return null;
  const [a, b] = String(v.r_frame_rate || '25/1').split('/').map(Number), frame = 1 / Math.max(1, a / (b || 1) || 25), from = Math.max(0, says - 8), o = ff('-v', 'info', '-ss', String(from), '-i', file, '-an', '-sn', '-vf', `scale=180:-2,freezedetect=n=${SAME}:d=0.25,showinfo`, '-f', 'null', '-').stderr || '';
  const last = Math.max(0, ...[...o.matchAll(/pts_time:([\d.]+)/g)].map(m => +m[1])), end = last ? from + last + frame : says, F = [];
  // the stretches that stand still. A new keyframe breaks one for a frame, so those that follow each other are one. It is the end of the file when it lasts until there
  for (const m of o.matchAll(/freeze_(start|end): ([\d.]+)/g)) { if (m[1] === 'start') F.push([+m[2], null]); else if (F.length) F[F.length - 1][1] = +m[2]; }
  let i = F.length - 1, stop = null; if (i >= 0 && (F[i][1] == null || last + frame - F[i][1] < 0.3)) { stop = F[i][0]; while (i > 0 && F[i - 1][1] >= stop - 0.1) stop = F[--i][0]; stop += from; }
  const out = { says: r3(says), end: r3(Math.min(end, stop ?? end)), why: stop != null && end - stop > 0.3 ? 'stands still' : says - end > 0.15 ? 'cut off' : null }; seen.set(key, out); return out;
}
// what to tell about a take, in plain words, or null
const note = file => { const g = good(file); return g && g.why ? `The end of this file ${g.why === 'cut off' ? 'is damaged' : 'stands still'}: its picture stops at ${g.end.toFixed(1)} s of ${g.says.toFixed(1)}. The reel ends there and never holds a frozen frame. With the original file it can end later.` : null; };

// how long nobody speaks in a file from t on, up to max seconds: lips that move without a sound look wrong
function quiet(file, t, max) {
  const o = ff('-v', 'info', '-ss', String(t), '-t', String(max), '-i', file, '-vn', '-af', 'silencedetect=n=-32dB:d=0.1', '-f', 'null', '-').stderr || '', a = /silence_start: (-?[\d.]+)/.exec(o), b = /silence_end: ([\d.]+)/.exec(o);
  if (!/Audio:/.test(o)) return max; if (!a || +a[1] > 0.3) return 0.2; return b && +b[1] < max - 0.05 ? Math.max(0, +b[1] - 0.1) : max;
}
// the last piece with more of its take after it: the same picture from the same start, only longer. Its sound stays as it is
function longer(build, s, need) {
  const file = path.resolve(build, s.file), list = path.join(path.dirname(file), 'clips.json'); let cj; try { cj = JSON.parse(fs.readFileSync(list, 'utf8')); } catch { return; }
  const c = (cj.clips || []).find(x => path.basename(x.file) === path.basename(file)), src = c && [].concat(cj.src || []).find(x => path.basename(x) === c.take), g = src && good(src); if (!g) return;
  const at = c.src_in + s.out, room = Math.min(need, g.end - at, quiet(src, at, need)); if (!(room > 0.1)) return;
  const size = f => (spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout || '').trim(), fit = size(src) === size(file) ? '' : `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)*${(cj.cropx && typeof cj.cropx === 'object' ? cj.cropx[c.take] : cj.cropx) ?? 0.5}:(ih-1920)*0.5,setsar=1,` /* with several takes each has its own crop (kit/clip.py) */, tmp = file.replace(/\.mp4$/i, '') + '.more.mp4';
  const r = ff('-v', 'error', '-y', '-ss', String(c.src_in), '-t', (s.out + room).toFixed(3), '-i', src, '-i', file, '-map', '0:v:0', '-map', '1:a:0?', '-vf', fit + 'fps=24,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-c:a', 'copy', '-movflags', '+faststart', tmp);
  if (r.status === 0 && good(tmp)) fs.renameSync(tmp, file); else fs.rmSync(tmp, { force: true });
}
// cut: cut.json after the closing title asked for its time (kit/rules.cjs holdCta), changed in place. Returns a line to log, or null. The short tail every reel has stays
const SHORT = 0.35;
// caps: captions.js, for an end card. Under a card that fills the frame, or with a title that asks the last frame to hold (cut.holdLast), the tail stays: the
// last frame stands under the card (never seen) or as they asked (lap3c: the take ended right after the ask and the ask could not stand its two seconds)
function into(build, cut, caps = null) {
  const s = (cut.segs || [])[(cut.segs || []).length - 1], need = cut.tail ?? 0.3; if (!s || !s.file || need <= SHORT) return null;
  const card = ((caps && caps.flips) || []).some(f => f.mode === 39 && (f.scene === 'end-card' || f.endCard === true)), hold = card || !!cut.holdLast;
  const file = path.resolve(build, s.file), has = () => { const g = good(file); return g ? g.end - s.out : null; }; let room = has(); if (room == null) return null;
  if (room < need - 0.04) { longer(build, s, need); room = has() ?? room; }
  s.more = r3(Math.max(0, Math.min(need, room))); if (s.more >= need - 0.05) { delete cut.ended; return `the end: ${s.more.toFixed(1)} s of your own picture after the last word, nothing stands still`; }
  if (hold) { delete cut.ended; return `the end: ${s.more.toFixed(1)} s of your own picture after the last word, then its last frame holds ${(need - s.more).toFixed(1)} s ${card ? 'under the end card' : 'under the closing title, as asked'}`; }
  cut.tail = s.more; cut.ended = true; return `WARNING: the take has only ${s.more.toFixed(1)} s of picture after the last word, so the reel ends there and nothing stands still (the closing title wanted ${need.toFixed(1)} s). A title of the ask can hold the last frame ("hold")`;
}
// AI-first mode: the end is as the agent asked. Only a closing title with "hold" stays up, and the picture with it, that many seconds from its last word on. A hold
// taken out again gives its time back. Returns the title when something changed
function asked(CAP, cut) {
  const F = CAP.flips || [], t = F.filter(f => +f.holdLast > 0).pop(), was = JSON.stringify([cut.tail, cut.holdLast, t && t.end]), spoken = (cut.segs || []).reduce((a, s) => a + (s.out - s.in) + (s.pad || 0), 0);
  if (cut.heldTail) { if (cut.tail === cut.heldTail[1]) cut.tail = cut.heldTail[0]; delete cut.heldTail; } delete cut.holdLast;
  const want = t && +(Math.max(t.start, ...(t.words || []).map(w => +w[0] || 0)) + +t.holdLast - spoken).toFixed(3);
  if (t && want > (cut.tail ?? 0.3) && !F.some(f => f !== t && f.mode !== 0 && f.start > t.start)) { cut.heldTail = [cut.tail ?? 0.3, want]; cut.tail = want; cut.holdLast = true; t.end = 99; }
  return JSON.stringify([cut.tail, cut.holdLast, t && t.end]) !== was ? [t].filter(Boolean) : [];
}
module.exports = { good, note, quiet, into, asked };
