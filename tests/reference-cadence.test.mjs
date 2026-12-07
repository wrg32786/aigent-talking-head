// In: continuous source, phrase starts, two references and a measured source cut.
// Out: the nearest reference cadence with the audio duration and plain seam preserved.
import assert from 'node:assert/strict';
import camera from '../kit/camera-plan/index.cjs';
import rules from '../kit/rules.cjs';
const {plan,row}=camera.cadence;
const cut={segs:[{file:'take',in:2,out:19,head:[.4,.65]}],tail:.5};
const lines=Array.from({length:8},(_,i)=>({a:i*2,b:i*2+1}));
const p=plan(cut,lines,[1.5,3],()=>1,()=>[]);
assert.equal(p.average,3);
assert(p.added.length>=2);
assert.deepEqual(p.holds,[]);
assert(cut.segs.some(s=>s.cadenceCut && s.zoom===1.16 && s.transition==='cut'));
assert.equal(rules.timeline(cut).total,17.5);
for(let i=1;i<cut.segs.length;i++) assert.equal(cut.segs[i-1].out,cut.segs[i].in);
assert.equal(plan(cut,lines,[3],()=>1,()=>[]),null);
const preEdited={segs:[{file:'montage',in:0,out:18}]};
assert.equal(plan(preEdited,lines,[3],()=>1,()=>[2,9]).added.length,0);
assert.equal(row(3,[2,12],14).ok,false);
assert.equal(row(3,[3,8],13).ok,true);
console.log('reference cadence pass');
