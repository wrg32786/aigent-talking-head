// Audit every discovered book and test the resolutions through Studio's planning and measurement paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import Books from '../kit/book-gates/index.cjs';
import Planning from '../kit/book-gates/planning.cjs';
import Policy from '../kit/book-gates/policy.cjs';
import Precedence from '../kit/book-gates/precedence.cjs';
import {compare} from '../kit/library/eye-compare.mjs';
import {bookPlan} from './fixtures/book-plan.mjs';
const require = createRequire(import.meta.url);
const refs = ['seed-david-garcia/DfcnXbpOozx','kalylsfilms/DgX1p06g24W'].map(k => require('../library/eye/'+k+'.json'));
const {scopeOf,activeRules,conflicts,systemRules} = Precedence;
const compiled = Books.load().flatMap(b => b.rules);
const all = [...compiled,...systemRules];
const ids = items => items.map(r => r.rule);
const rules = (...ids) => ids.map(id => all.find(r => r.rule === id));
const pick = (beat,...names) => ids(activeRules(beat,rules(...names)));
const audit = rows => assert.deepEqual(conflicts(rows).filter(c => !c.resolution),[]);

test('every installed rule and system demand has a scope and every overlapping contradiction a named resolution', () => {
  assert.equal(new Set(ids(all)).size,all.length,'Policy ids must identify one rule');
  for (const rule of all) {
    const {beatTypes,length:[lo,hi]} = scopeOf(rule);
    assert.ok(beatTypes.length && lo >= 0 && hi > lo,rule.rule);
  }
  audit(all);
  const p = conflicts(all);
  assert.ok(p.some(row => row.a === 'beat-sync' && row.b === 'thought-end' && row.resolution.winner === 'thought-end'));
  assert.deepEqual(conflicts([...all].reverse()),p);
});

test('a contradictory rule compiled from a new book fails the audit until explicitly resolved', () => {
  const root = mkdtempSync(join(import.meta.dirname,'.conflict-'));
  try {
    const dir = join(root,'new-book'); mkdirSync(dir);
    writeFileSync(join(dir,'SKILL.md'),'## Gate rules\n\n```gates\ncut-immediately | beat | edit-sense | Cut every insert immediately. | Always shorten its hold.\n```\n');
    const rule = Books.load(root)[0].rules[0];
    assert.throws(() => audit([...all,rule]),/cut-immediately/);
    const mapped = {...rule,target:'shot-hold',demand:'shorten',tier:'pace',beatTypes:['hero-broll'],length:[0,2.2]};
    const missing = conflicts([mapped,...rules('broll-payoff-hold')]);
    assert.equal(missing[0].resolution,null);
    assert.deepEqual(missing[0].scope,{beatTypes:['hero-broll'],length:[0,2.2]});
    assert.throws(() => activeRules({type:'hero-broll',dur:1},[mapped,...rules('broll-payoff-hold')]),/Unresolved/);
    assert.deepEqual(conflicts([mapped,{...rules('broll-payoff-hold')[0],length:[2.2,4]}]),[]);
  } finally { rmSync(root,{recursive:true,force:true}); }
});

test('context and duration precede rank, and an insert may be shortened above its floor', () => {
  assert.deepEqual(pick({type:'seam',dur:0.2},'motivate-cut','thought-end','beat-sync'),['motivate-cut','thought-end']);
  assert.deepEqual(pick({type:'list',duration:2.99},'dead-stretch','thought-end'),[]);
  assert.deepEqual(pick({type:'list',duration:3},'dead-stretch','thought-end'),['dead-stretch']);
  assert.deepEqual(pick({type:'hero-broll',duration:4,proposedDuration:1.2},'judge-cut-faster','broll-payoff-hold'),['broll-payoff-hold']);
  assert.deepEqual(pick({type:'hero-broll',duration:4,proposedDuration:2.5},'judge-cut-faster','broll-payoff-hold'),['broll-payoff-hold','judge-cut-faster']);
  assert.deepEqual(pick({type:'hook',dur:1,target:'motion'},'safe-face-zone','ease-depth','effect-spacing'),['ease-depth']);
  assert.deepEqual(pick({type:'hook',dur:1},'caption-floor','title-hierarchy'),['caption-floor']);
  assert.deepEqual(pick({type:'reel'},'colour-system','ref2-roles'),['colour-system']);
  assert.deepEqual(pick({type:'reel',referenceId:refs[1].id},'colour-system','ref2-roles'),['ref2-roles']);
  assert.deepEqual(pick({type:'proof'},'simplify-by-removal'),[]);
});

