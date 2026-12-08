// Every book hint is additive, and a real bounded draft revision preserves the original elements.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join,basename} from 'node:path';
import {bookPlan} from './fixtures/book-plan.mjs';
import Gates from '../kit/book-gates/index.cjs';
import Repairs from '../kit/book-gates/repairs.cjs';
import {evaluate,requireBooks} from '../kit/book-gates/studio.mjs';
import {reviseDraft,planLaneChange} from '../kit/book-gates/revise.mjs';
import * as Notes from '../kit/studio/notes.mjs';
import R from '../kit/rules.cjs';
const removal = /\b(?:remov\w*|fewer|strip|drop|omit|delete|disable|leave .* out|take .* out|turn .* off)\b/i;
for (const hint of Repairs.all()) assert.doesNotMatch(hint,removal);
for (const b of Gates.load()) for (const r of b.rules) {
  assert.doesNotMatch(r.requires,removal);
  const [check,drifts] = r.check.split(':');
  for (const d of (drifts || '').split(',')) assert.doesNotMatch(Repairs.hint(check,d) || r.requires,removal);
}
const jobs = join(import.meta.dirname,'../jobs'); mkdirSync(jobs,{recursive:true});
const dir = join(jobs,'book-revision-'+process.pid);
const job = basename(dir), build = join(dir,'build');
mkdirSync(build,{recursive:true});
try {
  const p = bookPlan([{n:1,start:0,end:5,said:'Why two cameras?',fires:[{id:'entrance:rise',say:'two cameras'}]}]);
  // The agent supplied an invalid record on an actual moving element.
  const authored = p.books['edit-better'].decisions[0];
  authored.choice = 'Hold on the speaker through the two-camera question.';
  p.books['motion-design-toolkit'].decisions[0].choice = 'Looks good.';
  Notes.setPlan(job,p);
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'proof.mp4',in:0,out:5}],tail:0}));
  const original = {mode:7,start:0,end:1,text:'two cameras',entrance:'rise',layer:'behind'};
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify({flips:[original]}));
  const assets = {'fx.json':{effects:[{fx:'lean-in',start:0.1,end:1}]},'motion.json':{track:'push'}};
  for (const [name,value] of Object.entries(assets)) writeFileSync(join(dir,name),JSON.stringify(value));
  const result = reviseDraft({job});
  assert.ok(result.attempts <= 3 && result.changes.length);
  assert.deepEqual(result.open,[]);
  const flips = R.readCaptions(join(build,'captions.js')).flips;
  assert.deepEqual(flips[0],original); assert.equal(flips.length,2);
  for (const [name,value] of Object.entries(assets)) assert.deepEqual(JSON.parse(readFileSync(join(dir,name))),value);
  assert.deepEqual(Notes.read(job).plan.beats[0].fires,p.beats[0].fires);
  const saved = Notes.read(job).plan;
  assert.deepEqual(saved.books['edit-better'].decisions[0],authored);
  assert.ok(saved.books['motion-design-toolkit'].decisions.every(d=>d.choice!=='Looks good.'));
  saved.books['edit-better'].decisions = [];
  Notes.setPlan(job,saved);
  const cutFile = join(build,'cut.json'), cut = JSON.parse(readFileSync(cutFile));
  cut.inserts = [{file:'detail.png',at:2,dur:1,place:'top',brand:'Camera',fx:{in:'pop',motion:'push',out:'fade'},cutIn:{transition:'whip-pan'}}];
  writeFileSync(cutFile,JSON.stringify(cut));
  planLaneChange({job});
  const next = Notes.read(job).plan;
  assert.equal(next.books['edit-better'].decisions.length,0);
  assert.ok(next.books['grammar-of-the-edit'].decisions.some(d => d.at === 'cut/insert-in/2'));
  for (const at of ['move/2/insert-in:pop','move/2/insert-motion:push','move/3/insert-out:fade'])
    assert.ok(next.books['motion-design-toolkit'].decisions.some(d => d.at === at));
  assert.deepEqual(JSON.parse(readFileSync(cutFile)),cut);
  next.referenceComparison = true;
  Notes.setPlan(job,next);
  assert.ok(evaluate(job).some(f => f.measurement==='reference evidence'));
  writeFileSync(join(dir,'eye-refs.json'),JSON.stringify({ids:['kalylsfilms/DgX1p06g24W']}));
  for (const [height,direction] of [[100,'smaller'],[350,'larger']]) {
    const title = {kind:'title',start:1,end:2,text:'Two cameras',final:{x0:100,y0:200,x1:900,y1:200+height}};
    writeFileSync(join(build,'layout.json'),JSON.stringify({elements:[title]}));
    const flags = evaluate(job);
    assert.ok(flags.some(f=>f.book==='the-visual-story' && f.rule==='reference-rhythm' && f.measurement==='title-size' && f.what.includes(direction)));
    delete process.env.STUDIO_MODE;
    assert.doesNotThrow(()=>requireBooks(job,flags));
    process.env.STUDIO_MODE = 'gated';
    try { assert.throws(()=>requireBooks(job,flags),/reference-rhythm/); }
    finally { delete process.env.STUDIO_MODE; }
  }
} finally { rmSync(dir,{recursive:true,force:true}); }
