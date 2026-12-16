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
  // everything that is wrong, in one answer: one at a time, an agent sent the same plan four times
  const wrong = [], split = said => String(said).split(/\s+/).map((word,i) => ({word,start:i,end:i+1}));
  // a phrase may run on into the next beat (a draft cuts the beats where the picture changes): it belongs to the beat it starts in
  const startsIn = (i,say) => { const own = split(beats[i].said), w = Words.find([...own,...beats.slice(i+1,i+3).flatMap(b => split(b.said))].map((x,k) => ({...x,start:k,end:k+1})),say); return !!w && w.i < own.length; };
  for (const [at,b] of beats.entries()) {
    for (const pick of [b,...b.fires,...(b.placements || [])]) { const problem = creditProblem(pick,effects); if (problem) wrong.push('Beat '+b.n+' ('+(pick.id || 'beat')+'): '+problem+'.'); }
    for (const p of b.placements || []) {
      if (p.kind === 'SFX' && p.id?.startsWith('sfx:') && !Sounds.lookup(p.id.slice(4))) { wrong.push('Beat '+b.n+': unknown sound '+p.id+'.'); continue; }
      if (!placementKinds.includes(p.kind) || !p.id?.trim() || (p.at != null && !(Number.isFinite(p.at) && p.at >= 0))) wrong.push('Give a placement kind, id and optional time in seconds on beat '+b.n+'.');
    }
    for (const fire of b.fires) {
      if (!fire.say || !startsIn(at,fire.say)) {
        const other = fire.say && beats.find((x,i) => i !== at && startsIn(i,fire.say));
        wrong.push('Beat '+b.n+' ('+fire.id+'): '+(fire.say ? '"'+fire.say+'" is not said there'+(other ? ', it starts in beat '+other.n : '') : 'say is the spoken phrase it lands on')+'. Beat '+b.n+' is "'+b.said+'".'); continue;
      }
      if (fire.id.startsWith('sfx:')) {
        if (!Sounds.lookup(fire.id.slice(4))) wrong.push('Beat '+b.n+': unknown sound '+fire.id+'.');
      } else if (!Object.values(editsOf({beats:[{...b,placements:[],fires:[fire]}]})).some(list => list.length)) {
        wrong.push('Beat '+b.n+': '+fire.id+' is not a word edit. Use its catalog tool to place it.');
      }
    }
  }
  if (wrong.length) throw new Error(wrong.join('\n'));
  const errors = Words.validate(editsOf(plan)).errs;
  if (errors.length) throw new Error(errors.join('. '));
  return plan;
}
