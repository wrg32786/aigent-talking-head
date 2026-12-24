// Every word you say is on screen while you say it. A word that no caption, title or graphic shows at its time joins the caption
// that is up then, else it gets a caption of its own ("fill": drawn even where the reference has no running captions).
// Left out on purpose: what the person took off or wrote over (card edits, pins), a reference that shows only some of its
// words (captions.js "everyWord": false), and the one-word bar while a title is up.
'use strict';
const fs = require('fs'), path = require('path');
const R = require('./rules.cjs'), S = require('./spoken.cjs'), CE = require('./card-edits.cjs'), CB = require('./caption-breaks.cjs'), WE = require('./word-edits.cjs');
const bare = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), r2 = x => +(+x).toFixed(2), r3 = x => +(+x).toFixed(3);
const textOf = f => [f.text, f.sub, f.title, f.label, f.kicker, ...[].concat(f.items || []), f.html && String(f.html).replace(/<[^>]*>/g, ' ')].filter(v => typeof v === 'string').join(' ');

// Older key-word captions stored only their full phrase and the words that survived.
function selected(caps, words) {
  const old = (caps.flips || []).filter(f => typeof f.full === 'string' && Array.isArray(f.words));
  const omitted = caps.omitted || [];
  return words.filter(w => !omitted.some(([at,,word]) => Math.abs(at-w.start)<0.02 && S.sameWord(word,w.word)) &&
    !old.some(f => w.start >= f.start-0.01 && w.start < f.end && f.full.split(/\s+/).some(t=>S.sameWord(t,w.word)) &&
      !f.words.some(([at,,word]) => Math.abs(at-w.start)<0.02 && S.sameWord(word,w.word))));
}
// the words that belong on screen. words: [{ start, end, word }] on the reel's clock; off: ranges the person hid
const wanted = (caps, words, off = []) => {
  const titles = caps.captionStyle === 'one-word' ? (caps.flips || []).filter(f => f.mode === R.TITLE_MODE) : [];
  return caps.everyWord === false ? [] : selected(caps, words).filter(w => bare(w.word) && !off.some(r => w.end > r.start && w.start < r.end) && !titles.some(f => w.start >= f.start - 0.35 && w.start < f.end + 0.25));
};
// does this flip say that word when it is said
function shows(caps, f, w) {
  if (f.mode === 0 && caps.runningCaptions === false && !f.fill) return false;
  if (!(w.start < f.end - 0.02 && Math.max(w.end, w.start + 0.1) > f.start)) return false;
  if (f.cardEdit || f.pinned) return true; // the person said what is here
  if (f.mode !== 39 && Array.isArray(f.words) && f.words.length) return f.words.some(x => x[0] < f.end && S.sameWord(w.word, x[2]) && Math.abs(x[0] - w.start) < 0.4);
  // its letters, also across words typed apart (lap3h: "AIGENT OS" shows aigent-os; a caption of it was read with the title as a lowercase line over it)
  const b = bare(w.word), T = textOf(f).split(/[\s|/]+/).map(bare);
  return !!b && T.some((x, i) => { let s = x; for (let j = i + 1; s.length < b.length && j < T.length; j++) s += T[j]; return s === b; });
}
const missing = (caps, words, off) => wanted(caps, words, off).filter(w => !(caps.flips || []).some(f => shows(caps, f, w)));
function fill(caps, words, off) {
  // With a transcript and no running captions, the titles carry the spoken onsets.
  if (caps.runningCaptions === false && words.length) caps.everyWord ??= true;
  const miss = missing(caps, words, off), at = w => [r2(w.start), r2(w.end), String(w.word).replace(/[,;:]+$/, '')], added = [];
  for (const w of miss) {
    const up = (caps.flips || []).find(f => f.mode === 0 && (caps.runningCaptions !== false || f.fill) && !f.cardEdit && !f.pinned && Array.isArray(f.words) && w.start >= f.start && w.start < f.end);
    const l = added[added.length - 1], last = l && l.words[l.words.length - 1];
    if (up) {
      up.words = [...up.words, at(w)].sort((a, b) => a[0] - b[0]);
      const next = caps.flips.find(f => f.mode === 0 && f.start > w.start && (caps.runningCaptions !== false || f.fill));
      up.end = Math.max(up.end, Math.min(next?.start ?? Infinity, r2(w.end + 0.12)));
    }
    else if (l && l.words.length < 4 && w.start - last[1] < 0.4 && !/[.?!]$/.test(last[2])) { l.words.push(at(w)); l.end = r2(w.end + 0.25); }
    else { added.push({ start: r2(w.start), end: r2(w.end + 0.25), mode: 0, words: [at(w)], fill: true }); continue; }
    if (up) up.text = up.words.map(x => x[2]).join(' ');
  }
  const starts = (caps.flips || []).filter(f => f.mode === 0 && (caps.runningCaptions !== false || f.fill)).concat(added).map(f => f.start);
  for (const f of added) { f.text = f.words.map(x => x[2]).join(' '); f.end = Math.max(r2(f.words[f.words.length - 1][0] + 0.12), Math.min(f.end, ...starts.filter(x => x > f.start + 0.05))); }
  if (added.length) caps.flips = [...(caps.flips || []), ...added].sort((a, b) => a.start - b.start || a.mode - b.mode);
  return miss;
}
// Text that is never off screen for long ("full": the reference's is not, or you asked for dense text): what was said last stays up until the
// next words come, through a pause too. NEVER: the longest stretch with none (kit/studio/judge.mjs holds a video to the same)
const NEVER = 0.4, LINGER = 2.5;
function stay(caps) {
  for (const f of caps.flips || []) if (f.was != null) { f.end = f.was; delete f.was; }
  if (!caps.full) return []; const up = (caps.flips || []).filter(f => textOf(f).trim() && (f.mode !== 0 || caps.runningCaptions !== false || f.fill)).sort((a, b) => a.start - b.start), held = []; let last = null;
  for (const f of up) { const gap = last ? f.start - last.end : 0; if (gap > 0.06 && gap <= LINGER && [0, 7, 39].includes(last.mode) && !last.exit) { last.was = last.end; last.end = r3(f.start - 0.02); held.push(last); } if (!last || f.end > last.end) last = f; }
  return held;
}
const read = build => {
  const job = path.dirname(build), ed = CE.read(job);
  const caps = R.readCaptions(path.join(build, 'captions.js'));
  const cut = JSON.parse(fs.readFileSync(path.join(build, 'cut.json'), 'utf8'));
  // The authored clip carries its own lettering. Never refill it with automatic captions.
  const clean = (cut.inserts || []).map(require('./insert-gaps.cjs').cleanWindow).filter(Boolean);
  const hidden = ed && !CE.stale(job) ? ed.captionsOff || [] : [];
  return { caps, words: selected(caps, S.timeline(cut.segs || [], build)), off: [...hidden, ...clean] };
};
// every word that belongs on screen with the flips that say it, for the check on the drawn page (kit/render.mjs)
const plan = build => { const { caps, words, off } = read(build); return wanted(caps, words, off).map(w => ({ ...w, in: (caps.flips || []).flatMap((f, i) => (shows(caps, f, w) ? [i] : [])) })); };
// the one call kit/reel.cjs makes, on build/captions.js: what an earlier pass filled in is worked out again
function applyToBuild(build) {
  if (!['captions.js', 'cut.json'].every(f => fs.existsSync(path.join(build, f)))) return [];
  const { caps, words, off } = read(build), was = JSON.stringify(caps);
  caps.flips = (caps.flips || []).filter(f => !(f.fill && f.mode === 0)); // a title with "fill" is a word pile of kit/word-edits.cjs
  const miss = fill(caps, words, off), again = CB.regroup(caps.flips, { style: caps.captionStyle, said: words, together: (WE.read(path.dirname(build)) || {}).together, running: caps.runningCaptions !== false }); caps.flips = again.flips; const held = stay(caps);
  if (JSON.stringify(caps) !== was) fs.writeFileSync(path.join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return [...(again.n ? [`captions: ${again.n} grouped again round the titles, each ends where the voice does`] : []), ...(held.length ? [`text: ${held.length} time${held.length === 1 ? '' : 's'} the last words stay up until the next ones, so it is never off screen`] : []), ...(miss.length ? [`captions: ${miss.length} word${miss.length === 1 ? '' : 's'} had nothing on screen and got a caption: ${miss.slice(0, 12).map(w => `"${w.word}" at ${w.start.toFixed(2)}s`).join(', ')}${miss.length > 12 ? ', ...' : ''}`] : [])];
}
// Recheck after title holds, shot boundaries and caption cleanup have settled.
function finish(build) {
  const file = path.join(build, 'captions.js');
  if (!fs.existsSync(file) || !fs.existsSync(path.join(build, 'cut.json'))) return [];
  const {caps, words, off} = read(build);
  const added = require('./word-clusters.cjs').cover(build, caps, words, off);
  if (added.length) caps.flips = CB.regroup(caps.flips, {style:caps.captionStyle, said:words,
    together:WE.read(path.dirname(build))?.together || [], running:caps.runningCaptions !== false}).flips;
  const everyWord = caps.everyWord, repaired = fill(caps, words, off);
  if (!repaired.length && !added.length && caps.everyWord === everyWord) return [];
  fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return repaired.length ? [...added, `captions: restored ${repaired.length} spoken words after title timing was set`] : added;
}
module.exports = { finish, NEVER, stay, wanted, shows, missing, fill, plan, applyToBuild };
