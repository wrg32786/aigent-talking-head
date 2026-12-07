// In: authored list positions, a saved brush title and conflicting layout passes.
// Out: unchanged ink placement, inherited typography and an advisory disagreement.
import assert from 'node:assert/strict';
import authored from '../kit/authored-layout.cjs';
import edits from '../kit/card-edits.cjs';
import look from '../kit/look.cjs';
import exportsKit from '../kit/exports.cjs';
import scenes from '../kit/scenes.cjs';
import block from '../kit/speech-block.cjs';
import layout from '../kit/reading-layout.cjs';
import handoff from '../kit/title-handoff.cjs';
import clearance from '../kit/word-clearance.cjs';

const source={mode:7,start:0,end:2,text:'WE SAVED',key:'SAVED',keyFont:'accent',size:210,
  lock:{at:[.35,.47],width:.55},build:'word',phrase:true};
const caps={flips:[structuredClone(source)]};
const patch=edits.validate({titles:{add:[{start:0,end:2,text:'WE SAVED'}]}}).edits;
edits.apply(caps,patch);
const saved=structuredClone(caps.flips);
edits.apply(caps,patch);
assert.deepEqual(caps.flips,saved);
const f=caps.flips[0];
assert.equal(f.keyFont,'accent');assert.equal(f.key,'SAVED');assert.equal(f.size,210);
assert.deepEqual(f.lock,source.lock);
const pinned={...f,build:'pile',each:[{i:0,at:[.31,.42],size:172},{i:1,at:[.70,.32],size:190,font:'protest-revolution'}]};
const original=structuredClone(pinned);
block.prepare([pinned],{0:{items:[['WE'],['SAVED']],times:[1,1.5],end:1.8}});
assert.deepEqual(pinned,original);
const conflict=authored.disagreements([pinned],{0:{items:[['SAVED'],['WE']]}});
assert.ok(conflict.some(note=>note.what.includes('order')));
assert.deepEqual(pinned,original);
const glyphs=['WE','SAVED'].map((txt,i)=>({txt,i,key:true,x:0,y:0,w:50,size:48,track:0}));
authored.settle(glyphs,pinned,(k,s)=>({asc:s*.75,desc:s*.1,w:s*k.txt.length*.4}),Number);
for(const [i,g] of glyphs.entries()){
  const e=pinned.each[i];
  assert.equal(g.size,e.size);
  assert.ok(Math.abs((g.box[0]+g.box[2])/2-e.at[0]*1080)<.01);
  assert.ok(Math.abs((g.box[1]+g.box[3])/2-e.at[1]*1920)<.01);
}
const box={x0:70,x1:220,y0:60,y1:180}, c=[0,2,f.text,7,pinned];
const x={s:0,e:2,c,kind:'title',raw:box,box,xf:{s:1.8,cx:50,cy:50,dx:60,dy:40},fixed:authored.fixed(pinned),hide:[]};
const xf=structuredClone(x.xf);
const measure=()=>[{w:'SAVED',box:{...box,h:120,w:150}}];
handoff.align([x],box,()=>box);
const shared={layout:new Map(),measure,inkBox:q=>q.box,head:()=>box,safe:box,last:2,xfBox:()=>box,subject:()=>[box],panels:[],full:[],ground:()=>null};
clearance.place([x],{...shared,offset:()=>({dx:50,dy:100})});
layout.place([x],[{at:0,kind:'label',grid:[]}],shared);
assert.deepEqual(x.xf,xf);assert.deepEqual(x.hide,[]);
const words=look.wordsOf({fontRoles:{hero:'alumni-sans',accent:'protest-revolution'},titleRoles:{caps:['hero'],pair:{key:'#e6b043',over:'#d54638'}}},{});
const page=scenes.page({mode:39,wordEdit:true,html:'<span>Score</span><span class="brush">again</span>'},null,words);
for(const str of ['Protest Revolution','Alumni Sans','@font-face','#e6b043','font-size:clamp','uppercase'])assert.ok(page.includes(str),str);
assert.ok(!page.includes('text-stroke:1'));
assert.equal(authored.row({authoredWarnings:[{at:1,word:'SAVED'}]}).ok,false);
console.log('Authored placement and replacement title look passed');

// Run the complete preview layout, including passes that only exist on the canvas.
const {findChrome}=await import('../kit/chrome.mjs');
const {spawnSync}=await import('node:child_process');
const fs=await import('node:fs'),path=await import('node:path'),{tmpdir}=await import('node:os');
let chrome;
try{chrome=findChrome();}catch{}
if(chrome){
  const dir=fs.mkdtempSync(path.join(tmpdir(),'studio-authored-'));
  try{
    const flip={mode:7,text:'FIELD NOTES',key:'FIELD NOTES',build:'cluster',phrase:true,
      start:0,end:1.5,lock:{at:[.47,.21],width:.62},words:[[0,.4,'FIELD'],[.4,1,'NOTES']]};
    const heads=Array(24).fill([330,520,750,1000]);
    fs.writeFileSync(path.join(dir,'captions.js'),'window.CAPTIONS='+JSON.stringify({
      flips:[flip,{mode:0,start:.65,end:1.5,text:'in the field'}],captionStyle:'classic',
      exportFrame:exportsKit.frameOf('reels'),faceTrack:{fps:12,zones:heads}})+';');
    fs.writeFileSync(path.join(dir,'cut.json'),JSON.stringify({segs:[]}));
    const result=spawnSync(process.execPath,[path.resolve('kit/render.mjs'),'1.5'],{
      cwd:dir,env:{...process.env,BOXES_AT:'1',TEXTCHECK:'0',FACECHECK:'0'},encoding:'utf8'});
    if(result.status!==0 && /Operation not permitted|socket.*denied/i.test(result.stderr||''))console.log('Chrome canvas unavailable in this sandbox');
    else{
      assert.equal(result.status,0,'Could not draw the authored title fixture');
      const row=JSON.parse(fs.readFileSync(path.join(dir,'layout.json'))).elements.find(x=>x.text===flip.text);
      const b=row.final;
      assert.ok(Math.abs((b.x0+b.x1)/2-1080*.47)<2);
      assert.ok(Math.abs((b.y0+b.y1)/2-1920*.21)<2);
      assert.ok(Math.abs(b.x1-b.x0-1080*.62)<2);
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
