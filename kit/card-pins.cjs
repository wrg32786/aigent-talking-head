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
//    person unlocks it on the page. Locks hold even after a re-cut; overrides tied to times are skipped then (stale()).
const fs = require('fs');
const path = require('path');
const R = require('./rules.cjs');
const CE = require('./card-edits.cjs');

const r2 = x => +(+x).toFixed(2);
const hits = (a, b) => a.start < b.end && b.start < a.end;
const fileOf = jobDir => path.join(jobDir, 'card-pins.json');
const EMPTY = () => ({ editedAt: 0, locks: { cards: [], motion: [] }, overrides: { titles: [], captions: [], broll: [], motion: {} } });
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
  for (const k of ['titles', 'captions']) for (const e of rows(V[k])) { try { o.overrides[k].push({ ...range(e, k), text: words(e.text, k) }); } catch {} }
  for (const e of rows(V.broll)) if (e && Number.isFinite(+e.at) && typeof e.file === 'string' && e.file) o.overrides.broll.push({ at: r2(e.at), clip: String(e.clip || ''), file: e.file, name: String(e.name || path.basename(e.file)) });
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
function save(jobDir, d, fresh) {
  const now = CE.cutSig(jobDir), cut = fresh ? now : (d.cut || now), f = fileOf(jobDir), t = f + '.tmp', editedAt = fresh ? Date.now() : (d.editedAt || 0);
  fs.mkdirSync(jobDir, { recursive: true });
  fs.writeFileSync(t, JSON.stringify({ version: 1, ...(cut ? { cut } : {}), editedAt, locks: d.locks, overrides: d.overrides }, null, 1) + '\n');
  fs.renameSync(t, f);
  return read(jobDir);
}
const count = d => d.overrides.titles.length + d.overrides.captions.length + d.overrides.broll.length + Object.values(d.overrides.motion).reduce((a, s) => a + Object.keys(s).length, 0);
// time-tied overrides were saved on another cut: their times would land on the wrong words
function stale(jobDir) { const d = read(jobDir), now = CE.cutSig(jobDir); return !!(d.cut && now && d.cut !== now && d.overrides.titles.length + d.overrides.captions.length + d.overrides.broll.length); }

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
function setOverride(jobDir, kind, e) {
  const d = read(jobDir);
  // changes made on an earlier cut would look current once saved on this one: they go first
  if (kind !== 'motion' && stale(jobDir)) { d.overrides.titles = []; d.overrides.captions = []; d.overrides.broll = []; }
  if (kind === 'title' || kind === 'caption') {
    const k = kind + 's', r = { ...range(e, kind), text: words(e.text, kind) };
    d.overrides[k] = [...d.overrides[k].filter(o => !(kind === 'title' ? hits(o, r) : o.start === r.start && o.end === r.end)), r].sort((a, b) => a.start - b.start);
  } else if (kind === 'broll') {
    if (!e || !Number.isFinite(+e.at) || typeof e.file !== 'string' || !e.file) throw new Error('broll: at (seconds) and the clip file');
    const at = r2(e.at); d.overrides.broll = [...d.overrides.broll.filter(o => o.at !== at), { at, clip: String(e.clip || ''), file: e.file, name: String(e.name || path.basename(e.file)) }];
  } else if (kind === 'motion') {
    if (!okTrack(e && e.track) || !okScene(e && e.scene) || !e.params || typeof e.params !== 'object') throw new Error('motion: track, scene and params');
    const sc = ((d.overrides.motion[e.track] = d.overrides.motion[e.track] || {})[e.scene] = { ...(d.overrides.motion[e.track][e.scene] || {}) });
    let n = 0; for (const [k, v] of Object.entries(e.params)) if (/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k) && (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) { sc[k] = v; n++; }
    if (!n) throw new Error('motion: params must be simple values (text, numbers, true/false)');
  } else throw new Error('override kind: title, caption, broll or motion');
  return save(jobDir, d, true);
}
function clearOverride(jobDir, kind, e) {
  const d = read(jobDir);
  if (kind === 'title' || kind === 'caption') { const r = range(e, kind), k = kind + 's'; d.overrides[k] = d.overrides[k].filter(o => !(kind === 'title' ? hits(o, r) : o.start === r.start && o.end === r.end)); }
  else if (kind === 'broll') d.overrides.broll = d.overrides.broll.filter(o => o.at !== r2(e.at));
  else if (kind === 'motion') { const t = d.overrides.motion[e.track]; if (t) { delete t[e.scene]; if (!Object.keys(t).length) delete d.overrides.motion[e.track]; } }
  else throw new Error('override kind: title, caption, broll or motion');
  return save(jobDir, d, true);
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
  const jobDir = path.dirname(build), d = read(jobDir);
  if (!d.overrides.titles.length && !d.overrides.captions.length && !d.overrides.broll.length) return [];
  if (stale(jobDir)) return ['your hand changes skipped: the cut changed since you made them (other pieces or timing), so their times would land on the wrong words. Make them again on the new cards'];
  const log = [], capF = path.join(build, 'captions.js'), cutF = path.join(build, 'cut.json');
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
function view(jobDir, cards) {
  const d = read(jobDir), st = stale(jobDir);
  return {
    locks: d.locks, stale: st, changes: count(d),
    cards: (cards || []).map(c => {
      const b = { start: c.start, end: c.end }, inR = o => hits(o, b) || (o.start === c.start && o.end === c.end);
      const locked = d.locks.cards.some(l => hits(l, b));
      const o = { titles: d.overrides.titles.filter(inR).map(x => ({ start: x.start, end: x.end, text: x.text })), captions: d.overrides.captions.filter(inR).map(x => ({ start: x.start, end: x.end, text: x.text })), broll: d.overrides.broll.filter(x => x.at >= c.start && x.at < c.end).map(x => ({ at: x.at, name: x.name })) };
      const n = o.titles.length + o.captions.length + o.broll.length;
      return { n: c.n, locked, changed: st ? 0 : n, overrides: st ? { titles: [], captions: [], broll: [] } : o };
    }),
  };
}

module.exports = { EMPTY, fileOf, read, stale, setLock, setOverride, clearOverride, guardRange, guardMotion, guardCardEdits, motionLocked, lockedIn, motionOverrides, apply, applyBroll, applyToBuild, view, lockedMsg };
