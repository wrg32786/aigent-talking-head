// Edit sense, text: words on screen against the cuts and the speech (ideas from Jeff Bartsch, Edit Better). A title is a visual event, like a cut: one
// that goes out a moment before a cut, or a few frames into the next shot, is two events at once and reads as a rough edit; it goes out with the cut, or
// half a second before (rules 44 and 45). Words to read that are not the words being said pull the ear away: people read and stop hearing the line
// (rule 46). A caption holds two lines at most (rule 45).
// In:  flips [{ mode, start, end, text, sub, title, tag, items, details, exit }] of captions.js; seams [seconds] where the take cuts; words [{ start, end,
//      word }] on the reel clock; o.graphics: the modes of kit/graphics.json (they carry words too); o.tied: the cuts a title's exit is the transition of
// Out: atCut(flips, seams, o) [{ kind: 'title at cut', at, end, text, off, side, cut }]: off is seconds from the cut, side 'before' or 'after';
//      readOver(flips, words, o) [{ kind: 'read over talk', at, end, text, unsaid, talk }]; lines(flips) [{ kind: 'caption lines', at, end, text, lines }]; LIMITS
'use strict';
const SP = require('../spoken.cjs'), R = require('../rules.cjs');
// on: a title that goes out within a frame of a cut (1/24 s) goes out with it. before: under half a second before the cut. after: up to 0.3 s into the next shot.
// read: words to read that nobody says, from this many (a glance takes in three or four); talk: while at least this many words are said. lines: the most
const LIMITS = { on: 0.05, before: 0.5, after: 0.3, read: 5, talk: 2, lines: 2 };
const r2 = x => +(+x).toFixed(2), flat = t => String(t || '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
// the words a title or a graphic puts on screen: its text, its small line, its tag, and the rows of a list
const shownOf = f => [f.text, f.sub, f.title, f.tag, ...[f.items, f.details].flatMap(l => (Array.isArray(l) ? l : []).map(x => (x && typeof x === 'object' ? x.text : x)))].filter(x => typeof x === 'string').map(flat).join(' ');
const worded = (f, o) => f && (f.mode === R.TITLE_MODE || (o.graphics || new Set()).has(f.mode)) && +f.end > +f.start;

function atCut(flips, seams, o = {}) {
  const out = [];
  for (const f of (flips || []).filter(f => worded(f, o))) {
    const s = (seams || []).map(Number).sort((a, b) => Math.abs(a - f.end) - Math.abs(b - f.end))[0], off = +f.end - s; if (!Number.isFinite(off)) continue;
    // a title whose exit is the transition at its cut (kit/rules.cjs titleExitSeams: it ends within 0.2 s of it) goes out with the cut by design
    if ((o.tied || []).some(x => Math.abs(+x - s) < 0.01) && Math.abs(off) <= 0.2) continue;
    if ((off > LIMITS.on && off <= LIMITS.after) || (off < -LIMITS.on && off > -LIMITS.before)) out.push({ kind: 'title at cut', at: r2(f.start), end: r2(f.end), text: shownOf(f), off: r2(off), side: off > 0 ? 'after' : 'before', cut: r2(s) });
  }
  return out;
}

function readOver(flips, words, o = {}) {
  const W = words || [], out = [];
  for (const f of (flips || []).filter(f => worded(f, o))) {
    const shown = [...new Set(SP.tokens(shownOf(f)).filter(t => t.length > 2))], unsaid = shown.filter(t => !SP.said(t, W, +f.start, +f.end, 0.5));
    const talk = W.filter(w => +w.start < +f.end && +w.end > +f.start).length;
    if (unsaid.length >= LIMITS.read && talk >= LIMITS.talk) out.push({ kind: 'read over talk', at: r2(f.start), end: r2(f.end), text: shownOf(f), unsaid, talk });
  }
  return out;
}

const lines = flips => (flips || []).filter(f => f && f.mode === 0 && String(f.text || '').split('|').length > LIMITS.lines)
  .map(f => ({ kind: 'caption lines', at: r2(f.start), end: r2(f.end), text: flat(f.text), lines: String(f.text).split('|').length }));

module.exports = { atCut, readOver, lines, LIMITS };
