import assert from 'node:assert/strict';
import handoff from '../kit/title-handoff.cjs';
const lines = [
  {mode:7,phrase:true,start:1,end:1.95,words:[[1,1.9,'Ready']]},
  {mode:7,phrase:true,start:2,end:3.6,key:'finish',words:[[2,2.08,'to'],[2.125,2.5,'finish']]},
  {mode:7,phrase:true,start:2.7,end:3.8,key:'early',words:[[2.7,3.5,'early']]},
];
const speech=lines.flatMap(f=>f.words.map(([start,end,word])=>({start,end,word})));
assert.ok(handoff.apply(lines,[],speech).length);
assert.equal(lines[0].end,2+2/24);
assert.equal(lines[1].end,2.7);
assert.equal(lines[1].handoffFrom,1);
assert.deepEqual(handoff.apply(lines,[],speech),[]);
speech[0].word+='.';
handoff.apply(lines,[2.7],speech);
assert.deepEqual(lines.map(f=>f.end),[1.95,3.6,3.8]);

const paused=[{mode:7,phrase:true,start:1,end:1.5,exit:'fade',words:[[1,1.5,'Wait']]},{mode:7,phrase:true,start:2.6,end:3,words:[[2.6,3,'here']]}];
handoff.apply(paused,[],[{start:1,end:1.5,word:'Wait'},{start:2.6,end:3,word:'here.'}]);
assert.equal(paused[0].handoffEnd,2.6);
