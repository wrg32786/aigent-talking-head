// The reference's shot plan, on your take (Recreate). A reference cuts every 1 to 3 s and changes the framing on each
// cut; your one take is one long shot. recut() re-cuts what you kept to the reference's rhythm:
//   - the reference's shot lengths are scaled to your edit's length (a 40 s reference on a 20 s take halves each shot)
//   - each new cut goes on a word boundary: a seam you already have (a clip or a pause cut) when one is near, else the
//     quiet between two words, read from the audio by kit/cutpoints.cjs. A cut never lands inside a word. No quiet
//     near the reference's cut: it goes between two words that run together (anyWord), else it is left out
//   - the audio runs on across a new cut (same file, out = in), so only the picture changes
//   - each shot gets the reference's framing as a punch (close-up 1.16, extreme close-up 1.3, medium close-up 1.06,
//     medium or wider 1), and two shots in a row never share one, or the cut would be invisible
// The rest of a shot's settings (finish, big punch, transition, cutaway) come from its line in the recipe.
// Also here: the reference's sound effects mapped to the kit's sounds, a title's role, and the music level.
'use strict';

const MIN_SHOT = 0.8, MIN_QUIET = 0.14, EDGE_BONUS = 0.15;
const FRAMING = [[/extreme close/, 1.3], [/medium close/, 1.06], [/close/, 1.16], [/medium|wide|long|full/, 1]];
const r3 = x => +(+x).toFixed(3);

function zoomFor(framing) {
  const f = String(framing || '').toLowerCase();
  for (const [re, z] of FRAMING) if (re.test(f)) return z;
  return null;
}

// framing for each shot: the reference's, and never the same twice in a row
function zooms(shots) {
  const out = []; let prev = null;
  shots.forEach((s, i) => {
    let z = zoomFor(s.framing);
    if (z == null) z = i % 2 ? 1.12 : 1;
    if (prev != null && Math.abs(z - prev) < 0.04) z = prev > 1.05 ? 1 : r3(prev + 0.12);
    out.push(z); prev = z;
  });
  return out;
}

// quiet(i, a, b): the middle of the longest quiet run between clip seconds a and b in segment i, or null.
// From an envelope (kit/cutpoints.cjs envelopeSync of the segment's file).
function quietFrom(CP, env) {
  if (!env) return null;
  const A = CP.activity(env);
  return (a, b) => {
    const i0 = A.i(a), i1 = A.i(b); let best = null;
    for (let i = i0; i <= i1;) {
      if (A.act[i]) { i++; continue; }
      let j = i; while (j + 1 <= i1 && !A.act[j + 1]) j++;
      if (!best || j - i > best[1] - best[0]) best = [i, j];
      i = j + 1;
    }
    if (!best) return null;
    const qa = A.t(best[0]) - env.win / 2, qb = A.t(best[1]) + env.win / 2;
    return qb - qa >= MIN_QUIET ? r3((qa + qb) / 2) : null;
  };
}

