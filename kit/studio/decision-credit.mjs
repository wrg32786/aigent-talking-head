// Identify the editing skill and visual or audio reference behind one storyboard decision.
// In: a beat, word cue or timed placement written by the connected editor.
// Out: validated credit fields and the reference id for consultation checks.
export const creditFields = {
  skill: {type:'string', minLength:1, description:'Exact id of an editing skill you consulted.'},
  source: {type:'string', minLength:1, description:'Reference id@timestamp (e.g. 3@00:07.5) or an exact studio_effect_index id.'},
  why: {type:'string', minLength:1, description:'One line explaining why this choice serves these words.'},
};
export const creditKeys = Object.keys(creditFields);
export const placementKinds = ['title','effect','transition','SFX','B-roll','graphic','brand card'];
export const referenceId = source => typeof source === 'string' && /^([^@\s]+)@(?:(?:\d+:[0-5]\d)|\d+)(?:\.\d+)?s?$/.exec(source)?.[1];
export function creditProblem(p, effects) {
  for (const key of creditKeys) {
    if (typeof p[key] !== 'string' || !p[key].trim() || /[\r\n]/.test(p[key])) return 'give a one-line '+key;
  }
  if (!referenceId(p.source) && !effects.has(p.source)) return 'use a reference id@timestamp or an exact library effect id for source';
}
export const creditOf = ({skill,source,why}) => ({skill,source,why});
