import assert from 'node:assert/strict';
import framing from '../kit/insert-framing.cjs';
const native={w:1280,h:720,box:[.38,.23,.61,.97],subject:[.495,.6],sharpness:16};
const frame=framing.geometry(native,1080,1920,native.subject);
assert.ok(frame.subjectHeight>=.30 && frame.scale<=1.6);
assert.ok(frame.panel.fw<=1080 && frame.panel.dy <= frame.room[1]*1920);
assert.equal(framing.subjectRow({inserts:[{file:'clip.mp4',nativeFrame:native}]}).ok,true);
native.box=[.5,.5,.55,.55];
assert.equal(framing.subjectRow({inserts:[{file:'clip.mp4',nativeFrame:native}]}).ok,false);
assert.equal(framing.subjectRow({inserts:[{file:'old.mp4'}]}).ok,null);
assert.equal(framing.candidateFits(null),true);
assert.equal(framing.subjectRow({inserts:[{file:'absent.mp4',nativeFrame:native}]},'.','absent.mp4','absent-python').ok,null);
const band=framing.captionBand({file:'wide.mp4',nativeFrame:{...native,box:[.38,.23,.61,.97]}});
assert.ok(band.foregroundBand && band.y>=frame.panel.dy+frame.panel.fh*2/3 && band.y<frame.panel.dy+frame.panel.fh);

// The render judge must catch a different fit from the one in the plan.
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
const python=process.env.PYTHON || resolve('.venv/bin/python');
if(existsSync(python))execFileSync(python,['-c',`
import sys, cv2, numpy as np
sys.path.insert(0, 'kit')
from insert_screen_size import fraction
rng=np.random.default_rng(12)
image=np.zeros((220,360),np.uint8)
for _ in range(450):
    xy=tuple(map(int,rng.integers((0,0),(360,220))))
    cv2.circle(image,xy,int(rng.integers(2,9)),int(rng.integers(10,255)),-1)
box=[.3,.1,.65,.9]
for zoom in (.5,1.15):
    output=np.zeros((500,320),np.uint8)
    scaled=cv2.resize(image,None,fx=zoom,fy=zoom)
    width=min(output.shape[1],scaled.shape[1])
    left=(scaled.shape[1]-width)//2
    output[10:10+scaled.shape[0],:width]=scaled[:,left:left+width]
    measured=fraction(image,output,box)
    assert measured is not None and abs(measured-.8*220*zoom/500)<.02, measured
`],{stdio:['ignore','inherit','inherit']});
