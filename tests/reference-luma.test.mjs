import assert from 'node:assert/strict';
import reference from '../kit/reference-luma.cjs';
const shots=[{duration:3,features:{luma:30},aspects:{grade:{measured:{shadow_b:-4}}}},{duration:1,features:{luma:70}}];
assert.deepEqual(reference.target(shots),{luma:40,shadowB:-4});
assert.equal(reference.target(shots,{per:{light:[35,55]}}).luma,45);
assert.equal(reference.strength([{shadow_tint:-12},{shadow_tint:-4}],0,{shadowB:-4},()=>[]),1);
assert.equal(reference.row(47,40).ok,false);
assert.equal(reference.row(45,40).ok,true);
assert.equal(reference.row(40,null).ok,null);
