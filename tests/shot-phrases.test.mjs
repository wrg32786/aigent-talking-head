import assert from 'node:assert/strict';
import titles from '../kit/shot-phrases.cjs';
const cut = {segs:[{file:'a',in:0,out:2},{file:'b',in:0,out:3}],inserts:[{at:1,dur:1,place:'full',file:'insert'}]};
const words = [[.5,.75,'Walk'],[1,1.35,'across'],[1.5,1.8,'slowly'],[2.2,2.5,'today']];
const caps = {flips:[{mode:7,start:.5,end:2,text:'Walk|across slowly today',key:'across',words,
  each:[{i:1,n:2,size:80}],build:'cluster'},{mode:0,fill:true,start:2.2,end:2.6,text:'today',words:words.slice(-1)}]};
const box = [.1,.6,.35,.15], run = () => titles.arrange(caps,cut,'.',()=>box);
assert.ok(run().length);
assert.deepEqual(caps.flips.map(f=>[f.start,f.end,f.text]),[[.5,1,'Walk'],[1,2,'across slowly'],[2.2,2.5,'today']]);
assert.equal(caps.flips[1].shotRoom,undefined); // The saved per-word size wins over insert geometry.
const automatic={flips:[{mode:7,start:.5,end:2,text:'Walk across slowly today',words}]};
titles.arrange(automatic,cut,'.',()=>box);
assert.deepEqual(automatic.flips[1].shotRoom,box);
assert.deepEqual(caps.flips[1].each,[{i:0,n:2,size:80}]);
assert.deepEqual(caps.flips.flatMap(f=>f.words),words);
assert.deepEqual(run(),[]);
