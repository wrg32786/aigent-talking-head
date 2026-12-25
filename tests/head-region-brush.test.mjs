// Measure the editor's draft and source geometry, and verify the rendered title keeps its ink centre.
import { left } from './fixtures/tools.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {headRegion} from '../kit/studio/head-region.mjs';
import {eventsOf} from '../kit/studio/storyboard-export.mjs';
import {findChrome} from '../kit/chrome.mjs';
import Words from '../kit/word-edits.cjs';
import Placing from '../kit/placing.cjs';
import Layout from '../kit/authored-layout.cjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(),'studio-head-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir = join(root,'jobs','test'), build = join(dir,'build');
  mkdirSync(build,{recursive:true});
  return {root,dir,build};
}
const region = {head:[320,420,720,890],shoulders:[150,890,920,1120]};
test('draft geometry reads a signature-matched mask and source measurements use the selected backend',async t=>{
  const {root,dir,build} = fixture(t), cut = {segs:[{file:'take.mp4',in:0,out:2}]};
  writeFileSync(join(build,'cut.json'),JSON.stringify(cut));
  writeFileSync(join(build,'placing.json'),JSON.stringify({sig:Placing.pictureSig(cut,build,{}),face:{
    fps:2,zones:[[320,600,720,890,420],null],regions:{0:region}}}));
  const draft = await headRegion(dir,[],{times:[0,.5]});
  assert.deepEqual(draft.samples[0],{...region,at:0,source:'person mask'});
  assert.equal(draft.samples[1].head,null);
  writeFileSync(join(root,'take.mp4'),'fixture');
  const prev = process.env.STUDIO_CLOUD;
  t.after(()=>{if(prev===undefined) delete process.env.STUDIO_CLOUD; else process.env.STUDIO_CLOUD=prev});
  process.env.STUDIO_CLOUD='modal';
  const src = await headRegion(dir,['take.mp4'],{times:[1],take:1},async(stage,backend,file,out,opts)=>{
    assert.deepEqual([stage,backend,file,opts],['head_region','modal',join(root,'take.mp4'),{times:[1]}]);
    writeFileSync(out,JSON.stringify([{at:1,...region}]));
  });
  assert.deepEqual(src.samples,[{at:1,...region}]);
  assert.equal(src.clock,'source take 1');
});
function title() {
  const caps = {flips:[],authoredPlan:true,titleLayer:'behind',faceTrack:{fps:2,zones:Array(4).fill([320,600,720,890,420])}};
  Words.applyCaptions(caps,{...Words.EMPTY(),titles:[{say:'FIELD',size:190,y:760,place:'above',layer:'behind'}]},[{word:'FIELD',start:0,end:1}],[],true);
  return caps;
}
test('behind title retains authored size and ink centre, and each title has its own measured overlap or unknown',()=>{
  const f=title().flips[0];
  assert.equal(Layout.fixed(f),true);
  assert.equal(f.size,190);
  assert.equal(Layout.titleLock(f,{x0:0,x1:1080}).at[1],760/1920);
  const flips=[f,{...f,text:'OTHER'},{...f,start:2}];
  const shots=[{t:.8,shows:{titleOverlaps:[{start:0,text:f.text,overlap:true},{start:0,text:'OTHER',overlap:false}]}}];
  const events=eventsOf({flips,cut:{},cuts:[],effects:[],shots});
  assert.deepEqual(events.map(e=>e.headOverlap),[true,false,null]);
  assert.deepEqual(events[0].sampledAt,[.8]);
});
test('Chrome places the ink over the tracked head at the explicit y and scales it with size',t=>{
  try {findChrome()} catch {return t.skip('Chrome unavailable')}
  const {build} = fixture(t), caps=title(), widths=[];
  for(const size of [100,190]){
    caps.flips[0].size=size;
    writeFileSync(join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify(caps)+';');
    writeFileSync(join(build,'cut.json'),'{"segs":[]}');
    const draw=spawnSync(process.execPath,[resolve('kit/render.mjs'),'1.5'],{cwd:build,
      env:{...process.env,BOXES_AT:'0.9',TEXTCHECK:'0',FACECHECK:'0'},encoding:'utf8'});
    assert.equal(draw.status,0,'title fixture canvas measurement failed');
    const {final:b}=JSON.parse(readFileSync(join(build,'layout.json'))).elements.find(e=>e.kind==='title');
    assert.ok(Math.abs((b.y0+b.y1)/2-760)<2);
    widths.push(b.x1-b.x0);
  }
  assert.ok(widths[1]>1.7*widths[0]);
  if(!Placing.ready()){left('the effects are not set up (npm run effects:setup)');return;}
  const draw=spawnSync(process.execPath,[resolve('kit/render.mjs'),'1.5','0.9'],{cwd:build,
    env:{...process.env,STILLS_LAYERS:'1',FRAMECHECK:'1',STORYBOARD_TITLE_INK:'1',SHOWN:'0',TEXTCHECK:'0',FACECHECK:'0'},encoding:'utf8'});
  assert.equal(draw.status,0,'could not sample the behind-title layer');
  const {titleInk}=JSON.parse(readFileSync(join(build,'framecheck.json')))[0];
  assert.equal(titleInk.length,1);
  const shot={titleInk,picture:resolve('showcase/source/presenter.jpg'),behind:join(build,'stills-titles','t0.90.png'),out:join(build,'composed.jpg')};
  writeFileSync(join(build,'samples.json'),JSON.stringify({shots:[{...shot,headBox:{x0:320,x1:720,y0:400,y1:890}},
    {...shot,headBox:{x0:320,x1:720,y0:10,y1:100}},shot]}));
  const sampled=spawnSync(Placing.FXPY,['-c',[
    'import json,numpy as np,sys','sys.path.insert(0,sys.argv[1])','import outline',
    'outline.person=lambda: lambda frame: np.ones(frame.shape[:2],bool)',
    'outline.compose(json.load(open(sys.argv[2])))'].join('\n'),resolve('kit'),join(build,'samples.json')],{encoding:'utf8'});
  assert.equal(sampled.status,0,'could not measure fixture title pixels');
  const [over, clear, untracked] = JSON.parse(sampled.stdout);
  assert.equal(over.titles[0].words[0].word,'FIELD');
  assert.ok(over.titles[0].words[0].hidden > 0);
  assert.ok(over.titles[0].words[0].coveredBy.head > 0);
  assert.deepEqual([over.titles[0].overlap,clear.titles[0].overlap],[true,false]);
  assert.equal(typeof untracked.titles[0].overlap,'boolean','the current still supplies a missing tracked head');
});
test('the local mask stage measures a head and shoulders on a fixture photograph',async t=>{
  if(!Placing.ready())return t.skip('mask reader unavailable');
  const {dir}=fixture(t);
  const {local}=await import('../kit/cloud/local.mjs');
  const r=await headRegion(dir,[resolve('showcase/source/presenter.jpg')],{take:1,times:[0]},(name,choice,src,out,opts)=>local(name,src,out,opts,{...process.env,PYTHON:Placing.FXPY}));
  assert.ok(r.samples?.[0]?.head,r.why || 'presenter not found');
  const {head,shoulders}=r.samples[0];
  assert.ok(shoulders && shoulders[2]-shoulders[0]>head[2]-head[0]);
});

