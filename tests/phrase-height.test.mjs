import assert from 'node:assert/strict';
import phrase from '../kit/phrase-height.cjs';
const cue={mode:7,start:1,text:'Bright days',key:'days',declaredHero:false,phrase:true,build:'word',words:[[1,1.1,'Bright'],[1.3,1.5,'days']]};
phrase.prepare(cue);
assert.equal(cue.key,cue.text);
function check(slow,mixed){
 const t=phrase.tracker([cue]);
 for(let i=0;i<24;i++){
   const at=1+i/24;
   const q={kind:'title',el:'title',start:1,w:'Bright',cap:100,alpha:1};
   t.frame(at,[q,...at>=1.3?[{...q,w:'days',cap:mixed?70:100,alpha:slow&&at<1.5?.5:1}]:[]]);
 }
 return t.end();
}
assert.deepEqual(check(false,false),[]);
assert.equal(check(true,true).length,2);
const opening={...cue,minCap:.1,text:'Bright|days',key:'days',each:[{i:0,size:50},{i:1,size:100}]};
phrase.prepare(opening);
assert.equal(opening.key,'Bright days');
assert.ok(opening.each.every(e=>e.size==null));
