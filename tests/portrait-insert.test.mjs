// Verify portrait composition, action selection, caption position and encoded framing.
// In: tracked landscape geometry or a job with its original Vault, passed as arguments.
// Out: assertions on the portrait window and the render worker's encoded subject.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {resolve as choose} from '../kit/studio/portrait-choice.mjs';
import framing from '../kit/insert-framing.cjs';
import caption from '../kit/insert-caption.cjs';
import {stage,makeChunk} from '../kit/cloud/render-chunks.mjs';
import {PY} from '../kit/logo-fetch.mjs';

const quiet=Array.from({length:12},(_,i)=>Array(16).fill(i<3?2:30));
const native={w:1280,h:720,focusDetail:50,box:[.42,.31,.57,.79],guard:[.36,.20,.63,.90],quiet};
const s={file:'stock.mp4',clip:'a',at:.125,in:1,dur:.87,beat:2,place:'full',src:{license:{id:'cc0'}}};
const frame=framing.geometry(native,1080,1920);
assert.ok(frame.complete && frame.subjectHeight>=.35 && frame.blurArea<=.25);
assert.equal(framing.assess({...native,guard:[.4,-.02,.6,.9]}).ok,false);
assert.equal(framing.assess({...native,focusDetail:2}).ok,false);
function placeCaption(insert){
  const band=framing.captionBand(insert);
  const c={kind:'caption',s:insert.at,e:insert.at+insert.dur,c:{},hide:[]};
  const ink={x0:0,x1:310,y0:0,y1:60};
  caption.place([c],[band],{safe:{x0:60,x1:960,y0:200,y1:1520},measure:()=>[ink],inkBox:b=>b});
  const {dx,dy}=c.c.insertOffsets[0];
  assert.ok(dx>=band.sharp[0] && dx+310<=band.sharp[2] && dy>=band.sharp[1] && dy+60<=band.sharp[3]);
  assert.ok(Math.abs(dx+155-band.cx)<=1 && Math.abs(dy+30-band.y)<=1);
  return [dx,dy];
}
placeCaption({...s,nativeFrame:native});

const a={id:'a',kind:'video',source:'commons',name:'bird calling',query:'bird calling',checkedAt:'today',license:{id:'cc0'},extId:'a'};
const b={...a,id:'b',extId:'b',author:{name:'Creator'}};
const items={a,b},sl={2:{by:'Studio'}};
const mock=()=>({file:'alternate.mp4',clip:'b',in:2,nativeFrame:native});
const pick=(slots,locked)=>choose([s],slots,items,c=>c.file,()=>locked,mock)[0];
assert.deepEqual(pick(sl,false).src.author,b.author);
assert.equal(pick({2:{by:'you'}},false),s);
assert.equal(pick(sl,true),s);

// To replay a recorded Studio insert, supply the job, its Vault and its version number.
const [job,vault,version]=process.argv.slice(2);
if(job && vault && version){
  const read=p=>JSON.parse(readFileSync(p,'utf8'));
  const byId=Object.fromEntries(read(join(vault,'vault.json')).items.map(c=>[c.id,c]));
  const {slots}=read(join(job,'versions',version,'session.json')).broll;
  const original=read(join(job,'broll.json')).inserts.find(x=>x.place==='full' && !x.image);
  const pathOf=c=>join(vault,c.file);
  original.file=pathOf(byId[original.clip]);
  const [selected]=choose([original],slots,byId,pathOf,()=>false);
  assert.ok(framing.assess(selected.nativeFrame).ok);
  const dir=mkdtempSync(join(tmpdir(),'portrait-replay-'));
  try{
    const insert={...selected,at:.125};
    placeCaption(insert);
    const root=join(dir,'upload');
    mkdirSync(root);
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=1080x1920:r=24:d=3.5','-preset','ultrafast',join(dir,'base.mp4')],{stdio:'ignore'});
    const cut={segs:[{in:0,out:3.5}],tail:0,inserts:[insert]};
    const [spec]=stage(dir,cut,{BASE:'base.mp4'},[[0,84]],root).chunks;
    const encoded=makeChunk({...spec,root,dir:join(root,'worker')});
    const rows=framing.subjectRows(cut,dir,encoded,PY);
    for(const r of rows)assert.equal(r.ok,true,JSON.stringify(r));
    console.log(JSON.stringify({source:selected.src.extId,in:selected.in,rows:rows.map(r=>[r.id,r.measured])}));
  }finally{rmSync(dir,{recursive:true,force:true});}
}
