// Combines the current edit measurements with verified person waivers at a Studio gate.
// In: pre-render artifact, compiled books, located findings and a job directory
// Out: a fresh scorecard.json, blocking flags and the editor's plain-language review
import {existsSync,readFileSync,renameSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import Score from './score.cjs';
import Report from './score-report.cjs';
// The calibration module freezes the exact same prediction when installed.
const predictor = new URL('./prediction.mjs',import.meta.url);
const scorePre = existsSync(predictor) ? (await import(predictor.href)).scorePre : Score.scoreCard;

export function quickJudge(dir,file) {
  const quickReport = join(dir,'review','judge-quick.json');
  if (existsSync(quickReport)) {
    const saved = JSON.parse(readFileSync(quickReport,'utf8'));
    if (saved.kind === 'quick' && Date.parse(saved.at) >= Math.floor(statSync(file).mtimeMs)) return saved;
  }
  return null;
}
export function finishReview(dir,artifact,books,flags,locate,opts) {
  const score = () => scorePre(artifact,books,{...opts,flags:flags.filter(f => f.measurement !== 'score' || f.waived)});
  let card = score();
  // A located hard finding already has its specific repair and waiver signature.
  // Numeric failures (including the overall bar) need the same treatment.
  for (const r of Report.work(card)) if (!flags.some(f => !f.waived && f.book === r.book && f.rule === r.rule))
    flags.push(locate({book:r.book,rule:r.rule,version:r.version,at:'reel',measurement:'score',
      what:r.score.toFixed(2)+'/10. '+r.evidence,fix:r.fix}));
  if (flags.some(f => f.measurement === 'score' && f.waived)) card = score();
  if (existsSync(dir)) {
    const file = join(dir,'scorecard.json'), serialized = JSON.stringify(card,null,2);
    if (!existsSync(file) || readFileSync(file,'utf8') !== serialized) {
      const tmp = file+'.'+process.pid+'.tmp';
      writeFileSync(tmp,serialized); renameSync(tmp,file);
    }
  }
  const blocking = flags.filter(f => f.waived || !card.pass && (card.failing.includes(f.book) || card.overall < card.bar));
  return {card,flags:blocking,report:Report.describe(card)};
}
