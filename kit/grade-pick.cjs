// A grade the person picked goes on, and reaches its look. lap5e: they picked the teal and orange of the second reel; the look they copied put it on
// no shot (the lock only swaps a finish that is there: "lock finishes (teal): 0 scene finishes changed"), the reel's colour match was held at 35
// percent, and a bright green office stayed light and green with nothing said about it.
//   place  a finish they picked (their own --lock finishes=...) that is on no shot goes on every shot
//   tune   a picked teal as strong as it needs to be for teal shadows under orange skin on the take's own frames, through the render's own
//          filters (kit/grade_check.py); under a look, its darkness and contrast are held to the reference's too. What it reaches is kept in
//          cut.json (gradePick) with one plain line, which says what held it back when it cannot reach the look
//   rows   the same numbers measured on the frames of a render or quick render: the judge's "grade" row (kit/studio/judge.mjs)
// In: the cut of a draft, the finishes they picked, the look's colour target ({ mean: [L, a, b], std } in Lab), the grade match's result; a video
// Out: the cut changed in place and log lines; the judge's rows
'use strict';
const path = require('path'), { execFileSync } = require('child_process'), B = require('./beats.cjs'), R = require('./rules.cjs');

const STRENGTHS = [0.5, 0.75, 1, 1.5, 2]; // of the teal finish: 0.5 is its own default, 2 four times that
// how near the reference a grade is: lightness within LIGHT of its own, its spread (the contrast) within SPREAD of it. TEAL: shadows that lean blue
// under skin that is warmer by SPLIT, as the teardown reads a teal grade (kit/teardown/grade.cjs)
const LIGHT = 6, SPREAD = [0.7, 1.4], TEAL = { shadow: -2, split: 15 };
const same = (a, b) => B.FINISH[a] && B.FINISH[a] === B.FINISH[b], parts = f => { try { return B.parseFinish(f); } catch { return []; } };
const isTeal = f => parts(f).some(x => same(x.name, 'teal'));
const r1 = x => Math.round(x * 10) / 10;

function place(cut, picked) {
  const ids = [...new Set((picked || []).filter(f => f && f !== 'none' && B.FINISH[f]))], segs = (cut && cut.segs) || [];
  const has = f => f != null && parts(f).some(x => ids.some(id => same(x.name, id)));
  if (!ids.length || !segs.length || has(cut.finish) || segs.some(s => has(s.finish))) return [];
  for (const s of segs) s.finish = s.finish == null ? ids[0] : `${typeof s.finish === 'string' ? s.finish : B.parseFinish(s.finish).map(x => x.name).join(',')},${ids[0]}`;
  return [`finish ${ids[0]}: on all ${segs.length} shots, as they picked it (the look had put it on none)`];
}

// what is off, in plain words, of a grade's numbers g against what it must reach. target: the look's colour, or null
function misses(g, target, teal = true) {
  const out = [];
  if (!g) return [{ what: 'frames', say: 'no frames could be read' }];
  if (target && Array.isArray(target.mean)) {
    const L = target.mean[0], S = target.std && target.std[0];
    if (Math.abs(g.mean_l - L) > LIGHT) out.push({ what: g.mean_l > L ? 'lighter' : 'darker', say: `${g.mean_l > L ? 'lighter' : 'darker'} than the reference: lightness ${r1(g.mean_l)} where it has ${r1(L)}` });
    if (S && (g.std_l / S < SPREAD[0] || g.std_l / S > SPREAD[1])) out.push({ what: 'contrast', say: `${g.std_l < S ? 'flatter' : 'harder'} than the reference: a spread of ${r1(g.std_l)} where it has ${r1(S)}` });
  }
  if (teal && g.shadow_b > TEAL.shadow) out.push({ what: 'shadows', say: `the shadows are not teal (their blue ${r1(-g.shadow_b)}, teal is ${-TEAL.shadow} or more)` });
  if (teal && g.split < TEAL.split) out.push({ what: 'skin', say: `the skin is not orange against the shadows (${r1(g.split)} apart, teal and orange is ${TEAL.split} or more)` });
  return out;
}

const py = (python, args) => { const j = JSON.parse(execFileSync(python, [path.join(__dirname, 'grade_check.py'), ...args], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24, timeout: 120e3, env: { ...process.env, PYTHONUTF8: '1' } }).toString().trim().split(/\r?\n/).pop()); if (j.error) throw new Error(j.error); return j; };
const lutOf = (build, f) => (f ? `lut3d=file='${path.resolve(build, f).replace(/\\/g, '/').replace(/'/g, '')}':interp=tetrahedral` : '');
const withTeal = (f, k) => Object.fromEntries(parts(f).map(x => [x.name, same(x.name, 'teal') ? { ...(x.params || {}), strength: k } : x.params && Object.keys(x.params).length ? x.params : true]));
// the mean of rows of numbers, each weighted by how many frames it stands for
const pool = l => { const W = l.reduce((a, [, w]) => a + w, 0); return W ? Object.fromEntries(Object.keys(l[0][0]).map(k => [k, l.reduce((a, [g, w]) => a + g[k] * w, 0) / W])) : null; };

