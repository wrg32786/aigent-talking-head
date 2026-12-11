// Identify the editing skill and visual or audio reference behind one storyboard decision.
// In: a beat, word cue or timed placement written by the connected editor.
// Out: validated credit fields and the reference id for consultation checks.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), Lucide = require('../lucide/index.cjs'), HyperFrames = require('../hyperframes/index.cjs');
export const creditFields = {
  skill: {type:'string', minLength:1, description:'Exact id of an editing skill you consulted.'},
  source: {type:'string', minLength:1, description:'Reference id@timestamp (e.g. 3@00:07.5), an exact studio_effect_index id, lucide:<icon-name> (comma separated for several) for Lucide icons from find_icon, or hyperframes:<composition-name> for a clip you rendered with hyperframes_render.'},
  why: {type:'string', minLength:1, description:'One line explaining why this choice serves these words.'},
};
export const creditKeys = Object.keys(creditFields);
export const placementKinds = ['title','effect','transition','SFX','B-roll','graphic','brand card'];
export const referenceId = source => typeof source === 'string' && /^([^@\s]+)@(?:(?:\d+:[0-5]\d)|\d+)(?:\.\d+)?s?$/.exec(source)?.[1];
// "lucide:zap" or "lucide:zap,rocket" credits Lucide icons; returns the names, or null for any other source
export const iconNames = source => /^lucide:[a-z0-9-]+(?:,[a-z0-9-]+)*$/.test(source ?? '') ? source.slice(7).split(',') : null;
// "hyperframes:offer-intro" credits a HyperFrames composition rendered with hyperframes_render; returns the names, or null
export const compositionNames = HyperFrames.compositionNames;
// how a source reads on the storyboard
export const sourceText = source => iconNames(source) ? 'Lucide: '+iconNames(source).join(', ') : compositionNames(source) ? 'HyperFrames: '+compositionNames(source).join(', ') : source;
// the label beside a source on a storyboard card
export const sourceKind = source => referenceId(source) ? 'Reference' : iconNames(source) ? 'Icon' : compositionNames(source) ? 'Composition' : 'Library entry';
export function creditProblem(p, effects) {
  for (const key of creditKeys) {
    if (typeof p[key] !== 'string' || !p[key].trim() || /[\r\n]/.test(p[key])) return 'give a one-line '+key;
  }
  const icons = iconNames(p.source), unknown = icons?.find(name => !Lucide.exists(name));
  if (unknown) return 'Lucide has no icon called "'+unknown+'" (search with find_icon)';
  if (!icons && !compositionNames(p.source) && !referenceId(p.source) && !effects.has(p.source)) return 'use a reference id@timestamp, an exact library effect id, lucide:<icon-name> or hyperframes:<composition-name> for source';
}
export const creditOf = ({skill,source,why}) => ({skill,source,why});
