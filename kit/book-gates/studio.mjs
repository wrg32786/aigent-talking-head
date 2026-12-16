// Evaluates the saved Studio plan and the current draft at both sign-off boundaries.
// In: the job name, current draft artifacts and recorded person waivers
// Out: located flags for the storyboard, or a blocking error for the caller
import { gated } from '../studio/editor-mode.mjs';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {finishReview,quickJudge} from './score-job.mjs';
import {reviewRows} from '../studio/camera-review.mjs';
import {checksOf} from './score-evidence.cjs';
import {asRendered} from '../studio/as-rendered.mjs';
import Books from './index.cjs';
import Timeline from './timeline.mjs';
import Planning from './planning.cjs';
import Repairs from './repairs.cjs';
import Spoken from '../spoken.cjs';
import Cut from '../cut-sense/index.cjs';
import Edit from '../edit-sense/index.cjs';
import Type from '../type-sense/index.cjs';
import Craft from '../craft-sense/index.cjs';
import {saved as savedBoard} from '../studio/board-preview.mjs';
import {isFresh,dirOf,fileOf} from '../studio/quick-render.mjs';
import {check as eyeCheck} from '../studio/eye-check.mjs';
import {read as notes} from '../studio/notes.mjs';
import * as Ready from '../studio/sb-ready.mjs';
import {ROOT} from '../studio/core.mjs';

