// Replay a vertical insert through the staged worker when a local source is supplied.
// In: crop cases and optionally a source file, in point and duration.
// Out: full-frame coverage and projected key-box evidence on five encoded frames.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import framing from '../kit/insert-framing.cjs';
import {makeChunk,stage} from '../kit/cloud/render-chunks.mjs';

const source={w:2160,h:3840,box:[.76,.3,.86,.50],guard:[.58,.25,.92,.58]};
for(const [w,h] of [[2160,3840],[1080,1920],[720,1280],[360,640],[1440,1920]]){
  const native={...source,w,h}, frame=framing.geometry(native,1080,1920);
  assert.equal(frame.contain,false);
  assert.equal(frame.blurArea,0);
  const {crop}=frame;
  assert.ok(crop.x<=source.guard[0]*w && crop.x+crop.w>=source.guard[2]*w);
  assert.ok(crop.y<=source.guard[1]*h && crop.y+crop.h>=source.guard[3]*h);
  if(w===2160)assert.equal(frame.scale,1);
  assert.equal(framing.geometry(native,1080,1920,undefined,true).contain,false);
}
if(process.argv[2]){
  const dir=mkdtempSync(join(tmpdir(),'vertical-worker-'));
  try{
    copyFileSync(process.argv[2],join(dir,'source.mp4'));
    const dur=Number(process.argv[4]||1.5), ins={file:'source.mp4',at:.125,in:Number(process.argv[3]||0),dur};
    const frames=Math.max(84,Math.ceil((dur+.375)*24));
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=1080x1920:r=24','-frames:v',String(frames),'-preset','ultrafast',join(dir,'base.mp4')],{stdio:'ignore'});
    const cut={segs:[{in:0,out:frames/24}],tail:0,inserts:[ins]};
    const root=join(dir,'upload');mkdirSync(root);
    const [spec]=stage(dir,cut,{BASE:'base.mp4'},[[0,frames]],root).chunks;
    ins.nativeFrame=spec.cut.inserts[0].nativeFrame;
    assert.equal(spec.cut.inserts[0].in,ins.in);
    const output=makeChunk({...spec,root,dir:join(root,'worker')});
    const rows=framing.subjectRows(cut,dir,output,resolve('.venv/bin/python')).filter(r=>r.id.startsWith('portrait'));
    assert.equal(rows.length,2);
    for(const r of rows)assert.equal(r.ok,true,JSON.stringify(r));
    console.log(JSON.stringify({samples:rows[0].measured,sourceBoxes:ins.nativeFrame.keyBoxes,crop:framing.geometry(ins.nativeFrame,1080,1920).crop}));
  }finally{rmSync(dir,{recursive:true,force:true});}
}
