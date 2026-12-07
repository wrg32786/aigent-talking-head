// In: timed brush payoff, a separate short caption, moving subjects and sampled wall texture.
// Out: the completed phrase, stable quiet caption band and independent hierarchy judge results.
import assert from 'node:assert/strict';
import plan from '../kit/reading-plan.cjs';
import block from '../kit/speech-block.cjs';
import layout from '../kit/reading-layout.cjs';
import judge from '../kit/reading-judge.cjs';
const title={mode:7,start:2,end:3,text:'WE SAVED',key:'WE',stack:'italic-over',words:[[2,2.3,'WE'],[2.3,2.7,'SAVED']]};
const cap={mode:0,fill:true,start:2.72,end:3.5,text:'a TRIP',words:[[2.72,2.8,'a'],[2.8,3,'trip']]};
const words=title.words.concat(cap.words).map(([start,end,word])=>({start,end,word}));
const flips=[title,cap],spec={};
plan.roles(flips,[],words,{accent:'brush',hero:'display'},[],spec);
block.prepare(flips,spec,{pair:{key:'#dea',over:'#bcd'}});
assert.equal(title.text,'WE SAVED A TRIP');
assert.equal(title.key,'SAVED');
assert.equal(title.end,3);
assert.equal(cap.joinedTitle,title.start);
assert.deepEqual(title.words.slice(2),[[2.72,2.8,'A'],[2.8,3,'TRIP']]);
const separate={...title,text:'WE SAVED',stack:'italic-over',words:title.words.slice(0,2),key:'WE'};
const other={};
plan.roles([separate,{...cap,start:4}],[],words,{accent:'brush'},[],other);
assert.equal(other[2],undefined);
const grid=[[],[]];
for(let y=0;y<48;y++)for(let x=0;x<27;x++){
  grid[0].push(y>=25&&y<31?8:1.5);grid[1].push(y>=25&&y<31?.006:.12);
}
const safe={x0:60,x1:950,y0:220,y1:1490};
const caption={cx:480,w:460,h:50,preferredY:680,grid,walls:[{x0:530,x1:930,y0:500,y1:1190}]};
const band=layout.choose([caption,{...caption,h:62,w:420,preferredY:1310}],safe,block.groundAt);
assert.equal(band.length,2);assert.equal(band[0].y,band[1].y);
assert.ok(band[0].y>=1050 && band[0].y<=1240);
assert.ok(band[0].x+230<530 || band[0].y-50>=1194);
const seen=(w,at,px,y,kind='title')=>({w,at,px,kind,box:[.1,y,.32,px/1920]});
const shown={reading:[{at:0,kind:'headline'},{at:2,kind:'payoff',hero:'SAVED',completion:['A','TRIP']},
  {at:4,kind:'label',ground:true},{at:5,kind:'caption',section:1,band:true},
  {at:6,kind:'caption',section:1,band:true},{at:8,kind:'cta',key:'TRAVEL'}],
  words:[seen('FIRST',0,195,.2),seen('SAVED',2,180,.2),seen('A',2,86,.31),seen('TRIP',2,86,.31),
    seen('Maple',4,135,.4),seen('we',5,44,.51,'caption'),seen('went',6,44,.51,'caption'),seen('TRAVEL',8,216,.2)]};
const pixels=shown.words.map(()=>({texture:.02,contrast:5}));
assert.ok(judge.rows(shown,pixels).every(r=>r.ok));
shown.words[3].box[1]=.74;shown.words[6].box[1]=.57;shown.words[7].px=160;
pixels[4].contrast=1.3;pixels[5].texture=.18;
assert.ok(judge.rows(shown,pixels).every(r=>r.ok===false));


// A width lock from an older edit can already have a scale and translation.
// Measure the same transform the canvas uses and verify the final cue, not just a candidate.
const placed=new Map(),xfBox=(b,k)=>!k?b:{
  x0:k.cx+(b.x0-k.cx)*k.s+k.dx,x1:k.cx+(b.x1-k.cx)*k.s+k.dx,
  y0:k.cy+(b.y0-k.cy)*k.s+k.dy,y1:k.cy+(b.y1-k.cy)*k.s+k.dy};
const cue=(s,e,text,kind,raw,options={},xf=null)=>({kind,s,e,raw,xf,hide:[],smin:.98,
  c:[s,e,text,kind==='caption'?0:7,options]});
const els=[
  cue(0,.5,'ARRIVE','title',{x0:260,y0:330,x1:740,y1:625},{},{cx:410,cy:300,dx:22,dy:18,s:1.05}),
  cue(.5,1,'Maple','title',{x0:300,y0:350,x1:720,y1:590}),
  cue(1,1.5,'GO','title',{x0:220,y0:350,x1:820,y1:510},{key:'GO',cta:true}),
  cue(1.5,2,'home','caption',{x0:210,y0:550,x1:600,y1:600}),
  cue(2,2.5,'again','caption',{x0:140,y0:710,x1:580,y1:758})];
const reading=els.map((x,i)=>({at:x.s,kind:['headline','label','cta','caption','caption'][i],section:1,grid}));
function measure(c,t){
  const x=els.find(x=>x.c===c), old=placed.get(c)?.xf;
  const r=c.readingOffsets?.find(o=>o.at<=t && o.end>t);
  const b=xfBox(x.raw,r?layout.transform(old||{cx:0,cy:0,s:1},r):old);
  return [{w:c[2],box:{...b,w:b.x1-b.x0,h:b.y1-b.y0}}];
}
layout.place(els,reading,{safe,column:null,panels:[],full:[],subject:()=>[],measure,inkBox:q=>q.box,
  layout:placed,ground:block.groundAt,last:2.5,xfBox});
const [opener,label,cta,one,two]=els.map(x=>measure(x.c,x.s+.1)[0].box);
assert.ok(cta.h>opener.h && cta.h>label.h && cta.w*cta.h>opener.w*opener.h);
assert.ok(Math.abs(one.y1-two.y1)<1);
assert.ok(one.y1>=1050 && two.y1<=1240);

console.log('Payoff ownership, caption bands, title ranks and judge rows passed');
