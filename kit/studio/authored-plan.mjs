// Keep the editor's decisions on the transcript, including deliberately quiet beats.
// In: the current spoken lines, saved plan and requested beat changes.
// Out: a plan for the word-edit renderer.
import Words from '../word-edits.cjs';
import { creditProblem, placementKinds } from './decision-credit.mjs';
import { effectIds } from './editor-library.mjs';
import Sounds from '../sfx-plan.cjs';

export function author(lines, previous, input, editsOf) {
  const effects = effectIds();
  function requireCredit(pick,n) {
    const problem = creditProblem(pick,effects);
    if (problem) throw new Error('Beat '+n+' ('+(pick.id || 'beat')+'): '+problem+'.');
  }
  const same = previous?.authored && previous.beats.length === lines.length &&
    lines.every((line, i) => line.said === previous.beats[i].said);
  const beats = lines.map((line, i) => ({ ...(same ? previous.beats[i] : {}), ...line, fires: same ? previous.beats[i].fires : [] }));
  for (const change of input.beats || []) {
    const beat = beats.find(b => b.n === change.n);
    if (!beat) throw new Error('Unknown storyboard beat ' + change.n);
    requireCredit(change,change.n);
    Object.assign(beat, change);
    if (change.plain && !change.fires) beat.fires = [];
    if (beat.fires.length) delete beat.plain;
  }
  const plan = { authored: true, at: Date.now(), skills: input.skills ?? (same ? previous.skills : []), whole: input.whole ?? (same ? previous.whole : ''), beats };
  for (const b of beats) {
    for (const pick of [b,...b.fires,...(b.placements || [])]) requireCredit(pick,b.n);
    for (const p of b.placements || []) {
      if (p.kind === 'SFX' && p.id?.startsWith('sfx:') && !Sounds.lookup(p.id.slice(4))) throw new Error('Unknown sound '+p.id);
      if (!placementKinds.includes(p.kind) || !p.id?.trim() || (p.at != null && !(Number.isFinite(p.at) && p.at >= 0))) throw new Error('Give a placement kind, id and optional time in seconds on beat '+b.n+'.');
    }
    const words = b.said.split(/\s+/).map((word,i) => ({word,start:i,end:i+1}));
    for (const fire of b.fires) {
      if (!Words.find(words,fire.say)) throw new Error('Give the spoken phrase and reason for ' + fire.id + ' on beat ' + b.n);
      if (fire.id.startsWith('sfx:')) {
        if (!Sounds.lookup(fire.id.slice(4))) throw new Error('Unknown sound ' + fire.id);
      } else if (!Object.values(editsOf({beats:[{...b,placements:[],fires:[fire]}]})).some(list => list.length)) {
        throw new Error(fire.id + ' is not a word edit. Use its catalog tool to place it.');
      }
    }
  }
  const errors = Words.validate(editsOf(plan)).errs;
  if (errors.length) throw new Error(errors.join('. '));
  return plan;
}
