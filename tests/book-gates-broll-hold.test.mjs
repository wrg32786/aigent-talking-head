// The measured hold survives planning, lane placement, storyboard review and the final book gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import Holds from '../kit/book-gates/broll-hold.cjs';
import Books from '../kit/book-gates/index.cjs';
import Precedence from '../kit/book-gates/precedence.cjs';
import Timeline from '../kit/book-gates/timeline.mjs';
import {bookPlan} from './fixtures/book-plan.mjs';
import {planLaneHolds} from '../kit/book-gates/retime-inserts.mjs';
import {evaluate,requireBooks} from '../kit/book-gates/studio.mjs';
import {reviseDraft} from '../kit/book-gates/revise.mjs';
import * as Notes from '../kit/studio/notes.mjs';
import R from '../kit/rules.cjs';
const json = f => JSON.parse(readFileSync(f,'utf8'));
const put = (file,data) => writeFileSync(file,JSON.stringify(data));
const jobs = join(import.meta.dirname,'../jobs');
function fixture(run) {
  mkdirSync(jobs,{recursive:true});
  const job = 'hold-'+randomUUID(), dir = join(jobs,job), build = join(dir,'build');
  mkdirSync(dir);
  mkdirSync(build);
  try { run({dir,job,build}); } finally { rmSync(dir,{recursive:true,force:true}); }
}
const clip = (at,dur,more = {}) => ({at,dur,file:'elk.png',image:true,fx:{in:'fade',motion:'push'},...more});
const spoken = (n,start,end,extras = {}) => ({n,start,end,said:n === 1 ? 'Why three cameras?' : 'Save the camera guide.',fires:[],...extras});

process.env.STUDIO_MODE = 'gated'; // These fixtures exercise the opt-in repair and veto path.
test('ordinary and payoff floors come from sampled shots, with inclusive boundaries and output-clock timing', () => {
  assert.deepEqual(Holds.brollHold({at:2,dur:1.08}),{min:1.08,payoffMin:2.2,need:1.08,ok:true});
  assert.equal(Holds.brollHold({duration:1.079}).ok,false);
  for (const context of [{type:'payoff'},{hero:true},{moments:['proof','reveal']},{role:'hero B-roll'},{broll:'Hero shot of the elk'}]) {
    assert.equal(Holds.brollHold({...context,at:0,dur:2.199}).ok,false);
    assert.equal(Holds.brollHold({...context,start:1,end:3.2}).ok,true);
  }
  assert.equal(Holds.brollHold({type:'talking-point',sense:{hero:['elk']},dur:1.08}).ok,true,'a hero word is not a hero shot');
  const timed = Holds.onTimeline({inserts:[clip(2,4),clip(3,1),clip(5.6,2)]},{flips:[]},[],6);
  assert.deepEqual(timed.map(s => s.dur),[1.6,1,0.4]);
  const hidden = Holds.onTimeline({inserts:[clip(2,1),clip(1,3)]},null,[],5);
  assert.deepEqual(hidden.map(s => s.dur),[0,3]);
});

test('the planner retimes a short reveal, protects its insert and still blocks a conflicting authored duration', () => {
  const shot = clip(1,0.6);
  const p = bookPlan([spoken(1,0,1),spoken(2,1,2,{broll:shot,moments:['reveal']}),spoken(3,2,6)]);
  assert.deepEqual(shot,clip(1,2.2));
  const choices = p.books['reel-craft'].decisions;
  assert.match(choices.find(d => d.rule === 'broll-payoff-hold').choice,/2.2 seconds/);
  assert.match(p.books['edit-better'].decisions[1].choice,/2.2 s/);
  assert.deepEqual(Books.inspect(p),[]);
  choices.find(d => d.rule === 'broll-payoff-hold').choice = 'Hold the elk for 0.5 seconds.';
  assert.ok(Books.inspect(p).some(f => f.rule === 'broll-payoff-hold'));
  const candidates = [{rule:'pace'},{rule:'broll-payoff-hold'},{rule:'judge-cut-faster'}];
  assert.deepEqual(Precedence.activeRules({kind:'payoff',dur:1.5},candidates).map(r => r.rule),['broll-payoff-hold']);
});