// segs: [{ file, in, out, ... }] in reel order; words(i): segment i's clip words [[start, end, text]] (clip seconds);
// shots: [{ dur, framing }] from the recipe; quiet(i, a, b) as above (null: the middle of the word gap, when the gap
// is at least MIN_QUIET). Returns { segs, shotStart (a segment index per shot), shotOf (recipe shot per shot),
// zoom (per shot), cuts, skipped, plan }.
// anyWord: a cut may also go between two words with no quiet between them (a pause near the wanted time still wins). The
// voice runs on across it with no fade (kit/assemble.cjs), so only the picture changes.
function recut(segs, words, shots, quiet, { anyWord = false } = {}) {
  const T = segs.reduce((a, s) => a + s.out - s.in, 0), R = shots.reduce((a, s) => a + Math.max(0, +s.dur || 0), 0);
  if (shots.length < 2 || !(R > 0) || !(T > 0)) return { segs, shotStart: [0], shotOf: [0], zoom: zooms(shots.slice(0, 1)), cuts: [], skipped: [], plan: [] };
  const off = []; { let t = 0; segs.forEach(s => { off.push(t); t += s.out - s.in; }); }
  const cands = [];
  segs.forEach((s, i) => { if (i) cands.push({ t: off[i], seg: i, edge: true }); });
  segs.forEach((s, i) => {
    const W = (words(i) || []).filter(w => w[1] > w[0] && w[0] >= s.in - 0.01 && w[1] <= s.out + 0.01).sort((a, b) => a[0] - b[0]);
    for (let k = 0; k + 1 < W.length; k++) {
      const a = W[k][1], b = W[k + 1][0];
      let p = quiet && b - a >= MIN_QUIET - 0.06 ? quiet(i, a, b) : null;
      if (p == null && quiet === null && b - a >= MIN_QUIET) p = r3((a + b) / 2);
      if (p != null && (p < a || p > b)) p = null;
      const run = p == null && anyWord && b >= a - 0.001; if (run) p = r3((a + b) / 2); // words that overlap in the transcript have no known edge
      if (p == null || p - s.in < 0.3 || s.out - p < 0.3) continue;
      cands.push({ t: off[i] + p - s.in, seg: i, at: p, run });
    }
  });
  const scale = T / R, targets = []; { let c = 0; for (let k = 0; k + 1 < shots.length; k++) { c += Math.max(0, +shots[k].dur || 0); targets.push(c * scale); } }
  const chosen = [], skipped = []; let last = 0;
  targets.forEach((B, k) => {
    const tol = Math.max(0.6, 0.5 * Math.min(shots[k].dur, shots[k + 1].dur) * scale);
    let best = null, bc = Infinity;
    for (const c of cands) {
      if (c.t < last + MIN_SHOT || c.t > T - MIN_SHOT || chosen.includes(c)) continue;
      const d = Math.abs(c.t - B); if (d > tol) continue;
      const cost = d - (c.edge ? EDGE_BONUS : 0) + (c.run ? EDGE_BONUS : 0);
      if (cost < bc) { bc = cost; best = c; }
    }
    if (best) { chosen.push(best); best.k = k; last = best.t; } else skipped.push({ shot: k + 2, at: r3(B) });
  });
  // split the segments at the chosen quiet points
  const splits = new Map();
  for (const c of chosen) if (!c.edge) splits.set(c.seg, [...(splits.get(c.seg) || []), c.at].sort((a, b) => a - b));
  const out = [], startOf = new Map();
  segs.forEach((s, i) => {
    const pts = splits.get(i) || [];
    let a = s.in;
    if (!pts.length) { startOf.set(`e${i}`, out.length); out.push(s); return; }
    startOf.set(`e${i}`, out.length);
    [...pts, s.out].forEach((p, j) => {
      const piece = { ...s, in: r3(a), out: r3(p) };
      if (j) { delete piece.fadeIn; delete piece.jump; delete piece.bigPunch; delete piece.transition; piece.recut = true; startOf.set(`s${i}@${pts[j - 1]}`, out.length); }
      out.push(piece); a = p;
    });
  });
  const shotStart = [0, ...chosen.map(c => c.edge ? startOf.get(`e${c.seg}`) : startOf.get(`s${c.seg}@${c.at}`))];
  const shotOf = [0, ...chosen.map(c => c.k + 1)];
  const z = zooms(shotOf.map(k => shots[k]));
  shotStart.forEach((k, j) => { for (let i = k; i < (shotStart[j + 1] ?? out.length); i++) out[i].zoom = z[j]; });
  const plan = []; { let t = 0; const st = out.map(s => { const x = t; t += s.out - s.in; return x; }); shotStart.forEach((k, j) => plan.push({ start: r3(st[k]), end: r3(shotStart[j + 1] != null ? st[shotStart[j + 1]] : t), ref: shotOf[j] + 1, zoom: z[j], ...(shots[shotOf[j]].framing ? { framing: shots[shotOf[j]].framing } : {}), ...(shots[shotOf[j]].cutaway ? { cutaway: true } : {}), ...(shots[shotOf[j]].cutaway && shots[shotOf[j]].broll ? { broll: shots[shotOf[j]].broll } : {}) })); }
  return { segs: out, shotStart, shotOf, zoom: z, cuts: chosen.map(c => ({ t: r3(c.t), on: c.edge ? 'seam' : c.run ? 'word' : 'pause' })), skipped, plan };
}

