// Compile authored pack cues and apply them through the draft/rebuild entry point.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {author} from '../kit/studio/authored-plan.mjs';
import {editsOf} from '../kit/studio/beat-plan.mjs';
import Words from '../kit/word-edits.cjs';
import {eventsOf} from '../kit/studio/storyboard-export.mjs';
import Sounds from '../kit/sfx-plan.cjs';

test('the shutter on a word and the timed whoosh on a seam survive a rebuild at their peaks', t => {
  const job = mkdtempSync(join(tmpdir(),'sound-')), build = join(job,'build');
  t.after(() => rmSync(job,{recursive:true,force:true}));
  mkdirSync(build);
  const cutFile = join(build,'cut.json');
  writeFileSync(cutFile,JSON.stringify({segs:[{file:'a',in:0,out:2},{file:'b',in:0,out:3,transition:'slats'}]}));
  writeFileSync(join(build,'words.json'),JSON.stringify({a:[[1,1.5,'here']]}));
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS={"flips":[]};');
  const credit = {skill:'kit/type-sense/index.cjs',why:'Mark the change.',source:'transition:slats'};
  const line = {n:1,start:0,end:5,said:'here',...credit};
  const fires = [{id:'sfx:17-camera-shutter',say:'here',...credit}];
  const placements = [{kind:'SFX',id:'sfx:05-whoosh-fast',at:2,...credit},{kind:'SFX',id:'17-camera-shutter',at:1,...credit}];
  const plan = author([line],null,{beats:[{...line,fires,placements}]},editsOf);
  Words.write(job,editsOf(plan));
  for (let i=0;i<2;i++) {
    Words.applyToBuild(build);
    const cut = JSON.parse(readFileSync(cutFile));
    assert.deepEqual(cut.sfxHits.map(h => [h.id,h.t]),[['17-camera-shutter',1],['05-whoosh-fast',2]]);
    const events = eventsOf({cut,flips:[],cuts:[],effects:[]});
    for (const e of events) assert.equal(e.start,e.at-Sounds.lookup(e.id).hit);
  }
  Words.write(job,Words.EMPTY());
  assert.ok(Words.applyToBuild(build).length);
  assert.deepEqual(JSON.parse(readFileSync(cutFile)).sfxHits,[]);
});

test('a transition-owned sound follows the actual seam and an older plan recovers its saved timed cue',t=>{
  const job=mkdtempSync(join(tmpdir(),'seam-sound-')),build=join(job,'build');
  t.after(()=>rmSync(job,{recursive:true,force:true}));
  mkdirSync(build);
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'camp',in:0,out:2},{file:'field',in:0,out:2}]}));
  writeFileSync(join(build,'words.json'),JSON.stringify({field:[[.1,.4,'field']]}));
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS={"flips":[]};');
  const credit={skill:'kit/type-sense/index.cjs',why:'Land on the change.',source:'transition:slats'};
  const beat={n:1,start:0,end:4,said:'field',...credit,fires:[{id:'transition:slats',say:'field',fields:{sfx:'05-whoosh-fast'},...credit}],
    placements:[{kind:'SFX',id:'sfx:17-camera-shutter',at:3,...credit}]};
  const plan=author([beat],null,{beats:[beat]},editsOf);
  writeFileSync(join(job,'notes.json'),JSON.stringify({plan}));
  Words.write(job,{...editsOf(plan),sounds:[]});
  Words.applyToBuild(build);
  const cut=JSON.parse(readFileSync(join(build,'cut.json')));
  assert.deepEqual(cut.sfxHits.map(h=>[h.id,h.t]),[['17-camera-shutter',3],['05-whoosh-fast',2]]);
});
