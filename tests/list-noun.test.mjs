// In: counted nouns with earlier verbs, an old first-row pin and a tracked gesture.
// Out: checked noun frames, distributed item boxes and a common exit at the next title.
import assert from 'node:assert/strict';
import planner from '../kit/speech-layout.cjs';
import block from '../kit/speech-block.cjs';
import groups from '../kit/group-placement.cjs';
import read from '../kit/speech-read.cjs';
const list={mode:7,start:1,end:5,text:'BOX|BAG|TIN',build:'built-list',firstRowAt:1};
const flips=[list,{mode:7,start:4.5,end:7,text:'AFTER'}];
const speech='buy box sew bag seal tin'.split(' ').map((word,i)=>({start:1+i*.5,heard:1.06+i*.5,word}));
const spec=planner.plan(flips,[],speech,{});
block.prepare(flips,spec);
assert.deepEqual(spec[1].times,[1.56,2.56,3.56]);
assert.equal(list.end,4.5);
const rows=['BOX','BAG','TIN'].map((txt,i)=>[{txt,i,a:1}]);
let sampled=[];
assert.ok(groups.speech([1,4.5,'',7,list],rows,list.end,{safe:{x0:60,x1:940,y0:150,y1:1550},
  head:()=>({x0:340,x1:670,y0:500,y1:1090}),avoid:[],
  hands:t=>{sampled.push(t);return [{x0:200,x1:285,y0:1150,y1:1240}];},
  measure:(k,s)=>({w:s*1.2,asc:s*.75,desc:3,track:0})},block));
assert.ok(sampled.includes(1.56));
assert.equal(new Set(rows.flat().map(k=>k.size)).size,1);
const shown={fps:24,frames:180,speechRead:read.tracker(flips,()=>{}).end(),words:rows.flat().map(k=>({
  at:1,kind:'title',w:k.txt,a:Math.ceil(k.a*24),b:k.z*24,box:[k.x/1080,k.y/1920,k.w/1080,k.asc/1920]}))};
const check=()=>read.rows(shown,[]).slice(-2).map(r=>r.ok);
assert.deepEqual(check(),[true,true]);
shown.words[0].a-=12;
shown.words.forEach(w=>w.box[0]=0);
assert.deepEqual(check(),[false,false]);
console.log('List noun timing and shoulder zones passed');
