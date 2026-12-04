// Recreate: a recipe's shot plan, sounds, shakes, graphics and accent carried onto your edit. kit/reel.cjs calls these
// when it drafts from a recipe (--recipe, and --recut for the re-cut). The cutting itself is kit/shotplan.cjs.
// Also here: build/plan.json, the plan a recipe draft leaves for other tools (Studio reads it for B-roll spots).
'use strict';
const fs = require('fs');
const path = require('path');
const RM = require('./reelmd.cjs');
const SPL = require('./shotplan.cjs');
const CP = require('./cutpoints.cjs');
const SFXPLAN = require('./sfx-plan.cjs');
const RF = require('./reframe.cjs');
const GM = require('./grade-match.cjs');

const PLAN_FILE = 'plan.json', PLAN_VERSION = 1;
const r3 = x => +(+x).toFixed(3);
const lengthOf = segs => segs.reduce((a, x) => a + x.out - x.in, 0);
const startOf = (segs, k) => lengthOf(segs.slice(0, k));

// The one place the scale is worked out: your edit's length (len), the reference's (ref) and the factor between
// them (k). The reference's length is its source duration, else the end of its last shot.
function scaleOf(recipe, segs) {
  const len = lengthOf(segs), shots = recipe.shots || [];
  const ref = +(recipe.card && recipe.card.source && recipe.card.source.duration) || (shots.length ? shots[shots.length - 1].end : 0) || len;
  return { len, ref, k: len / ref };
}

// quiet(i, a, b) for kit/shotplan.cjs recut(): the middle of the quiet between clip seconds a and b of segment i's
// clip, read from its audio (kit/cutpoints.cjs), or null when there is none long enough to cut in
function quietFn({ segClip, clipsDir }) {
  const envs = new Map();
  const envOf = i => { const f = path.join(clipsDir, path.basename(segClip[i].file)); if (!envs.has(f)) envs.set(f, CP.envelopeSync(f)); return envs.get(f); };
  return (i, a, b) => { const e = envOf(i); return e ? SPL.quietFrom(CP, e)(a, b) : null; };
}

// Re-cut segs (in place) to the recipe's shots, on word boundaries. segClip[i] is the clip behind segment i.
// manyClips: three or more clips, whose default big punches are cleared so the recipe's own can be set.
function recut({ recipe, segs, segClip, clipsDir, manyClips = false, log = console.log }) {
  const quiet = quietFn({ segClip, clipsDir });
  const plan0 = RM.shotSettings(recipe);
  if (manyClips) segs.forEach(x => { delete x.bigPunch; });
  const rc = SPL.recut(segs, i => segClip[i].words || [], plan0, quiet, { anyWord: true });
  segs.splice(0, segs.length, ...rc.segs);
  log(`recut: ${rc.plan.length} shots from the recipe's ${plan0.length} (scaled to ${lengthOf(segs).toFixed(1)} s), cuts at ${rc.cuts.map(c => c.t + ' s (' + c.on + ')').join(', ') || 'none'}${rc.skipped.length ? `; no gap between your words near ${rc.skipped.map(x => x.at + ' s').join(', ')}, those shots play as one` : ''}`);
  return rc;
}

