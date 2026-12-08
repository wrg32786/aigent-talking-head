// Edit sense: what a reel does with its rhythm, its opening, titles and captions, transitions, the grade and the music, held to the rules of Jeff
// Bartsch's Edit Better that can be measured on a 9:16 talking-head reel. The agent's side, every rule with its why, is video-ai-skills/edit-better/
// SKILL.md; this measures the ones Studio keeps the data for. Whatever it finds is a warning: Studio's agent reads it in the judge (kit/studio/judge.mjs,
// a note with id "edit sense", the same seam as kit/cut-sense), and book gates require a correction or a recorded person waiver.
// Looked for first (2026-12-06): subtitle tools and style guides already keep captions to two lines and off shot changes, and loudness meters read a
// finished mix; none reads a reel's own plan (its cuts, titles, beats and music level as Studio keeps them), so the checks are ours, on the kit's parts.
// This is the module's one open file; its parts are private: pace.cjs (the rhythm, the opening), text.cjs (titles and captions against the cuts and the
// speech), picture.cjs (transitions, the grade), sound.cjs (cuts on the beat, the music under the voice).
// In:  a build folder for flags() and row(): cut.json, captions.js, beat-grid.json, the words (kit/spoken.cjs) and the plan in the job's notes.json
//      (kit/plan-fidelity linesFor); o { words, lines } when the caller has them
// Out: flags(dir, o) [{ check: 'edit-sense', drift, at, end, words, what, fix, start }] with drift even, late start, warm-up, on the beat, music level,
//      title at cut, read over talk, caption lines, transitions, no reason or grade; row(dir, o) the judge's row for them: a blocking row (ok false) that is never a
//      flag, none when there is nothing or when the build cannot be read; NOTE; the parts: even, opening, atCut, readOver, lines, transitions, grade,
//      onBeat, musicLevel
'use strict';
const repairs = require('../book-gates/repairs.cjs');
const fs = require('fs'), path = require('path');
const LK = require('../look.cjs'), R = require('../rules.cjs'), SP = require('../spoken.cjs'), BW = require('../boost-windows.cjs'), B = require('../beats.cjs'), PF = require('../plan-fidelity/index.cjs'), CS = require('../cut-sense/index.cjs');
const { even, opening } = require('./pace.cjs'), { atCut, readOver, lines: capLines } = require('./text.cjs'), { transitions, grade } = require('./picture.cjs'), { onBeat, musicLevel } = require('./sound.cjs');
const GRAPHICS = new Set(require('../graphics.json').graphics.map(g => g.mode));
const r2 = x => +(+x).toFixed(2), s1 = x => (+x).toFixed(1), q = s => { const w = String(s || '').split(/\s+/).filter(Boolean); return `"${w.slice(0, 7).join(' ')}${w.length > 7 ? ' ...' : ''}"`; };
const NOTE = 'Warnings from the editing rules of Edit Better (video-ai-skills/edit-better/SKILL.md, after Jeff Bartsch). These findings block storyboard approval and final render. Revise the edit or report the rule that needs a person’s decision.';

