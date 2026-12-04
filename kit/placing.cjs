// Where every word ends up. A draft goes through these steps before anything is drawn, and each of them can move text: the safe area of
// the size you render, what covers you, where your face is, the line over your shoulders. The storyboard, the quick preview and the render
// all call this file, and what was read off the picture is kept for the next one, so the words are where you were shown them.
'use strict';
const fs = require('fs'), path = require('path'), { createHash } = require('crypto'), { execFileSync } = require('child_process');
const R = require('./rules.cjs'), SPL = require('./split.cjs'), IG = require('./insert-gaps.cjs'), B = require('./beats.cjs'), BS = require('./broll-slots.cjs');
const KIT = __dirname, FXPY = path.join(path.dirname(KIT), 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const ready = () => fs.existsSync(FXPY), json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// the picture of a cut: your footage, cut and graded, with nothing on it yet (kit/assemble.cjs BASEONLY reads these and no more). A change to
// what goes over it (words, B-roll, shakes, sounds, effects) keeps the picture, the face in it and the cutout
const PICTURE = ['tail', 'grade', 'vignette', 'finish', 'punch'], PIECE = [...PICTURE, 'segs', 'inserts', 'hits', 'glitch', 'refGlitch']; // and with B-roll and shakes on it
function pictureSig(cut, build, caps) {
  // section tags and what a transition timing kept aside are notes, not picture (the transitions they change are)
  const segs = (cut.segs || []).map(({ section, heldTransition, heldFinish, timedFinish, ...x }) => ({ ...x, file: path.resolve(build, x.file) })), f = path.join(build, 'captions.js');
  const files = [...new Set(segs.map(s => s.file))].map(f => { try { const st = fs.statSync(f); return [f, st.size, Math.round(st.mtimeMs)]; } catch { return [f]; } });
  // a title that leaves on a cut is the transition there
  if (!caps && fs.existsSync(f)) caps = R.readCaptions(f);
  return createHash('sha1').update(JSON.stringify([segs, PICTURE.map(k => cut[k] ?? null), files, R.titleExitSeams(caps || {}, cut)])).digest('hex');
}

// what was read off a picture, kept beside the draft: { sig, face, lines: { "start-end": [[x, y], ...] } }
const keptFile = build => path.join(build, 'placing.json');
const kept = (build, sig) => { const k = json(keptFile(build)); return k && k.sig === sig ? k : { sig }; };
const keep = (build, k) => fs.writeFileSync(keptFile(build), JSON.stringify(k));

// the face in every moment of the picture, as dir/facezone.json. picture: makes dir/<file> when it is needed. null when no face can be read
function face(build, sig, dir, file, picture, python = 'python3') {
  const k = kept(build, sig), out = path.join(dir, 'facezone.json'); if (k.face) { fs.writeFileSync(out, JSON.stringify(k.face)); return k.face; }
  picture(); execFileSync(ready() ? FXPY : python, [path.join(KIT, 'facezone.py'), file, 'facezone.json'], { cwd: dir, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, PYTHONUTF8: '1' } });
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
// the face goes to the words, and a B-roll panel never sits on it: it moves down under your chin, smaller when the frame runs out
function faceInto(caps, cut, fz, o) { caps.faceTrack = { fps: fz.fps, zones: zones(fz, cut, o) }; return BS.clearFaces(caps.flips || [], fz); }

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
  if (caps) R.holdCta(caps, cut); if (cut.glitch === false) delete cut.dropHits; return { cut, caps };
}

// the effects of the last pass decide where captions go while they are up (kit/fx.cjs): hidden, moved up, or left alone
const CAT = () => json(path.join(path.dirname(KIT), 'effects', 'catalog.json')).effects;
const fxZones = (plan, all = null) => { const by = Object.fromEntries(CAT().map(e => [e.name, e])); return plan.filter(d => by[d.fx]).map(d => { const c = all || d.captions || by[d.fx].captions, z = { start: +d.start, end: +d.end, fx: d.fx }; return c === 'off' ? { ...z, act: 'hide' } : c === 'check' || c === 'move' ? { ...z, act: 'move' } : null; }).filter(Boolean); };

module.exports = { PIECE, FXPY, ready, pictureSig, kept, face, zones, faceInto, lines, behind, timed, fxZones };