// the teal at each strength on a few frames of each take, as each segment is graded: through its LUT, then the finish
function tries(python, build, on) {
  const groups = new Map(); for (const s of on) { const k = `${s.file}|${s.lut || ''}`; if (!groups.has(k)) groups.set(k, { file: s.file, lut: s.lut, times: [] }); groups.get(k).times.push(+((s.in + s.out) / 2).toFixed(2)); }
  const out = STRENGTHS.map(() => []);
  for (const g of groups.values()) {
    const times = g.times.slice(0, 6), vfs = STRENGTHS.map(k => [lutOf(build, g.lut), B.finishChain({ teal: { strength: k } })].filter(Boolean).join(','));
    py(python, ['tune', path.resolve(build, g.file), '--times', times.join(','), '--vfs', JSON.stringify(vfs)]).tries.forEach((x, i) => { if (x) out[i].push([x, times.length]); });
  }
  return out.map(pool);
}
// the first strength that reaches it, else the one with least off, the first (the darkest) of those
const best = T => { const off = T.map(g => misses(g, T.target)), i0 = off.findIndex(m => !m.length); return i0 >= 0 ? i0 : off.reduce((b, m, k) => (m.length < off[b].length ? k : b), 0); };

// picked: the finishes they picked (a teal a pack or a recipe put on is its own); match: the grade match of the draft (kit/grade-match.cjs match),
// to say what held it. Returns log lines
function tune({ python, build, cut, picked = [], target = null, match = null }) {
  const segs = (cut && cut.segs) || [], on = segs.filter(s => isTeal(s.finish)); if (!on.length || !python || !(picked || []).some(f => same(f, 'teal'))) return [];
  let T, M = match;
  try {
    T = tries(python, build, on); T.target = target;
    // still lighter or darker than the reference they picked the grade of: its colour match at full strength, the guards still on
    const GM = require('./grade-match.cjs'), light = m => m.some(x => x.what === 'lighter' || x.what === 'darker');
    // only when every shot has the teal: a match bakes its LUTs anew and takes away the ones it did not make
    if (target && light(misses(T[best(T)], target)) && on.length === segs.length && on.every(s => s.lut) && !((M && M.shots) || []).some(x => x && x.strength >= 1)) {
      const was = on.map(s => s.lut), m2 = GM.match({ python, build, segs: on, shotStart: [0], targets: [target], strength: 1 });
      if (m2.ok) { const T2 = tries(python, build, on); T2.target = target; if (misses(T2[best(T2)], target).length <= misses(T[best(T)], target).length) { T = T2; M = m2; } else on.forEach((s, i) => { s.lut = was[i]; }); }
    }
  } catch (e) { cut.gradePick = { finish: 'teal', strength: 0.5, target, reached: null }; return [`grade: teal on ${on.length} shots at its usual strength; its look could not be measured (${String(e.message).slice(0, 120)})`]; }
  const i = best(T), off = misses(T[i], target), k = STRENGTHS[i];
  for (const s of on) s.finish = withTeal(s.finish, k);
  const sh = ((M && M.shots) || []).filter(Boolean), held = sh.filter(x => x.limit), full = sh.length && sh.every(x => x.strength >= 1);
  const why = held.length ? ` The colour match is held at ${Math.round(Math.min(...held.map(x => x.strength)) * 100)}% ${held[0].limit === 'black' ? 'so no more of the picture goes black than in the reference' : 'so the bright parts do not blow out'}.` : full ? ' That is with the reference\'s colour matched in full: the shots are far brighter than the reference.' : '';
  const line = off.length ? `The teal and orange grade they picked is on all ${on.length} shots and does not reach the look: ${off.map(m => m.say).join('; ')}.${why} Tell them in plain words, and offer to push it further or to keep it.`
    : `grade: teal and orange on all ${on.length} shots at strength ${k}: teal shadows under orange skin${target ? ', as dark as the reference' : ''}${full ? ' (the reference\'s colour matched in full)' : ''}`;
  cut.gradePick = { finish: 'teal', strength: k, target, reached: !off.length, predicted: Object.fromEntries(Object.entries(T[i]).map(([a, v]) => [a, r1(v)])), misses: off.map(m => m.what), line };
  return [off.length ? `grade: ${line}` : line];
}

// the judge's row: the same numbers on the frames of the video that was made. video: its file; cut: its cut.json
function rows({ python, video, cut }) {
  const g = cut && cut.gradePick; if (!g || !python || !video) return [];
  const T = R.timeline(cut).segs.filter(x => isTeal(x.s.finish)).map(x => +((x.start + x.end) / 2).toFixed(2)).slice(0, 8); if (!T.length) return [];
  let m; try { m = py(python, ['measure', video, '--times', T.join(',')]).all; } catch { return []; }
  const off = misses(m, g.target), say = x => `lightness ${r1(x.mean_l)}, contrast ${r1(x.std_l)}, shadows ${r1(x.shadow_b)} blue-yellow, skin ${r1(x.split)} warmer than them`;
  return [{ id: 'grade', ok: !off.length, ours: say(m), ...(g.target ? { theirs: `lightness ${r1(g.target.mean[0])}, contrast ${r1(g.target.std[0])}` } : {}),
    at: off.map(x => ({ what: x.say })), fix: off.length ? `The teal and orange they picked does not reach the look on the frames of this video: ${off.map(x => x.say).join('; ')}. Tell them in plain words, and offer to push the grade further (a darker colour match, a stronger teal) or to keep it.` : undefined }];
}

module.exports = { place, tune, rows, misses, STRENGTHS, LIGHT, SPREAD, TEAL };
