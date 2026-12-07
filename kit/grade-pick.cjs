// A grade the person picked goes on, and reaches its look. lap5e: they picked the teal and orange of the second reel; the look they copied put it on
// no shot (the lock only swaps a finish that is there: "lock finishes (teal): 0 scene finishes changed"), the reel's colour match was held at 35
// percent, and a bright green office stayed light and green with nothing said about it. lap5f: the teal was left 5 points lighter than the reference
// and called "as dark as the reference" (the teal's strength only moves colour, it even lifts the shadows), so the agent darkened the reel with an
// effect over the picture, which only the effects copy had. The darkness is now a step of the grade itself, in each shot's own finish.
//   place   a finish they picked (their own --lock finishes=...) that is on no shot goes on every shot
//   tune    a picked teal as strong as it needs to be for teal shadows under orange skin on the take's own frames, through the render's own
//           filters (kit/grade_check.py), then as dark as the reference (within NEAR) by the finish's darkness (kit/beats.cjs finishChain dark).
//           What it reaches is kept in cut.json (gradePick) with one plain line, which says what held it back when it cannot reach the look
//   words   a grade ask in plain words ("darker, stronger teal and orange", "moodier", "as the reference"): steps of darkness and strength
//   grade   tune, with the steps they asked for (--grade dark=1,strength=1, Studio's set_grade), or those steps on a grade nobody picked here
//   retune  the same on a render, when the ask changed after the draft
//   rows    the same numbers measured on the frames of a render or quick render: the judge's "grade" row (kit/studio/judge.mjs)
// In: the cut of a draft, the finishes they picked, the look's colour target ({ mean: [L, a, b], std } in Lab), the grade match's result, the steps
//     they asked for; a video
// Out: the cut changed in place and log lines; the judge's rows
'use strict';
const path = require('path'), { execFileSync } = require('child_process'), B = require('./beats.cjs'), R = require('./rules.cjs');

const reference=require('./reference-luma.cjs');
const STRENGTHS = [0.5, 0.75, 1, 1.5, 2]; // of the teal finish: 0.5 is its own default, 2 four times that
const SOFT = [0.25, 0.35], ALL = [...SOFT, ...STRENGTHS]; // softer than its default: only when they ask for it
// how near the reference a grade is: lightness within LIGHT of its own, its spread (the contrast) within SPREAD of it. TEAL: shadows that lean blue
// under skin that is warmer by SPLIT, as the teardown reads a teal grade (kit/teardown/grade.cjs)
const LIGHT = 6, SPREAD = [0.7, 1.4], TEAL = { shadow: -2, split: 15 };
// the grade's darkness (kit/beats.cjs finishChain dark): the midtones down by each of DARKS in turn (under 0 up). A picked grade lands within NEAR
// of the reference's lightness by itself, and each step darker they ask for is STEP darker again
const DARKS = [-0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3], NEAR = 2, STEP = 4;
// the usual strength of the finishes that have one (kit/beats.cjs FINISH), so stronger and softer are steps from it
const BASE = { teal: 0.5, warm: 0.4, cool: 0.4, crushed: 0.5, bleach: 0.7 };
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