// A camera move on a segment: "move" (push, pull, drift), "moveRef" (the reference's measured size, when it was
// read) and "push" (what kit/assemble.cjs draws: the zoom gained, sized by the motion strength, kit/shotplan.cjs)
function setMove(sg, move, motion, measured) {
  const v = SPL.moveSize(move, motion, measured);
  if (v == null) return;
  Object.assign(sg, { move, push: v }); if (measured > 0) sg.moveRef = measured; else delete sg.moveRef;
}
// a new motion strength on segments already drafted (a rebuild): every move is sized again. Returns how many.
function resizeMoves(segs, motion) {
  let n = 0;
  for (const sg of segs || []) if (sg.push != null && !sg.bigPunch) { const move = sg.move || (sg.push < 0 ? 'pull' : 'push'); setMove(sg, move, motion, sg.moveRef); n++; }
  return n;
}
// one line for the build log
function motionLine(segs, motion) {
  const mv = (segs || []).filter(s => s.push != null && !s.bigPunch);
  if (!mv.length) return `motion: ${motion}; the reference has no camera move to carry`;
  const pc = v => Math.round(Math.abs(v) * 100) + '%', by = k => mv.filter(s => (s.move || (s.push < 0 ? 'pull' : 'push')) === k);
  const part = k => { const a = by(k); if (!a.length) return null; const lo = Math.min(...a.map(s => Math.abs(s.push))), hi = Math.max(...a.map(s => Math.abs(s.push))); return `${a.length} ${k}${a.length === 1 ? '' : k === 'push' ? 'es' : 's'} of ${lo === hi ? pc(lo) : pc(lo) + ' to ' + pc(hi)}`; };
  const read = mv.filter(s => s.moveRef > 0).length;
  return `motion: ${motion}; ${['push', 'pull', 'drift'].map(part).filter(Boolean).join(', ')} on ${mv.length} of ${segs.length} pieces${read ? ` (${read} sized from the reference's own move)` : ''}`;
}

// The recipe's per-shot settings (finish, big punch, transition, move, shake) on the segments: on the re-cut shots
// when rc is given, else on your clips in order (clipStart: the first segment of each clip). A finish goes on every
// segment of the shot, the rest on its first. Returns the plan and the segments that start with a shake.
function applyShotPlan({ recipe, segs, rc = null, clipStart = [], wantPunch = true, motion = SPL.MOTION_DEFAULT }) {
  const plan = RM.shotSettings(recipe), shakeAt = [];
  const put = (p, k, next, notFirst) => {
    const sg = segs[k], subs = segs.slice(k, next ?? segs.length);
    if (p.finish) subs.forEach(x => { x.finish = p.finish; });
    if (p.bigPunch && wantPunch) sg.bigPunch = true;
    if (p.transition && notFirst) sg.transition = p.transition;
    if (p.move && !sg.bigPunch) setMove(sg, p.move, motion, p.moveSize);
    if (p.shake && notFirst) shakeAt.push(k);
  };
  // A re-cut shot can stand for several of the reference's (no quiet between your words to cut on, so they play as
  // one). It takes the first one's settings; when that one has no camera move, the move of the one that fills most
  // of it (40 percent or more), so a long push is not lost to a one second shot before it.
  const moveOver = j => {
    const a = rc.shotOf[j], b = rc.shotOf[j + 1] ?? plan.length, span = plan.slice(a, Math.max(a + 1, b)), first = span[0] || {};
    if (first.move || span.length < 2) return first;
    const all = span.reduce((t, x) => t + (+x.dur || 0), 0), big = span.filter(x => x.move).sort((x, y) => (+y.dur || 0) - (+x.dur || 0))[0];
    return big && all > 0 && big.dur / all >= 0.4 ? { ...first, move: big.move, ...(big.moveSize ? { moveSize: big.moveSize } : {}) } : first;
  };
  if (rc) rc.shotStart.forEach((k, j) => put(moveOver(j), k, rc.shotStart[j + 1], j));
  else plan.forEach((p, i) => { const k = clipStart[i]; if (k != null) put(p, k, clipStart[i + 1], i); });
  return { plan, shakeAt };
}

// the size of the footage a segment's clip was cut from (clips.json "src"), else the clip's own: what the zoom limit rests on
function sourceSize(files) {
  const { execFileSync } = require('child_process');
  for (const f of files.filter(Boolean)) {
    try { const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split(',').map(Number); if (w > 0 && h > 0) return { w, h }; } catch {}
  }
  return null;
}

// Reframe every shot to a face target (kit/reframe.cjs). shotStart[j]: the first segment of shot j; targets[j]: the
// face to match ({ faceH, eyeY, cx }) or null. A shot with no target of its own borrows the middle one. Your face is
// measured per segment (kit/framing.py). Sets zoom, punchX and punchY on the segments; returns per shot
// { framing (what you get), target, crop, clamped, held } or null where the old zoom stays, or null when nothing was matched.
function reframeShots({ segs, shotStart, targets, build, python, sources = [], log = console.log, what = 'the reference' }) {
  if (!targets.some(Boolean)) { log(`reframe: ${what} has no face measured (an older teardown, or the speaker is never on screen); framing by shot size as before`); return null; }
  const faces = segs.map(() => null), takes = segs.map(() => null), files = [...new Set(segs.map(s => s.file))];
  for (const file of files) {
    const idx = segs.map((s, i) => (s.file === file ? i : -1)).filter(i => i >= 0);
    const got = RF.measure(python, path.resolve(build, file), idx.map(i => [segs[i].in, segs[i].out]), { samples: 5 });
    const mid = RF.medianFace(got); // the take's own framing: a close take is not pushed in where no face was found or you lean back
    RF.steady(got).forEach((f, n) => { faces[idx[n]] = f; takes[idx[n]] = mid; });
  }
  if (!faces.some(Boolean)) { log('reframe: we found no face in your take (or Python with opencv is missing); framing by shot size as before'); return null; }
  const size = sourceSize([...sources, ...files.map(f => path.resolve(build, f))]), zMax = size ? RF.maxZoom(size.w, size.h) : 2.2;
  const res = RF.applyToSegs({ segs, shotStart, targets, faces, takes, maxZoom: zMax, fallback: RF.medianFace(targets) });
  const done = res.shots.filter(Boolean);
  if (!done.length) return null;
  const avg = k => done.reduce((a, x) => a + Math.abs(x.framing[k] - (k === 'eyeY' ? RF.eyeAim(x.target[k]) : x.target[k])), 0) / done.length; // the eye line is aimed inside EYE_BAND
  log(`reframe: ${done.length} of ${shotStart.length} shots set to ${what}'s face size and eye line (zoom ${Math.min(...done.map(x => x.crop.zoom))} to ${Math.max(...done.map(x => x.crop.zoom))}, limit ${zMax}${size ? ` on your ${size.w}x${size.h} source` : ''}); off by ${(avg('faceH') * 100).toFixed(1)}% of the frame in face height and ${(avg('eyeY') * 100).toFixed(1)}% in eye line on average${done.some(x => x.borrowed) ? `; ${done.filter(x => x.borrowed).length} with no face in the reference use its middle framing` : ''}`);
  res.lines.forEach(l => log(l));
  return res.shots;
}

// No reference framing: an edit whose subject sits small and far off is moved in on the face (kit/reframe.cjs
// subjectCrop). Decided once for the whole edit, from the middle face of every kept file (kit/framing.py), so every
// cut has the same zoom and centre. Where the source has room, the jump-cut zoom punch still goes on top (punchRoom).
// shortcut: one crop for the whole edit, so a file filmed closer than the rest is moved in too; frame per file group if that shows up
function frameSubject({ segs, build, python, sources = [], punch = 0.1, log = console.log, measure = RF.measure }) {
  const files = [...new Set(segs.map(s => s.file))];
  const faces = files.flatMap(file => measure(python, path.resolve(build, file), segs.filter(s => s.file === file).map(s => [s.in, s.out])));
  const size = sourceSize([...sources, ...files.map(f => path.resolve(build, f))]);
  const c = RF.subjectCrop(RF.medianFace(faces), size ? RF.maxZoom(size.w, size.h) : 2.2, punch);
  if (!c) return;
  for (const s of segs) Object.assign(s, { zoom: c.zoom, punchX: c.punchX, punchY: c.punchY, head: c.head, reframed: true, framed: true, punchRoom: c.punchRoom });
  log(`framing: you sit small in the frame, so we moved in ${c.zoom}x on your face, with headroom, the same on every cut${c.punchRoom ? '' : ' (no room left for the zoom punch on the cuts)'}`);
}

// A cut nobody sees: your take is already as close as the reference (kit/reframe.cjs "closer"), so both sides of the cut
// have one framing. Every second such shot goes a step closer, or a step wider when it is already zoomed in, with the
// head kept in the frame. In place; the plan entries follow.
const STEP = 1.12;
function showCuts(segs, rc) {
  let n = 0;
  rc.shotStart.forEach((k, j) => {
    const s = segs[k], p = segs[k - 1], sh = rc.plan[j];
    if (!j || s.file !== p.file || s.bigPunch || Math.abs((s.zoom || 1) - (p.zoom || 1)) >= 0.04) return;
    const z0 = s.zoom || 1, wider = z0 / STEP >= 1, z = r3(wider ? z0 / STEP : z0 * STEP), h = s.head, room = 1 - 1 / z;
    const py = wider || !h ? null : r3(Math.max(0, Math.min((h[0] + h[1]) / 2, (h[0] - 0.02) / room, 1)));
    for (const x of segs.slice(k, rc.shotStart[j + 1])) Object.assign(x, { zoom: z, ...(py != null ? { punchY: py } : {}) });
    rc.zoom[j] = z; n++;
    if (sh) { sh.zoom = z; if (sh.crop) sh.crop = { ...sh.crop, zoom: z, ...(py != null ? { punchY: py } : {}) }; if (py != null && sh.headTop != null) sh.headTop = r3(h[0] * z - (z - 1) * py); }
  });
  return n;
}

// Each re-cut shot reframed to a face target and graded to a colour target. Recreate: the targets are the reference
// shot's own (its Reel.md "face" and "lab"). Copy the look: pass faceTargets and labTargets (one per shot in rc) from
// the look. Adds face, faceTarget, crop and grade to the plan entries (rc.plan). Returns { framing, grade } for the
// read-out (kit/fidelity.cjs).
function matchShots({ recipe, segs, rc, build, python, sources = [], reframe = true, grade = true, punch = true, log = console.log, faceTargets = null, labTargets = null, what = 'the reference' }) {
  const shots = recipe ? RM.shotSettings(recipe) : [], out = { framing: null, grade: null };
  if (reframe) {
    const fr = reframeShots({ segs, shotStart: rc.shotStart, targets: faceTargets || rc.shotOf.map(k => (shots[k] || {}).face || null), build, python, sources, log, what });
    if (fr) { out.framing = fr; fr.forEach((f, j) => { if (!f || !rc.plan[j]) return; rc.zoom[j] = f.crop.zoom; Object.assign(rc.plan[j], { zoom: f.crop.zoom, face: f.framing, faceTarget: f.target, crop: f.crop, ...(f.headTop != null ? { headTop: f.headTop } : {}), ...(f.closer ? { closer: true } : {}), ...(f.clamped ? { clamped: true, ...(f.held ? { held: f.held } : {}) } : {}) }); }); }
    const n = punch ? showCuts(segs, rc) : 0;
    if (n) log(`cuts: ${n} with the same framing on both sides got a small zoom step, so they show`);
  } else log('reframe: off; framing by shot size');
  if (grade) {
    // a cutaway's colour is not the speaker's grade
    const g = GM.match({ python, build, segs, shotStart: rc.shotStart, targets: labTargets || rc.shotOf.map(k => (shots[k] && !shots[k].cutaway && shots[k].lab) || null) });
    log(GM.line(g, what));
    if (g.ok) { out.grade = g; g.shots.forEach((x, j) => { if (x && rc.plan[j]) rc.plan[j].grade = { lut: x.lut, strength: x.strength }; }); }
  } else log('grade: match off; your take keeps its own colour under the finish');
  return out;
}

// the reference's sound effects at its times scaled to your edit, as the kit's sounds
function refSounds(recipe, scale) {
  return (recipe.sfx || []).map(x => ({ id: x.sound || SPL.sfxId(x.type), t: r3(x.start * scale.k), ref: true })).filter(h => h.t < scale.len - 0.1 && SFXPLAN.lookup(h.id));
}

// the reference's handheld or shaking shots: a shake hit just after the cut into each segment in shakeAt
function refShakes(segs, shakeAt) {
  return shakeAt.map(k => [r3(startOf(segs, k) + 0.08), 18]);
}

// put the shakes in cut.hits, skipping any within 0.2 s of a hit already there. Returns the times added.
function addShakes(cut, shakes) {
  const added = [];
  if (!shakes.length) return added;
  const hits = cut.hits || (cut.hits = []);
  for (const h of shakes) if (!hits.some(([x]) => Math.abs(x - h[0]) < 0.2)) { hits.push(h); added.push(h[0]); }
  hits.sort((a, z) => a[0] - z[0]);
  return added;
}

// the recipe's graphics and scenes at its times scaled to your edit (in place). False when the lengths match.
function scaleGraphics(gfx, scale) {
  const k = scale.k;
  if (!(Math.abs(k - 1) > 0.01)) return false;
  for (const g of gfx) { const d = g.end - g.start; g.start = r3(g.start * k); g.end = r3(g.start + Math.max(0.6, Math.min(d, d * k + 0.4))); }
  return true;
}

// a timer or number slot in the reference that none of your titles took: a title from your matching words there
function titleSlots(refTitles, matched, words, scale, taken) {
  return SPL.fillSlots(refTitles, matched, words, { k: scale.k, len: scale.len, taken });
}

// the recipe's accent: the first of its colours that is saturated and not dark, else the first light one
function accentFor(preset) {
  const cols = preset && Array.isArray(preset.colors) ? preset.colors : [];
  const hex = cols.filter(c => /^#[0-9a-f]{6}$/i.test(c)), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = h => { const [r, g, b] = rgb(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, sat = h => { const c = rgb(h), mx = Math.max(...c); return mx ? (mx - Math.min(...c)) / mx : 0; };
  const accent = hex.find(h => sat(h) > 0.3 && lum(h) > 0.25) || hex.find(h => lum(h) > 0.5);
  return accent ? accent.toLowerCase() : null;
}
// write the accent onto the job's theme, and when somebody chose it, that too (kit/look.cjs paintOf)
function writeAccent(build, accent, chosen = true) {
  fs.appendFileSync(path.join(build, 'theme.js'), `\n// the reference's accent (Reel.md brand kit colors), set by kit/reel.cjs\n${chosen ? 'window.THEME.chosen = true;\n' : ''}window.THEME.colors.accent = '${accent}';\n`);
}

// build/plan.json: what a recipe draft took from the recipe, on your edit's clock. shots is the re-cut plan (the same
// list as cut.json refShots; empty without --recut), scale is 1 when nothing was scaled.
function planOf({ recipe, scale = null, rc = null, cut, shakes = [], sounds = [], flips = [], theme = null, accent = null, mode = null, look = null, broll = [] }) {
  const segs = (cut && cut.segs) || [];
  const at = segs.map((s, i) => r3(startOf(segs, i)));
  return {
    version: PLAN_VERSION,
    mode: mode || (rc ? 'recreate' : 'recipe'), ...(look ? { look } : {}),
    recipe: recipe.file || null,
    scale: rc && scale ? scale.k : 1,
    shots: rc ? rc.plan : [],
    transitions: segs.map((s, i) => (s.transition ? { t: at[i], name: s.transition } : null)).filter(Boolean),
    moves: segs.map((s, i) => (s.push != null ? { t: at[i], move: s.move || (s.push < 0 ? 'pull' : 'push'), push: s.push, ...(s.moveRef ? { measured: s.moveRef } : {}) } : null)).filter(Boolean),
    shakes: shakes.map(h => ({ t: h[0], strength: h[1] })),
    sounds: sounds.map(h => ({ id: h.id, t: h.t })),
    scenes: flips.filter(f => f.mode === 39).map(f => ({ start: f.start, end: f.end, scene: f.scene, ...(f.sceneName ? { name: f.sceneName } : {}) })),
    // where B-roll goes, what each slot should show and how it is treated; a slot with no clip is "needs" (kit/broll-slots.cjs)
    broll,
    ...(cut && cut.motion ? { motion: cut.motion } : {}),
    theme, accent,
  };
}
function writePlan(build, plan) { fs.writeFileSync(path.join(build, PLAN_FILE), JSON.stringify(plan, null, 1) + '\n'); return plan; }
// a draft with no recipe has no plan: an old one must not outlive it
function dropPlan(build) { fs.rmSync(path.join(build, PLAN_FILE), { force: true }); }
function readPlan(build) {
  try { const p = JSON.parse(fs.readFileSync(path.join(build, PLAN_FILE), 'utf8')); return p && p.version === PLAN_VERSION ? p : null; } catch { return null; }
}
// the re-cut shots of a drafted job: plan.json first, else cut.json refShots (drafts made before plan.json)
function shotsOf(build, cut) {
  const p = build ? readPlan(build) : null;
  if (p && Array.isArray(p.shots) && p.shots.length) return p.shots;
  return cut && Array.isArray(cut.refShots) ? cut.refShots : [];
}

module.exports = { showCuts, setMove, resizeMoves, motionLine, quietFn, reframeShots, frameSubject, matchShots, sourceSize, scaleOf, lengthOf, recut, applyShotPlan, refSounds, refShakes, addShakes, scaleGraphics, titleSlots, accentFor, writeAccent, planOf, writePlan, dropPlan, readPlan, shotsOf, PLAN_FILE, PLAN_VERSION };
