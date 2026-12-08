// Cut sense: where the cuts of a reel land, how much the framing changes at a cut, and how busy each line is, held to ideas from Walter Murch's In the
// Blink of an Eye (2nd ed.), fitted to 9:16 talking-head reels. The agent's side of it, with the order a cut gives things up (emotion, story, rhythm, eye
// trace, planarity, space), is video-ai-skills/in-the-blink-of-an-eye/SKILL.md; this measures the rules that can be measured. Whatever it finds is a warning: Studio's agent
// reads it in the judge (kit/studio/judge.mjs, a note with id "cut sense"), and no storyboard or render waits on it. The storyboard's lines end at the
// end of a thought by snap() (kit/studio/storyboard.mjs linesOf), and so do the beats the plan is made on.
// Looked for first (2026-12-06): agent skills that teach Murch (the order of what a cut gives up, blink points, a step in shot size) are prose only,
// and the talking-head auto-editors on GitHub only cut dead air between Whisper words. Nothing to reuse as code, so the checks are ours, on the kit's parts.
// This is the module's one open file; its parts are private: snap.cjs (the ends of thoughts in the words), scale.cjs (a cut between two sizes that are
// almost the same), density.cjs (cuts and effects against how heated each line is).
// In:  a build folder for flags() and row(): cut.json, captions.js, the effects plan (fx/plan.resolved.json), the words (kit/spoken.cjs) and the plan in
//      the job's notes.json (kit/plan-fidelity linesFor); or the parts of it for the others
// Out: snap(times, words, o), ends(words, o), scaleJumps(shots, o), shotsOf(cut, look), density(cuts, lines, o), HEAT, LIMITS; flags(dir, o)
//      [{ check: 'cut-sense', drift, at, end, words, what, fix, start }] with drift mid-thought, scale, busy, flat or more with less; row(dir, o) the judge's
//      row for them: a note (ok null) that is never a flag, none when there is nothing, or when the build cannot be read
'use strict';
const repairs = require('../book-gates/repairs.cjs');
const fs = require('fs'), path = require('path');
const LK = require('../look.cjs'), R = require('../rules.cjs'), SP = require('../spoken.cjs'), BW = require('../boost-windows.cjs'), PF = require('../plan-fidelity/index.cjs');
const { ends, snap } = require('./snap.cjs'), { scaleJumps, shotsOf, CLEAR } = require('./scale.cjs'), { density, HEAT, LIMITS } = require('./density.cjs');
const GRAPHICS = new Set(require('../graphics.json').graphics.map(g => g.mode));
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, r2 = x => +(+x).toFixed(2), s1 = x => (+x).toFixed(1);
const said = s => { const w = String(s || '').split(/\s+/).filter(Boolean); return `"${w.slice(0, 7).join(' ')}${w.length > 7 ? ' ...' : ''}"`; };
const NOTE = 'Warnings from the editing rules (video-ai-skills/in-the-blink-of-an-eye/SKILL.md, after Walter Murch). These findings block storyboard approval and final render. Fix the ones that make a line better in your next draft, and tell the person only what you change, in plain words.';

