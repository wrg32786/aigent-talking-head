import assert from 'node:assert/strict';
import cover from '../kit/pile-coverage.cjs';
const words=Array.from({length:96},(_,i)=>({start:i/4,end:(i+1)/4,word:['the','river','runs','deep'][i%4]}));
const pick={rate:76,steady:true,cap:.12};
const reserved=[{mode:7,start:0,end:1.6},{mode:7,start:9,end:12}];
const cues=cover.stressed(words,reserved,[8,16],pick,24);
assert.ok(cover.cadenceRow(cues.length+2,24,76).ok);
for (const [i,f] of cues.entries()) {
  assert.equal(f.text,f.text.toUpperCase());
  assert.equal(f.groupCap,.12);
  assert.notEqual(f.text,'THE');
  assert.ok(words.some(w=>w.start===f.start && w.word.toUpperCase()===f.text));
  assert.ok(reserved.every(r=>f.end<=r.start || f.start>=r.end));
  assert.ok(!i || cues[i-1].end<=f.start);
  assert.ok(f.words[0][1]<=f.end);
}
const beats=[{said:words.map(w=>w.word).join(' '),n:1,start:0,end:24,fires:[]}];
cover.plan(beats,null,pick);
const once=structuredClone(beats);
cover.plan(beats,null,pick);
assert.deepEqual(beats,once);
const shown={words:[{kind:'title',at:2,a:48,w:'RIVER',box:[0,0,.4,.05]}]};
assert.equal(cover.drawn(shown,24,76).ok,false);
assert.equal(cover.heroRow([{start:2,groupCap:.08,key:'river'}],shown).ok,false);
const group={start:2,mode:7,build:'pile',declaredHero:true,text:'a river',key:'river',words:[[1.9,2,'a'],[2,2.6,'river']]};
assert.equal(cover.heroRow([group],shown).ok,false);
group.each=[{i:1,size:'small'}];
assert.equal(cover.heroRow([group],shown).ok,true);
assert.equal(cover.heroRow([group],shown,[{start:2,words:['river'],check:'too small'}]).ok,false);
