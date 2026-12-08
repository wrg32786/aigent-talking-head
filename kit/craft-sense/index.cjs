// Craft sense: the measured craft rules of HyperFrames (heygen-com/hyperframes, Apache-2.0) that Studio's other checks do not already make, held to a
// 9:16 talking-head reel. The agent's side, every rule and its why with HyperFrames' motion numbers, is video-ai-skills/reel-craft/SKILL.md; this
// measures what Studio keeps the data for. Whatever it finds is a warning: Studio's agent reads it in the judge (kit/studio/judge.mjs, a note with id
// "craft sense", the same seam as kit/cut-sense and kit/edit-sense), and no storyboard or render waits on it.
// Looked for first (2026-12-06, FINDINGS in the PR): HyperFrames' `check` measures a line held too briefly to read (line_unread), 3 s with nothing
// changing (dead_stretch), text under 2.6% of the frame's short side (text_below_floor), an empty first frame and text outside the 9:16 safe zone.
// Studio already has the last three: kit/caption-floor.cjs (28 px, the same 2.6% of 1080) and type sense's small title, the hook word on the first
// frame (kit/word-onset/hook.cjs), and kit/safe-areas. So only the holds and the still stretches are new; the thresholds are HyperFrames' own, the
// code is ours (HyperFrames' checks read its own HTML compositions, not a reel's cut and drawn words).
// This is the module's one open file; its parts are private: holds.cjs (a line held long enough to read), still.cjs (nothing changing for 3 s).
// In:  a build folder for flags() and row(): cut.json, the words (kit/spoken.cjs, or o.words when the caller has them), captions.js (through kit/look.cjs), shown.json (what the draft drew, kit/render.mjs) and the
//      effects plan (fx/plan.resolved.json); or the parts of it for the others
// Out: flags(dir) [{ check: 'craft-sense', drift, at, end, words, what, fix, start }] with drift unread, last word, last line or still; row(dir) the
//      judge's row for them: a note (ok null) that is never a flag, none when there is nothing or the build cannot be read; NOTE; the parts: holds, need,
//      stills, eventsOf, LIMITS
'use strict';
const repairs = require('../book-gates/repairs.cjs');
const fs = require('fs'), path = require('path');
const LK = require('../look.cjs'), R = require('../rules.cjs'), SP = require('../spoken.cjs'), BW = require('../boost-windows.cjs'), TS = require('../type-sense/index.cjs');
const { holds, need, LIMITS: HL } = require('./holds.cjs'), { stills, LIMITS: SL } = require('./still.cjs');
const GRAPHICS = new Set(require('../graphics.json').graphics.map(g => g.mode));
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, r2 = x => +(+x).toFixed(2), s1 = x => (+x).toFixed(1);
const q = s => { const w = String(s || '').split(/\s+/).filter(Boolean); return `"${w.slice(0, 7).join(' ')}${w.length > 7 ? ' ...' : ''}"`; };
const NOTE = 'Warnings from the measured craft rules of HyperFrames (video-ai-skills/reel-craft/SKILL.md). These findings block storyboard approval and final render. Fix the ones that make the reel better in your next draft, and tell the person only what you change, in plain words.';

// every moment something on screen changes: the cuts and both edges of every B-roll shot (kit/boost-windows cutsOf), the effects, and each title or
// graphic coming and going (captions.js; running captions are left out)
function eventsOf(cut, caps, fx) {
  const flips = ((caps && caps.flips) || []).filter(f => f && (f.mode === R.TITLE_MODE || GRAPHICS.has(f.mode)) && +f.end > +f.start);
  return [...BW.cutsOf(cut || {}), ...((fx && fx.effects) || []).map(e => +e.start), ...flips.flatMap(f => [+f.start, +f.end])].filter(Number.isFinite);
}

function flags(dir, o = {}) {
  if (!fs.existsSync(path.join(dir, 'cut.json'))) return [];
  const { cut, caps } = LK.open(dir), total = R.timeline(cut).total, out = [];
  const words = o.words || (() => { try { return SP.timeline(cut.segs, dir); } catch { return []; } })(), said = (w, a, b) => SP.said(w, words, a, b, 0);
  const f = (at, drift, what, fix, end = at, words = []) => out.push({ check: 'craft-sense', drift, at: r2(at), end: r2(end), words, what, fix, start: r2(at) });
  const shown = json(o.shownFile || path.join(dir, 'shown.json'));
  if (shown) for (const h of holds(TS.elementsOf(shown, ['title', 'graphic']), { fps: shown.fps, total, said })) {
    if (h.kind === 'unread') f(h.at, 'unread', `${q(h.text)} is up ${s1(h.held)} s: it has ${h.words} word${h.words === 1 ? '' : 's'} nobody says, which need about ${s1(h.need)} s to read (0.5 s and 0.3 s a word)`, 'Hold it longer: let it stay until the next title or the cut after the line, or take words out of it so it reads in the time it has.', h.end, [h.text]);
    else if (h.kind === 'last word') f(h.at, 'last word', `the last word of ${q(h.text)} lands ${s1(h.held)} s before the title goes: too short to read it`, 'Keep the title up at least 0.4 s after its last word lands (move its end to the next cut or title).', h.end, [h.text]);
    else f(h.at, 'last line', `the last words on screen, ${q(h.text)}, are up ${s1(h.held)} s; the last line of a reel holds at least ${HL.lastLine} s`, h.ends ? 'Hold the last frame a little longer (holdLast), or bring the last line in earlier.' : 'Keep the last line up until the reel ends, or at least 2 s.', h.end, [h.text]);
  }
  const fx = json(path.join(dir, 'fx', 'plan.resolved.json')) || json(path.join(dir, 'plan.resolved.json'));
  for (const s of stills(eventsOf(cut, caps, fx), total)) f(s.at, 'still', `from ${s1(s.at)} s to ${s1(s.end)} s nothing on screen changes for ${s1(s.seconds)} s: only the captions move`, 'Give it one change on its strongest word: a cut with a clear change of framing, the B-roll it names, or a title. A long hold is fine when the line earns it; then say so.', s.end);
  return out;
}
function row(dir, o = {}) {
  let l = []; try { l = flags(dir, o); } catch { return []; }
  return l.length ? [{ id: 'craft sense', ok: false, ours: `${l.length} warning${l.length === 1 ? '' : 's'}: ${[...new Set(l.map(x => x.drift))].join(', ')}`, note: NOTE, at: l.slice(0, 12).map(({ at, end, what, drift }) => ({ at, end, what, fix: repairs.hint('craft-sense',drift) })) }] : [];
}

module.exports = { flags, row, NOTE, holds, need, stills, eventsOf, LIMITS: { holds: HL, still: SL } };
