// Exercise the real cut tool, reel and review with an existing kit sound across silent and voiced footage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tools } from '../kit/hyperframes/tools.mjs';
import { plan, make, review } from '../kit/studio/cut-reel.mjs';
import { stamp } from '../kit/studio/wide-cut.mjs';
import { standalone } from '../kit/studio/cut-proof.mjs';
import H from '../kit/hyperframes/index.cjs';

const ok=['ffmpeg','ffprobe'].every(c=>spawnSync(c,['-version'],{stdio:'ignore'}).status===0);
const ff=args=>execFileSync('ffmpeg',['-v','error','-nostdin','-y',...args],{windowsHide:true});
const sound=file=>ff(['-i',file,'-vn','-ac','1','-ar','48000','-f','s16le','-']);
function peak(pcm,start,end){
  let max=0;
  for(let i=Math.round(start*48000);i<Math.round(end*48000);i++)max=Math.max(max,Math.abs(pcm.readInt16LE(2*i)));
  return max;
}
test('canvas preload advice catches render races and clears when managed by the engine',()=>{
  const html='<canvas></canvas><script>const img=new Image();img.decode();</script>';
  const warned=h=>H.contractNotes(h).some(n=>n.rule==='canvas-ready');
  assert(warned(html));assert(!warned(html+'<script>window.__hf.buildReady.foo=load()</script>'));
  assert(!warned('<canvas></canvas>'));
});
test('a missing cut allows the draft, but an unreadable cut cannot silently render the draft',t=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-unreadable-')),root=join(dir,'assets','hyperframes');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(root,{recursive:true});
  assert.equal(plan(dir),null);
  for (const bad of ['{"parts":[','null','{}']) {
    writeFileSync(join(root,'cut.json'),bad);
    assert.match(plan(dir).refuse,/cut\.json/);
    assert.throws(()=>make(dir),/cut\.json/);
  }
});
test('the continuous track crosses a cut once in both exports, ignores original scene sound and protects the last good plan',{skip:!ok},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-tracks-')),root=join(dir,'assets','hyperframes');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const wav=join(dir,'assets','click.wav'),manifest=join(root,'cut.json');
  mkdirSync(join(root,'renders'),{recursive:true});
  copyFileSync(fileURLToPath(new URL('../kit/sfx/click.wav',import.meta.url)),wav);
  const parts=[{composition:'one',at:0},{composition:'two',at:1}];
  for (const {composition:c,at} of parts) {
    mkdirSync(join(root,c));
    writeFileSync(join(root,c,'index.html'),'<div data-composition-id="'+c+'" data-duration="1" data-width="180" data-height="320"></div>');
    ff(['-f','lavfi','-i','color=c='+(at?'blue':'red')+':s=180x320:r=25:d=1',...(at?[]:['-i',wav,'-c:a','aac']),'-c:v','libx264',join(root,'renders',c+'-a1b2c3.mp4')]);
  }
  const cut=tools({root:()=>root}).find(t=>t.name==='hyperframes_cut');
  const audioTracks=[{file:'assets/click.wav',at:.976},{file:'assets/click.wav',at:1.7,from:0,seconds:.08,gainDb:-4}];
  await cut.direct({parts,audioTracks});
  assert.equal(plan(dir).audioTracks.length,2);
  const first=stamp(dir);
  await cut.direct({parts,audioTracks:[audioTracks[0]]});assert.notEqual(stamp(dir),first);
  await cut.direct({parts,audioTracks});
  const good=readFileSync(manifest,'utf8');
  writeFileSync(join(dir,'assets','list.wav'),"ffconcat version 1.0\nfile 'click.wav'\n");
  await assert.rejects(cut.direct({parts,audioTracks:[{file:'assets/list.wav',seconds:.08}]}),/whitelist|Invalid data/i);
  for(const bad of [[],[{file:'../click.wav'}],[{file:'assets/../click.wav'}],[{file:wav}],[{file:'assets/missing.wav'}],
    [{...audioTracks[0],at:1.99}],[{...audioTracks[0],from:.3}],[{...audioTracks[0],gainDb:99}]])
    await assert.rejects(cut.direct({parts,audioTracks:bad}));
  assert.equal(readFileSync(manifest,'utf8'),good);
  const reel=make(dir), phone=join(review(dir,{env:{}}).dir,'video.mp4');
  const proof=standalone(dir);
  assert.equal(proof.cut.fps,25);assert.deepEqual(proof.canvas,[180,320]);
  proof.compare(reel,(valid,msg)=>assert(valid,msg));
  const stale=()=>{
    const failures=[];
    standalone(dir).compare(reel,(valid,msg)=>{if(!valid) failures.push(msg);});
    assert.equal(failures.length,1);assert.match(failures[0],/Audio mix has changed/);
  };
  await cut.direct({parts,audioTracks:[audioTracks[0],{...audioTracks[1],gainDb:-6}]});
  stale();
  await cut.direct({parts});stale();
  await cut.direct({parts,audioTracks});
  const original=readFileSync(wav),changed=Buffer.from(original);
  changed[changed.length-1]^=1;
  writeFileSync(wav,changed);stale();
  writeFileSync(wav,original);standalone(dir).compare(reel,(valid,msg)=>assert(valid,msg));
  const errors=[];
  proof.compare(join(root,'renders','one-a1b2c3.mp4'),(valid,msg)=>{if(!valid) errors.push(msg);});
  assert(errors.some(e=>e.includes('different picture')),'reject a missing second scene');
  for(const file of [reel,phone]){
    const pcm=sound(file);
    assert(peak(pcm,0,.7)<100,'an original scene clip leaked through');
    assert(peak(pcm,.96,1)>100 && peak(pcm,1,1.08)>100,'missing sound around the cut');
    assert(peak(pcm,1.25,1.55)<100 && peak(pcm,1.69,1.8)>100,'wrong placement');
    assert.equal(+execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',file],{encoding:'utf8'}).trim(),50);
  }
  rmSync(wav);assert.match(plan(dir).refuse,/missing audio/i);
  assert.throws(()=>make(dir),/missing audio/i);assert(!existsSync(join(dir,'reel-v2.mp4')));
  rmSync(join(root,'two','index.html'));
  assert.match(plan(dir).refuse,/incomplete/,'a broken full cut cannot fall through to the old draft');
});
