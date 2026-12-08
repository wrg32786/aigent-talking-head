import assert from 'node:assert/strict';
import opening from '../kit/opening-headline.cjs';
const flip={mode:7,phrase:true,openingWords:2,minCap:.1,start:0,text:'HIGH TIDE',key:'HIGH TIDE',build:'pile',each:[{place:'above',delay:-.8},{place:'above'}]};
const ink=[0,1].map(i=>({at:0,kind:'title',px:200,full:[i?16:0,40],box:[.2+i*.3,.18,.3,.105]}));
const row=()=>opening.firstFrames([flip],{fps:24,words:ink},1920,{x0:0,x1:1080})[0];
assert.equal(row().ok,false);
// Measure the authored pile directly, before any later fit changes.
ink[1].full=[3,40];
assert.equal(row().ok,true);
ink.forEach(w=>w.box[0]-=.12);
assert.equal(row().ok,false);
const deadline=opening.deadline([flip],24);
assert.equal(deadline.frame,7);
assert.deepEqual(opening.sample([{kind:'caption'},{kind:'title',start:0,alpha:.5}],0),[]);
assert.equal(opening.firstFrames([flip],{fps:24,openingFrame:[],words:ink},1920,{x0:0,x1:1080})[0].ok,false);
flip.place='left';
assert.equal(row().ok,true);
const unreserved={...flip,build:'word',openingWords:undefined,minCap:undefined};
assert.equal(opening.firstFrames([unreserved],{fps:24,openingFrame:[],words:[]},1920,{x0:0,x1:1080})[0].ok,null);