// the reference's sound effects as the kit's sounds (kit/sfx/sfx.json ids)
const SFX = { pop: '11-pop-sticker', ding: '14-ui-notification', click: '33-ui-mouse-click', whoosh: '05-whoosh-fast', swoosh: '05-whoosh-fast', swipe: '08-swipe-up', boom: '01-cinematic-hit-a', hit: '01-cinematic-hit-a', impact: '01-cinematic-hit-a', riser: '03-riser-tension', typing: '35-ui-keyboard-typing', shutter: '17-camera-shutter', camera: '17-camera-shutter', cash: '20-cha-ching', 'cha-ching': '20-cha-ching', shimmer: '23-shimmer-sparkle-a', sparkle: '23-shimmer-sparkle-a', glitch: '15-glitch-digital-a', tick: '13-ui-tick', sub: '22-sub-drop', drop: '22-sub-drop' };
const sfxId = type => SFX[String(type || '').toLowerCase()] || '10-pop-bubble';

// a title's role: hook (the claim up front), number, timer, brand or line
function roleOf(text, start, i, brands = []) {
  const s = String(text || '').trim();
  if (/\b\d{1,2}:\d{2}\b|\b\d+\s*(s|sec|secs|seconds?|min|mins|minutes?|hours?|days?)\b/i.test(s)) return 'timer';
  if (/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million|first|second|third)\b/i.test(s) && s.split(/\s+/).length <= 4) return 'number';
  const b = brands.map(x => String(x).toLowerCase()).filter(Boolean);
  if (b.some(x => s.toLowerCase().includes(x)) || /^[A-Z]?[a-z]+[A-Z]\w*$/.test(s)) return 'brand';
  if (i === 0 || +start < 3) return 'hook';
  return 'line';
}

// match your titles to the recipe's by role; what is left over goes in order
function matchRoles(mine, ref) {
  const used = new Set(), out = new Map();
  mine.forEach((f, i) => { const r = roleOf(f.text, f.start, i); const k = ref.findIndex((x, j) => !used.has(j) && (x.role || roleOf(x.text, x.start, j)) === r); if (k >= 0) { used.add(k); out.set(f, ref[k]); } });
  mine.forEach(f => { if (out.has(f)) return; const k = ref.findIndex((x, j) => !used.has(j)); if (k >= 0) { used.add(k); out.set(f, ref[k]); } });
  return out;
}

