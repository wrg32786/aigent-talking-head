// Hand tweaks and locks (chat-first Studio): what the PERSON did on the storyboard, kept in jobs/<job>/card-pins.json.
// Written only by the page (POST /api/storyboard/pin with the page header). There is no tool for the agent to write it.
//   { version: 1, cut: <signature of build/cut.json>,
//     locks:     { cards: [{start, end}], motion: ["track-name"] },
//     overrides: { titles:   [{start, end, text}],     a title's words, or a new one in that range
//                  captions: [{start, end, text}],     the words of the caption in that range
//                  broll:    [{at, clip, file, name}], the clip on the B-roll insert that starts at `at`
//                  motion:   { "<track>": { "<scene id>": { param: value } } } } }
// Seconds are on the output clock, the same as the storyboard cards.
//  * overrides are applied after the agent's card edits and after the auto-picker, on every draft and render, so a later
//    redraft puts the person's own change back instead of wiping it. They are the last word.
//  * a lock makes the agent's tools refuse (guardRange / guardMotion say why, so the agent can tell the person) until the
//    person unlocks it on the page. Locks hold even after a re-cut.
//  * a title, caption or B-roll change keeps the words said under it (anchor: { said, lead, tail }). On a re-cut it follows
//    them: words found once in the new cut move it there; words gone, said more than once, or none saved make it lost
//    (never a guess), and lost changes stay in the file ({ kind, what, why }) until the person dismisses them. When the new
//    cut's words cannot be read, nothing moves, nothing is lost and nothing is drawn on it until they can.
const fs = require('fs');
const path = require('path');
const R = require('./rules.cjs');
const CE = require('./card-edits.cjs');

