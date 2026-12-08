// In: compiled books, synthetic plan, storyboard/judge findings and an offline editor
// Out: weighted and hard gates, calibration interface and evidence provenance
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import Gates from '../kit/book-gates/index.cjs';
import Score from '../kit/book-gates/score.cjs';
import {bookPlan} from './fixtures/book-plan.mjs';

const artifact = () => ({stage:'pre',plan:bookPlan()});
test('all installed books expose a score hook and score their compiled rules', () => {
  const a = artifact(), books = Gates.load(), card = Score.scoreCard(a);
  assert.equal(card.pass,true);
  for (const b of books) {
    assert.equal(typeof Gates.adapter(b.id).score,'function');
    const scored = card.books[b.id];
    assert.deepEqual(scored.rules.map(r => r.rule),b.rules.map(r => r.rule));
    assert.ok(scored.rules.every(r => r.weight > 0 && r.evidence && r.cites.includes(b.id+'/'+r.rule)));
    assert.deepEqual(scored,Score.scoreBook(b,a));
  }
});
test('an edited book changes weights, its threshold and its score', () => {
  const dir = mkdtempSync(join(import.meta.dirname,'.score-book-')), path = join(dir,'new-book');
  mkdirSync(path);
  try {
    function score(weight,threshold) {
      const meta = {threshold,rules:{a:{weight,must:false,judgeIntent:true},b:{weight:1,must:false,judgeIntent:true}}};
      const rules = ['a','b'].map(id => id+' | reel | eye | Move the title. | It opens the scene.');
      writeFileSync(join(path,'SKILL.md'),['## Gate rules','','```gates','@score '+JSON.stringify(meta),...rules,'```'].join('\n'));
      const [book] = Gates.load(dir), plan = {beats:[]}; plan.books = Gates.decide(plan,[book]);
      return Score.scoreBook(book,{stage:'pre',plan},{judge:r => ({score:r.rule === 'a' ? 4 : 10,evidence:'The opening title is on the face.'})});
    }
    assert.equal(score(1,7).score,7);
    const card = score(2,7); assert.equal(card.score,6); assert.equal(card.pass,false);
    assert.equal(score(2,6).pass,true);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test('a single failed book scores 3 against eleven perfect books and still blocks', () => {
  const a = artifact();
  const adjust = (_book,rule) => rule.rule === 'motivate-cut' ? 3 : 10;
  const card = Score.scoreCard(a,undefined,{adjust});
  assert.deepEqual(card.failing,['grammar-of-the-edit']);
  assert.equal(card.books['grammar-of-the-edit'].score,3);
  assert.ok(card.overall > 9); assert.equal(card.pass,false);
});
test('one required defect survives a passing average and an optimistic adjustment', () => {
  const a = artifact();
  a.storyboard = {findings:[{check:'type-sense',drift:'two leads',what:'Two titles at the same size.',at:0}]};
  const b = Score.scoreBook(Gates.load().find(b => b.id === 'graphic-design-bible'),a,{adjust:() => 10});
  assert.equal(b.score,10); assert.equal(b.pass,false);
  assert.deepEqual(b.hardFails,['poster-lead']); assert.match(b.rules[0].evidence,/same size/);
});
test('the overall bar holds even when every book clears its own floor', () => {
  const card = Score.scoreCard(artifact(),undefined,{adjust:() => 7});
  assert.deepEqual(card.failing,[]); assert.equal(card.pass,false);
});
test('editor judgment cites its rule and observation and never overrides a measurement', () => {
  const a = artifact(), book = Gates.load().find(b=>b.id === 'grammar-of-the-edit');
  const judge = (r,view) => {
    assert.equal(r.rule,'motivate-cut'); assert.equal(view,a);
    return {score:3,evidence:'The seam at 1 s anticipates the answer.'};
  };
  const row = Score.scoreBook(book,a,{judge}).rules[0];
  assert.equal(row.kind,'judged'); assert.equal(row.score,3);
  assert.match(row.evidence,/1 s anticipates/); assert.ok(row.cites.includes(book.id+'/'+row.rule));
  a.storyboard = {findings:[{check:'edit-sense',drift:'no reason',at:1,what:'No incoming change.'}]};
  assert.equal(Score.scoreBook(book,a,{judge:() => assert.fail()}).rules[0].kind,'measured');
});
test('the same book consumes judge results on rendered frames; adjust receives the compiled digest, rule and stage', () => {
  const a = artifact(), b = Gates.load().find(b=>b.id === 'designing-with-type');
  a.stage = 'post'; a.render = {file:'version-2.mp4',judge:{checks:[{id:'title size',ok:false,ours:'0.035 frame heights',at:[{at:1}]}]}};
  const seen = [];
  const result = Score.scoreBook(b,a,{adjust:(book,rule,n,stage) => {seen.push([book.version,rule.rule,stage]);return n;}});
  assert.equal(result.pass,false);
  assert.deepEqual(seen,b.rules.map(r => [b.version,r.rule,'post']));
  assert.match(result.rules[0].evidence,/0.035/); assert.ok(result.rules[0].cites.includes('version-2.mp4'));
});
test('a B-roll rule scores actual hold measurements through the shared hook', () => {
  const rule = {rule:'broll-payoff-hold',scope:'beat',check:'craft-sense',requires:'Retime the shot.',reason:'Hold the payoff.',must:true};
  const book = {id:'new-book',version:'v1',rules:[rule]};
  const a = artifact(); a.plan.books = Gates.decide(a.plan,[book]);
  a.storyboard = {inserts:[{at:1,dur:0.5}]};
  const brollHold = s => ({min:1,payoffMin:2,need:2,ok:s.dur >= 2});
  const short = Score.scoreBook(book,a,{brollHold});
  assert.equal(short.pass,false);
  assert.equal(short.score,2.5);
  a.storyboard.inserts[0].dur = 2;
  assert.equal(Score.scoreBook(book,a,{brollHold}).pass,true);
});

test('the scorecard measures the same placed inserts and payoff beats as the plan', () => {
  const a = artifact();
  const book = Gates.load().find(b => b.id === 'reel-craft');
  a.plan.beats[1].kind = 'payoff';
  a.plan.inserts = [{state:'needs',at:0,dur:0.4}, {kind:'video',at:1,dur:1.08}];
  a.plan.books = Gates.decide(a.plan,[book]);
  const holds = Score.scoreBook(book,a).rules.filter(r => r.rule.startsWith('broll-'));
  assert.equal(holds.find(r => r.rule === 'broll-min-hold').hardFail,false);
  const payoff = holds.find(r => r.rule === 'broll-payoff-hold');
  assert.equal(payoff.hardFail,true);
  assert.match(payoff.evidence,/Shot at 1 s holds for 1\.08 s\. The reference minimum is 2\.2 s/);
});

test('a required seam stays open even when the other reviewed seams pass', () => {
  const a = artifact();
  a.plan = bookPlan(Array.from({length:5},(_,i) => ({n:i+1,start:i,end:i+1,said:i ? 'One camera saves time.' : 'Why three cameras?',fires:[]})));
  const book = Gates.load().find(b => b.id === 'grammar-of-the-edit');
  const seams = a.plan.books[book.id].decisions;
  for (const d of seams) d.review = {score:10,evidence:'The cut lands on the spoken answer.'};
  seams[0].review = {score:2,evidence:'The first cut precedes the answer.'};
  const b = Score.scoreBook(book,a);
  assert.equal(b.score,8); assert.equal(b.pass,false);
  assert.match(b.rules[0].evidence,/first cut precedes.*2\/10/);
});
