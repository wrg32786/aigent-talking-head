// Publish two different boards to the same folder and verify both still manifests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {prepareBoard} from '../kit/studio/storyboard-export.mjs';
import {record} from '../kit/studio/consulted.mjs';
test('a shorter export prunes obsolete stills after publishing both current plans',t=>{
  const root=mkdtempSync(join(tmpdir(),'export-')),dir=join(root,'jobs','test');
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(dir,{recursive:true});
  const skill='kit/type-sense/index.cjs';
  record(dir,'studio_read_skill',{id:skill},{id:skill,text:'layout'});
  record(dir,'studio_effect_index',{},{total:1,items:[{}]});
  record(dir,'find_reference_recipes',{},{results:[]});
  writeFileSync(join(root,'preview.jpg'),'current pixels');
  const beat = n=>({n,start:n,end:n+1,said:'line '+n,fires:[],skill,source:'transition:cut',why:'Hold.'});
  const render = (beats,count,file="preview.jpg",loop="preview.jpg")=>prepareBoard(root,{job:'test',drafted:{at:2}},
    {ready:true,changedAt:1,cards:beats.map(b=>({...b,motionPreviews:[{label:'slide',at:b.start,file:loop}],previews:Array(count).fill({at:b.start,file})})),events:[]},
    {at:1,authored:true,skills:[skill],beats},{publish:true});
  const first=render([beat(1),beat(2)],2).exported;
  const snapshot=()=>[first.json,first.markdown,...readdirSync(join(dir,'storyboard','stills')).map(f=>join(dir,'storyboard','stills',f))]
    .map(f=>[f,readFileSync(f)]);
  const previous=snapshot();
  writeFileSync(join(root,'empty.jpg'),'');
  for (const pending of [render([beat(1)],0),render([beat(1)],1,'missing.jpg'),render([beat(1)],1,'empty.jpg')]) {
    assert.equal(pending.ready,false);
    assert.match(pending.why,/stills drawing/i);
    assert.equal(pending.presentedAt,undefined);
    assert.deepEqual(snapshot(),previous);
  }
  const files=render([beat(1)],1).exported,stills=JSON.parse(readFileSync(files.json)).cards[0].stills;
  assert.deepEqual(readdirSync(join(dir,'storyboard','stills')),['card-1-1.jpg']);
  assert.deepEqual(readdirSync(join(dir,'storyboard','motion')),['card-1-1.webp']);
  assert.match(readFileSync(files.markdown,'utf8'),/motion\/card-1-1.webp/);
  assert.deepEqual(stills.map(p=>p.file),['stills/card-1-1.jpg']);
  assert.match(readFileSync(files.markdown,'utf8'),/\(stills\/card-1-1.jpg\)/);
  const partial=render([beat(1)],1,'preview.jpg','missing.webp');
  assert.ok(partial.ready && partial.presentedAt);
  const [card]=JSON.parse(readFileSync(partial.exported.json)).cards;
  assert.equal(card.stills.length,1);
  assert.deepEqual(card.motion,[]);
  assert.match(card.motionWarning,/motion/i);
  assert.deepEqual(readdirSync(join(dir,'storyboard','motion')),[]);
});