function flags(dir, o = {}) {
  if (!fs.existsSync(path.join(dir, 'cut.json'))) return [];
  const { look, cut, caps } = LK.open(dir), T = R.timeline(cut), out = [];
  const words = o.words || (() => { try { return SP.timeline(cut.segs, dir); } catch { return []; } })(), lines = o.lines || PF.linesFor(dir, { words });
  const f = (at, drift, what, fix, end = at) => out.push({ check: 'cut-sense', drift, at: r2(at), end: r2(end), words: [], what, fix, start: r2(at) });
  // a B-roll shot over the whole frame hides the cut under it
  const hid = t => (cut.inserts || []).some(x => x && !x.skip && (!x.place || x.place === 'full') && +x.at <= t + 0.05 && t - 0.05 <= +x.at + +x.dur);
  // a cut the edit put in while the take runs on (a reframe, a cut pinned to a word) lands where a thought ends. A cut that takes time out is the
  // take's own (kit/cutpoints.cjs puts it between words), and the pace they picked: it is left alone
  const made = new Set(T.segs.slice(1).filter(x => { const p = cut.segs[x.i - 1]; return p.file === x.s.file && Math.abs(+x.s.in - +p.out) < 0.05 && !hid(x.start); }).map(x => x.i - 1));
  const S = snap(T.seams, words, { maxShift: 1.5 });
  for (const m of S.moves.filter(m => made.has(m.k))) f(m.from, 'mid-thought', `the cut at ${s1(m.from)} s lands ${m.where}, in the middle of a thought: the eye feels a cut there`, `Move it to ${s1(m.to)} s, where the ${m.kind} ends ("${m.said}"): set_word_edits cuts on "${String(words[m.after + 1].word).trim()}". Or take the cut out.`);
  for (const m of S.stuck.filter(m => made.has(m.k))) f(m.at, 'mid-thought', `the cut at ${s1(m.at)} s lands ${m.where}, in the middle of a thought, and no sentence or phrase ends near it`, 'Put the cut where a sentence or phrase ends, or take it out.');
  for (const j of scaleJumps(shotsOf(cut, look)).filter(j => !hid(j.at))) f(j.at, 'scale', `at ${s1(j.at)} s the framing changes by only ${j.change}% (${Math.round(j.from * 100)}% to ${Math.round(j.to * 100)}%): too little to be a new shot, so it reads as a jump`, `Keep the same framing on both sides, or make the change clear: ${Math.round((CLEAR - 1) * 100)}% or more (zoom on the cut in set_word_edits cuts).`);
  // the picture changes (the seams, both edges of every B-roll shot), the effects of the effects pass and the graphics
  const fx = ((json(path.join(dir, 'fx', 'plan.resolved.json')) || json(path.join(dir, 'plan.resolved.json')) || {}).effects || []).map(e => +e.start);
  const events = [...BW.cutsOf(cut), ...fx, ...(caps.flips || []).filter(x => GRAPHICS.has(x.mode)).map(x => +x.start)];
  for (const d of density(events, lines, { seconds: T.total })) {
    if (d.kind === 'busy') f(d.at, 'busy', `${said(d.said)} is a calm line, and the picture changes ${d.count} times in ${s1(d.end - d.at)} s: busier than what it says`, 'Hold the shot on this line: take out a cut or an effect, so the heated lines around it have room to hit.', d.end);
    else if (d.kind === 'flat') f(d.at, 'flat', `${said(d.said)} is a heated line (${d.cls}), and the picture ${d.count ? `changes only ${d.count === 1 ? 'once' : `${d.count} times`}` : 'does not change'} in ${s1(d.end - d.at)} s`, 'Give it one clear change on its strongest word: a cut with a clear change of framing, a punch-in, or the B-roll it names.', d.end);
    else f(0, 'more with less', `the picture changes or an effect comes ${d.count} times in ${s1(d.end)} s, ${d.perSecond} a second: so many that none of them lands`, `Take out the weakest cuts and effects, on calm lines first, until it is one a second or less (${Math.floor(d.end * LIMITS.reel)} at most). Keep the ones on the hook and the turns.`, d.end);
  }
  return out;
}
// the judge's row (kit/studio/judge.mjs, with the words it heard): a note for the agent, never a flag. A build that cannot be read gives none, and the
// judge goes on
function row(dir, o = {}) {
  let l = []; try { l = flags(dir, o); } catch { return []; }
  return l.length ? [{ id: 'cut sense', ok: false, ours: `${l.length} warning${l.length === 1 ? '' : 's'}: ${[...new Set(l.map(x => x.drift))].join(', ')}`, note: NOTE, at: l.slice(0, 12).map(({ at, end, what, drift }) => ({ at, end, what, fix: repairs.hint('cut-sense',drift) })) }] : [];
}

module.exports = { snap, ends, scaleJumps, shotsOf, density, HEAT, LIMITS, flags, row, NOTE };
