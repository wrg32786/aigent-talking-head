// A real source clock and transparent moving overlay reach a labelled looping WebP.
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {moments,drawMotion} from '../kit/studio/storyboard-motion.mjs';
import {python} from '../kit/cloud/local.mjs';

test('seams, title entrances and simultaneous effects keep their clock and their names',()=>{
  const cards=[{n:1,start:0,end:2,cuts:[{at:1,transition:'slats',handle:{}}],effects:[{at:1,label:'pulse'}]}];
  const loops=moments(cards,{flips:[{mode:7,start:1,end:2,text:'ONE',entrance:'slam'}]}, {},2);
  const hit=loops.find(x=>x.at===1);
  for(const name of ['slats (hard cut)','pulse','slam']) assert.ok(hit.label.includes(name));
  assert.ok(hit.times[0]<1 && hit.times.at(-1)>1 && hit.times.at(-1)<2);
});

test('motion frames show the moving foreground and the on-frame label, and loop forever',async t=>{
  if(spawnSync('ffmpeg',['-version']).status!==0) return t.skip('ffmpeg missing');
  const dir=mkdtempSync(join(tmpdir(),'storyboard-motion-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const previous=process.env.STUDIO_CLOUD;
  process.env.STUDIO_CLOUD='off';
  t.after(()=>{if(previous===undefined) delete process.env.STUDIO_CLOUD;else process.env.STUDIO_CLOUD=previous});
  const picture=join(dir,'source.mp4');
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=gray:s=240x426:r=24:d=2','-threads','1',picture]);
  for(const f of ['look','fxzones','gfx','fonts','captions','lockover']) writeFileSync(join(dir,f+'.js'),'');
  writeFileSync(join(dir,'overlay.html'),`<canvas id="c" width="240" height="426"></canvas><script>
    window.__ready=true;window.seek=(t,l)=>{const x=c.getContext('2d');x.clearRect(0,0,240,426);
    if(l==='front'){x.fillStyle='red';x.fillRect(20+t*70,130,40,40)}};</script>`);
  const cards=[{n:1,start:0,end:2,effects:[{label:'pulse',at:.4}]}];
  const [loop]=await drawMotion(cards,{dir,picture,len:2,caps:{flips:[]},real:{}},dir,'test');
  execFileSync(python(process.env),['-c',`from PIL import Image,ImageSequence
import sys
im=Image.open(sys.argv[1]); assert im.n_frames==10 and im.info['loop']==0
xs=[]
for frame in ImageSequence.Iterator(im):
    rgb=frame.convert('RGB'); xs.append(min(x for x in range(rgb.width) if rgb.getpixel((x,145))[0]>200))
    assert rgb.crop((2,2,90,23)).convert('L').getextrema()[1]>200
assert xs[-1]-xs[0]>55`,loop.file]);
});
