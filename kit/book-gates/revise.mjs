// Revises the working draft in place using conservative timing and additive edits.
// In: the current Studio session, its draft and the open findings
// Out: the edits and any remaining per-book reasons after at most three passes
import {existsSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import * as C from '../studio/core.mjs';
import * as Notes from '../studio/notes.mjs';
import {createRequire} from 'node:module';
import R from '../rules.cjs';
import LK from '../look.cjs';
import Edit from '../edit-sense/index.cjs';
import B from '../beats.cjs';
import Pins from '../card-pins.cjs';
import Policy from './policy.cjs';
import {repairHolds} from './retime-inserts.mjs';
import Timeline from './timeline.mjs';
import Planning from './planning.cjs';
import Gates from './index.cjs';
import {reviewJob} from './studio.mjs';
import {selfReview} from './self-review.mjs';

const graphics = createRequire(import.meta.url)('../graphics.json').graphics;
const highlight = graphics.find(g => g.id === 'highlight');
function fillLocations(state) {
  const p = Notes.read(state.job).plan;
  if (!p) return;
  const dir = join(C.ROOT,'jobs',state.job);
  const timeline = Timeline.locations(dir,p.beats);
  const next = {...p,timeline};
  Planning.compose(next,state,p.study);
  const invalid = new Set(Gates.inspect({...next,books:p.books}).map(f => [f.book,f.rule,f.at].join('@')));
  // Keep the agent's choices on surviving locations, including all authored fires.
  for (const [id,book] of Object.entries(next.books)) {
    const old = p.books?.[id];
    if (old?.version !== book.version || !Array.isArray(old.decisions)) continue;
    const valid = old.decisions.filter(d => d && !invalid.has([id,d.rule,d.at].join('@')));
    const byLocation = new Map(valid.map(d => [d.rule+'@'+d.at,d]));
    book.decisions = book.decisions.map(d => byLocation.get(d.rule+'@'+d.at) || d);
  }
  if (JSON.stringify(p.books) === JSON.stringify(next.books) && JSON.stringify(p.timeline) === JSON.stringify(timeline)) return false;
  Notes.setPlan(state.job,next);
  return true;
}
// A person can place a B-roll shot or an effect after drafting. Plan only the new
// locations on that edit. An already missing or invalid decision must still block.
export function planLaneChange(state) {
  const p = Notes.read(state.job).plan;
  if (!p?.timeline || !p.books) return;
  const timeline = Timeline.locations(join(C.ROOT,'jobs',state.job),p.beats);
  if (JSON.stringify(timeline) === JSON.stringify(p.timeline)) return;
  const before = {...p}, after = {...p,timeline};
  Planning.compose(before,state,p.study);
  Planning.compose(after,state,p.study);
  const key = d => d?.rule+'@'+d?.at;
  for (const [id,book] of Object.entries(p.books)) {
    if (book?.version !== after.books[id]?.version || !Array.isArray(book.decisions)) continue;
    const old = new Set(before.books[id].decisions.map(key)), next = after.books[id].decisions;
    const present = new Set(next.map(key));
    book.decisions = [...book.decisions.filter(d => !old.has(key(d)) || present.has(key(d))),
      ...next.filter(d => !old.has(key(d)))];
  }
  Notes.setPlan(state.job,{...p,timeline});
}
function adjust(state,flags) {
  const dir = join(C.ROOT,'jobs',state.job), build = join(dir,'build'), file = join(build,'captions.js');
  const holdEdits = repairHolds(dir,Notes.read(state.job).plan,flags);
  if (!existsSync(file)) return holdEdits;
  const p = Notes.read(state.job).plan, caps = R.readCaptions(file), edits = [];
  const pins = Pins.read(dir);
  for (const f of flags) {
    const {at,end,measurement} = f;
    if (!Number.isFinite(end) || Pins.lockedIn(dir,at,end).length ||
        pins.overrides.titles.some(t => t.start < end && t.end > at)) continue;
    if ((measurement === 'still' || measurement === 'flat') && state.titles !== 'off' && !C.copiesStyle(state.reference)) {
      const b = p.beats.find(b => b.end > at && b.start < end && b.said);
      const say = b?.sense?.hero?.join(' ') || b?.said;
      if (!say) continue;
      const middle = (at+end)/2, start = Math.max(at,b.start), stop = Math.min(end,start+2);
      const held = caps.flips.some(x => x && x.mode === R.TITLE_MODE && x.start < middle && x.end > middle);
      if (measurement === 'flat' || held) {
        const picks = state.picks?.graphic;
        if (picks?.deny?.includes(highlight.id) || (picks?.allow?.length && !picks.allow.includes(highlight.id))) continue;
        const prior = caps.flips.filter(x => x?.bookAccent && x.start >= at && x.start < end);
        const slots = measurement === 'flat' ? Math.ceil((end-at)/3) : 1;
        for (let i=0; i<slots; i++) {
          const t = at+(i+0.5)*(end-at)/slots;
          if (prior.some(x => Math.abs(x.start-t)<0.1)) continue;
          caps.flips.push({mode:highlight.mode,shape:'underline',start:t,end:Math.min(end,t+0.8),text:say,bookAccent:true});
          edits.push('Added a drawn emphasis on “'+say+'” at '+t.toFixed(2)+' s.');
        }
      } else if (stop-start >= 0.4) {
        caps.flips.push({mode:R.TITLE_MODE,start,end:stop,text:say});
        edits.push('Added a held title on “'+say+'” at '+start+' s.');
      }
    } else if (measurement === 'title at cut') {
      const seams = R.timeline(LK.open(build).cut).seams;
      for (const t of caps.flips) {
        const [near] = Edit.atCut([t],seams,{graphics:new Set(graphics.map(g=>g.mode))});
        const final = !caps.flips.some(x => x && x.mode === R.TITLE_MODE && x.start > t.start);
        if (!near || !Policy.readableExit(t,near.cut,p,final) || near.cut <= t.start+0.4 || Pins.lockedIn(dir,t.start,Math.max(t.end,near.cut)).length ||
            pins.overrides.titles.some(p => p.start<t.end && p.end>t.start)) continue;
        t.end = near.cut;
        edits.push('Retimed the exit of “'+t.text+'” to the cut at '+near.cut+' s.');
      }
    } else if (measurement === 'last line') {
      const title = caps.flips.find(x => x && x.mode === R.TITLE_MODE && Math.abs(x.start-at)<0.05);
      if (!title || title.end-title.start >= 2 || title.end < 2 || Pins.lockedIn(dir,title.end-2,title.end).length) continue;
      title.start = title.end-2;
      edits.push('Moved the final title earlier for a two-second hold.');
    }
  }
  if (edits.length) { B.writeCaptions(file+'.book-tmp',caps); renameSync(file+'.book-tmp',file); }
  return [...holdEdits,...edits];
}
export function reviseDraft(state, {max = state.bookReview?.maxRevisions} = {}) {
  let review;
  const result = selfReview({artifact:{job:state.job}, max,
    score:() => { review = reviewJob(state.job); return review.card; },
    revise:() => {
      const ops = [];
      for (const f of review.flags.filter(f => !f.waived)) {
        if (!f.measurement) ops.push({op:'re-describe',flag:f});
        if (['flat','still'].includes(f.measurement)) ops.push({op:'add',flag:f});
        if (['title at cut','last line','broll-min-hold','broll-payoff-hold'].includes(f.measurement)) ops.push({op:'retime',flag:f});
      }
      return ops;
    },
    edit:(artifact,ops) => {
      const revised = adjust(state,ops.filter(o => o.op !== 're-describe').map(o => o.flag));
      if (fillLocations(state)) revised.push('Updated the located book decisions for this edit.');
      return {artifact,revised};
    }
  });
  return {...result,attempts:result.rounds.filter(r => r.revised.length).length,
    changes:result.rounds.flatMap(r => r.revised),open:review.flags.filter(f => !f.waived)};
}
