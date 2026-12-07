// In: a measured wide source, a portrait export and a caption that spans the picture cut.
// Out: placement and contrast assertions plus positive and negative checks on encoded pixels.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import framing from '../kit/insert-framing.cjs';
import detail from '../kit/insert-detail.cjs';
import contrast from '../kit/caption-scene-color.cjs';
import insertCaption from '../kit/insert-caption.cjs';
import pageCaption from '../kit/page-caption.cjs';
import fit from '../kit/fastrun.cjs';

const native={w:1280,h:720,subject:[.52,.6],box:[.35,.23,.73,1],sharpness:18,edges:{top:2,bottom:60}};
const s={file:'landscape.mp4',at:.21,in:0,dur:.5,nativeFrame:native},cut={inserts:[s]};
const frame=framing.geometry(native,1080,1920,native.subject),p=frame.panel,band=framing.captionBand(s);
assert.equal(frame.scale,1.6);
assert.ok((p.dy+p.fh)/1920>.94 && p.dy>600);
assert.ok(band.y>=p.dy+p.fh*2/3 && band.y<p.dy+p.fh);
assert.equal(band.at,5/24);
const cap={kind:'caption',s:0,e:1,c:{},hide:[]};
const ink={x0:15,x1:145,y0:200,y1:240};
insertCaption.place([cap],[{at:.25,dur:.5,y:1400,sharp:[150,600,930,1800]}],{
  safe:{x0:20,x1:1060,y0:20,y1:1800},measure:()=>[ink],inkBox:q=>q,offset:pageCaption.offset
});
const [move]=cap.c.insertOffsets;
assert.deepEqual([move.at,move.end],[.25,.75]);
assert.ok(ink.x0+move.dx>=150 && ink.y0+move.dy>=1400);
const opposite=framing.geometry({...native,edges:{top:60,bottom:2}},1080,1920,native.subject);
assert.ok(opposite.panel.dy<p.dy && opposite.panel.dy+opposite.panel.fh>1920*.90);
const read=contrast.pictureAt(cut,.4,300);
assert.deepEqual(read.size,[p.sw,p.sh]);
assert.ok(Math.abs(read.rect[1]+read.rect[3]/2-(p.y+band.y-p.dy))<1);
const w={kind:'caption',a:0,b:24,box:[.35,(band.y-22)/1920,.30,44/1920]};
const shown={fps:24,words:[w]},requests=detail.asks(cut,shown);
assert.equal(Object.keys(requests).length,12);
assert.equal(detail.row(requests,{},24).ok,null);

const dir=mkdtempSync(join(tmpdir(),'landscape-detail-'));
const run=(cmd,args)=>execFileSync(cmd,args,{cwd:dir,stdio:['ignore','pipe','pipe']});
const py=process.env.PYTHON || resolve('.venv/bin/python');
try {
  run(py,['-c',`import cv2,numpy as np
rng=np.random.default_rng(2)
im=rng.integers(0,256,(360,640),dtype=np.uint8)
cv2.imwrite('source.png',cv2.resize(im,(1280,720)))`]);
  const filters=fit.wholeFit('0:v','out',1080,1920,'test',{panel:p});
  function encode(file,tail){
    run('ffmpeg',['-v','error','-y','-loop','1','-framerate','24','-i','source.png',
      '-filter_complex',filters.concat('[out]'+tail+'[layer]','color=c=black:s=1080x1920:r=24[base]','[base][layer]overlay[picture]').join(';'),'-map','[picture]','-frames:v','24',
      '-preset','ultrafast','-pix_fmt','yuv420p',file]);
  }
  function judge(file,q=requests,row=detail.row){
    writeFileSync(join(dir,'ask.json'),JSON.stringify({insertDetail:q,words:[],cuts:[]}));
    const measured=JSON.parse(run(py,[resolve('kit/judge_frames.py'),file,'ask.json']));
    return row(q,measured.insertDetail,24);
  }
  encode('sharp.mp4','null');
  assert.equal(judge('sharp.mp4').ok,true);
  assert.equal(judge('sharp.mp4',requests,detail.extensionRow).ok,true);
  encode('streak.mp4','drawbox=x=iw/2:y=0:w=10:h=ih/4:color=white:t=fill');
  assert.equal(judge('streak.mp4',requests,detail.extensionRow).at.length,12);
  run(py,['-c',`import cv2
cap=cv2.VideoCapture('sharp.mp4')
ok,picture=cap.read()
seam=${p.dy+p.fh}
assert ok and abs(picture[seam-2:seam].mean()-picture[seam:seam+2].mean())<12`]);
  encode('smear.mp4','drawbox=x=0:y=ih*0.69:w=iw:h=ih*0.31:color=black:t=fill');
  assert.equal(judge('smear.mp4').at.length,12);
  const off=detail.asks(cut,{...shown,words:[{...w,box:[.35,.06,.30,.03]}]});
  assert.equal(judge('sharp.mp4',off).at[0].what,'Caption leaves the sharp image');
} finally {rmSync(dir,{recursive:true,force:true});}
console.log('Landscape insert detail, caption position and contrast passed');
