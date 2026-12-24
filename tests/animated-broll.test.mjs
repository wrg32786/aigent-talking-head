// In: isolated drafts with edited words, a real slot lane, and a stand-in renderer.
// Out: placement, edit protection and agent integration checks without touching an open Studio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cues, placement, route } from '../kit/studio/animated-broll.mjs';
import { animationTools } from '../kit/studio/animation-tools.mjs';
import { spots, inserts } from '../kit/studio/lane.mjs';
import { applyLane } from '../kit/studio/broll-run.mjs';
import { lockoverDoc } from '../kit/overlay-files.mjs';
import { findChrome } from '../kit/chrome.mjs';
import wordCover from '../kit/word-cover.cjs';

function draft(t, canvas = [1920,1080]) {
  const ROOT = mkdtempSync(join(tmpdir(), 'studio-animated-'));
  t.after(() => rmSync(ROOT,{recursive:true,force:true}));
  const job = 'voice', dir = join(ROOT,'jobs',job), root = join(dir,'assets','hyperframes');
  mkdirSync(join(root,'plan'),{recursive:true});
  writeFileSync(join(root,'plan','index.html'), '<div data-composition-id="main" data-duration="9.12" data-width="'+canvas[0]+'" data-height="'+canvas[1]+'"></div>');
  const s = {job,broll:{}};
  const cut = {canvas,segs:[{file:'a',in:13,out:16},{file:'b',in:28,out:34},{file:'b',in:38,out:47}]};
  const words = ['Think','about','your','call'].map((word,i)=>({word,start:1.5+.3*i,end:1.75+.3*i}));
  const d = {ROOT, saidIn:()=>words, get:id=>id && {id,seconds:9.12,width:canvas[0],height:canvas[1],kind:'video',source:'agent'},
    draftOf:(job,st)=>({cut,len:18,beats:spots(cut,null,{pins:st.broll[job]?.pins || []})})};
  const args = (more={})=>({job,name:'plan',at:1.5,w:canvas[0],h:canvas[1],seconds:9.12,why:'Turn the call into tasks',clip:'abc',revision:cues(s,d).revision,...more});
  const lane = ()=> inserts(s.broll.voice.slots,d.draftOf(job,s).beats,d.get,c=>join(dir,c.id+'.mp4'));
  return {s,d,args,dir,root,cut,lane};
}

test('one full shot spans three spots and keeps the same voice and timings on the real assembly plan',t=>{
  const {s,d,args,dir,cut,lane}=draft(t);
  const original=structuredClone(cut.segs), sheet=cues(s,d);
  assert.equal(sheet.beats.length,3);
  assert.deepEqual(sheet.words[0],[1.5,1.75,'Think']);
  const preflight=args();
  assert.equal(placement(s,preflight,d).end,10.62);
  assert.deepEqual(s.broll,{});
  const shot=placement(s,preflight,d,true);
  assert.equal(shot.source,'hyperframes:plan');
  const [v]=lane();
  assert.deepEqual([v.at,v.dur,v.place,v.card],[1.5,9.12,'full',true]);
  assert.equal(v.cleanPicture,undefined);
  assert.equal(s.broll.voice.slots[shot.beat].anchor.say,'think about your');
  writeFileSync(v.file,'media');
  applyLane({cut,caps:null,rplan:null,plan:{inserts:[v]},build:dir});
  assert.equal(cut.inserts[0].dur,9.12);
  assert.deepEqual(cut.segs,original);
  assert.throws(()=>placement(s,preflight,d,true),/edit changed/);
  assert.throws(()=>placement(s,args(),d,true),/existing shot/);
  assert.throws(()=>placement(s,args({replace:'other'}),d,true),/existing shot/);
  placement(s,args({replace:'abc',clip:'revised'}),d,true);
  assert.deepEqual(lane().map(x=>x.clip),['revised']);
});

test('phone edits retain exact near-cut timing, other clips and the speaker between animations',t=>{
  const {s,d,args,lane}=draft(t,[1080,1920]);
  placement(s,args({at:2.94}),d,true);
  assert.equal(lane()[0].at,2.94);
  const first=structuredClone(lane()[0]);
  const get=d.get;
  d.get=id=>id==='ending'?{...get(id),seconds:2}:get(id);
  placement(s,args({at:14,seconds:2,clip:'ending'}),d,true);
  assert.deepEqual(lane()[0],first);
  assert.deepEqual(lane().map(x=>x.dur),[9.12,2]);
});

