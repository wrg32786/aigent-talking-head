// In: a scripted editor with a located decision, a measured book score and a revision limit
// Out: proof of bounded remeasurement, evidence in the stop report and preservation of the edit
import assert from 'node:assert/strict';
import test from 'node:test';
import {bookPlan} from './fixtures/book-plan.mjs';
import {selfReview} from '../kit/book-gates/self-review.mjs';

const artifact = () => {
  const plan = bookPlan();
  plan.books['grammar-of-the-edit'].decisions[0].review = {score:3,evidence:'The second angle arrives before the answer.'};
  return {stage:'pre',plan};
};
const revise = () => [{op:'re-describe',rule:'motivate-cut'}];
test('a failed book leads to one non-removal revision, then a passing score', () => {
  const original = artifact();
  const result = selfReview({artifact:original,revise,edit:(candidate,[op]) => {
    assert.equal(op.rule,'motivate-cut');
    const d = candidate.plan.books['grammar-of-the-edit'].decisions[0];
    d.choice = 'Cut to the answer when the question ends.';
    d.review = {score:9,evidence:'The answer motivates the second angle at 1 s.'};
    assert.deepEqual(candidate.plan.beats,original.plan.beats);
    return {artifact:candidate,revised:['Re-described the cut to the answer.']};
  }});
  assert.deepEqual(result.rounds.map(r => r.card.pass),[false,true]);
  assert.equal(result.pass,true); assert.deepEqual(result.rounds.at(-1).revised,[]);
});
test('three unsuccessful revisions stop with the rule, score, evidence and actions tried', () => {
  let calls = 0;
  const r = selfReview({artifact:artifact(),revise,edit:candidate => ({artifact:candidate,revised:['Retimed candidate '+(++calls)+'.']})});
  assert.equal(calls,3); assert.equal(r.rounds.length,4); assert.equal(r.pass,false);
  for (const term of ['grammar-of-the-edit/motivate-cut','3/10','angle arrives before','Retimed candidate 1','Retimed candidate 3','limit of 3'])
    assert.ok(r.report.includes(term),term);
});
test('an inapplicable repair and a configured zero budget both stop before editing', () => {
  for (const args of [{revise:() => []},{revise,max:0}]) {
    const r = selfReview({artifact:artifact(),edit:()=>assert.fail('unexpected edit'),...args});
    assert.equal(r.rounds.length,1); assert.equal(r.pass,false);
  }
});
test('removal proposals and a disguised removal never become a scored revision', () => {
  const a = artifact();
  const result = selfReview({artifact:a,revise:() => [{op:'remove'}],edit:() => assert.fail('removal executed')});
  assert.equal(result.pass,false); assert.deepEqual(result.rounds[0].revised,[]);
  const hidden = selfReview({artifact:a,revise:() => [{op:'move'}],edit:candidate => {
    candidate.plan.beats[0].fires = [];
    return {artifact:candidate,revised:['Moved the entrance.']};
  }});
  assert.match(hidden.report,/would lose fires\/entrance:rise/);
  assert.equal(a.plan.beats[0].fires.length,1); assert.equal(hidden.rounds.length,1);
});

test('a repair retains the entrance and icon attached to a surviving title', () => {
  const a = artifact();
  a.plan.beats[0].fires[0].fields = {entrance:'brush',icon:'camera'};
  const review = selfReview({artifact:a,revise:() => [{op:'resize'}],edit:candidate => {
    delete candidate.plan.beats[0].fires[0].fields.icon;
    return {artifact:candidate,revised:['Resized the title.']};
  }});
  assert.equal(review.pass,false); assert.match(review.report,/would lose icon\/camera/);
  assert.deepEqual(a.plan.beats[0].fires[0].fields,{entrance:'brush',icon:'camera'});
});