// ---------- what they ask for ----------
// a grade ask in plain words: steps darker (under 0 lighter) and stronger (under 0 softer), or { reset } back to the reference. null: no grade ask
const MUCH = /\b(much|a lot|way|far|really|very)\b/, BACK = /\b(as|like|back to) (the|in the) (reference|reel)\b|\b(reset|auto)\b/;
const DARK = [/\b(dark(er|en)?|deeper|moodier|moody|night)\b/, /\b(light(er|en)?|brighter)\b/], STRONG = [/\b(strong(er)?|bolder|punchier|richer|intense|saturated)\b/, /\b(soft(er)?|subtler?|gentler|weaker|milder)\b/];
function words(text) {
  const t = String(text || '').toLowerCase(); if (!t.trim()) return null; if (BACK.test(t)) return { reset: true };
  const n = MUCH.test(t) ? 2 : 1, step = ([up, down]) => (up.test(t) ? n : down.test(t) ? -n : 0), dark = step(DARK), strength = step(STRONG);
  return dark || strength ? { dark, strength } : null;
}
// the steps as the reel takes them (--grade dark=1,strength=-1): whole numbers only, from -2 to 3
const lvl = x => Math.max(-2, Math.min(3, Math.round(x)));
function parsePush(v) {
  if (!v) return null; const o = { dark: 0, strength: 0 };
  for (const p of String(v).split(',')) { const [k, x] = p.split('='); if (k in o && /^\s*-?\d+\s*$/.test(String(x))) o[k] = lvl(+x); }
  return o;
}
const pushArg = p => `dark=${lvl((p && p.dark) || 0)},strength=${lvl((p && p.strength) || 0)}`;
const steps = (n, up, down) => (n ? `${Math.abs(n) > 1 ? `${Math.abs(n)} steps ` : ''}${n > 0 ? up : down}` : '');
const say = P => [steps((P || {}).dark, 'darker', 'lighter'), steps((P || {}).strength, 'stronger', 'softer')].filter(Boolean).join(' and ') || 'as the reference';
// the colour to reach: the reference's, its lightness STEP lower for each step darker they asked for
const aim = (target, P) => (target && Array.isArray(target.mean) && P && P.dark ? { ...target, mean: [target.mean[0] - STEP * P.dark, ...target.mean.slice(1)] } : target);

// what is off, in plain words, of a grade's numbers g against what it must reach. target: the look's colour, or null; of: what that colour is
function misses(g, target, teal = true, of = 'the reference') {
  const out = [];
  if (!g) return [{ what: 'frames', say: 'no frames could be read' }];
  if (target && Array.isArray(target.mean)) {
    const L = target.mean[0], S = target.std && target.std[0];
    if (Math.abs(g.mean_l - L) > LIGHT) out.push({ what: g.mean_l > L ? 'lighter' : 'darker', say: `${g.mean_l > L ? 'lighter' : 'darker'} than ${of}: lightness ${r1(g.mean_l)} where it has ${r1(L)}` });
    if (S && (g.std_l / S < SPREAD[0] || g.std_l / S > SPREAD[1])) out.push({ what: 'contrast', say: `${g.std_l < S ? 'flatter' : 'harder'} than the reference: a spread of ${r1(g.std_l)} where it has ${r1(S)}` });
  }
  if (teal && g.shadow_b > TEAL.shadow) out.push({ what: 'shadows', say: `the shadows are not teal (their blue ${r1(-g.shadow_b)}, teal is ${-TEAL.shadow} or more)` });
  if (teal && g.split < TEAL.split) out.push({ what: 'skin', say: `the skin is not orange against the shadows (${r1(g.split)} apart, teal and orange is ${TEAL.split} or more)` });
  return out;
}

// ---------- measuring ----------
const py = (python, args) => { const j = JSON.parse(execFileSync(python, [path.join(__dirname, 'grade_check.py'), ...args], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24, timeout: 120e3, env: { ...process.env, PYTHONUTF8: '1' } }).toString().trim().split(/\r?\n/).pop()); if (j.error) throw new Error(j.error); return j; };
const lutOf = (build, f) => (f ? `lut3d=file='${path.resolve(build, f).replace(/\\/g, '/').replace(/'/g, '')}':interp=tetrahedral` : '');
// a shot's finish as an object of its parts, with params set on its teal (else on its first part); a param set to undefined is taken off
const setOn = (f, p) => { const l = parts(f), i = Math.max(0, l.findIndex(x => same(x.name, 'teal')));
  return Object.fromEntries(l.map((x, j) => { const q = { ...(x.params || {}), ...(j === i ? p : {}) }; for (const k of Object.keys(q)) if (q[k] === undefined) delete q[k]; return [x.name, Object.keys(q).length ? q : true]; })); };
// the mean of rows of numbers, each weighted by how many frames it stands for
const pool = l => { const W = l.reduce((a, [, w]) => a + w, 0); return W ? Object.fromEntries(Object.keys(l[0][0]).map(k => [k, l.reduce((a, [g, w]) => a + g[k] * w, 0) / W])) : null; };

