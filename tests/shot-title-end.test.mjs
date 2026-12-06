// Check half-open frame bounds against the title ink measured by the render judge.
import assert from 'node:assert/strict';
import PFR from '../kit/plan-fidelity/rendered.cjs';
import WE from '../kit/word-edits.cjs';
const cut = {segs:[{file:'a',in:0,out:1.37},{file:'b',in:0,out:1}]};
const title = {start:.5,end:1.59,mode:7,text:'Near'};
const caps = {flips:[title,{...title,start:1.375,text:'Next'},{...title,carryOver:true,text:'Bridge',start:.8}]};
const edge = 33/24;
const flags = b => PFR.flags({caps,cut,shown:{fps:24,words:[
  {at:.5,a:12,b,mode:7,kind:'title',w:'Near',box:[0,0,.1,.1]},
  {at:.8,a:20,b:39,mode:7,kind:'title',w:'Bridge',box:[0,0,.1,.1]}]}});
assert.deepEqual(flags(33),[]);
assert.equal(flags(34)[0].shot.end,edge);
assert.equal(PFR.endAtCut(caps,cut).length,1);
assert.deepEqual(caps.flips.map(f=>f.end),[edge,1.59,1.59]);
assert.deepEqual(PFR.endAtCut(caps,cut),[]);
assert.equal(WE.validate({titles:[{say:'near',carryOver:true}]}).errs.length,0);
const continuous = {segs:[{file:'a',in:0,out:1,zoom:1.2},{file:'a',in:1,out:2,zoom:1.205,recut:true}]};
const span = {flips:[{...title,end:1.7}]};
assert.deepEqual(PFR.endAtCut(span,continuous),[]);
continuous.segs[1].wordCut=true;
assert.equal(PFR.endAtCut(span,continuous).length,1);
console.log('PASS plan, render and judge shot handover');
