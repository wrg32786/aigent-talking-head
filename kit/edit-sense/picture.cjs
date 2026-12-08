// Edit sense, picture: transitions and the grade (ideas from Jeff Bartsch, Edit Better). About nine cuts in ten are straight cuts: a transition is
// punctuation that marks a change of section or idea, so one in the middle of a line has no reason to be there (rules 25 to 28). Shots of one scene
// match: a finish that changes at a cut in the middle of a line reads as a mistake, not as a new scene (rule 52).
// In:  shots [{ at, name, blend, exit, finish }] in reel order, the first one starting the reel: where each starts (seconds), the transition into it (name,
//      blend true when the picture blends; exit when a title's exit is that transition) and its finish; turns [seconds] where an idea changes (a planned
//      line starts, a sentence ends)
// Out: transitions(shots, turns, o) [{ kind: 'transitions', count, of } | { kind: 'no reason', at, name }]; grade(shots, turns, o) [{ kind: 'grade', at, from, to }];
//      LIMITS
'use strict';
// share: more than one cut in ten with a transition, from 2 of them. near: a cut this close to a turn is on it
const Finish = require('../finish-value.cjs');
const LIMITS = { share: 0.1, from: 2, near: 0.5 };
const r2 = x => +(+x).toFixed(2), onTurn = (t, turns, near) => (turns || []).some(x => Math.abs(+x - t) <= near);

function transitions(shots, turns, { near = LIMITS.near } = {}) {
  const cuts = (shots || []).slice(1), blends = cuts.filter(s => s.blend), out = [];
  if (blends.length >= LIMITS.from && blends.length / cuts.length > LIMITS.share) out.push({ kind: 'transitions', count: blends.length, of: cuts.length });
  // a title's exit marks the title leaving, which is its own reason
  for (const s of blends.filter(s => !s.exit && !onTurn(s.at, turns, near))) out.push({ kind: 'no reason', at: r2(s.at), name: s.name || 'a blend' });
  return out;
}

function grade(shots, turns, { near = LIMITS.near } = {}) {
  const S = shots || [], out = [];
  for (let i = 1; i < S.length; i++) { const a = S[i - 1].finish || 'none', b = S[i].finish || 'none'; if (!Finish.same(a,b) && !onTurn(S[i].at, turns, near)) out.push({ kind: 'grade', at: r2(S[i].at), from: Finish.describe(a), to: Finish.describe(b) }); }
  return out;
}

module.exports = { transitions, grade, LIMITS };