// each version of the shots' finish (a function of it) on a few frames of each take, as each shot is graded: through its LUT, then the finish
function tries(python, build, on, versions) {
  const groups = new Map(); for (const s of on) { const k = `${s.file}|${s.zoom}|${s.punchX}|${s.punchY}|${s.lut || ''}|${JSON.stringify(s.finish)}`; if (!groups.has(k)) groups.set(k, { s, times: [], duration:0 }); groups.get(k).duration+=s.out-s.in; groups.get(k).times.push(+((s.in + s.out) / 2).toFixed(2)); }
  const out = versions.map(() => []);
  for (const { s, times: all, duration } of groups.values()) {
    const times = all.slice(0, 6), vfs = versions.map(v => [s.zoom>1 ? `crop=trunc(iw/${s.zoom}/2)*2:trunc(ih/${s.zoom}/2)*2:(iw-ow)*${s.punchX??.5}:(ih-oh)*${s.punchY??.5},scale=270:480` : '',lutOf(build, s.lut), B.finishChain(v(s.finish))].filter(Boolean).join(','));
    py(python, ['tune', path.resolve(build, s.file), '--times', times.join(','), '--vfs', JSON.stringify(vfs)]).tries.forEach((x, i) => { if (x) out[i].push([x, duration]); });
  }
  return out.map(pool);
}
// the first default strength with teal shadows under orange skin, else the one with least off (the first of those)
const bestTeal = T => { const off = T.map(g => misses(g, null)), from = SOFT.length, i0 = off.findIndex((m, k) => k >= from && !m.length); return i0 >= 0 ? i0 : off.reduce((b, m, k) => (k >= from && m.length < off[b].length ? k : b), from); };
// the darkness nearest the lightness L (or the shots' own, dark steps lower), keeping teal shadows under orange skin when teal says so; down: never lighter
function ladder(python, build, on, { L = null, luma = null, dark = 0, teal = false, down = false }) {
  const T = tries(python, build, on, DARKS.map(d => f => setOn(f, { dark: d || undefined }))), z = DARKS.indexOf(0);
  const metric=luma!=null?'luma':'mean_l';
  const goal = luma ?? (L != null ? L : T[z] ? T[z].mean_l - STEP * dark : null); if (goal == null) return { d: 0, g: T[z] || null };
  const ks = DARKS.map((d, k) => k).filter(k => T[k] && (!down || DARKS[k] >= 0)), ok = ks.filter(k => !teal || !misses(T[k], null).length);
  const k = (ok.length ? ok : ks).reduce((b, k) => (b < 0 || Math.abs(T[k][metric] - goal) < Math.abs(T[b][metric] - goal) ? k : b), -1);
  return k < 0 ? { d: 0, g: T[z] || null } : { d: DARKS[k], g: T[k] };
}