test('available room, known clip length, locks and the following insert constrain a lane plan', () => fixture(({dir,job}) => {
  Notes.setPlan(job,bookPlan([spoken(1,0,3,{moments:['reveal']}),spoken(2,3,6)]));
  const draft = {len:6,cut:{},caps:{},beats:[{n:1,start:0,end:3},{n:2,start:3,end:6}]};
  const inserts = [clip(0.5,0.5,{clip:'elk',beat:1}),clip(4,0.5,{clip:'trail',beat:2})];
  planLaneHolds(dir,inserts,draft,{});
  assert.equal(inserts[0].dur,2.2); assert.equal(inserts[1].dur,1.08);
  assert.equal(inserts[0].beatType,'hero-broll');
  const video = [clip(0.5,0.6,{clip:'movie',image:false,file:'movie.mp4',in:1,beat:1})];
  planLaneHolds(dir,video,draft,{movie:{seconds:2}});
  assert.equal(video[0].dur,0.6,'source has one second available');
  const crowded = [clip(0,0.5),clip(0.6,2.2),clip(5.9,0.1)];
  assert.deepEqual(Holds.retime(crowded,6),[]);
  const late = [clip(5.5,0.5,{clip:'trail',beat:2})];
  planLaneHolds(dir,late,draft,{});
  assert.deepEqual(late[0],clip(4.92,1.08,{clip:'trail',beat:2}));
  put(join(dir,'card-pins.json'),{locks:{cards:[{start:1,end:2}]}});
  const locked = [clip(0.5,0.5)];
  assert.deepEqual(planLaneHolds(dir,locked,draft,{}),[]); assert.equal(locked[0].dur,0.5);
}));

test('a short filmed insert and a placed panel block the gates and the bounded repair lengthens the actual artifacts', () => fixture(({dir,job,build}) => {
  const p = bookPlan([spoken(1,0,3,{moments:['hook','reveal']}),spoken(2,3,6)]);
  Notes.setPlan(job,p);
  const cut = {segs:[{file:'talk.mp4',in:0,out:6}],tail:0,inserts:[clip(0.45,0.55)]};
  const panel = {mode:11,src:'detail.png',slot:4,start:3.1,end:3.8,text:'',layer:'behind',enter:'pop',exit:'fade'};
  put(join(build,'cut.json'),cut);
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify({flips:[panel]})+';');
  const flags = evaluate(job);
  assert.deepEqual(flags.filter(f => f.measurement?.startsWith('broll-')).map(f => f.measurement).sort(),['broll-min-hold','broll-payoff-hold']);
  assert.throws(() => requireBooks(job,flags),/payoff insert/);
  const result = reviseDraft({job});
  assert.ok(result.changes.some(e => e.includes('payoff insert')));
  assert.deepEqual(result.open.filter(f => f.measurement?.startsWith('broll-')),[]);
  assert.deepEqual(json(join(build,'cut.json')),{...cut,inserts:[clip(0.45,2.2)]});
  assert.deepEqual(R.readCaptions(join(build,'captions.js')).flips.find(f => f.slot === 4),{...panel,end:4.18});
  assert.deepEqual(Timeline.locations(dir,p.beats).broll.map(x => x.dur),[2.2,1.08]);
}));

test('an impossible payoff remains visible and blocking after revision', () => fixture(({job,build}) => {
  Notes.setPlan(job,bookPlan([spoken(1,0,2,{moments:['reveal']})]));
  const cut = {segs:[{file:'talk.mp4',in:0,out:2}],tail:0,inserts:[clip(1.4,0.6)]};
  put(join(build,'cut.json'),cut);
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS={"flips":[]};');
  const result = reviseDraft({job});
  assert.ok(result.open.some(f => f.measurement === 'broll-payoff-hold' && /0.6 s.*2.2 s/.test(f.what)));
  assert.throws(() => requireBooks(job),/broll-payoff-hold/);
  assert.deepEqual(json(join(build,'cut.json')),cut);
}));