// Recreate: a reference title slot that holds a timer or a number (a "5:00" clock, a "3 tips" count) and none of your
// titles took gets a title from your own words: the nearest phrase you say that does the same job, near the slot's
// scaled time, whole words only. words are { start, end, word } on the reel's clock; taken are your titles' times.
const NUMW = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|ninety|hundred|thousand|million|half|a';
const UNIT = /^(s|sec|secs|seconds?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)$/i;
const clean = w => String(w || '').replace(/^[^\w$%]+|[^\w$%]+$/g, '');
function slotPhrase(words, role, at, { taken = [], span = 4, len = Infinity } = {}) {
  const isNum = w => /^\$?\d[\d,.]*%?$/.test(w) || new RegExp('^(' + NUMW + ')$', 'i').test(w);
  const cands = [];
  for (let i = 0; i < words.length; i++) {
    const a = clean(words[i].word); if (!isNum(a) || /^(a|half)$/i.test(a) && role !== 'timer') continue;
    let j = i; while (j + 1 < words.length && isNum(clean(words[j + 1].word)) && j - i < 2) j++;
    const nx = words[j + 1] && clean(words[j + 1].word);
    if (role === 'timer') { if (!nx || !UNIT.test(nx)) continue; j++; }
    else if (nx && /^(easy|simple|quick|big|best|top|little|new|key|main|great|small|free|hidden|secret|common|biggest|best|simple|cheap|fast|real|huge|daily|weekly)$/i.test(nx) && words[j + 2] && /^[a-z]{3,}$/i.test(clean(words[j + 2].word))) j += 2;
    else if (nx && /^[a-z]{3,}$/i.test(nx) && !UNIT.test(nx) && !/^(and|the|of|or|to|in|on|at|is|was|for|with|that|this|more|less|times?)$/i.test(nx)) j++;
    else if (/^(one|a|half)$/i.test(a)) continue; // a bare "one" is not a number title
    const st = words[i].start, en = words[j].end;
    if (Math.abs(st - at) > span || st >= len - 0.5) continue;
    if (taken.some(t => st < t.end + 0.3 && en > t.start - 0.3)) continue;
    cands.push({ start: st, end: en, text: words.slice(i, j + 1).map(w => clean(w.word)).join(' '), d: Math.abs(st - at) });
  }
  cands.sort((x, y) => x.d - y.d);
  return cands[0] || null;
}
function fillSlots(ref, matched, words, { k = 1, len = Infinity, taken = [] } = {}) {
  const used = new Set(matched), out = [];
  ref.forEach((r, j) => {
    if (used.has(r)) return; const role = r.role || roleOf(r.text, r.start, j);
    if (role !== 'timer' && role !== 'number') return;
    const p = slotPhrase(words, role, r.start * k, { taken: taken.concat(out), len }); if (!p) return;
    const dur = Math.max(1.2, Math.min(3, (r.end - r.start) * k || 1.8));
    out.push({ ...r, text: p.text, start: +p.start.toFixed(2), end: +Math.min(len, p.start + dur).toFixed(2), role, slot: true });
  });
  return out;
}

// the reference's music level: under -37 dB (or under the voice by 25 dB) is no music bed; else a bed volume for the
// kit's beds (0.16 is the kit's usual level, for music about 8 dB under the voice)
function musicLevel(levels) {
  const m = levels && +levels.music, v = levels && +levels.vocals;
  if (!Number.isFinite(m)) return null;
  if (m <= -37 || (Number.isFinite(v) && v > -50 && m < v - 25)) return { bed: false, db: m };
  const rel = Number.isFinite(v) && v > -50 ? m - v : -8;
  return { bed: true, db: m, vol: r3(Math.min(0.3, Math.max(0.05, 0.16 * Math.pow(10, (rel + 8) / 20)))) };
}

