import assert from 'node:assert/strict';
import live from '../kit/live-groups.cjs';
import geometry from '../kit/group-placement.cjs';
const words='we sketch the plans then draw a map. later set a timer'.split(' ').map((word,i)=>({word,start:i*.2,end:(i+1)*.2}));
const cue=(a,b,k)=>({mode:7,build:'cluster',key:k,start:words[a].start,end:words[b-1].end,words:words.slice(a,b).map(w=>[w.start,w.end,w.word])});
const cues=[cue(0,4,'plans'),cue(4,8,'map.'),cue(8,12,'timer')];
live.arrange(cues,[0,1.6],words,{continuous:true});
assert.ok(cues[0].end>cues[1].start);
assert.ok(cues.slice(0,2).every(c=>c.end<=1.6));
const check=live.plan(cues,2);
assert.ok(check.peak<=4 && check.ours>=1.6);
assert.equal(live.reference({texts:[{f0:0,f1:9,size:'big'},{f0:5,f1:9,size:'medium'}]}),1.5);
const groups=cues[0].liveGroups,tokens=cues[0].words.map((w,i)=>({i,txt:w[2],key:i===3}));
const head={x0:370,y0:650,x1:640,y1:1040};
assert.ok(geometry.place(tokens,groups,{safe:{x0:65,x1:950,y0:250,y1:1490},avoid:[],head:()=>head,measure:(k,s)=>({w:s*k.txt.length*.48,asc:s*.73,desc:0,track:0})}));
const overlap=(a,b)=>a[0]<b[2] && a[1]<b[3] && a[2]>b[0] && a[3]>b[1];
for(const [i,t] of tokens.entries()){
 assert.ok(!overlap(t.box,[370,650,640,1040]));
 assert.ok(tokens.slice(0,i).every(p=>!overlap(p.box,t.box)));
}
const crossing=cue(0,8,'plans');
live.arrange([crossing],[.8],words,{continuous:true});
assert.ok(crossing.liveGroups.every(g=>g.end>g.at && (g.at>=.8 || g.end<=.8)));
assert.equal(live.drawn([],{groupCounts:[0,1,2,4,0,1]},2).ours,2);