test('locked cards anywhere inside the animation, changed edits, wrong frames and collisions cannot alter state',t=>{
  const {s,d,args,dir,cut,root}=draft(t);
  assert.throws(()=>placement(s,args({at:12}),d,true),/past the end/);
  assert.throws(()=>placement(s,args({job:'other'}),d,true),/changed/);
  assert.throws(()=>placement(s,args({w:1080}),d,true),/1920x1080/);
  writeFileSync(join(dir,'card-pins.json'),JSON.stringify({locks:{cards:[{start:8,end:9}]}}));
  assert.throws(()=>placement(s,args(),d,true),e=>e.code===423);
  writeFileSync(join(dir,'card-pins.json'),'{}');
  cut.inserts=[{at:5,dur:1,file:'owned.mp4'}];
  assert.throws(()=>placement(s,args(),d,true),/already has/);
  writeFileSync(join(root,'cut.json'),'{}');
  assert.throws(()=>cues(s,d),/full HyperFrames cut/);
  assert.deepEqual(s.broll,{});
});

test('agent tools validate before rendering, recheck the edit and attach locally without sending the reel',async t=>{
  const {d,root,s,lane}=draft(t);
  const call=(method,body)=>route({headers:{'x-studio-agent':'1'}},method,0,{...d,readBody:async()=>body,update:fn=>fn(s),load:()=>s});
  let rendered=0,added=0;
  const hf={needDir:()=>join(root,'plan'),check:async()=>({ok:true}),render:async(dir,name,o,options)=>{
    rendered++;assert.equal(options.where,'local');assert.equal(o.fps,24);return {file:'plan.mp4',seconds:9.12};
  }};
  const [read,place]=animationTools({root:()=>root,get:()=>call('GET'),post:(a,p,v)=>call('POST',v),agent:()=> 'test',hf,add:()=>{added++;return {id:'abc'}}});
  const {job,revision}=await read.direct({});
  assert.equal(place.inputSchema.properties.cleanPicture.type,'boolean');
  const a={job,revision,at:1.5,name:'plan',why:'Show the task list',cleanPicture:true};
  await assert.rejects(place.direct({...a,at:17}),/past the end/);
  await assert.rejects(place.direct({...a,cleanPicture:'false'}),/true or false/);
  assert.equal(rendered,0);
  const shot=await place.direct(a);
  assert.equal(shot.cleanPicture,true);
  assert.equal((await read.direct({})).beats.find(x=>x.occupied).occupied.cleanPicture,true);
  assert.equal(lane()[0].cleanPicture,true);
  assert.equal(added,1);
  assert.equal(lane().length,1);
  await assert.rejects(place.direct(a),/changed/);
  assert.equal(rendered,1);
  await assert.rejects(route({headers:{}},'POST',0,{}),e=>e.code===403);
});

test('self-captioned shots leave the voice, neighboring slots and automatic captions outside their own window intact',t=>{
  const {s,d,args,dir,cut,lane}=draft(t,[1080,1920]);
  const original=structuredClone(cut.segs);
  placement(s,args({at:1.51,cleanPicture:true}),d,true);
  const [v]=lane();
  writeFileSync(v.file,'media');
  const next={...v,at:10.63,dur:1,cleanPicture:false};
  applyLane({cut,caps:null,rplan:null,plan:{inserts:[v,next]},build:dir});
  assert.deepEqual(cut.segs,original);
  assert.equal(cut.inserts.length,2,'the same file on the next spot cannot extend the clean window');
  const [clean,ordinary]=lockoverDoc(cut).inserts;
  assert.equal(clean.cleanPicture,true);
  assert.equal(clean.at,Math.round(v.at*24)/24);
  assert.equal(clean.at+clean.dur,Math.round((v.at+v.dur)*24)/24);
  assert.equal(ordinary.cleanPicture,undefined);
  for(const alter of [{place:'top'},{skip:true},{file:null}])
    assert.equal(lockoverDoc({inserts:[{...v,...alter}]}).inserts[0]?.cleanPicture,undefined);
  writeFileSync(join(dir,'cut.json'),JSON.stringify(cut));
  writeFileSync(join(dir,'captions.js'),'window.CAPTIONS={"flips":[]};\n');
  writeFileSync(join(dir,'words.json'),JSON.stringify({a:[[13.25,13.6,'before'],[15,15.3,'inside']],b:[[40,40.3,'after']]}));
  assert.deepEqual(wordCover.plan(dir).map(w=>w.word),['before','after']);
  cut.inserts[0].cleanPicture=false;
  writeFileSync(join(dir,'cut.json'),JSON.stringify(cut));
  assert.deepEqual(wordCover.plan(dir).map(w=>w.word),['before','inside','after']);
});

