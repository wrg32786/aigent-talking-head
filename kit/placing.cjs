// Where every word ends up. A draft goes through these steps before anything is drawn, and each of them can move text: the safe area of
// the size you render, what covers you, where your face is, the line over your shoulders. The storyboard, the quick preview and the render
// all call this file, and what was read off the picture is kept for the next one, so the words are where you were shown them.
'use strict';
const fs = require('fs'), path = require('path'), { createHash } = require('crypto'), { execFileSync } = require('child_process');
const R = require('./rules.cjs'), SPL = require('./split.cjs'), IG = require('./insert-gaps.cjs'), B = require('./beats.cjs'), TE = require('./take-end.cjs');
const KIT = __dirname, FXPY = path.join(path.dirname(KIT), 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const ready = () => fs.existsSync(FXPY), json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// the picture of a cut: your footage, cut and graded, with nothing on it yet (kit/assemble.cjs BASEONLY reads these and no more). A change to
// what goes over it (words, B-roll, shakes, sounds, effects) keeps the picture, the face in it and the cutout
const PICTURE = ['tail', 'grade', 'vignette', 'finish', 'punch'], PIECE = [...PICTURE, 'segs', 'inserts', 'hits', 'glitch', 'refGlitch']; // and with B-roll and shakes on it
function pictureSig(cut, build, caps) {
  cut = cut || json(path.join(build, 'cut.json'));
  // section tags and what a transition timing kept aside are notes, not picture (the transitions they change are)
  const segs = (cut.segs || []).map(({ section, heldTransition, heldFinish, timedFinish, ...x }) => ({ ...x, file: path.resolve(build, x.file) })), f = path.join(build, 'captions.js');
  const files = [...new Set(segs.map(s => s.file))].map(f => { try { const st = fs.statSync(f); return [f, st.size, Math.round(st.mtimeMs)]; } catch { return [f]; } });
  // a title that leaves on a cut is the transition there
  if (!caps && fs.existsSync(f)) caps = R.readCaptions(f);
  return createHash('sha1').update(JSON.stringify([segs, PICTURE.map(k => cut[k] ?? null), files, R.titleExitSeams(caps || {}, cut), ...(R.plainCuts(cut) ? ['plain cuts'] : [])])).digest('hex');
}

// which shot, and which frame of it, each frame of that picture is: [key, n], or null inside a drawn transition. The cutout keeps its frames by
// this (kit/mask.py --ids), so a change in one shot, or one that moved, costs only what is new
function frameIds(cut, build) {
  const { segs, total } = R.timeline(cut), out = Array(Math.round(total * 24)).fill(null), PZ = cut.punch === true || +cut.punch > 0, drawn = s => { const m = s && s.transition ? R.xfadeMode(s.transition) : null; return m ? +(s.transitionDur || m.seconds || 0.3) : 0; };
  segs.forEach(({ i, start, end, s }) => {
    const { section, heldTransition, heldFinish, timedFinish, transition, transitionDur, pad, wordWas, wordCut, ...x } = s, st = (() => { try { const q = fs.statSync(path.resolve(build, s.file)); return [q.size, Math.round(q.mtimeMs)]; } catch { return null; } })(), a = Math.round(start * 24);
    const key = createHash('sha1').update(JSON.stringify([x, st, PICTURE.slice(1).map(k => cut[k] ?? null), PZ && i % 2, transition === 'match-cut' && i ? segs[i - 1].s.zoom ?? 1 : null, i ? null : s.fadeIn ?? 0.25, Math.round((start * 24 - a) * 8)])).digest('hex').slice(0, 20);
    for (let n = a + Math.ceil(drawn(s) * 24) + (drawn(s) ? 2 : 0); n < Math.min(out.length, Math.round(end * 24) - (drawn((segs[i + 1] || {}).s) ? 12 : 0)); n++) out[n] = [key, n - a]; // a title that leaves on a cut starts the next one a little before it
  });
  return out;
}

// what was read off a picture, kept beside the draft: { sig, face, lines: { "start-end": [[x, y], ...] } }
const keptFile = build => path.join(build, 'placing.json');
const kept = (build, sig) => { const k = json(keptFile(build)); return k && k.sig === sig ? k : { sig }; };
const keep = (build, k) => fs.writeFileSync(keptFile(build), JSON.stringify(k));

// the face in every moment of the picture, as dir/facezone.json. picture: makes dir/<file> when it is needed. null when no face can be read. With the
// cut-out set up, each crown is raised to the real top of the head, hair or a tall hat (kit/head_top.py), as the face is read. A face kept from before
// is used as it is, so two drafts of one picture have the same face; a new picture is read and measured again (misreads held, kit/facezone.py
// hold_misreads). A track cleaned by hand ("hand": true in build/facezone.json, fleet 21) is never written over: it is used as it is while the picture is
// the one it was first used with (facezone.hand-sig), and kept as facezone.hand.json when the picture changes
function handFace(build, sig, dir) {
  const own = json(path.join(build, 'facezone.json')), hs = path.join(build, 'facezone.hand-sig'); if (!own || !own.hand) return null;
  const was = fs.existsSync(hs) ? fs.readFileSync(hs, 'utf8') : '';
  if (!was || was === sig) { if (!was) fs.writeFileSync(hs, sig); if (path.resolve(dir) !== path.resolve(build)) fs.writeFileSync(path.join(dir, 'facezone.json'), JSON.stringify(own)); return own; }
  let to = path.join(build, 'facezone.hand.json'); for (let i = 2; fs.existsSync(to); i++) to = path.join(build, `facezone.hand-${i}.json`);
  fs.renameSync(path.join(build, 'facezone.json'), to); fs.writeFileSync(hs, '');
  console.warn(`note: the picture changed since the face track was cleaned by hand, so the face is read again (yours is kept as ${path.basename(to)})`); return null;
}
function face(build, sig, dir, file, picture, python = 'python3') {
  const mine = handFace(build, sig, dir); if (mine) return mine;
  const picturePlan = fs.existsSync(path.join(build,'cut.json')) && require('./look.cjs').open(build);
  const animates = picturePlan && (picturePlan.cut.turnFraming || picturePlan.look.shots.some(shot=>shot.push || shot.bigPunch || shot.punchDelay));
  const fps = animates ? 24 : 8;
  const k = kept(build, sig), out = path.join(dir, 'facezone.json'); if (k.face?.hands && (k.face.fps || 8) >= fps) { fs.writeFileSync(out, JSON.stringify(k.face)); return k.face; }
  const env = { ...process.env, PYTHONUTF8: '1' }; picture(); execFileSync(ready() ? FXPY : python, [path.join(KIT, 'facezone.py'), file, 'facezone.json', '--fps', String(fps)], { cwd: dir, stdio: ['ignore', 'inherit', 'inherit'], env });
  if (ready()) try { execFileSync(FXPY, [path.join(KIT, 'head_top.py'), file, 'facezone.json', '--fps', String(fps)], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env }); } catch (e) { console.warn('note: the top of the head was not measured (' + String(e.message).split('\n')[0] + '); the crown is the face track\'s'); }
  k.face = json(out); if (k.face) keep(build, k); return k.face;
}
// split and framed B-roll move your picture, so your face is somewhere else while they are up. mask: your head goes over the panel
function zones(fz, cut, { mask = ready() } = {}) {
  const z = SPL.coverZones(fz.zones, fz.fps, cut.inserts);
  for (const s of (cut.inserts || []).filter(s => !s.skip && SPL.SPLIT.includes(s.place) && +s.dur > 0)) {
    const g = SPL.layout(s, SPL.faceOver(fz, +s.at, +s.dur), { mask });
    for (let i = Math.max(0, Math.floor(+s.at * fz.fps)); i < Math.min(z.length, Math.ceil((+s.at + +s.dur) * fz.fps)); i++) z[i] = SPL.mapZone(z[i], g);
  }
  return z;
}
// B-roll in a box on your picture (picture in picture, or a panel): where it was put, inside the safe area, and never on your face. It moves to the
// nearest free spot, a little smaller when it has to, and with no free spot at all it fills the frame. Changes cut and caps, and says what it did
const PIP = { w: 460, right: 52, top: 170 }, hOf = { pip: w => Math.round(w * 9 / 32) * 2, panel: w => Math.min((w - 16) * 0.6 + 16, 0.42 * 1920) }; // as kit/assemble.cjs and kit/overlay.html screenCard draw them
function insets(caps, cut, fz) {
  const ex = caps.exportFrame && !caps.exportFrame.reframed ? caps.exportFrame.safe || {} : {}, S = { x0: Math.max(24, +ex.left || 0), x1: 1080 - Math.max(24, +ex.right || 0), y0: Math.max(24, +ex.top || 0), y1: 1920 - Math.max(24, +ex.bottom || 0) }, M = 14, notes = [];
  const faceOver = (a, b) => (fz ? fz.zones : []).slice(Math.max(0, Math.floor(a * (fz || {}).fps)), Math.ceil(b * (fz || {}).fps) + 1).filter(Boolean).reduce((u, z) => (u ? [Math.min(u[0], z[0]), Math.min(u[1], z[1]), Math.max(u[2], z[2]), Math.max(u[3], z[3])] : z.slice(0, 4)), null);
  const seat = (a, b, kind, w0, cx, cy) => {
    const F = faceOver(a, b), ok = (w, h, x, y) => x - w / 2 >= S.x0 - 1 && x + w / 2 <= S.x1 + 1 && y - h / 2 >= S.y0 - 1 && y + h / 2 <= S.y1 + 1 && !(F && x - w / 2 < F[2] + M && x + w / 2 > F[0] - M && y - h / 2 < F[3] + M && y + h / 2 > F[1] - M); let best = null;
    for (const k of [1, 0.88, 0.76, 0.65]) { const w = Math.min(w0 * k, S.x1 - S.x0), h = hOf[kind](w), xs = [cx, S.x0 + w / 2, (S.x0 + S.x1) / 2, S.x1 - w / 2]; for (const x of xs) for (const y of [cy, ...Array.from({ length: 60 }, (_, i) => S.y0 + h / 2 + i * 26)]) { const d = Math.hypot(x - cx, y - cy) + (1 - k) * 700; if ((!best || d < best.d) && ok(w, h, x, y)) best = { w, h, x, y, d }; } }
    return best; };
  for (const s of (cut.inserts || []).filter(s => !s.skip && s.place === 'pip' && +s.dur > 0)) {
    const w = +s.pipW || PIP.w, h = hOf.pip(w), x = (s.pipX != null ? +s.pipX : 1080 - w - PIP.right) + (w + 8) / 2, y = (s.pipY != null ? +s.pipY : PIP.top) + (h + 8) / 2, q = seat(+s.at, +s.at + +s.dur, 'pip', w, x, y);
    if (!q) { s.place = 'full'; for (const k of ['pipW', 'pipX', 'pipY']) delete s[k]; notes.push(`the picture in the corner at ${(+s.at).toFixed(1)} s had no spot off your face, so it fills the frame`); }
    else if (Math.abs(q.x - x) > 2 || Math.abs(q.y - y) > 2 || q.w !== w) Object.assign(s, { pipW: Math.round(q.w / 2) * 2, pipX: Math.round(q.x - (q.w + 8) / 2), pipY: Math.round(q.y - (q.h + 8) / 2) });
  }
  caps.flips = (caps.flips || []).filter(f => {
    if (f.mode !== 11 || f.slot == null) return true; const w = (f.w ?? 0.66) * 1080, x = (f.x ?? 0.5) * 1080, y = (f.y ?? 0.68) * 1920, q = seat(+f.start, +f.end, 'panel', w, x, y);
    if (q) { if (Math.abs(q.x - x) > 2 || Math.abs(q.y - y) > 2 || q.w !== w) Object.assign(f, { w: +(q.w / 1080).toFixed(3), x: +(q.x / 1080).toFixed(3), y: +(q.y / 1920).toFixed(3) }); return true; }
    notes.push(`the panel at ${(+f.start).toFixed(1)} s had no spot off your face, so ${f.src ? 'it fills the frame' : 'it is left out'}`);
    if (f.src) cut.inserts = [...(cut.inserts || []), { file: f.src, at: +f.start, dur: +(f.end - f.start).toFixed(3), in: +f.in || 0, place: 'full', ...(/\.(jpe?g|png|webp)$/i.test(f.src) ? { image: true } : {}), slot: f.slot, studio: true }]; return false;
  });
  return notes;
}
// the face goes to the words, after the boxes found their spots
function faceInto(caps, cut, fz, o) { const notes = insets(caps, cut, fz); caps.faceTrack = { fps: fz.fps, zones: zones(fz, cut, o), ...(fz.hands ? { hands:fz.hands } : {}) }; return notes; }

