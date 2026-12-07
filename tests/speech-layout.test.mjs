// In: a saved pile, a named label, a brush payoff and three verb-led list clauses.
// Out: the resolved ink, measured ratios, shared edge, onsets and judge failures.
import assert from 'node:assert/strict';
import planner from '../kit/speech-layout.cjs';
import block from '../kit/speech-block.cjs';
import groups from '../kit/group-placement.cjs';
import read from '../kit/speech-read.cjs';
import stress from '../kit/speech-stress.cjs';

const words='we sort the glass, grind the paper, and melt the metal.'.split(' ').map((word,i)=>({word,start:2+i/5,end:2+(i+1)/5}));
const flips=[
  {mode:7,text:'Orchid',start:0,end:.8,key:'Orchid',build:'word'},
  {mode:7,text:'WE SAVED A DAY',start:.8,end:2,key:'SAVED',build:'pile',each:[{i:1,font:'protest-revolution',size:46}]},
  {mode:7,text:'GLASS PAPER METAL',start:2,end:5,key:'PAPER',build:'pile'}
];
const spec=planner.plan(flips,[{a:0,b:2,cls:'name',hero:['Orchid']},{a:2,b:5,items:['glass','paper','metal']}],words,{},['Orchid']);
assert.equal(spec[0].labelFor,.8);
assert.deepEqual(spec[2].times,[2.6,3.2,4]);
block.prepare(flips,spec);
const tokens=f=>f.text.split(/[ |]/).map((txt,i)=>({i,txt,li:i,a:f.start+i*.18,key:txt===f.key,e:{}}));
const options={safe:{x0:80,y0:160,x1:960,y1:1480},head:()=>({x0:350,x1:770,y0:620,y1:1160}),avoid:[],
  measure:(k,s,text)=>({w:text.length*s*.45,asc:s*(k.txt==='SAVED'?.55:.75),desc:.02*s,track:0})};
const rise=stress.rise({e:[-27,-27,-27,-44,-44,-8,-8,-8,-8,-8,-41],hop:.02});
assert.equal(rise,.1);
spec[.8].emphasisAt=1+rise;
const pay=tokens(flips[1]);
assert.ok(block.place(pay,2,spec[.8],options));
assert.ok(pay[1].asc>=pay[0].asc*1.6);
assert.equal(pay[1].a,1.1);
const label={c:[0,.8,null,7,flips[0]],raw:{x0:0,x1:450,y0:0,y1:300}};
block.labels([label,{kind:'title',s:.8,c:[.8,2,null,7,flips[1]]}],()=>({toks:pay}),raw=>raw);
assert.ok(label.xf.s*300<pay[1].asc);
assert.equal(pay[2].y,pay[3].y);assert.equal(pay[2].a,pay[3].a);
const article=tokens({text:'WHAT A SAVE',key:'SAVE',start:0});
assert.ok(block.place(article,2,{emph:2},options));
assert.equal(article[1].y,article[2].y);assert.equal(article[1].a,article[2].a);
const over={mode:7,text:'TIME BACK',key:'TIME',stack:'italic-over',start:3,end:5};
const turn=planner.plan([over],[{a:3,b:5,cls:'turn'}],[],{accent:'protest-revolution'});
block.prepare([over],turn,{pair:{key:'#eeeeee',over:'#bbbbbb'}});
assert.equal(over.key,'BACK');assert.equal(over.keyFont,'accent');assert.equal(over.speechBlock.emph,1);
const grid=Array.from({length:27*48},(_,i)=>i%27<13 && i/27<17);
spec[2].ground=[grid.map(x=>x?7:1.5),grid.map(x=>x?.007:.15)];
flips[2].listLayout='column';
const list=tokens(flips[2]);
assert.ok(groups.speech([2,5,'',7,flips[2]],list.map(k=>[k]),5,options,block));
for(const [i,k] of list.entries()){
  assert.equal(k.x,list[0].x);assert.equal(k.size,list[0].size);
  assert.equal(k.z,5);assert.equal(k.a,spec[2].times[i]);
  assert.ok(k.box[2]<550 && k.box[3]<720);
}
const ink=k=>({x0:k.box[0],y0:k.box[1],x1:k.box[2],y1:k.box[3]});
const sample=pay.map(k=>({...k,w:k.txt,alpha:1,kind:'title',start:.8}));
const track=read.tracker(flips,ink);track.frame(1.9,sample);assert.deepEqual(track.end().at,[]);
sample[1].box=sample[0].box;track.frame(1.9,sample);assert.equal(track.end().at[0].what,'overlapping ink');
const shown={words:list.map(k=>({at:2,kind:'title',w:k.txt})),speechRead:track.end()};
assert.equal(read.rows(shown,[{contrast:5,texture:.01},{contrast:2,texture:.01},{contrast:6,texture:.09}])[1].at.length,2);
console.log('Speech payoff and list placement passed');
