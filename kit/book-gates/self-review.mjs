// Runs bounded, non-removal revisions between fresh measurements of the edit.
// In: artifact, score(artifact), revise(artifact,card) -> proposed operations,
//     edit(artifact,operations) -> {artifact,revised:[descriptions]}, optional max
// Out: ordered scorecards, the edits between them and a plain-language stop report
import Contract from './contracts.cjs';
import Scores from './score.cjs';
import Report from './score-report.cjs';

const operations = new Set(['add','move','retime','resize','re-pair','re-describe']);

// A revision may move a treatment to another beat. Count identities across the
// whole edit, including duplicates, so an extra occurrence cannot mask a loss.
function inventory(plan = {}) {
  const counts = new Map();
  const count = (lane,key) => {
    const id = lane + '/' + key;
    counts.set(id,(counts.get(id) || 0)+1);
  };
  for (const part of [plan,...(plan.beats || [])]) {
    for (const lane of ['fires','effects','titles','graphics','transitions','icons','motion','inserts','broll','fonts']) {
      const value = part[lane];
      if (!value) continue;
      if (lane === 'fonts' && value.roles) {
        for (const role of Object.keys(value.roles)) count(lane,role);
      } else for (const x of [].concat(value)) if (x && !x.skip && x.enabled !== false) {
        count(lane,typeof x === 'string' ? (lane === 'fonts' ? 'face' : x) : x.id || x.fx || x.file || x.mode || 'item');
        const fields = x.fields || x;
        for (const property of ['entrance','effect','exit','build','icon','transition','motion','font']) {
          const treatment = fields[property];
          if (treatment && treatment !== 'none') count(property,property === 'font' ? 'face' : treatment);
        }
      }
    }
  }
  return counts;
}
export function selfReview({artifact,edit,score=Scores.scoreCard,revise,max=Contract.DEFAULTS.maxRevisions}) {
  if (!Number.isSafeInteger(max) || max < 0) throw new Error('The revision limit must be a nonnegative integer.');
  const rounds = [], tried = [];
  let reason;
  for (let i=0; i<=max; i++) {
    const card = score(artifact);
    const round = {card,revised:[]}; rounds.push(round);
    if (card.pass || i === max) break;
    const proposed = revise(structuredClone(artifact),structuredClone(card));
    if (!Array.isArray(proposed) || !proposed.length) break;
    if (!proposed.every(p => operations.has(p?.op))) {
      reason = 'The proposed operation would not preserve the edit.'; break;
    }
    const candidate = structuredClone(artifact);
    const next = edit(candidate,proposed);
    if (!next || !next.revised?.length) break;
    const after = inventory(next.artifact?.plan);
    const lost = [...inventory(artifact.plan)].find(([key,n]) => (after.get(key) || 0) < n);
    if (lost) { reason = 'The proposed edit would lose '+lost[0]+'.'; break; }
    artifact = next.artifact;
    round.revised = [...next.revised]; tried.push(...round.revised);
  }
  const card = rounds.at(-1).card;
  const detail = reason || (!card.pass && rounds.length === max+1 ? 'Stopped at the limit of '+max+' revisions.' : '');
  return {pass:card.pass,rounds,report:[Report.describe(card,tried),detail].filter(Boolean).join('\n')};
}