// ---------- the grade of a draft ----------
// picked: the finishes they picked (a teal a pack or a recipe put on is its own); match: the grade match of the draft (kit/grade-match.cjs match),
// to say what held it; push: the steps they asked for ({ dark, strength }); fixed: no new colour match (a render). Returns log lines
function tune({ python, build, cut, picked = [], target = null, match = null, push = null, fixed = false }) {
  const P = { dark: 0, strength: 0, ...(push || {}) }, segs = (cut && cut.segs) || [], on = segs.filter(s => isTeal(s.finish));
  if (!on.length || !python || (!target?.luma && !(picked || []).some(f => same(f, 'teal')))) return [];
  const goal = aim(target, P), of = P.dark ? 'what they asked for' : 'the reference'; let T, M = match, i, g, d = 0;
  try {
    const strengths = () => tries(python, build, on, ALL.map(k => f => setOn(f, { strength: k, dark: undefined })));
    T = strengths();
    // still far lighter or darker than the reference they picked the grade of: its colour match at full strength, the guards still on
    const GM = require('./grade-match.cjs'), light = m => m.some(x => x.what === 'lighter' || x.what === 'darker');
    // only when every shot has the teal: a match bakes its LUTs anew and takes away the ones it did not make
    if (!fixed && target && light(misses(T[bestTeal(T)], target)) && on.length === segs.length && on.every(s => s.lut) && !((M && M.shots) || []).some(x => x && x.strength >= 1)) {
      const was = on.map(s => s.lut), m2 = GM.match({ python, build, segs: on, shotStart: [0], targets: [target], strength: 1 });
      if (m2.ok) { const T2 = strengths(); if (misses(T2[bestTeal(T2)], target).length <= misses(T[bestTeal(T)], target).length) { T = T2; M = m2; } else on.forEach((s, k) => { s.lut = was[k]; }); }
    }
    i = Math.max(0, Math.min(ALL.length - 1, (target?.luma ? reference.strength(T,SOFT.length,target,misses) : bestTeal(T)) + P.strength)); g = T[i];
    for (const s of on) s.finish = setOn(s.finish, { strength: ALL[i], dark: undefined });
    // as dark as the reference (or as they asked): the teal's strength only moves colour, so the darkness is a step of its own
    const L = goal && Array.isArray(goal.mean) ? goal.mean[0] : null;
    const luma=target?.luma ? target.luma*(1-.08*P.dark) : null;
    if (g && (luma!=null || P.dark || (L != null && g.mean_l > L + NEAR))) { const r = ladder(python, build, on, { L, luma, dark: P.dark, teal: true, down: luma==null && !P.dark }); if (r.g) { d = r.d; g = r.g; } }
  } catch (e) { cut.gradePick = { finish: 'teal', strength: 0.5, target, reached: null }; return [`grade: teal on ${on.length} shots at its usual strength; its look could not be measured (${String(e.message).slice(0, 120)})`]; }
  const off = misses(g, goal, true, of), k = ALL[i];
  if(g && target?.luma && Math.abs(g.luma-target.luma*(1-.08*P.dark))>target.luma*.10)
    off.push({what:'luma',say:'the measured mean luma is outside the reference tolerance'});
  for (const s of on) s.finish = setOn(s.finish, { strength: k, dark: d || undefined });
  const sh = ((M && M.shots) || []).filter(Boolean), held = sh.filter(x => x.limit), full = sh.length && sh.every(x => x.strength >= 1);
  const why = held.length ? ` The colour match is held at ${Math.round(Math.min(...held.map(x => x.strength)) * 100)}% ${held[0].limit === 'black' ? 'so no more of the picture goes black than in the reference' : 'so the bright parts do not blow out'}.` : full ? ' That is with the reference\'s colour matched in full: the shots are far brighter than the reference.' : '';
  const asked = P.dark || P.strength ? ` (${say(P)}, as they asked)` : '';
  const line = off.length ? `The teal and orange grade they picked is on all ${on.length} shots${asked} and does not reach the look: ${off.map(m => m.say).join('; ')}.${why} Tell them in plain words, and offer to push it further or to keep it.`
    : `grade: teal and orange on all ${on.length} shots at strength ${k}${d ? `, darkened ${d}` : ''}: teal shadows under orange skin${target ? (P.dark ? ', as dark as they asked' : ', as dark as the reference') : ''}${full ? ' (the reference\'s colour matched in full)' : ''}${asked}`;
  cut.gradePick = { finish: 'teal', strength: k, ...(d ? { dark: d } : {}), ...(P.dark || P.strength ? { push: { dark: P.dark, strength: P.strength } } : {}), target, reached: !off.length, predicted: Object.fromEntries(Object.entries(g||{}).map(([a, v]) => [a, r1(v)])), misses: off.map(m => m.what), line };
  return [off.length ? `grade: ${line}` : line];
}

