// retime.cjs: cut.json "speed" on a segment (0.25 to 4; below 1 is slow motion) made real. Each retimed piece becomes a clip of
// its own (kit/retime.py: RIFE frames on the cloud GPU, blended here without it, the sound kept in step), and the segment
// points at it, so every reader of segment lengths (the timeline, captions, assembly) sees the new length as it is.
// In:  cut.json's segments, the build folder; captions.js's speedMap (what its captions were drafted with)
// Out: apply(): build/retimed/<hash>.mp4, the segment rewritten to { file, in: 0, out, speed, retimed: { file, in, out, speed } },
//      the piece's words at the new speed in build/words.json (none when the sound is silent); notes.
//      drift(): a note that stops a --rebuild when a speed differs from the one the captions were drafted with, else null.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const KIT = __dirname;
const kept = speed => speed >= 0.5 && speed <= 2;   // kit/retime.py sound_filter: the sound plays at the new speed, else silence

// [[segment, speed, source file name, in, out, length on the reel or null]] for every segment with a speed: what captions are
// drafted against. The last field is the retimed piece's length, null while the speed is only declared, so captions drafted
// before the retime never pass for captions drafted after it
const speedMap = cut => (cut.segs || []).map((s, i) => {
  const r = s.retimed, sp = s.speed;
  if (r && +sp === +r.speed) return [i, +r.speed, path.basename(r.file), +r.in, +r.out, +s.out];
  if (r) return [i, +sp, path.basename(r.file), +r.in, +r.out, null];
  return sp != null && +sp !== 1 ? [i, +sp, path.basename(String(s.file || '')), +s.in, +s.out, null] : null;
}).filter(Boolean);

function apply(cut, build, py) {
  const notes = [], wf = path.join(build, 'words.json');
  for (const [i, s] of (cut.segs || []).entries()) {
    if (s.retimed && +s.speed === +s.retimed.speed) continue;   // already made at this speed
    if (s.retimed) Object.assign(s, { file: s.retimed.file, in: s.retimed.in, out: s.retimed.out }), delete s.retimed;   // the speed changed: from the original again
    const sp = +s.speed;
    if (s.speed == null || sp === 1) continue;
    if (!(sp >= 0.25 && sp <= 4)) throw new Error(`segment ${i}: speed ${s.speed} is outside 0.25 to 4`);   // a wrong cut.json stays loud
    try { retimeOne(cut, i, s, sp, build, py, wf, notes); }
    catch (e) { notes.push(`note: segment ${i} stays at its own speed this time (the retime failed: ${String(e.message || e).split('\n')[0].slice(0, 200)})`); }
  }
  return notes;
}

function retimeOne(cut, i, s, sp, build, py, wf, notes) {
  {
    const src = path.resolve(build, s.file), hash = crypto.createHash('sha1').update(JSON.stringify([fs.statSync(src).size, fs.statSync(src).mtimeMs, src, s.in, s.out, sp])).digest('hex').slice(0, 12);
    const out = path.join(build, 'retimed', `${hash}.mp4`);
    if (!fs.existsSync(out)) {   // made under a .tmp name and renamed when whole, so a killed run never leaves a clip that looks done
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const tmp = out.replace(/\.mp4$/, '.tmp.mp4');
      const r = JSON.parse(execFileSync(py, [path.join(KIT, 'retime.py'), src, String(s.in), String(s.out), String(sp), tmp], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim().split('\n').pop());
      fs.renameSync(tmp, out);
      notes.push(`segment ${i}: ${s.in}-${s.out} s at speed ${sp} -> ${r.seconds} s (${r.how === 'rife' ? 'RIFE frames on the cloud GPU' : r.how === 'blend' ? 'frames blended here' : 'frames dropped'}, sound ${r.sound})`);
    }
    const frames = +execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim().split(',')[0];
    // the piece's words at the new speed, under the new clip's name (kit/spoken.cjs reads build/words.json before any clips.json)
    let W = {}; try { W = JSON.parse(fs.readFileSync(wf, 'utf8')); } catch {}
    if (Array.isArray(W)) notes.push(`segment ${i}: build/words.json is a list, so the slowed piece has no words for its captions`);
    else {
      const words = kept(sp) ? require('./spoken.cjs').wordsReader(build, { snap: false })(src).filter(([a, b]) => (a + b) / 2 >= s.in && (a + b) / 2 < s.out) : [];
      W[path.basename(out)] = words.map(([a, b, w, ...x]) => [+((Math.max(a, s.in) - s.in) / sp).toFixed(3), +((Math.min(b, s.out) - s.in) / sp).toFixed(3), w, ...x]);
      fs.writeFileSync(wf, JSON.stringify(W));
    }
    const was = { file: s.file, in: s.in, out: s.out, speed: sp };
    Object.assign(s, { file: path.relative(build, out).split(path.sep).join('/'), in: 0, out: +(frames / 24).toFixed(4), retimed: was });
  }
}

// a --rebuild stops when a speed differs from the one captions.js was drafted with: its times would be off from there on
function drift(cut, caps) {
  const now = speedMap(cut), was = (caps && caps.speedMap) || [];
  if (JSON.stringify(now) === JSON.stringify(was)) return null;
  const at = new Set([...now, ...was].map(x => x[0]));
  const changed = [...at].sort((a, b) => a - b).filter(i => JSON.stringify(now.find(x => x[0] === i)) !== JSON.stringify(was.find(x => x[0] === i)));
  return `segment${changed.length > 1 ? 's' : ''} ${changed.join(', ')}: the speed is not the one the captions were drafted with, so every caption after it would be off. `
    + 'Redraft the captions from the cut (your caption edits are not kept): cd build && node <kit>/autocaption.mjs --out captions.js --force, then --rebuild again.';
}

module.exports = { speedMap, apply, drift, kept };
