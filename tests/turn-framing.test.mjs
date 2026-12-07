// In: a continuous take with a clause turn, a spoken list, an insert and an end card.
// Out: plain cuts on the speech clock and measured view changes on encoded worker frames.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import turns from '../kit/camera-plan/turns.cjs';
import clearance from '../kit/word-clearance.cjs';
import page from '../kit/page-caption.cjs';
import holds from '../kit/camera-plan/holds.cjs';
import rules from '../kit/rules.cjs';
import {makeChunk,stage} from '../kit/cloud/render-chunks.mjs';

const cut={segs:[{in:0,out:12,file:'take.mp4',section:'body'}],tail:0,inserts:[{at:8.5,dur:1}]};
const lines=[{a:0,b:4,cls:'hook'},{a:4,b:7.2,items:['paper','glass','wood']}];
const titles=[{mode:7,start:4,end:7.2,text:'paper glass wood',build:'pile'},{mode:7,start:10,end:12,cta:true,holdLast:2}];
const words=['we','waited','but','our','train','arrived'].map((word,i)=>({word,start:i*.8,end:i*.8+.4}));
const views=turns.windows(cut,lines,titles,words,()=>1,()=>[]);
assert.ok(views.some(v=>v.a===58 && v.b===96));
const segs=turns.split(cut,views,()=>({zoom:1.42,punchX:.5,punchY:.38,reframed:true}));
const timeline=rules.timeline({...cut,segs});
for(const {s,start,end,i} of timeline.segs){
  assert.equal(s.in,start);assert.equal(s.out,end);
  if(i)assert.equal(s.transition,'cut');
  if(s.zoom)assert.ok(![[4,7.2],[8.5,9.5],[10,12]].some(([a,b])=>start<b-.02 && end>a+.02));
}
assert.equal(timeline.total,12);
assert.equal(holds.row(cut,titles,[],12).ok,false);
assert.equal(holds.row(cut,titles,[2.4,4,7.2],12).ok,true);

// A caption spanning the edit needs a new position only on the closer shot.
const box={x0:100,y0:280,x1:190,y1:330};
const caption={kind:'caption',c:[0,2,'',0,{}],s:0,e:2,raw:box,box,hide:[],action:'none'};
clearance.place([caption],{safe:{x0:60,y0:220,x1:960,y1:1500},layout:new Map(),measure:()=>[{box}],
  inkBox:q=>q.box,head:t=>t<1?null:box,offset:page.offset,last:2,framings:[1]});
assert.equal(caption.c.framingOffsets.length,1);assert.equal(caption.c.framingOffsets[0].at,1);
assert.ok(caption.c.framingOffsets[0].dy);assert.equal(caption.xf,undefined);

const kit=path.resolve('kit'),python=process.env.PYTHON||path.resolve('.venv/bin/python');
const dir=fs.mkdtempSync(path.join(tmpdir(),'turn-export-'));
const run=(cmd,args,opts={})=>execFileSync(cmd,args,{cwd:dir,stdio:['ignore','pipe','pipe'],...opts});
const json=(file,data)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(data));
try{
  // A static detailed take keeps title changes or speaker motion from impersonating the crop.
  run(python,['-c',`import cv2,numpy as np
g=np.random.default_rng(904)
im=np.full((640,360,3),62,np.uint8)
for x,y,r,v in g.integers([0,0,2,50],[360,640,13,245],size=(1600,4)):
    cv2.circle(im,(x,y),int(r),(int(v),)*3,-1)
cv2.imwrite('frame.png',im)`]);
  run('ffmpeg',['-v','error','-loop','1','-i','frame.png','-f','lavfi','-i','sine=frequency=440:duration=4','-t','4','-r','24','-pix_fmt','yuv420p','take.mp4']);
  const shot={segs:[{file:'take.mp4',in:0,out:4}],tail:0};
  shot.segs=turns.split(shot,[{a:48,b:96}],()=>({zoom:1.42,punchX:.5,punchY:.38,reframed:true}));
  json('cut.json',shot);
  fs.writeFileSync(path.join(dir,'captions.js'),'window.CAPTIONS={"flips":[]};');
  run(process.execPath,[path.join(kit,'assemble.cjs'),'base.mp4'],{env:{...process.env,BASEONLY:'1',STUDIO_CLOUD:'off'}});
  const root=path.join(dir,'upload');
  fs.mkdirSync(root);
  const spec=stage(dir,shot,{BASE:'base.mp4'},[[0,96]],root).chunks[0];
  const file=makeChunk({...spec,root,dir:path.join(root,'worker')});
  json('frames.json',{words:[],cuts:[],trackFraming:true});
  const observe=file=>JSON.parse(run(python,[path.join(kit,'judge_frames.py'),file,'frames.json'])).framingChanges;
  assert.deepEqual(observe(file),[2]);
  assert.deepEqual(observe('take.mp4'),[]);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('Encoded worker turn framing passed');
