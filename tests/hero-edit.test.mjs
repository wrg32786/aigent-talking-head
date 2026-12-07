// Replay the saved Studio plan and final word edits, including its sequenced brush correction.
// In: the full16 title track, planned placements, face track and posting frame.
// Out: placement, duration and ink assertions, with a full canvas replay when Chrome is available.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import hero from '../kit/hero-edit.cjs';
import cards from '../kit/card-edits.cjs';
import speech from '../kit/speech-layout.cjs';
import block from '../kit/speech-block.cjs';
import opening from '../kit/opening-headline.cjs';
import {findChrome} from '../kit/chrome.mjs';

const data=JSON.parse(fs.readFileSync(new URL('./fixtures/full16-titles.json',import.meta.url)));
const {edits,style}=data, flips=structuredClone(data.flips);
const spec=speech.plan(flips,[],[],style.fontRoles);
spec.heroEdits=hero.roles(flips,edits,id=>id==='protest-revolution');
hero.prepare(flips,spec);
block.prepare(flips,spec,style.titleRoles);
const first=flips[0],get=t=>flips.find(f=>f.text===t);
assert.ok(opening.automatic(first));
assert.equal(first.rowWidth,.68);
const safe={x0:60,x1:960,y0:220,y1:1500}, head={x0:380,x1:760,y0:810,y1:1220};
const lines=opening.compose({4:first},[['TWO','WEEKS']],(s,w)=>({w:s*w.length*.45,asc:s*.7}),safe,head,480,900,1920);
assert.deepEqual(lines,[['TWO'],['WEEKS']]);
const missed=get('MISSED'),following=get('A SEND');
assert.ok(Math.round(missed.end*24)-Math.ceil(missed.start*24)>=11);
assert.equal(following.showAfter,missed.end);
assert.equal(get('JUST MY PHONE').speechBlock.supportKey,2);
assert.equal(get('aigent-os is their operating system').speechBlock.supportKey,0);
assert.ok(get('TWO WEEKS AWAY').speechBlock.anchor);
assert.equal(get('JUST SET THE DIRECTION').each[0].size,'small');
const caps={flips:[{...data.flips[0],size:125}]};
cards.apply(caps,cards.validate({titles:{add:[{start:0,end:1.75,text:'TWO WEEKS',lock:{at:[.47,.26]}}]}}).edits);
hero.prepare(caps.flips,{heroEdits:hero.roles(caps.flips,[],()=>false)});
opening.plan(caps.flips);
assert.ok(opening.automatic(caps.flips[0]));

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'title-replay-')),build=path.join(dir,'build');
try{
  fs.mkdirSync(build);
  fs.writeFileSync(path.join(dir,'word-edits.json'),JSON.stringify({titles:edits}));
  fs.writeFileSync(path.join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify({...style,faceTrack:data.faceTrack,flips:data.flips}));
  fs.writeFileSync(path.join(build,'cut.json'),'{"segs":[]}');
  let chrome;try{chrome=findChrome();}catch{}
  if(chrome){
    const run=spawnSync(process.execPath,[path.resolve('kit/render.mjs'),'33.62'],{cwd:build,encoding:'utf8',env:{...process.env,SHOWN:'only',FACECHECK:'0',TEXTCHECK:'0'}});
    if(run.status && /Operation not permitted|socket.*denied/i.test(run.stderr))console.log('Canvas replay unavailable under socket restrictions');
    else{
      assert.equal(run.status,0,'Canvas replay failed');
      const {words}=JSON.parse(fs.readFileSync(path.join(build,'shown.json')));
      const titles=words.filter(w=>w.kind==='title'),at=t=>titles.filter(w=>w.at===t);
      const opener=at(0);
      assert.ok(opener.length===2 && opener.every(w=>w.px>=180) && opener[0].box[1]!==opener[1].box[1]);
      const stress=at(missed.start)[0];assert.ok(stress.b-stress.a>=11);
      const pair=at(get('TWO WEEKS AWAY').start),red=pair.find(w=>w.w==='AWAY');
      const gap=red.box[1]-Math.max(...pair.filter(w=>w!==red).map(w=>w.box[1]+w.box[3]));
      assert.ok(gap>=-.002 && gap<.035);
      const cta=titles.find(w=>w.w==='FREEDOM');
      assert.ok(cta.px>Math.max(...titles.filter(w=>w!==cta).map(w=>w.px)));
      assert.ok(titles.every(w=>w.box[0]*1080>=59 && (w.box[0]+w.box[2])*1080<=961));
    }
  }
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('Studio hero edit replay passed');
