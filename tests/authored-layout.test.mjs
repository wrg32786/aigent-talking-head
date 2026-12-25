// In: authored list positions, a saved brush title and conflicting layout passes.
// Out: unchanged ink placement, inherited typography and an advisory disagreement.
import { left } from './fixtures/tools.cjs';
import assert from 'node:assert/strict';
import authored from '../kit/authored-layout.cjs';
import edits from '../kit/card-edits.cjs';
import look from '../kit/look.cjs';
import exportsKit from '../kit/exports.cjs';
import rules from '../kit/rules.cjs';
import moves from '../kit/title-moves.cjs';
import wordEdits from '../kit/word-edits.cjs';
import scenes from '../kit/scenes.cjs';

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
assert.deepEqual(wordEdits.validate({titles:[{say:'WE SAVED',size:210,place:'center',y:450}]}).errs,[]);
const chest={...pinned,layer:'behind',place:'chest'};
assert.deepEqual(rules.placeBehind({flips:[chest]},{}),[]);
assert.equal(chest.place,'chest');
assert.deepEqual(moves.give({flips:[pinned,{...pinned,start:3,end:4}]},{moves:1,low:1}),[]);
const safe={x0:0,y0:0,x1:1080,y1:1920};
assert.equal(authored.fixed(pinned),true);
assert.equal(authored.fixed({mode:7,pinned:true}),true);
const conflict=authored.warnings([{...pinned,build:'built-list'}],[{a:0,b:2,items:['SAVED','WE']}],[],{words:[]},safe);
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
const box={x0:70,x1:220,y0:60,y1:180};
assert.deepEqual(authored.lockBounds(pinned,[1],()=>[{w:'SAVED',box}],q=>q.box),box);
const withMargin=authored.warnings([pinned],[],[],{words:[{at:0,w:'SAVED',box:[-.1,0,.4,.2]}]},safe);
assert.equal(withMargin.length,1);
assert.deepEqual(pinned,original);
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
    if(result.status!==0 && /Operation not permitted|socket.*denied/i.test(result.stderr||''))left('Chrome canvas unavailable in this sandbox');
    else{
      assert.equal(result.status,0,'Could not draw the authored title fixture');
      const row=JSON.parse(fs.readFileSync(path.join(dir,'layout.json'))).elements.find(x=>x.text===flip.text);
      const b=row.final;
      assert.ok(Math.abs((b.x0+b.x1)/2-1080*.47)<2);
      assert.ok(Math.abs((b.y0+b.y1)/2-1920*.21)<2);
      assert.ok(Math.abs(b.x1-b.x0-1080*.62)<2);
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}else left('no Chrome to draw the authored title with');

// An authored position, layer or face survives the script classifier, even on a list.
const {guard} = await import('../kit/script-sense/index.cjs').then(m => m.default);
for (const style of [{at:[0.4,0.2]}, {layer:'behind'}, {font:'accent'}]) {
  const title = {say:'salt', effect:['titleBuild:cluster'], words:[{word:'salt', ...style}]};
  assert.deepEqual(guard([title], [{said:'salt, pepper and oil', class:'list'}]).titles,[title]);
}
const {tidy} = await import('../kit/studio/beat-plan.mjs');
const beat = {n:1, fires:['titleBuild:cluster','transition:torn-paper','graphic:app-label'].map(id=>({id}))};
assert.deepEqual(tidy([beat]), [{beat:1,id:'graphic:app-label'}]);
assert.deepEqual(beat.fires.map(f=>f.id), ['titleBuild:cluster','transition:torn-paper']);