// the line each bent title runs along, read off the person while it is up (kit/outline.py). Returns the titles with no line to follow
function lines(caps, build, sig, dir, file, picture, python = 'python3', warn = () => {}) {
  const arcs = (caps.flips || []).filter(f => f.mode === R.TITLE_MODE && R.needsOutline(f)); if (!arcs.length) return [];
  const k = kept(build, sig), L = k.lines || {}, of = f => `${f.start}-${f.end > 90 ? f.start + 4 : f.end}`, want = [...new Set(arcs.map(of))].filter(s => !(s in L));
  if (want.length) try {
    picture(); const got = JSON.parse(execFileSync(ready() ? FXPY : python, [path.join(KIT, 'outline.py'), 'path', file, ...want], { cwd: dir, env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop());
    want.forEach((s, i) => { L[s] = got[i] || null; }); keep(build, { ...kept(build, sig), lines: L });
  } catch (e) { warn(String(e.stderr || e.message).trim().split('\n').pop()); }
  for (const f of arcs) if (L[of(f)]) f.arc = L[of(f)]; else delete f.arc;
  return arcs.filter(f => !f.arc && f.build === 'arc');
}

// titles meant for behind you that would sit on the chest go above the head, and while B-roll covers you words behind your head are in
// front (kit/overlay.html coverAt). Returns the titles that moved and whether anything changed
function behind(caps, cut) {
  const moved = R.placeBehind(caps, cut), cover = IG.snapInserts(cut.inserts).filter(IG.covers).map(x => [+(+x.at).toFixed(3), +(+x.at + +x.dur).toFixed(3)]), changed = JSON.stringify(cover) !== JSON.stringify(caps.cover || []);
  if (cover.length) caps.cover = cover; else delete caps.cover; return { moved, changed: changed || moved.length > 0 };
}

// the times of a draft as the render has them: cuts and titles on the beat, the closing words held. Returns { cut, caps }
function timed(cut, caps, build, python = 'python3') {
  if (B.wantBeatSync(cut) && cut.bed) try { const grid = B.analyseBed(cut, build, { python }); if (grid) { const x = B.applySync(cut, caps, grid); cut = x.cut; caps = x.captions || caps; } } catch { /* no beat grid: as it is */ }
  if (caps) R.holdCta(caps, cut); TE.into(build, cut, caps); if (cut.glitch === false) delete cut.dropHits; return { cut, caps };
}

// the effects of the last pass decide where captions go while they are up (kit/fx.cjs): hidden, moved up, or left alone
const CAT = () => json(path.join(path.dirname(KIT), 'effects', 'catalog.json')).effects;
const fxZones = (plan, all = null) => { const by = Object.fromEntries(CAT().map(e => [e.name, e])); return plan.filter(d => by[d.fx]).map(d => { const c = all || d.captions || by[d.fx].captions, z = { start: +d.start, end: +d.end, fx: d.fx }; return c === 'off' ? { ...z, act: 'hide' } : c === 'check' || c === 'move' ? { ...z, act: 'move' } : null; }).filter(Boolean); };

module.exports = { PIECE, FXPY, ready, pictureSig, frameIds, kept, face, insets, zones, faceInto, lines, behind, timed, fxZones };