const r2 = x => +(+x).toFixed(2);
const hits = (a, b) => a.start < b.end && b.start < a.end;
const fileOf = jobDir => path.join(jobDir, 'card-pins.json');
const tok = w => String(w).toLowerCase().replace(/[^a-z0-9']/g, '');
// the words said on the output clock of a build, as tokens with their times (kit/spoken.cjs timeline)
function said(build) {
  try { const cut = JSON.parse(fs.readFileSync(path.join(build, 'cut.json'), 'utf8')); return require('./spoken.cjs').timeline(cut.segs || [], build).map(w => ({ start: +w.start, end: +w.end, t: tok(w.word) })).filter(w => w.t); }
  catch { return []; }
}
const places = (tl, said) => tl.map((_, i) => i).filter(i => said.every((t, k) => tl[i + k] && tl[i + k].t === t));
// the words under [start, end] (by their middle), or the first three from `at` for a B-roll swap, widened by the words on
// either side until they are said in one place only in this cut (a "yes" said three times is not an anchor, "yes we" is).
// null when they never are, or nothing is said there: such a change is lost on a re-cut, never moved to a guess
function anchorOf(tl, start, end) {
  const mid = w => (w.start + w.end) / 2, idx = tl.map((w, i) => i).filter(i => mid(tl[i]) >= start && (end == null || mid(tl[i]) < end));
  if (!idx.length) return null;
  let a = idx[0], b = end == null ? Math.min(idx[0] + 2, tl.length - 1) : idx[idx.length - 1];
  const at = () => places(tl, tl.slice(a, b + 1).map(w => w.t)).length;
  while (at() > 1) { if (a === 0 && b === tl.length - 1) return null; if (a > 0) a--; if (b < tl.length - 1) b++; }
  return { said: tl.slice(a, b + 1).map(w => w.t), lead: r2(start - tl[a].start), tail: end == null ? 0 : r2(end - tl[b].end) };
}
const okAnchor = a => !!(a && Array.isArray(a.said) && a.said.length && a.said.length <= 60 && a.said.every(t => typeof t === 'string' && t && t.length <= 40) && Number.isFinite(+a.lead) && Number.isFinite(+a.tail));
const EMPTY = () => ({ editedAt: 0, locks: { cards: [], motion: [] }, overrides: { titles: [], captions: [], broll: [], motion: {} }, lost: [] });
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const okTrack = s => /^[a-z0-9][a-z0-9-]{0,60}$/.test(String(s || ''));
const okScene = s => /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(String(s || ''));
const range = (e, name) => {
  const ok = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!e || !ok(e.start) || !ok(e.end)) throw new Error(`${name}: start and end must be seconds (numbers, 0 or more)`);
  const x = { start: r2(e.start), end: r2(e.end) };
  if (x.end <= x.start) throw new Error(`${name}: end (${x.end}) must be after start (${x.start})`);
  return x;
};
const words = (t, name) => {
  const s = typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() : '';
  if (!s) throw new Error(`${name}: text must be words`);
  if (s.length > 80) throw new Error(`${name}: text is ${s.length} characters, up to 80`);
  return s;
};

// clean shape of whatever is on disk (bad rows are dropped, so a hand-edited file never stops a draft)
function clean(x) {
  const o = EMPTY();
  if (!x || typeof x !== 'object') return { ...o, cut: null };
  const L = x.locks || {}, V = x.overrides || {}, rows = a => (Array.isArray(a) ? a : []);
  for (const c of rows(L.cards)) { try { o.locks.cards.push(range(c, 'lock')); } catch {} }
  o.locks.motion = [...new Set(rows(L.motion).filter(okTrack))];
  const anc = e => (okAnchor(e.anchor) ? { anchor: { said: e.anchor.said, lead: +e.anchor.lead, tail: +e.anchor.tail } } : {});
  for (const k of ['titles', 'captions']) for (const e of rows(V[k])) { try { o.overrides[k].push({ ...range(e, k), text: words(e.text, k), ...anc(e) }); } catch {} }
  for (const e of rows(V.broll)) if (e && Number.isFinite(+e.at) && typeof e.file === 'string' && e.file) o.overrides.broll.push({ at: r2(e.at), clip: String(e.clip || ''), file: e.file, name: String(e.name || path.basename(e.file)), ...anc(e) });
  for (const l of rows(x.lost)) if (l && ['title', 'caption', 'broll'].includes(l.kind) && typeof l.what === 'string' && typeof l.why === 'string') o.lost.push({ kind: l.kind, what: l.what.slice(0, 120), why: l.why.slice(0, 200), ...(Number.isFinite(+l.at) ? { at: r2(l.at) } : {}) });
  for (const [t, sc] of Object.entries(V.motion && typeof V.motion === 'object' ? V.motion : {})) {
    if (!okTrack(t) || !sc || typeof sc !== 'object') continue;
    for (const [id, p] of Object.entries(sc)) {
      if (!okScene(id) || !p || typeof p !== 'object') continue;
      const keep = {}; for (const [k, v] of Object.entries(p)) if (/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k) && (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean')) keep[k] = v;
      if (Object.keys(keep).length) (o.overrides.motion[t] = o.overrides.motion[t] || {})[id] = keep;
    }
  }
  o.cut = typeof x.cut === 'string' ? x.cut : null; o.editedAt = Number.isFinite(+x.editedAt) ? +x.editedAt : 0;
  return o;
}
function read(jobDir) { try { return clean(JSON.parse(fs.readFileSync(fileOf(jobDir), 'utf8'))); } catch { return { ...EMPTY(), cut: null }; } }
// fresh: a hand change was just made, so the cut they belong to is the one now. A lock alone keeps the cut the saved changes were made on.
// cutNow: the cut the board on screen shows, when that is not build/ (the last board, kept while a new draft runs)
function save(jobDir, d, fresh, cutNow) {
  const now = cutNow || CE.cutSig(jobDir), cut = fresh ? now : (d.cut || now), f = fileOf(jobDir), t = f + '.tmp', editedAt = fresh ? Date.now() : (d.editedAt || 0);
  fs.mkdirSync(jobDir, { recursive: true });
  fs.writeFileSync(t, JSON.stringify({ version: 1, ...(cut ? { cut } : {}), editedAt, locks: d.locks, overrides: d.overrides, ...(d.lost && d.lost.length ? { lost: d.lost } : {}) }, null, 1) + '\n');
  fs.renameSync(t, f);
  return read(jobDir);
}
const count = d => d.overrides.titles.length + d.overrides.captions.length + d.overrides.broll.length + Object.values(d.overrides.motion).reduce((a, s) => a + Object.keys(s).length, 0);
// time-tied overrides were saved on another cut: their times would land on the wrong words
function stale(jobDir) { const d = read(jobDir), now = CE.cutSig(jobDir); return !!(d.cut && now && d.cut !== now && d.overrides.titles.length + d.overrides.captions.length + d.overrides.broll.length); }
// the hand changes moved onto the cut now, by their words, without saving: { d, moved, lost } (d as it would be saved).
// o: { cut, tl } of the board on screen when that is not build/ (the last board while a new draft runs), else build/'s own
function remap(jobDir, o = {}) {
  const d = read(jobDir), now = o.cut || CE.cutSig(jobDir), moved = [], lost = [];
  if (!(d.cut && now && d.cut !== now)) return { d, moved, lost, now };
  const tl = o.tl || said(path.join(jobDir, 'build'));
  // no words read for a cut that has pieces (a read failed, or none came yet): nothing is moved, lost or saved
  if (!tl.length) return { d, moved, lost, now, unread: true };
  const move = (o, kind) => {
    const what = kind === 'broll' ? o.name : o.text, a = o.anchor, at = a ? places(tl, a.said) : [];
    if (!a || at.length !== 1) { lost.push({ kind, what, why: !a ? 'no words were said under it, so it has nothing to follow' : at.length ? `its words ("${a.said.join(' ')}") are said ${at.length} times in the new cut, so Studio does not guess which` : `its words ("${a.said.join(' ')}") are not in the new cut`, ...(kind === 'broll' ? { at: o.at } : { at: o.start }) }); return null; }
    const s0 = tl[at[0]].start, e0 = tl[at[0] + a.said.length - 1].end;
    const n = kind === 'broll' ? { ...o, at: r2(Math.max(0, s0 + a.lead)) } : { ...o, start: r2(Math.max(0, s0 + a.lead)), end: r2(Math.max(e0 + a.tail, s0 + a.lead + 0.1)) };
    moved.push({ kind, what, from: kind === 'broll' ? o.at : o.start, to: kind === 'broll' ? n.at : n.start }); return n;
  };
  d.overrides.titles = d.overrides.titles.map(o => move(o, 'title')).filter(Boolean);
  d.overrides.captions = d.overrides.captions.map(o => move(o, 'caption')).filter(Boolean);
  d.overrides.broll = d.overrides.broll.map(o => move(o, 'broll')).filter(Boolean);
  d.lost = [...lost, ...d.lost]; d.cut = now;
  return { d, moved, lost, now };
}
// remap() saved: the cut they follow becomes this one (editedAt stays: the person did not change anything)
function follow(jobDir, o = {}) { const r = remap(jobDir, o); return r.moved.length || r.lost.length ? { ...r, d: save(jobDir, r.d, false, o.cut) } : r; }
// a new hand change is saved on the cut now, which would make earlier ones look current there: not while their words cannot be read
function followed(jobDir, o = {}) {
  const f = follow(jobDir, o);
  if (f.unread && f.d.overrides.titles.length + f.d.overrides.captions.length + f.d.overrides.broll.length) throw new Error(!o.tl && wordless(path.join(jobDir, 'build'))
    ? 'this cut has no words, so your earlier hand changes (each tied to the words said under it) cannot be placed on it, and a new one would mix with them. Clear them first, or keep them for a cut with words'
    : 'the words of the new cut cannot be read yet, so your earlier hand changes cannot be placed on it, and a new one would mix with them. Try again in a moment (after the draft is done)');
  return f.d;
}
// every piece of the cut has had its words read and none was said (a silent video, B-roll only), as against words not read yet
// (shortcut: words.json only; pieces whose words come from clips.json read as not yet, the older message)
function wordless(build) {
  try { const segs = JSON.parse(fs.readFileSync(path.join(build, 'cut.json'), 'utf8')).segs || [], W = JSON.parse(fs.readFileSync(path.join(build, 'words.json'), 'utf8')), of = s => W[path.basename(String(s.file || ''))];
    return segs.length > 0 && segs.every(s => Array.isArray(of(s)) && !of(s).length); } catch { return false; }
}
function dismissLost(jobDir) { const d = read(jobDir); d.lost = []; return save(jobDir, d); }

// ---- the person's actions (the page route calls these) ----
function setLock(jobDir, kind, target, on) {
  const d = read(jobDir);
  if (kind === 'card') {
    const r = range(target, 'card'), same = c => c.start === r.start && c.end === r.end;
    d.locks.cards = d.locks.cards.filter(c => (on ? !same(c) : !hits(c, r))); if (on) d.locks.cards.push(r);
    d.locks.cards.sort((a, b) => a.start - b.start);
  } else if (kind === 'motion') {
    const t = String(target || ''); if (!okTrack(t)) throw new Error('motion lock: the track name (lower case letters, digits, dashes)');
    d.locks.motion = d.locks.motion.filter(x => x !== t); if (on) d.locks.motion.push(t);
  } else throw new Error('lock kind: card or motion');
  return save(jobDir, d);
}
function setOverride(jobDir, kind, e, o = {}) {
  // changes made on an earlier cut follow their words onto this one first (or are lost), so none looks current by mistake
  const d = kind === 'motion' ? read(jobDir) : followed(jobDir, o), tl = kind === 'motion' ? [] : o.tl || said(path.join(jobDir, 'build'));
  if (kind === 'title' || kind === 'caption') {
    const k = kind + 's', r0 = { ...range(e, kind), text: words(e.text, kind) }, an = anchorOf(tl, r0.start, r0.end), r = an ? { ...r0, anchor: an } : r0;
    d.overrides[k] = [...d.overrides[k].filter(o => !(kind === 'title' ? hits(o, r) : o.start === r.start && o.end === r.end)), r].sort((a, b) => a.start - b.start);
  } else if (kind === 'broll') {
    if (!e || !Number.isFinite(+e.at) || typeof e.file !== 'string' || !e.file) throw new Error('broll: at (seconds) and the clip file');
    const at = r2(e.at), an = anchorOf(tl, at, null); d.overrides.broll = [...d.overrides.broll.filter(o => o.at !== at), { at, clip: String(e.clip || ''), file: e.file, name: String(e.name || path.basename(e.file)), ...(an ? { anchor: an } : {}) }];
  } else if (kind === 'motion') {
    if (!okTrack(e && e.track) || !okScene(e && e.scene) || !e.params || typeof e.params !== 'object') throw new Error('motion: track, scene and params');
    const sc = ((d.overrides.motion[e.track] = d.overrides.motion[e.track] || {})[e.scene] = { ...(d.overrides.motion[e.track][e.scene] || {}) });
    let n = 0; for (const [k, v] of Object.entries(e.params)) if (/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k) && (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) { sc[k] = v; n++; }
    if (!n) throw new Error('motion: params must be simple values (text, numbers, true/false)');
  } else throw new Error('override kind: title, caption, broll or motion');
  return save(jobDir, d, true, o.cut);
}
function clearOverride(jobDir, kind, e, o = {}) {
  const f = kind === 'motion' ? { d: read(jobDir) } : follow(jobDir, o), d = f.d; // taking a change back never needs the words: with none read, the others stay where they are shown
  if (kind === 'title' || kind === 'caption') { const r = range(e, kind), k = kind + 's'; d.overrides[k] = d.overrides[k].filter(o => !(kind === 'title' ? hits(o, r) : o.start === r.start && o.end === r.end)); }
  else if (kind === 'broll') d.overrides.broll = d.overrides.broll.filter(o => o.at !== r2(e.at));
  else if (kind === 'motion') { const t = d.overrides.motion[e.track]; if (t) { delete t[e.scene]; if (!Object.keys(t).length) delete d.overrides.motion[e.track]; } }
  else throw new Error('override kind: title, caption, broll or motion');
  if (f.unread) { d.editedAt = Date.now(); return save(jobDir, d, false, o.cut); } // the others keep the cut they were made on, and follow their words once they can be read
  return save(jobDir, d, true, o.cut);
}

// ---- what the agent's tools ask first ----
const lockedMsg = (c, what) => `Locked by the user: the card at ${fmt(c.start)} to ${fmt(c.end)} is locked, so you can't change its ${what}. Tell them it's locked and ask them to unlock it on the storyboard if they want it changed (only they can lock or unlock).`;
function lockedIn(jobDir, start, end) { return read(jobDir).locks.cards.filter(c => hits(c, { start, end: Math.max(end, start + 0.01) })); }
// throws the plain sentence for the agent when [start, end] touches a locked card
function guardRange(jobDir, start, end, what) { const l = lockedIn(jobDir, +start || 0, +end || 0); if (l.length) throw new Error(lockedMsg(l[0], what || 'content')); }
function motionLocked(jobDir, track) { return read(jobDir).locks.motion.includes(String(track)); }
function guardMotion(jobDir, track, what) {
  if (motionLocked(jobDir, track)) throw new Error(`Locked by the user: the motion track "${track}" is locked, so you can't ${what || 'change it'}. Tell them it's locked and ask them to unlock it on the storyboard if they want it changed (only they can lock or unlock).`);
}
// set_card_edits: the new edits against the locked cards (what it would add, remove, or, with replace, drop from a locked card)
function guardCardEdits(jobDir, edits, saved, replace) {
  const d = read(jobDir); if (!d.locks.cards.length) return;
  const rs = [...edits.titles.add, ...edits.titles.remove, ...edits.captionsOff];
  for (const r of rs) guardRange(jobDir, r.start, r.end, 'titles and captions');
  if (replace && saved) for (const r of [...saved.titles.add, ...saved.titles.remove, ...saved.captionsOff]) guardRange(jobDir, r.start, r.end, 'titles and captions (the saved edits there would be dropped)');
}
// the motion params the person changed, for one track: { sceneId: { param: value } } or null
function motionOverrides(jobDir, track) { const m = read(jobDir).overrides.motion[track]; return m && Object.keys(m).length ? m : null; }

// ---- applied on every draft and render, after the agent's card edits ----
function apply(caps, d) {
  const log = [], T = R.TITLE_MODE;
  if (!caps) return log;
  let flips = caps.flips || [];
  for (const a of d.overrides.titles) {
    const under = flips.filter(f => f.mode === T && hits(f, a));
    if (under.length === 1 && under[0].text === a.text && under[0].pinned) continue;
    const ents = [...new Set(flips.filter(f => f.mode === T).map(f => f.entrance || ''))], entrance = ents.length === 1 && ents[0] ? ents[0] : null;
    flips = flips.filter(f => !under.includes(f));
    const ws = a.text.split(' '), hero = ws.reduce((b, w, i) => (w.length > ws[b].length ? i : b), 0);
    // a caption that says the same words is not shown twice
    const said = ' ' + a.text.toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim() + ' ';
    flips = flips.filter(f => !(f.mode === 0 && f.start >= a.start - 0.05 && f.end <= a.end + 0.05 && f.text && said.includes(' ' + String(f.text).toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim() + ' ')));
    flips.push({ start: a.start, end: a.end, text: a.text, hero: [hero], mode: T, ...(entrance ? { entrance } : {}), ...require('./authored-layout.cjs').replacement(a, under), pinned: true, snap: false });
    log.push(`your change: title "${a.text}" at ${a.start}s${under.length ? ', in place of ' + under.map(f => `"${f.text}"`).join(' and ') : ''}`);
  }
  for (const a of d.overrides.captions) {
    // the caption that sits most inside the range
    let best = null, bo = 0;
    for (const f of flips) if ((f.mode === 0 || f.mode === 1) && hits(f, a)) { const o = Math.min(f.end, a.end) - Math.max(f.start, a.start); if (o > bo && o >= (f.end - f.start) / 2) { bo = o; best = f; } }
    // the caption is gone (the agent hid captions there, or the draft split it differently): the person's line goes back
    if (!best && !flips.some(f => (f.mode === 0 || f.mode === 1) && hits(f, a))) { flips.push({ start: a.start, end: a.end, text: a.text, mode: 0, pinned: true }); log.push(`your change: caption at ${a.start}s says "${a.text}"`); continue; }
    if (!best || best.text === a.text) continue;
    const ws = a.text.split(' ');
    // word times belong to the old words; the new line keeps its time on screen and spreads evenly
    best.text = a.text; best.pinned = true; delete best.words;
    if (best.hero) best.hero = [Math.min(best.hero[0] || 0, ws.length - 1)];
    log.push(`your change: caption at ${best.start}s now says "${a.text}"`);
  }
  flips.sort((x, y) => x.start - y.start || x.mode - y.mode);
  caps.flips = flips;
  return log;
}
// b-roll swaps on build/cut.json inserts: the insert that starts at `at` (within 0.15 s) plays the person's clip
function applyBroll(cut, d) {
  const log = [];
  for (const o of d.overrides.broll) {
    const ins = (cut.inserts || []).find(x => !x.motion && typeof x.file === 'string' && Math.abs(+x.at - o.at) <= 0.15);
    if (!ins || !fs.existsSync(o.file)) { log.push(`your B-roll swap at ${o.at}s skipped: ${ins ? 'the clip file is gone' : 'no B-roll starts there now'}`); continue; }
    if (ins.file === o.file) continue;
    ins.file = o.file; ins.in = 0; ins.pinned = true;
    for (const k of ['image', 'run', 'runAt', 'step', 'max', 'cuts']) delete ins[k]; // what the old clip needed (a still's loop, a fast run's cuts) does not belong to the new one
    log.push(`your change: B-roll at ${o.at}s is "${o.name}"`);
  }
  return log;
}
// the one call kit/reel.cjs makes after card edits: jobs/<job>/card-pins.json onto build/captions.js and build/cut.json
function applyToBuild(build) {
  const jobDir = path.dirname(build), f = follow(jobDir), d = f.d;
  if (f.unread && d.overrides.titles.length + d.overrides.captions.length + d.overrides.broll.length) return ['your hand changes are kept as they were: the words of the new cut could not be read, so they were not moved or drawn on it yet'];
  const log = [...f.moved.map(m => `your ${m.kind === 'broll' ? 'B-roll swap' : m.kind} "${m.what}" followed its words to ${m.to}s (was ${m.from}s)`), ...f.lost.map(l => `your ${l.kind === 'broll' ? 'B-roll swap' : l.kind} "${l.what}" did not follow the new cut: ${l.why}; it is listed on the storyboard`)];
  if (!d.overrides.titles.length && !d.overrides.captions.length && !d.overrides.broll.length) return log;
  const capF = path.join(build, 'captions.js'), cutF = path.join(build, 'cut.json');
  if ((d.overrides.titles.length || d.overrides.captions.length) && fs.existsSync(capF)) {
    const caps = R.readCaptions(capF), was = JSON.stringify(caps), l = apply(caps, d);
    if (JSON.stringify(caps) !== was) {
      fs.writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); log.push(...l);
      if (caps.flips.some(f => f.mode === R.TITLE_MODE) && fs.existsSync(cutF)) { const cut = JSON.parse(fs.readFileSync(cutF, 'utf8')); if (!cut.titles) { cut.titles = 'ovlt/%04d.png'; fs.writeFileSync(cutF, JSON.stringify(cut, null, 1)); } }
    }
  }
  if (d.overrides.broll.length && fs.existsSync(cutF)) {
    const cut = JSON.parse(fs.readFileSync(cutF, 'utf8')), was = JSON.stringify(cut), l = applyBroll(cut, d);
    log.push(...l.filter(x => /skipped/.test(x)));
    if (JSON.stringify(cut) !== was) { fs.writeFileSync(cutF, JSON.stringify(cut, null, 1)); log.push(...l.filter(x => !/skipped/.test(x))); }
  }
  return log;
}

// what the storyboard shows: per card, the locked/changed state
function view(jobDir, cards, o = {}) {
  const d = remap(jobDir, o).d, st = false;   // shown as they will follow (applyToBuild saves it), never stale
  return {
    locks: d.locks, stale: st, changes: count(d), lost: d.lost,
    cards: (cards || []).map(c => {
      const b = { start: c.start, end: c.end }, inR = o => hits(o, b) || (o.start === c.start && o.end === c.end);
      const locked = d.locks.cards.some(l => hits(l, b));
      const o = { titles: d.overrides.titles.filter(inR).map(x => ({ start: x.start, end: x.end, text: x.text })), captions: d.overrides.captions.filter(inR).map(x => ({ start: x.start, end: x.end, text: x.text })), broll: d.overrides.broll.filter(x => x.at >= c.start && x.at < c.end).map(x => ({ at: x.at, name: x.name })) };
      const n = o.titles.length + o.captions.length + o.broll.length;
      return { n: c.n, locked, changed: st ? 0 : n, overrides: st ? { titles: [], captions: [], broll: [] } : o };
    }),
  };
}

module.exports = { EMPTY, fileOf, read, said, stale, remap, follow, dismissLost, setLock, setOverride, clearOverride, guardRange, guardMotion, guardCardEdits, motionLocked, lockedIn, motionOverrides, apply, applyBroll, applyToBuild, view, lockedMsg };
