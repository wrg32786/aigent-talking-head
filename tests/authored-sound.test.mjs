// Compile authored pack cues and apply them through the draft/rebuild entry point.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {author} from '../kit/studio/authored-plan.mjs';
import {editsOf} from '../kit/studio/beat-plan.mjs';
import Words from '../kit/word-edits.cjs';
import {eventsOf, creditsFor} from '../kit/studio/storyboard-export.mjs';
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
  // a plan whose sounds are word edits: the one taken out there stays out
  writeFileSync(join(job,'notes.json'),JSON.stringify({plan:{...plan,soundsIn:true}})); Words.applyToBuild(build);
  assert.deepEqual(JSON.parse(readFileSync(join(build,'cut.json'))).sfxHits.map(h=>h.id),['05-whoosh-fast']);
});

test('a sound the render moved onto the beat keeps its plan credit, inside the beat window only', () => {
  // take 2 v8: the plan put the glitch at 1.92 s, beat sync moved it to 1.8576 s, and the storyboard hid behind
  // "add a placement for SFX 15-glitch-digital-a at 1.8576 s" until a new draft
  const credit = {skill:'kit/type-sense/index.cjs',why:'Mark the change.',source:'transition:slats'};
  const placements = [{kind:'SFX',id:'sfx:15-glitch-digital-a',at:1.92,...credit},{kind:'SFX',id:'sfx:15-glitch-digital-a',at:2.4,...credit}];
  const ev = at => ({kind:'SFX',id:'15-glitch-digital-a',start:at,at});
  assert.equal(creditsFor(ev(1.8576),null,placements,new Set()).length,0,'off the beat sync, a moved sound is not the planned one');
  const used = new Set(), a = creditsFor(ev(1.8576),null,placements,used,0.12), b = creditsFor(ev(2.45),null,placements,used,0.12);
  assert.equal(a.length,1); assert.ok(used.has(placements[0]),'the nearest placement, 1.92 s');
  assert.equal(b.length,1); assert.ok(used.has(placements[1]),'the next sound takes the one left, 2.4 s');
  assert.equal(creditsFor(ev(1.6),null,placements,new Set(),0.12).length,0,'further than the window: still asks for a placement');
});

test('an id as the catalogs give it is the same as its bare name, and an unknown one is still refused', () => {
  const v = Words.validate({ cuts: [{ say: 'here', transition: 'transition:zoom-blur' }], sounds: [{ say: 'here', id: 'sfx:05-whoosh-fast' }], effects: [{ say: 'here', effect: 'effect:slow-push' }] });
  assert.deepEqual(v.errs, []); assert.deepEqual([v.edits.cuts[0].transition, v.edits.sounds[0].id, v.edits.effects[0].effect], ['zoom-blur', '05-whoosh-fast', 'slow-push']);
  assert.match(Words.validate({ cuts: [{ say: 'here', transition: 'transition:none-such' }] }).errs[0], /no transition none-such/); assert.match(Words.validate({ cuts: 'x' }).errs[0], /cuts must be a list/);
});