test('redrawing after replacing the take invalidates the sampled overlap even with identical edits', async t => {
  const {build} = fixture(t);
  const {sigOf,saved} = await import('../kit/studio/board-preview.mjs');
  const take = join(build,'take.mp4'), cache = join(build,'storyboard');
  mkdirSync(cache);
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'take.mp4',in:0,out:1}]}));
  writeFileSync(take,'first take');
  writeFileSync(join(cache,'previews.json'),JSON.stringify({sig:sigOf(build),shots:[{file:take,shows:{titleOverlaps:[{overlap:true}]}}]}));
  assert.ok(saved(build));
  writeFileSync(take,'replacement take');
  assert.equal(saved(build),null);
});

test('both versions of a redrawn behind-head title report measured overlap',async t=>{
  if (!Placing.ready() || spawnSync('ffmpeg',['-version']).status!==0) return t.skip('presenter mask and ffmpeg required');
  try { findChrome(); } catch { return t.skip('Chrome required'); }
  const {execFileSync}=await import('node:child_process');
  const {saved}=await import('../kit/studio/board-preview.mjs');
  const {build}=fixture(t), board=join(build,'storyboard');
  mkdirSync(board);
  execFileSync('ffmpeg',['-loglevel','error','-loop','1','-i',resolve('showcase/source/presenter.jpg'),'-vf','scale=270:480','-t','2','-threads','1',join(build,'take.mp4')]);
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'take.mp4',in:0,out:2}],tail:0}));
  writeFileSync(join(board,'cards.json'),JSON.stringify([{n:1,start:0,end:2}]));
  const caps=title(), signatures=[];
  for (const text of ['FIRST','REVISED']) {
    Object.assign(caps.flips[0],{start:0,end:2,text});
    writeFileSync(join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify(caps));
    assert.equal(saved(build),null);
    execFileSync(process.execPath,[resolve('kit/studio/board-preview.mjs'),build],{timeout:115000,stdio:'pipe'});
    const preview=saved(build);
    signatures.push(preview.sig);
    assert.ok(preview.shots.some(s=>s.shows.titleOverlaps?.some(x=>x.text===text && typeof x.overlap==='boolean')),text);
  }
  assert.notEqual(...signatures);
});