// a reference shot that is a cutaway (B-roll, a screen, a graphic): talk_share under 0.35 when the breakdown has it,
// else no face on screen, else material that is not real camera footage with no face count.
// speaker ({ faceH, eyeY, cx }, the middle face of the shots where someone talks): a shot whose face is on screen
// all through it, the same size and in the same place, is the speaker pausing or hidden behind a microphone, never a
// cutaway. (Live reference, 2026-11-21: three such shots were marked as cutaways and its real B-roll was not.)
function isCutaway(s, speaker = null) {
  const ts = s.talk_share ?? (s.aspects && s.aspects.talk && s.aspects.talk.share);
  const f = Array.isArray(s.faces) ? s.faces.length : s.faces;
  if (speaker && f != null && +f >= 0.6) {
    const m = (s.aspects && s.aspects.framing && s.aspects.framing.measured) || {}, h = +m.face_h, cy = +m.center_y, cx = +m.center_x;
    if (h > 0 && Math.abs(h - speaker.faceH) <= 0.35 * speaker.faceH && (!Number.isFinite(cy) || speaker.cy == null || Math.abs(cy - speaker.cy) <= 0.12) && (!Number.isFinite(cx) || speaker.cx == null || Math.abs(cx - speaker.cx) <= 0.15)) return false;
  }
  if (ts != null && Number.isFinite(+ts)) return +ts < 0.35;
  if (f != null && Number.isFinite(+f)) return +f === 0;
  const o = s.material && s.material.origin;
  return !!o && o !== 'real' && o !== 'unknown' && s.material.has_real_material === false && f == null;
}
// the speaker's face over a reference: the middle size and place of the faces in the shots where someone talks
function speakerOf(shots) {
  const med = a => { const v = a.filter(Number.isFinite).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const ms = (shots || []).filter(s => { const ts = s.talk_share ?? (s.aspects && s.aspects.talk && s.aspects.talk.share); return ts != null && +ts >= 0.5; }).map(s => (s.aspects && s.aspects.framing && s.aspects.framing.measured) || {}).filter(m => +m.face_h > 0);
  return ms.length >= 2 ? { faceH: med(ms.map(m => +m.face_h)), cy: med(ms.map(m => +m.center_y)), cx: med(ms.map(m => +m.center_x)) } : null;
}

// the reference's transition into a shot (rea-video: cut, jump, flash, fade, dissolve, wipe, slide, whip, zoom, spin, blur,
// glitch, shake, effect, mg_transition, morph, match) as one of the kit's named transitions (kit/transitions.json).
// null: a plain cut. shake: a cut with a shake hit. A kind the kit has no transition for (spin) comes back as
// { scene: key }, a REF effect scene (kit/scenes.cjs EFFECTS) laid over the cut.
const SIDE = d => (/right/.test(d) ? 'right' : /up/.test(d) ? 'up' : /down/.test(d) ? 'down' : 'left');
function transitionFor(type, tr = {}) {
  const t = String(type || '').toLowerCase().replace(/[\s_]+/g, '-'), d = String((tr && tr.direction) || '').toLowerCase(), via = String((tr && tr.via) || '').toLowerCase();
  if (!t || /^(start|cut|jump|match|hard)/.test(t)) return null;
  if (/flash|white/.test(t)) return { name: 'flash' };
  if (t === 'fade') return { name: /white/.test(via) ? 'dip-white' : /black|dark/.test(via) || !via ? 'dip-black' : 'fade-fast' };
  if (/dissolve|cross/.test(t)) return { name: 'crossfade' };
  if (/whip/.test(t)) return { name: SIDE(d) === 'right' ? 'whip-right' : 'whip-left' };
  if (/slide|push/.test(t)) { const sd = SIDE(d); return { name: sd === 'up' ? 'swipe-up' : sd === 'down' ? 'swipe-down' : 'push-' + sd }; }
  if (/wipe/.test(t)) return { name: 'wipe' };
  if (/zoom/.test(t)) return { name: 'zoom' };
  if (/blur/.test(t)) return { name: 'blur' };
  if (/glitch/.test(t)) return { name: 'glitch' };
  if (/shake/.test(t)) return { name: null, shake: true };
  if (/morph/.test(t)) return { name: 'warp' };
  if (/mg-transition|layout/.test(t)) return { name: 'slice' };
  if (/spin|rotat/.test(t)) return { name: null, scene: 'spin' };
  if (/leak|flare/.test(t)) return { name: 'light-leak' };
  if (/effect/.test(t)) return { name: 'zoom-blur' };
  return null;
}
// the reference's camera inside a shot (rea-video aspects.camera) as a move the kit makes: push (a slow push-in over the
// shot), pull (a slow pull-out), drift (a gentle push for a pan or a track) and shake (handheld: a shake on the cut in)
function moveFor(cam = {}, measured = null) {
  const mv = String(cam.move || '').toLowerCase(), sup = String(cam.support || '').toLowerCase(), mo = String(cam.motion || '').toLowerCase();
  const out = [];
  if (/push|dolly in|zoom in|推/.test(mv)) out.push('push');
  else if (/pull|dolly out|zoom out|拉/.test(mv)) out.push('pull');
  else if (/pan|track|follow|orbit|摇|移|跟|环绕/.test(mv)) out.push('drift');
  // no move named: the one we measured (kit/camera_move.py), when it is big enough to be a move and not a wobble
  else { const m = measuredMove(measured); if (m) out.push(m); }
  if (/handheld/.test(sup) || /handheld/.test(mo) || /handheld|shake|手持/.test(mv)) out.push('shake');
  return out;
}
// a measured move ({ scale, dx, dy } from kit/camera_move.py) as a name: a zoom of 2 percent or more is a push or a
// pull, a pan of 4 percent of the frame or more a drift
const SEEN = { zoom: 0.02, pan: 0.04 };
function measuredMove(m) {
  if (!m || !Number.isFinite(+m.scale)) return null;
  if (+m.scale >= SEEN.zoom) return 'push';
  if (+m.scale <= -SEEN.zoom) return 'pull';
  return Math.hypot(+m.dx || 0, +m.dy || 0) >= SEEN.pan ? 'drift' : null;
}
// how big the reference's move was, for the recipe's "move-size": the zoom gained (a share, always plus), or null
// when it was not measured or is a drift (a pan has no zoom to carry)
function measuredSize(move, m) {
  if (!m || !Number.isFinite(+m.scale) || !/^(push|pull)$/.test(move)) return null;
  const v = Math.abs(+m.scale);
  return v >= 0.005 ? Math.min(0.4, +v.toFixed(3)) : null;
}
// a move as the cut.json keys: push is the zoom gained over the segment (minus: a pull-out). These are the sizes at
// motion strength "subtle", and the names every move has.
const MOVES = { push: 0.07, pull: -0.07, drift: 0.035 };
// Motion strength: how big a camera move is drawn. A reference's push is often 3 to 5 percent on a wide shot; on a
// talking head that cannot be seen, so the measured size is scaled up (gain) and held between a size that shows (lo)
// and one that still looks like a camera (hi). size: what a move with no measured size gets.
const MOTION = {
  subtle: { gain: 1, lo: 0.04, hi: 0.1, size: { push: 0.07, pull: 0.07, drift: 0.035 } },
  medium: { gain: 1.6, lo: 0.08, hi: 0.16, size: { push: 0.12, pull: 0.11, drift: 0.08 } },
  strong: { gain: 2.2, lo: 0.12, hi: 0.24, size: { push: 0.18, pull: 0.16, drift: 0.12 } },
};
const MOTION_DEFAULT = 'medium';
const motionOf = v => (MOTION[String(v || '').toLowerCase()] ? String(v).toLowerCase() : null);
// the push value for a move at a strength; measured: the reference's own size for this shot (a share), if it was read
function moveSize(move, strength = MOTION_DEFAULT, measured = null) {
  const M = MOTION[motionOf(strength) || MOTION_DEFAULT];
  if (!(move in MOVES)) return null;
  const m = +measured, v = move !== 'drift' && m > 0 ? Math.min(M.hi, Math.max(M.lo, m * M.gain)) : M.size[move];
  return +(move === 'pull' ? -v : v).toFixed(3);
}

// what a reference cutaway shows, in a few words, for the B-roll spot it becomes: the shot's description (rea-video
// VLM), else its kind (a screen recording, a still, an animation) and the name on screen (a label OCR read)
const KIND_WORDS = { screen_capture: 'a screen recording', still_motion: 'a still image', static_hold: 'a still image', anim_2d: 'an animation', code_render: 'a motion graphic', cg_3d: 'a 3D render', film_footage: 'archive footage' };
function brollOf(s, textOf = v => (typeof v === 'string' ? v : '')) {
  if (!s) return null;
  const v = String(textOf(s.vlm && (s.vlm.description || (s.vlm.result && s.vlm.result.description) || s.vlm)) || '').split(/[.\n]/)[0].trim();
  if (v.length >= 8) return v.slice(0, 70).replace(/\|/g, ' ').trim();
  const kind = KIND_WORDS[(s.base || {}).label] || null;
  const name = (((s.text || {}).tracks) || []).filter(t => t && t.kind === 'label').flatMap(t => t.texts || []).map(x => String(x).trim()).find(x => /^[A-Za-z0-9][\w .&'+-]{2,28}$/.test(x) && /[a-z]{2}/i.test(x));
  const out = kind && name ? `${kind} of ${name}` : kind || (name ? `${name} on screen` : null);
  return out ? out.replace(/\|/g, ' ') : null;
}

module.exports = { brollOf, transitionFor, moveFor, measuredMove, measuredSize, moveSize, motionOf, MOVES, MOTION, MOTION_DEFAULT, recut, zooms, zoomFor, quietFrom, sfxId, SFX, roleOf, matchRoles, slotPhrase, fillSlots, musicLevel, isCutaway, speakerOf, MIN_SHOT, MIN_QUIET };