// darker or stronger when they ask, on a grade nobody picked here (a look's own warm, a pack's finish): each finish that has a strength a step from
// its usual one, then the darkness, on the shots' own frames. Returns log lines
function deepen({ python, build, cut, push }) {
  const P = { dark: 0, strength: 0, ...(push || {}) }, on = ((cut && cut.segs) || []).filter(s => parts(s.finish).length);
  if (!P.dark && !P.strength) return [];
  if (!on.length) return ['grade: no shot has a grade to make darker or stronger; a finish (Color and finish) goes on first'];
  if (!python) return [];
  for (const s of on) s.finish = Object.fromEntries(parts(s.finish).map(x => { const b = Object.keys(BASE).find(n => same(x.name, n)), q = { ...(x.params || {}) }; delete q.dark;
    if (b) { if (P.strength) q.strength = +(BASE[b] * 2 ** (P.strength / 2)).toFixed(3); else delete q.strength; } return [x.name, Object.keys(q).length ? q : true]; }));
  let r; try { r = ladder(python, build, on, { dark: P.dark, down: false }); } catch (e) { return [`grade: ${say(P)} on ${on.length} shots, not measured (${String(e.message).slice(0, 120)})`]; }
  for (const s of on) s.finish = setOn(s.finish, { dark: r.d || undefined });
  const line = `grade: ${say(P)} on all ${on.length} shots with a finish, as they asked${r.d ? ` (darkened ${r.d})` : ''}`;
  cut.gradePick = { finish: [...new Set(on.flatMap(s => parts(s.finish).map(x => x.name)))].join(','), ...(r.d ? { dark: r.d } : {}), push: { dark: P.dark, strength: P.strength }, target: null, reached: true, ...(r.g ? { predicted: Object.fromEntries(Object.entries(r.g).map(([a, v]) => [a, r1(v)])) } : {}), line };
  return [line];
}
// the grade of a draft: the teal they picked, tuned to its look with the steps they asked for; else those steps on the grade the shots have
function grade(o) { const l = tune(o); return l.length ? l : deepen(o); }
// a grade asked for after the draft, on a render (--grade): the shots are tuned again; the draft's own ask changes nothing and measures nothing
function retune({ python, build, cut, push }) {
  const g = cut && cut.gradePick, was = (g && g.push) || { dark: 0, strength: 0 };
  let upgraded;
  if(g?.finish==='teal' && g.target && !g.target.luma){
    const fs=require('node:fs'), plan=path.join(build,'plan.json');
    if(fs.existsSync(plan)) {
      const recipe=JSON.parse(fs.readFileSync(plan,'utf8')).recipe;
      if(recipe)upgraded=require('./stylelook.cjs').load(recipe)?.grade?.target;
    }
  }
  if (!upgraded?.luma && (!push || ((push.dark || 0) === (was.dark || 0) && (push.strength || 0) === (was.strength || 0)))) return [];
  return g && g.finish === 'teal' ? tune({ python, build, cut, picked: ['teal'], target: upgraded || g.target || null, push: push || was, fixed: true }) : deepen({ python, build, cut, push });
}

// the judge's row: the same numbers on the frames of the video that was made. video: its file; cut: its cut.json
function rows({ python, video, cut }) {
  const g = cut && cut.gradePick; if (!g || !python || !video) return [];
  const T = R.timeline(cut).segs.filter(x => isTeal(x.s.finish)).map(x => +((x.start + x.end) / 2).toFixed(2)).slice(0, 8); if (!T.length) return [];
  let m; try { m = py(python, ['measure', video, '--times', T.join(',')]).all; } catch { return []; }
  const off = misses(m, aim(g.target, g.push), true, g.push && g.push.dark ? 'what they asked for' : 'the reference'), saw = x => `lightness ${r1(x.mean_l)}, contrast ${r1(x.std_l)}, shadows ${r1(x.shadow_b)} blue-yellow, skin ${r1(x.split)} warmer than them`;
  return [{ id: 'grade', ok: !off.length, ours: saw(m), ...(g.target ? { theirs: `lightness ${r1(g.target.mean[0])}, contrast ${r1(g.target.std[0])}` } : {}),
    at: off.map(x => ({ what: x.say })), fix: off.length ? `The teal and orange they picked does not reach the look on the frames of this video: ${off.map(x => x.say).join('; ')}. Tell them in plain words, and offer to push the grade further (set_grade: darker or stronger) or to keep it.` : undefined }];
}

module.exports = { place, tune, deepen, grade, retune, rows, misses, words, parsePush, pushArg, say, STRENGTHS, DARKS, LIGHT, SPREAD, TEAL, NEAR, STEP };
