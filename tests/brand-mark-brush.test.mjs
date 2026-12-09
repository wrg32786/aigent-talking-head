// The owner source, chosen finish, cloud request and resulting placement stay together.
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import marks from '../kit/brand-marks/index.cjs';
import brands from '../kit/brands.cjs';
import {raisedTile} from '../kit/brand-marks/raised.mjs';
import {finishes,finishMark} from '../kit/brand-marks/finish.mjs';
import {fetchLogo,PY} from '../kit/logo-fetch.mjs';
import {effectsIndex,effectDetail} from '../kit/studio/editor-library.mjs';
import {consultation,record} from '../kit/studio/consulted.mjs';

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'brand-mark-brush-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('named owner marks resolve with a source and a high-resolution raster or a vector',async t=>{
  const dir=fixture(t);
  for(const name of ['Claude Code','Anthropic','Starlink Mini','Skool','Open AI']) {
    const owner=marks.officialMark(name);
    assert.ok(existsSync(owner.file));
    assert.match(owner.source,/^https:/);
  }
  assert.equal(marks.officialMark('Unlisted'),null);
  const mark=await fetchLogo({dir,name:'Starlink Mini'},{
    get(){throw Error('A verified mark must resolve offline')},
    clean(src,dst){const bytes=readFileSync(src); writeFileSync(dst,bytes); return {w:bytes.readUInt32BE(16),h:bytes.readUInt32BE(20),transparent:true};}
  });
  assert.equal(mark.width,612);
  assert.equal(mark.method,'verified owner mark');
  assert.equal(mark.sure,true);
  assert.match(mark.source,/starlink\.com/);
});

test('each style has guidance and stays optional in the homework check',t=>{
  const dir=fixture(t),plan={authored:true,beats:[{n:1,fires:[{id:'graphic:logo-bug'}]}]};
  const entries=effectsIndex({q:'brand-mark:'}).items;
  assert.deepEqual(new Set(entries.map(r=>r.id)),new Set(Object.keys(finishes).map(s=>'brand-mark:'+s)));
  for(const {id} of entries) assert.match(effectDetail(id).how,/fetch_logo/);
  const first=consultation(dir,plan);
  assert.ok(first.nudges.some(n=>n.includes('owner mark')));
  record(dir,'studio_get_effect',{id:'brand-mark:glass'},effectDetail('brand-mark:glass'));
  const next=consultation(dir,plan);
  assert.deepEqual(next.missing,first.missing);
  assert.ok(!next.nudges.some(n=>n.includes('owner mark')));
});

test('a chosen finish is cached, registered and carried to the overlay on its requested word',async t=>{
  const dir=fixture(t), lib=join(dir,'library');
  const env={STUDIO_CLOUD:'modal',MODAL_CONFIG_PATH:marks.officialMark('Skool').file};
  const fetch=async ({dir})=>{
    const png=join(dir,'original.png');writeFileSync(png,'source');
    return {found:true,sure:true,name:'Skool',slug:'skool',source:marks.officialMark('Skool').source,png};
  };
  let calls=0;
  const render=async (stage,worker,src,dst,{style})=>{
    calls++;assert.deepEqual([stage,worker,style],['brandmark','modal','badge']);
    assert.equal(readFileSync(src,'utf8'),'source');writeFileSync(dst,'finished');
  };
  const raised=async (src,dst)=>writeFileSync(dst,readFileSync(src));
  const style=async name=>finishMark({name:'Skool',style:name},dir,lib,{fetch,render,raised,env});
  const a=await style('badge'), b=await style('badge'), plain=await style('raised');
  assert.equal(calls,1);
  assert.deepEqual(a.brand,b.brand);
  assert.equal(readFileSync(join(lib,a.brand.logo),'utf8'),'finished');
  assert.equal(readFileSync(a.artwork,'utf8'),'source');
  assert.equal(readFileSync(join(lib,plain.brand.logo),'utf8'),'source');
  const {flips}=brands.plan([{word:'Skool',start:1}],brands.parse([a.brand],lib),{authored:true});
  assert.equal(flips[0].markStyle,'badge');
  assert.equal(flips[0].start,1);
  await assert.rejects(finishMark({name:'Skool',style:'glass'},dir,lib,{fetch,render,env:{STUDIO_CLOUD:'off'}}),/Modal/);
  assert.equal((await finishMark({name:'unknown',style:'badge'},dir,lib,{fetch:async()=>({found:true,sure:false}),render,env})).found,false);
  assert.equal(calls,1);
});

test('the reusable raised tile includes the contrasting plate and surrounding transparency',async t=>{
  if(spawnSync(PY,['-c','import cv2']).status!==0)return t.skip('OpenCV missing');
  const png=join(fixture(t),'tile.png');
  await raisedTile(marks.officialMark('Starlink').file,png);
  execFileSync(PY,['-c',`import cv2, sys
im=cv2.imread(sys.argv[1],-1)
assert im.shape==(600,600,4) and im[0,0,3]==0 and im[230,210,3]==255
assert im[260:330,80:520,:3].max()>230 and im[260:330,80:520,:3].min()<60`,png]);
});
test('the Blender input keeps separate letters and the holes in a real vector silhouette',t=>{
  if(spawnSync(PY,['-c','import cv2']).status!==0)return t.skip('OpenCV missing');
  execFileSync(PY,['-c',`import sys
sys.path.insert(0,'kit/cloud')
from brand_mark import outline, pigments
import numpy as np, cv2
im=np.zeros((80,160,4),np.uint8)
cv2.rectangle(im,(0,8),(60,72),(100,130,220,255),-1)
cv2.rectangle(im,(15,24),(44,54),(0,0,0,0),-1)
cv2.rectangle(im,(85,5),(135,72),(220,210,190,255),-1)
s=outline(im)
rgb=pigments(im)
assert (rgb[35,20] == [100,130,220]).all() and (rgb[5,140] == [220,210,190]).all()
areas=[cv2.contourArea(np.float32(r),oriented=True) for r in s['rings']]
assert len(areas)==3 and min(areas)<0<max(areas)
square=np.full((20,20,4),255,np.uint8)
assert len(outline(square)['rings'])==1
assert s['width']==2 and s['height']==1 and min(x for r in s['rings'] for x,y in r)==-1
`]);
});
