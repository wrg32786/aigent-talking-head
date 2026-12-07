import assert from 'node:assert/strict';
import opening from '../kit/opening-headline.cjs';
const flips=[{mode:7,start:0},{mode:7,start:2},{mode:7,start:4,cta:true}];
assert.equal(opening.plan(flips).length,1);
assert.equal(opening.plan(flips).length,0);
assert.deepEqual(opening.wrap([['long','claim']],w=>w.length*100,40,840),[['long'],['claim']]);
const words=[125,214,300].map((px,i)=>({px,at:i*2,kind:'title'}));
assert.equal(opening.row(flips,{words}).ok,false);
words[0].px=215;
assert.equal(opening.row(flips,{words}).ok,true);

const cut={segs:[{file:'take',in:0,out:4,zoom:2,punchY:.3,head:[.28,.45]}]};
const opener=[{start:0,end:1,mode:7,text:'Big idea'}];
assert(opening.headroom(cut,opener,.13,null).length>0);
assert(cut.segs[0].head[0]*2-cut.segs[0].punchY>=.4);

assert.deepEqual(opening.reserve([{n:1,plain:true},{n:2,fires:[{id:'titleBuild:word'}]}]),{beat:2,minCap:.1,matchLargest:true});
