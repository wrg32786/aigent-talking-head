// In: speech with two existing titles, low captions throughout, a cut inside the gap and a pause.
// Out: title coverage over speech on both sides of the cut, with captions excluded from the judge.
import assert from 'node:assert/strict';
import cover from '../kit/pile-coverage.cjs';
const words = 'start by kneading the dough then shape the buns before baking them'.split(' ').map((word,i)=>({word,start:i*.5,end:i*.5+.45}));
const taken = [{start:0,end:1},{start:5,end:6}];
assert.deepEqual(cover.gaps(words,taken),[{start:1,end:5}]);
const cues = cover.phrases(words,taken,[2.5],3);
assert.ok(cues.length>=3);
assert.ok(cues.every(c=>c.words.length<=3 && c.words.every(([a])=>a>=c.start && a<c.end)));
assert.ok(cues.every(c=>c.end<=2.5 || c.start>=2.5));
assert.deepEqual(cover.phrases(words,[...taken,...cues],[],3),[]);
assert.deepEqual(cover.gaps([words[0],words.at(-1)],[]),[]);
const shown = {fps:24,words:[{kind:'caption',box:[0,0,.4,.1],a:0,b:144}]};
assert.equal(cover.judge(words,shown).ok,false);
shown.words.push(...[...taken,...cues].map(c=>({kind:'title',box:[0,0,.4,.09],a:c.start*24,b:c.end*24})));
assert.equal(cover.judge(words,shown).ok,true);
const beats = [{said:words.map(w=>w.word).join(' '),start:0,end:6,fires:[]}];
assert.ok(cover.plan(beats,3).length);
assert.deepEqual(cover.plan(beats,3),[]);
const held = cover.phrases(words,taken,[2.5]);
assert.deepEqual(held.map(f=>[f.build,f.start,f.end]),[['pile',1,2.5],['pile',2.5,5]]);