test('the actual Studio overlay draws no second caption, title or sticker on a self-captioned shot',t=>{
  try { findChrome(); } catch { return t.skip('No headless Chrome for the frame test'); }
  const {dir}=draft(t);
  const render=fileURLToPath(new URL('../kit/render.mjs',import.meta.url));
  const animation={file:'shot.mp4',place:'full',card:true,at:.51,dur:1,cleanPicture:true};
  const words=[[0,.45,'First'],[.54,.94,'Second'],[1,1.46,'Third'],[1.52,1.95,'Fourth']];
  const run=(style,cleanPicture)=>{
    const flips=[{mode:0,start:0,end:2,text:'First Second Third Fourth',words},
      {mode:7,start:.56,end:1.38,text:'Third',key:'Third',phrase:true,snap:false},
      {mode:2,start:.57,end:1.39,text:'Second'}];
    writeFileSync(join(dir,'cut.json'),JSON.stringify({segs:[],inserts:[{...animation,cleanPicture}]}));
    writeFileSync(join(dir,'captions.js'),'window.CAPTIONS='+JSON.stringify({captionStyle:style,flips})+';\n');
    execFileSync(process.execPath,[render,'2'],{cwd:dir,stdio:'pipe',windowsHide:true,
      env:{...process.env,THEME:'neutral',STUDIO_CLOUD:'',RENDER_CAPTURE:'screenshot',SHOWN:'only',FPS:'24'}});
    return JSON.parse(readFileSync(join(dir,'shown.json'),'utf8')).on;
  };
  for(const style of ['classic','one-word']){
    const on=run(style,true);
    assert.ok(on.slice(0,12).some(Boolean) && on.slice(36).some(Boolean),style+' still draws on both sides');
    assert.ok(!on.slice(12,36).some(Boolean),style+' clear on each of the 24 animation frames');
  }
  assert.ok(run('classic',false).slice(12,36).some(Boolean),'older shots still carry captions');
});

test('the judge still catches covered or cut-off words and every gap outside a clean shot',async()=>{
  const {check}=await import('../kit/studio/judge.mjs');
  const inserts=[{file:'shot.mp4',place:'full',card:true,at:1,dur:2,cleanPicture:true}];
  const ref={lead:true,seconds:4,m:{withText:.99,newPerSecond:4,bigHeight:0,longestEmpty:.2},cuts:[]};
  const words=[0,1,2.25,3].map((start,i)=>({word:['Look','inside','this','shot'][i],start,end:start+.4,
    ...(i===1||i===2?{why:'not drawn'}:{on:start,off:0,hold:.65})}));
  const run=(change={})=>check({seconds:4,hasText:true,words,inserts,face:[],overlap:[],cuts:[],
    on:{fps:24,up:Array.from({length:96},(_,i)=>i<24||i>=72?1:0)},...change},[ref]);
  const row=(id,x)=>run(x).find(r=>r.id===id);
  for(const id of ['missing words','no text']){
    assert.ok(row(id).ok,id);
    assert.equal(row(id,{inserts:[]}).ok,false,id+' still catches a normal gap');
  }
  for(const [i,why] of [[0,'not drawn'],[1,'covered'],[2,'cut off'],[3,'not drawn']]){
    const flag=row('missing words',{words:words.map((w,n)=>n===i?{...w,why}:w)});
    assert.equal(flag.ok,false);
    assert.equal(flag.at[0].at,words[i].start);
  }
  assert.equal(row('no text',{on:{fps:24,up:Array.from({length:96},(_,i)=>i<24||i>=86?1:0)}}).ok,false);
});
