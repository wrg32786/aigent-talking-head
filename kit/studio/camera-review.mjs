// Samples the output frames traversed by a camera move for storyboard and encoded-frame review.
// Mechanics adapted from Moh4696/cinematic-skill (MIT, (c) 2026 exploraX): render.py (--strip).
// In: assembled cut, resolved look, camera effects and the frame reader's brightness samples.
// Out: chronological camera strips and located evidence for the existing visual-design score.
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import Rules from '../rules.cjs';
import Camera from '../camera-plan/index.cjs';

export function moves(cut, look, effects = []) {
  const clock = Rules.timeline(cut), out = [];
  function add(label, a, b) {
    const first = Math.ceil(24 * Math.max(0, a) - 1e-7);
    const last = Math.ceil(24 * Math.min(clock.total, b) - 1e-7) - 1;
    if (!(last >= first)) return;
    const times = [...new Set([0, .25, .5, .75, 1].map(q => Math.round(first + q * (last-first))))]
      .map(frame => +(frame / 24).toFixed(3));
    out.push({label, times});
  }
  for (const {i, start, end, s} of clock.segs) {
    const shot = look.shots[i], delay = Math.max(0, +shot.punchDelay || 0);
    if (shot.bigPunch) add('Punch in', start + delay, Math.min(end, start + delay + Rules.PUNCH.bigDur));
    else if (+shot.push) add(shot.push > 0 ? 'Push in' : 'Pull out', start, end);
    else if (delay && (s.zoom > 1 || (s.zoom == null || s.punchRoom) && i % 2 && look.punch))
      add('Punch in', start + delay, Math.min(end, start + delay + 3/24));
  }
  for (const [i, insert] of (cut.inserts || []).entries()) {
    if (insert.skip) continue;
    const fx = look.inserts[i]?.fx || {};
    const at = +insert.at, end = at + +insert.dur;
    if (insert.image || /\.(?:jpe?g|png|webp)$/i.test(insert.file)) add('Photo push', at, end);
    else if (['push','pull','drift'].includes(fx.motion)) add('Insert ' + fx.motion, at, end);
    else if (fx.in === 'zoom') add('Insert zoom', at, Math.min(end, at + 8/24));
  }
  for (const e of effects) if (Camera.camera(e.fx)) add(e.fx, +e.start, +e.end);
  return out.sort((a,b) => a.times[0] - b.times[0]);
}

// A dark middle flanked by visible frames, using the frame judge's black (<8) and lit (>20) levels.
// All-dark grades and fades at the bookends do not establish a dropout.
export function reviewRows(strips, lightAt) {
  return strips.flatMap(strip => {
    const levels = strip.times.map(lightAt ?? ((_, i) => strip.light[i]));
    if (levels.length < 3 || !levels.every(Number.isFinite)) return [];
    const i = levels.findIndex((v,i) => v < 8 && levels.slice(0,i).some(x => x > 20) && levels.slice(i+1).some(x => x > 20));
    const time = strip.times[i < 0 ? 0 : i];
    const detail = strip.label + ' at ' + time + ' s. Sampled brightness (0–255) ' + levels.join(', ') + '.';
    return [{id:'camera move visibility', ok:i < 0, ours:detail, at:[{at:time,
      what:i < 0 ? 'No dark interruption between lit samples.' : 'The picture goes dark between visible frames.'}],
      fix:'Inspect the camera strip and keep the subject in frame throughout the move.'}];
  });
}

export function writeStrips(strips, stills, {python, sheets, dir, sig}) {
  if (!strips.length) return [];
  const specs = strips.map(({label,times},i) => ({id:'pv-' + sig + '-move-' + i, title:label,
    cols:times.length, tile_w:160, measureLight:true,
    items:times.map(t => ({src:stills.get(t), caption:t.toFixed(2) + ' s'}))}));
  const measured = JSON.parse(execFileSync(python, [sheets], {input:JSON.stringify({outDir:dir,sheets:specs}),encoding:'utf8'}));
  return specs.map(({id},i) => ({...strips[i],file:join(dir,id + '.jpg'),light:measured[id]}));
}