test('equal-rank title placements follow the two studies on this beat, independent of rule and study order', () => {
  const candidates = rules('ref-title-above','ref-title-beside','attention','poster-lead');
  for (const [beatType,side] of [['hook','above'],['talking-point','beside'],['cta','above']]) {
    const beat = {beatType,dur:1.5};
    const expected = ids(activeRules(beat,candidates,refs));
    assert.equal(expected[0],'ref-title-'+side);
    for (let i=0; i<candidates.length; i++) {
      const shuffled = [...candidates.slice(i),...candidates.slice(0,i)].reverse();
      assert.deepEqual(ids(activeRules(beat,shuffled,[...refs].reverse())),expected);
      assert.deepEqual(ids(activeRules(beat,shuffled)),expected);
    }
  }
  assert.deepEqual(ids(activeRules({beatType:'cta'},candidates,[refs[0]])).slice(0,1),['ref-title-beside']);

  const plan = bookPlan([{n:1, start:0, end:1.5, moments:['hook'], said:'Why three cameras?',
    fires:[{id:'titleBuild:word', say:'three cameras'}]}]);
  Planning.compose(plan,{}, {placement:'mixed'});
  const [motion] = plan.books['motion-design-toolkit'].decisions;
  assert.match(motion.choice,/ease out into the hold on the front plane/);
  assert.match(motion.choice,/above the head/);
  assert.deepEqual(Books.inspect(plan).filter(f => f.rule === 'ease-depth'),[]);
});

test('automatic decisions, a real competing transition count and repairs read the shared policy', () => {
  const p = bookPlan([{n:1,start:0,end:3,said:'Why three cameras?',fires:[]},{n:2,start:3,end:10,said:'Save the camera guide.',fires:[]}]);
  Planning.compose(p,{},refs[1]);
  assert.match(p.books['graphic-design-bible'].decisions.find(d => d.rule === 'colour-system').choice,/flat gold.*red-orange.*white/);
  const transitions = {check:'edit-sense',drift:'transitions',what:'2 of the 6 cuts have a transition',at:0,end:10};
  p.study = refs[0];
  assert.deepEqual(Books.inspect(p,[transitions]),[]);
  assert.equal(Books.inspect(p,[{...transitions,drift:'no reason'}]).some(f => f.rule === 'motivate-cut'),true);
  const density = Books.inspect(p,[{check:'cut-sense',drift:'busy',at:4,end:6,what:'A quiet point has too many changes.'}]);
  assert.deepEqual(density.map(f => f.rule),['intensity']);
  p.study = refs[1];
  assert.ok(Books.inspect(p,[transitions]).some(f => f.rule === 'pace'));
  const [flag] = Books.inspect(p,[{check:'type-sense',drift:'two leads',at:0,what:'Crowded opening',fix:'Remove the planned graphic.'}]);
  assert.match(flag.fix,/Keep every/);
  const title = {start:0,end:2.4,text:'What are these four extra words?',words:[[2,2.1,'words']]};
  assert.equal(Policy.readableExit(title,2.1,p,true),false);
  assert.equal(Policy.readableExit({...title,text:'Why',words:[[0,0.1,'Why']]},2.1,p,true),true);
});

test('ref2 counts its white support independently of its two inks and still reports unrelated eye differences', () => {
  const inks = refs[1].palette.filter(p => ['title fill','accent'].includes(p.role)).map(p => p.hex);
  const draft = {titles:[],titleColors:[...inks,'#ffffff'],duration_s:15,kinetic:0};
  const issues = d => compare(d,Policy.eyeTargets(d,[refs[1]])).diffs.map(f => f.what);
  assert.ok(!issues(draft).includes('title-colors'));
  assert.ok(issues(draft).includes('kinetic'));
  assert.ok(issues({...draft,titleColors:[...inks,'#3300cc']}).includes('title-colors'));
  assert.ok(issues({...draft,titleColors:[...draft.titleColors,'#3300cc']}).includes('title-colors'));
  assert.equal(refs[1].targets.max_title_colors,2);
});

test('the frame judge honours an insert at its floor but keeps independent pace and integrity failures', () => {
  const judge = require('../kit/book-gates/judge-policy.cjs');
  const row = {id:'pace',ok:false,ours:'one long shot',ratio:1,at:[{at:1,end:3.2}]};
  const shots = [{at:1,dur:2.2,beatType:'hero-broll'}];
  const apply = (r,ss=shots) => judge.rows([r],ss,[0.75,1.35])[0];
  assert.equal(apply(row).ok,true);
  const [hold] = judge.rows([], [{at:1,dur:1.7,beatType:'hero-broll'}],[0.75,1.35]);
  assert.equal(hold.id,'broll hold'); assert.equal(hold.ok,false);
  assert.equal(hold.at[0].drift,'broll-payoff-hold');
  assert.equal(apply({...row,ratio:0.5}).ok,false);
  assert.equal(apply({...row,at:[{at:1,end:3.3}]},[{...shots[0],dur:2.3}]).ok,false);
  const stray = apply({id:'cuts look right',ok:false,at:[{at:1,what:'stray frame'}]});
  assert.equal(stray.ok,false); assert.match(stray.fix,/Retime/);
});
