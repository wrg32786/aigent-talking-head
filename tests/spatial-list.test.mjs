// In: a spoken list with a pile selection and an incoming cue at the last frame of a title.
// Out: equal-sized, held zones clear of the head and an independent check on each handoff.
import assert from 'node:assert/strict';
import list from '../kit/built-list.cjs';
import groups from '../kit/group-placement.cjs';
import clearance from '../kit/word-clearance.cjs';
import page from '../kit/page-caption.cjs';
import edits from '../kit/word-edits.cjs';
import sense from '../kit/script-sense/index.cjs';
import graphics from '../kit/line-graphics/index.cjs';

const safe={x0:70,x1:930,y0:190,y1:1460}, head={x0:350,x1:670,y0:525,y1:990};
const measure=(k,s)=>({w:k.txt.length*s*.5,asc:s*.73,desc:s*.02,track:0});
for(const count of [2,3,4]){
  const words=['PENCILS','PAPER','INK','TOOLS'].slice(0,count);
  const title={build:'built-list',text:words.join('|')};
  assert.ok(list.spatial(title,true));
  assert.ok(!list.spatial({...title,listLayout:'column'},true));
  assert.ok(!list.spatial(title,false));
  const items=words.map((txt,i)=>[{txt,i,a:i*.5,key:true}]);
  assert.ok(groups.list(items,3,{head:()=>head,safe,avoid:[],measure}));
  const flat=items.flat();
  assert.equal(new Set(flat.map(k=>k.size)).size,1);
  assert.ok(flat[0].x+flat[0].w/2 < 500 && flat[1].x+flat[1].w/2 > 520);
  assert.ok(flat.every((k,i)=>k.z===3 && k.a===i*.5));
  const drawn=flat.map(k=>({kind:'title',el:1,w:k.txt,box:{x0:k.box[0],y0:k.box[1],x1:k.box[2],y1:k.box[3]}}));
  assert.deepEqual(clearance.flags(drawn,head,q=>q.box),[]);
}
const planned=sense.guard([{say:'paper and ink',text:'paper|ink',effect:['titleBuild:pile']}],[{class:'list',said:'paper and ink'}]);
assert.deepEqual(planned.titles[0].effect,['titleBuild:built-list']);
assert.equal(planned.titles[0].listLayout,'zones');
assert.equal(graphics.stickyOf('Paper and ink',true).items.length,2);
const said='some words paper and ink'.split(' ').map((word,i)=>({word,start:i/4,end:(i+1)/4}));
const caps={flips:[]};
edits.applyCaptions(caps,{...edits.EMPTY(),titles:[{say:'some words',effect:['titleBuild:pile']},{say:'paper and ink',text:'paper|ink',effect:['titleBuild:built-list']}]},said);
assert.equal(caps.flips.at(-1).listLayout,'zones');

const box={x0:230,x1:543,y0:315,y1:410};
const cues=['title','caption'].map((kind,i)=>({kind,c:[0,0,'',i?0:7,{}],s:i?23/24:0,e:i?2:1,box,raw:box,hide:[],action:'none'}));
const layout=new Map(),xfBox=(b,k)=>({x0:b.x0+k.dx,x1:b.x1+k.dx,y0:b.y0+k.dy,y1:b.y1+k.dy});
const config={safe,column:null,layout,head:()=>null,offset:page.offset,inkBox:q=>q.box,xfBox,last:2,
  measure(c){const x=layout.get(c);return [{box:x.xf?xfBox(box,x.xf):box}]}};
const on=()=>cues.map((x,el)=>({kind:x.kind,el,start:x.s,box:x.box}));
assert.equal(clearance.flags(on(),null,config.inkBox).length,1);
clearance.place(cues,config);
assert.deepEqual(clearance.flags(on(),null,config.inkBox),[]);
assert.equal(clearance.flags(on(),box,config.inkBox)[0].what,'word crosses the head');
assert.ok(clearance.flags([{...on()[0],facePlace:true}],box,config.inkBox).length);
assert.ok(clearance.flags([{...on()[0],spatial:true,back:true}],box,config.inkBox).length);
console.log('Spatial lists and one-frame handoffs passed');