const readers = {'cut-sense':Cut,'edit-sense':Edit,'type-sense':Type,'craft-sense':Craft};
export function reviewJob(job, opts = {}) {
  const plan = notes(job).plan, dir = join(ROOT,'jobs',job), build = join(dir,'build');
  const cutFile = join(build,'cut.json');
  const words = existsSync(cutFile) ? Spoken.timeline(JSON.parse(readFileSync(cutFile,'utf8')).segs || [],build) : [];
  const findings = plan?.beats ? Planning.script(plan,{...plan.scriptOptions,words}).findings : [];
  const quick = isFresh(job), boardDir = join(build,'storyboard');
  const previews = savedBoard(build);
  const currentBoard = !existsSync(join(boardDir,'previews.json')) || !!previews;
  const shown = quick ? join(dirOf(job),'shown.json') : currentBoard ? join(boardDir,'shown.json') : join(build,'shown.json');
  // what changes on screen that the build does not hold before a render (planned effects, the B-roll lane): the still check counts it
  const located = plan && Timeline.locations(dir,plan.beats || []), events = located ? [...located.motion.map(m => m.time),...(located.broll || []).flatMap(b => [b.at,(b.visibleAt ?? b.at)+b.dur])].filter(Number.isFinite) : [];
  for (const [check,reader] of Object.entries(readers)) {
    const rows = reader.flags(build, {...(existsSync(shown) ? {shownFile:shown} : {}),events});
    for (const row of rows) findings.push({...row,fix:Repairs.hint(check,row.drift)});
  }
  const savedEye = join(boardDir,'eye.json');
  const source = quick && existsSync(join(dirOf(job),'layout.json')) ? dirOf(job)
    : currentBoard && existsSync(join(boardDir,'layout.json')) ? boardDir
    : existsSync(join(build,'layout.json')) ? build : null;
  const eye = source ? eyeCheck(dir,{source}) : existsSync(savedEye) ? JSON.parse(readFileSync(savedEye,'utf8')) : null;
  if (plan?.referenceComparison && existsSync(cutFile) && (!source || !eye?.checked))
    findings.push({check:'eye',at:'reel',drift:'reference evidence',what:'The selected reference needs a current measured storyboard.',
      fix:'Add a fresh measured storyboard preview and compare it with the selected reference.'});
  for (const d of eye?.diffs || []) findings.push({check:'eye',at:d.t ?? 'reel',drift:d.what,what:d.say,fix:Repairs.hint('eye',d.what)});
  const waivers = Ready.read(ROOT,job);
  const actual = plan && {...plan,timeline:located};
  const strips = previews?.cameraStrips || [];
  if (actual && strips.length) actual.timeline.cameraMoves = strips.map(({label,times}) => ({label,times}));
  const locate = f => {
    const beat = plan?.beats?.find(b => f.at === 'beat-'+b.n || String(f.at).startsWith('beat-'+b.n+'/') || String(f.at).endsWith('-'+b.n));
    const timed = [...(actual?.timeline?.seams || []),...(actual?.timeline?.motion || [])].find(t=>t.at === f.at);
    const at = typeof f.at === 'number' ? f.at : timed?.time ?? actual?.timeline?.broll?.find(s => s.key === f.at)?.at ?? beat?.start ?? 0;
    const location = typeof f.at === 'number' ? f.at+'s' : f.at;
    const label = f.book+'/'+f.rule+' at '+location+(f.measurement ? ' ('+f.measurement+')' : '');
    const signature = createHash('sha256').update(JSON.stringify([f.version,label,f.what,beat?.said])).digest('hex').slice(0,16);
    const problem = {...f,check:'book',at,location,drift:label,words:[signature],what:label+'. '+f.what};
    return {...problem,waived:Ready.waiverOf(waivers,problem)};
  };
  const books = Books.load();
  const flags = Books.inspect(actual,findings,books).map(locate);
  const ran = existsSync(cutFile) ? Object.keys(readers).filter(k => k !== 'type-sense' || existsSync(shown) || existsSync(join(build,'shown.json'))) : [];
  const sources = Object.fromEntries(ran.map(k => [k,k === 'type-sense' && existsSync(shown) ? shown : cutFile]));
  if (eye?.checked) sources.eye = savedEye;
  const judge = opts.judgeResult ?? (quick && quickJudge(dir,fileOf(job)));
  const artifact = {stage:'pre',job,plan:actual,refs:plan?.study ? [plan.study] : [],
    render:judge ? {judge,file:judge.video} : undefined,
    storyboard:{eye,findings,checks:reviewRows(strips),readers:ran,sources,
    frames:(previews?.shots || []).map(s => s.file),inserts:existsSync(cutFile) ? asRendered(build).cut.inserts || [] : undefined}};
  const visual = books.find(b => b.id === 'visual-design');
  for (const row of checksOf(artifact).filter(r => r.id === 'camera move visibility' && r.ok === false)) flags.push(locate({book:visual.id,
    version:visual.version,rule:'attention',measurement:'attention',at:row.at[0].at,what:row.ours+' '+row.at[0].what,fix:row.fix}));
  return finishReview(dir,artifact,books,flags,locate,opts);
}
// what the books say to an agent in AI-first mode: what was measured, at its time. A decision per book, rule and place is the gated editor's homework; asked of an agent
// that never opened a book it was 150 lines of "Book decisions are missing", more than its client could read
export const measured = flags => (gated() ? flags : flags.filter(f => f.measurement && f.measurement !== 'score'));
// the same for the answer to a plan: the first MOST by time, and how many are left (the storyboard has them all, on their cards)
export const MOST = 30;
export function brief(flags) {
  const found = measured(flags).filter(f => !f.waived).sort((a, b) => a.at - b.at), rest = found.length - MOST;
  return { bookFindings: found.slice(0, MOST).map(({ at, what, fix }) => ({ at, what: String(what).slice(0, 300), fix: String(fix || '').slice(0, 300) })), ...(rest > 0 ? { bookFindingsLeft: `${rest} more, on the cards of the storyboard` } : {}) };
}
export const evaluate = job => reviewJob(job).flags;
export function requireBooks(job) {
  const {card,flags,report} = reviewJob(job);
  if (!gated() || card.pass) return {card,flags,report};
  const open = flags.filter(f => !f.waived);
  throw Object.assign(new Error([report,...open.map(f => f.what+' '+f.fix)].join('\n')), {code:409,bookGates:open,scorecard:card});
}
export function onBoard(job,board) {
  if (!board.ready || !board.cards.length) return board;
  const {flags,card,report} = reviewJob(job);
  board.scorecard = card;
  board.bookReview = report;
  for (const f of measured(flags)) {
    const c = board.cards.find(c => c.start <= f.at && f.at < c.end) || board.cards[0];
    c.problems = [...(c.problems || []),f];
  }
  return board;
}
