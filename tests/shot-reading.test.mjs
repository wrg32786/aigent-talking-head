// In: a counted list, a carried caption, one spoken word divided at a picture cut,
// and a caption over a bright page. Out: ordered ink, exclusive ownership and export checks.
import assert from 'node:assert/strict';
import shot from '../kit/shot-captions.cjs';
import groups from '../kit/group-placement.cjs';
import handoff from '../kit/caption-handoff.cjs';
import reading from '../kit/reading-layout.cjs';
import judge from '../kit/shot-reading-judge.cjs';
import ink from '../kit/text-ink.cjs';

const timed=(...words)=>words.map(([a,b,t])=>[a,b,t]);
const flips=[
  {mode:7,wordEdit:true,build:'line',declaredHero:false,start:0,end:1,text:'we saw',words:timed([0,.7,'we'],[.92,1,'saw'])},
  {mode:7,wordEdit:true,build:'line',declaredHero:false,start:1,end:2,text:'saw geese',words:timed([1,1.12,'saw'],[1.16,1.7,'geese'])},
  {mode:7,start:3,end:4,moved:true,text:'Trail|on the map',words:timed([3,3.25,'Trail'],[3.26,3.41,'on'],[3.42,3.65,'the'],[3.7,4,'map'])}];
const edits=[{text:'we saw geese',plan:true},{text:'Trail'}];
assert.deepEqual(shot.cards([{at:1.01,dur:.99,image:true},{at:3,dur:1,skip:true,page:true}]),[{at:1,dur:1}]);
const locked={...flips[0],shotFragment:true,lock:{width:.52}};
assert.deepEqual(shot.changes([locked],[{text:locked.text,lock:locked.lock}],[1],[]),[]);
const shouted={...flips[1],shotFragment:true,words:[[1,1.12,'SAW'],[1.16,1.7,'PARIS']]};
assert.equal(shot.changes([shouted],[],[1],[{start:1,end:1.12,word:'saw'},{start:1.16,end:1.7,word:'Paris'}])[0].cues[0].text,'saw Paris');
const cuts=[1],spoken=[{word:'saw',start:.92,end:1.12}];
const changes=shot.changes(flips,edits,cuts,spoken);
handoff.restore(flips,changes);
assert.deepEqual(flips.map(f=>[f.mode,f.text]),[[0,'we'],[0,'saw geese'],[7,'Trail'],[0,'on the map']]);
assert.deepEqual(shot.changes(flips,edits,cuts,spoken),[]);
const cross={mode:0,fill:true,start:0,end:2,words:[[0,.5,'we'],[.95,1.25,'saw'],[1.5,2,'geese']]};
const split=[cross];handoff.restore(split,shot.changes(split,[],cuts,spoken));handoff.prepare(split,{cuts});
assert.deepEqual(split.map(c=>c.words.map(w=>w[2])),[['we'],['saw','geese']]);
assert.equal(split[0].end,1);assert.equal(split[1].start,1);

const list=['GLASS','PAPER','METAL'].map((txt,i)=>[{txt,i,a:1+i*.3}]);
const safe={x0:60,x1:950,y0:250,y1:1490};
assert.ok(groups.list(list,3,{safe,avoid:[],head:()=>({x0:380,x1:750,y0:480,y1:1090}),
  hands:()=>[{x0:755,x1:870,y0:640,y1:750}],measure:(k,s)=>({w:s*k.txt.length*.48,asc:.77*s,desc:2,track:0})}));
const nouns=list.flat();
for(let i=1;i<nouns.length;i++){
  const a=nouns[i-1].box,b=nouns[i].box;
  assert.ok(b[1]>=a[3] || Math.abs(b[1]-a[1])<=1 && b[0]>a[2]);
}
const [near]=reading.choose([{w:150,h:40,cx:200,preferredY:400,walls:[],nearList:true}],safe,()=>null);
assert.equal(near.x,200);assert.equal(near.y,400);
let plate;
ink.captionShade({save(){},restore(){},measureText(){return {width:100,actualBoundingBoxAscent:25,actualBoundingBoxDescent:5}},
  fillRect(...box){plate=[this.fillStyle,...box]}},'the map','40px sans-serif',500,1200,'#ddb44c');
assert.deepEqual(plate,['black',446,1171,108,38]);
const track=(w,role,at,a,b,box)=>({w,role,at,runs:[{a,b,box}]});
const tracks=nouns.map((k,i)=>track(k.txt,'headline',1,24+i*4,60,[k.x/1080,k.box[1]/1920,k.w/1080,k.asc/1920]));
tracks.push(track('map','caption',3,72,80,[.2,.6,.1,.05]));
const shown={fps:24,frames:96,speechRead:{lists:[{at:1,end:2.5,items:nouns.map(t=>t.txt),times:[1,1.2,1.4]}]},
  captionCards:[{at:3,dur:.5}],captionEvidence:tracks};
const data={visible:tracks.map(t=>[[t.runs[0].a,t.runs[0].b]]),contrast:{3:6}};
assert.ok(judge.rows(shown,data,[2.7],[]).every(r=>r.ok));
tracks[0].runs[0].box[1]=.8;data.contrast[3]=1.6;
assert.deepEqual(judge.rows(shown,data,[3.2],[]).map(r=>r.ok),[false,false,false]);
const echo=[track('wind','caption',0,5,23,[.2,.5,.1,.02]),track('wind','caption',1,26,33,[.2,.5,.1,.02])];
const across=(speech)=>judge.rows({...shown,captionEvidence:echo},{visible:[[[5,23]],[[26,33]]]},[1],speech).at(-1).ok;
assert.equal(across([{word:'wind',start:.9,end:1.2}]),false);
assert.equal(across([{word:'wind',start:.87,end:.96},{word:'wind',start:1.02,end:1.22}]),true);
const flash={...echo[0],role:'headline',runs:[...echo[0].runs,...echo[1].runs]};
assert.equal(judge.rows({...shown,captionEvidence:[flash]},{visible:[[[5,23],[26,33]]]},[1],[]).at(-1).ok,false);
console.log('Shot ownership, small captions, list order and encoded contrast checks passed');