function flags(dir, o = {}) {
  if (!fs.existsSync(path.join(dir, 'cut.json'))) return [];
  const { look, cut, caps } = LK.open(dir), T = R.timeline(cut), flips = caps.flips || [], out = [];
  const words = o.words || (() => { try { return SP.timeline(cut.segs, dir); } catch { return []; } })(), lines = o.lines || PF.linesFor(dir, { words });
  const f = (at, drift, what, fix, end = at) => out.push({ check: 'edit-sense', drift, at: r2(at), end: r2(end), words: [], what, fix, start: r2(at) });
  const cuts = BW.cutsOf(cut);
  // the rhythm and the opening
  for (const e of even(cuts, T.total)) f(0, 'even', `all ${e.count} shots run about ${s1(e.mean)} s: the rhythm never changes, so nothing stands out`, 'Hold the shot longer on a calm line and cut sooner on the heated one, so a change is felt where it matters.', T.total);
  for (const e of opening(words)) {
    if (e.kind === 'late start') f(0, 'late start', `the first word comes ${s1(e.end)} s in: the reel opens on quiet`, 'Start on the first word: trim the start of the take (studio_set_selections keepEnds false).', e.end);
    else f(e.at, 'warm-up', `the reel opens on a warm-up, ${q(e.said)}, before it says anything`, 'Start on the line that says something: leave the warm-up out (get_lines, keep it false), or cut in after it.', e.end);
  }
  // the music: cuts on the beat, and how far under the voice it sits
  const grid = (() => { try { return B.loadGrid(dir); } catch { return null; } })();
  for (const e of onBeat(cuts, (grid && grid.beats) || [], T.total)) f(0, 'on the beat', `${e.count} of the ${e.of} cuts land on the beat of the music (chance would put ${Math.round(e.chance * 100)}% there): every cut calls attention to itself`, 'Keep cuts on the beat for the hook, a turn or a drop; move the others to where the speech pauses.', T.total);
  for (const e of musicLevel({ bed: cut.bed, bedVol: cut.bedVol })) f(0, 'music level', `the music sits only ${e.under} dB under the voice; Studio's punchiest pace keeps it ${e.loudest} dB under, so it competes with the words`, `Bring the music down to ${e.loudest} dB or more under the voice: a calmer Energy (studio_set_selections pace energy) or a quieter bed; a copied reel's bed volume is in its Reel.md.`, T.total);
  // a turn is where an idea changes: a planned line starts or a sentence ends. A shot's transition, and whether a title's exit is that transition
  const turns = [...lines.slice(1).map(L => L.a), ...CS.ends(words).filter(e => e.kind === 'sentence').map(e => e.at)];
  const shots = cut.segs.map((g, i) => ({ at: T.segs[i].start, name: (g.look.cut && g.look.cut.exit) || g.look.transition || null, blend: !!g.look.cut, exit: !!(g.look.cut && g.look.cut.exit), finish: g.look.finish || look.finish || null }));
  // titles and captions: one warning for the titles at the cuts, with each one in it
  const ac = atCut(flips, T.seams, { graphics: GRAPHICS, tied: shots.filter(s => s.exit).map(s => s.at) });
  if (ac.length) f(ac[0].at, 'title at cut', `${ac.length} title${ac.length === 1 ? ' goes' : 's go'} out a moment before or after a cut, two changes at once: ${ac.slice(0, 6).map(e => `${q(e.text)} ${Math.abs(e.off)} s ${e.side === 'after' ? 'into the next shot' : 'before the cut'} at ${s1(e.cut)} s`).join('; ')}${ac.length > 6 ? '; ...' : ''}`, 'End each one on the cut, or half a second before it (set_word_edits: its stay).', ac[ac.length - 1].end);
  for (const e of readOver(flips, words, { graphics: GRAPHICS })) f(e.at, 'read over talk', `at ${s1(e.at)} s ${q(e.text)} puts ${e.unsaid.length} words on screen that are not said, while ${e.talk} words are: people read and stop hearing the line`, 'Keep the words on screen to what is said there, or move this text to where they stop talking.', e.end);
  for (const e of capLines(flips)) f(e.at, 'caption lines', `the caption ${q(e.text)} at ${s1(e.at)} s runs to ${e.lines} lines`, 'Split it into captions of one or two lines, the second shorter than the first.', e.end);
  // transitions and the grade
  for (const e of transitions(shots, turns)) {
    if (e.kind === 'transitions') f(0, 'transitions', `${e.count} of the ${e.of} cuts have a transition: straight cuts carry about nine in ten`, 'Make most of them straight cuts, and keep a transition for a change of section: the hook into the body, the body into the ask.', T.total);
    else f(e.at, 'no reason', `the ${e.name} at ${s1(e.at)} s comes in the middle of a line, where no idea changes`, 'Make it a straight cut, or move the transition to where the line or the section changes.');
  }
  for (const e of grade(shots, turns)) f(e.at, 'grade', `at ${s1(e.at)} s the finish changes from ${e.from} to ${e.to} in the middle of a line: it reads as a mistake, not a new scene`, 'Keep one finish through the line, and change it where the line or the scene changes.');
  return out;
}
// the judge's row (kit/studio/judge.mjs, with the words it heard): a blocking measured finding. A build that cannot be read gives none, and the
// judge goes on
function row(dir, o = {}) {
  let l = []; try { l = flags(dir, o); } catch { return []; }
  if (l.some(f => f.drift === 'transitions')) {
    const plan = o.plan || require('../book-gates/judge-policy.cjs').planFor(dir);
    if (plan) l = l.filter(f => require('../book-gates/policy.cjs').finding({rule:'pace'},f,plan,l).applies);
  }
  return l.length ? [{ id: 'edit sense', ok: false, ours: `${l.length} warning${l.length === 1 ? '' : 's'}: ${[...new Set(l.map(x => x.drift))].join(', ')}`, note: NOTE, at: l.slice(0, 12).map(({ at, end, what, drift }) => ({ at, end, what, fix: repairs.hint('edit-sense',drift) })) }] : [];
}

module.exports = { flags, row, NOTE, even, opening, atCut, readOver, lines: capLines, transitions, grade, onBeat, musicLevel };
