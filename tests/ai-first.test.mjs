// Exercise the default editor workflow against local artifacts without launching Studio or rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as C from '../kit/studio/core.mjs';
import { libraryTools, effectsIndex, effectDetail, skillIndex, skillText } from '../kit/studio/editor-library.mjs';
import { consultation, record } from '../kit/studio/consulted.mjs';
import { prepareBoard } from '../kit/studio/storyboard-export.mjs';
import { renderApproved } from '../kit/studio/render-tools.mjs';
import { author } from '../kit/studio/authored-plan.mjs';
import { editsOf } from '../kit/studio/beat-plan.mjs';
import { requireBooks } from '../kit/book-gates/studio.mjs';
import * as SBR from '../kit/studio/sb-ready.mjs';
import { agentStatus } from '../kit/setup.mjs';
import Rules from '../kit/rules.cjs';
import Words from '../kit/word-edits.cjs';
import {excerptRanges} from '../kit/studio/approved-excerpt.mjs';
import Cloud from '../kit/cloud/index.cjs';
import TransitionSounds from '../kit/transition-sounds.cjs';
import Logo from '../kit/logo-tile.cjs';

delete process.env.STUDIO_MODE;
const collect = (index, query = {}) => {
  const all = [];
  let offset = 0;
  do {
    const p = index({ ...query, offset, limit: 37 });
    all.push(...p.items);
    offset = p.next;
  } while (offset !== null);
  return all;
};

test('every catalog effect has a searchable index entry, use guidance and full options', () => {
  const catalog = JSON.parse(readFileSync(new URL('../effects/catalog.json', import.meta.url))).effects;
  const entries = new Map(collect(effectsIndex).map(x => [x.id,x]));
  for (const e of catalog) {
    const id = 'effect:'+e.name;
    assert.ok(entries.get(id)?.how && entries.get(id)?.when, id);
    assert.deepEqual(effectDetail(id).options,e.options);
  }
  const ids = new Set(collect(skillIndex).map(x => x.id));
  for (const id of ['skills/aigent-studio/SKILL.md','video-ai-skills/in-the-blink-of-an-eye/SKILL.md','kit/motion/library.cjs','kit/presets/cinematic.json']) {
    assert.ok(ids.has(id),id);
    assert.ok(skillText({id}).text.length);
  }
  assert.equal(libraryTools.length,4);
});

test('the author controls repeat cues, absence of a CTA and title entrance', () => {
  const lines = ['How does it work','How does it work'].map((said,i) => ({n:i+1,said,start:i*2,end:i*2+2}));
  const credit = {skill:'video-ai-skills/designing-with-type/SKILL.md',source:'transition:cut',why:'Keep focus on the question.'};
  const input = {skills:[credit.skill],beats:[{n:1,...credit},{n:2,...credit,
    fires:[{...credit,id:'sfx:01-cinematic-hit-a',say:'work',why:'Underline the second question.'}]}]};
  const plan = author(lines,null,input,editsOf);
  assert.deepEqual(plan.beats[0].fires,[]);
  assert.equal(editsOf(plan).sounds[0].nth,2);
  const cut = {segs:[{in:0,out:4,file:'take'}]};
  Words.applyCut(cut,editsOf(plan),[{word:'work',start:1,end:1.5},{word:'work',start:3,end:3.5}]);
  assert.equal(cut.sfxHits[0].t,3);
  const [title] = Rules.resolveTitles({authoredPlan:true, flips:[{mode:7,start:1,end:2,place:'face',text:'work'}]},cut);
  assert.equal(title.entrance,'none');
  assert.equal(title.layer,'behind');
  assert.equal(title.flicker,false);
});

test('research nudges, exported stills, advisory findings and current-board approval', t => {
  const root = mkdtempSync(join(tmpdir(),'editor-'));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const s = {job:'demo',drafted:{at:2},reference:{queue:[{id:3,status:'ready'}]}};
  const dir = join(root,'jobs',s.job);
  mkdirSync(dir,{recursive:true});
  const skill = 'video-ai-skills/designing-with-type/SKILL.md';
  const card = {n:1,said:'Three',start:0,end:1,previews:[{at:.5,file:'frame.jpg'}],problems:[{check:'book',what:'score below threshold',at:.4}]};
  const board = {ready:true,cards:[card],changedAt:2,events:[{kind:'title',id:'7',text:'Three',start:0,end:1}]};
  const credit = {skill,source:'3@0.5',why:'Keep the speaker in front.'};
  const plan = {authored:true,at:1,skills:[skill],beats:[{...card,...credit,fires:[{...credit,say:'Three',id:'titleLayer:behind'}]}]};
  const prepare = () => prepareBoard(root,s,board,plan,{publish:true});
  assert.ok(prepare().missing.length >= 3);
  const workflow = 'skills/aigent-studio/SKILL.md';
  assert.ok(consultation(dir,{...plan,skills:[workflow],beats:[{...card,...credit,skill:workflow,fires:[{...credit,skill:workflow}]}]}).missing.some(x => x.includes('craft skill')));
  record(dir,'studio_read_skill',{id:skill},{id:skill,text:'Editing.'});
  record(dir,'studio_effect_index',{q:'behind'},{});
  record(dir,'studio_effect_index',{},{total:1,items:[{}]});
  record(dir,'studio_get_reference_teardown',{id:3},{teardown:null});
  assert.ok(prepare().missing.some(r=>r.includes('reference 3')));
  record(dir,'studio_get_reference_teardown',{id:3},{teardown:{extracted:{shots:1}}});
  assert.equal(prepare().presentedAt,undefined);
  writeFileSync(join(root,'frame.jpg'),Buffer.from([255,216,255,217]));
  const b = prepare();
  assert.ok(b.presentedAt);
  assert.equal(prepare().presentedAt,b.presentedAt);
  const manifest = JSON.parse(readFileSync(b.exported.json));
  assert.deepEqual(manifest.consulted.map(x=>x.kind),['skill','effects','effects','reference']);
  assert.deepEqual(manifest.cards[0].events[0].attributions,[plan.beats[0].fires[0]]);
  assert.match(readFileSync(b.exported.markdown,'utf8'),/What I consulted/);
  assert.deepEqual(readFileSync(join(dir,'storyboard',manifest.cards[0].stills[0].file)),readFileSync(join(root,'frame.jpg')));
  assert.ok(SBR.gateMessage(null));
  assert.ok(SBR.gateMessage(SBR.summary(root,s.job,b.cards)));
  SBR.setReady(root,s.job,b.cards[0],true);
  assert.equal(SBR.gateMessage(SBR.summary(root,s.job,b.cards)),null);
  plan.beats[0].fires[0].why='Let the speaker own the count.';
  assert.ok(SBR.gateMessage(SBR.summary(root,s.job,prepare().cards)));
});

test('a plan change reopens only the cards it changed, not every sign-off', t => {
  mkdirSync(join(C.ROOT,'jobs'),{recursive:true});
  const dir = mkdtempSync(join(C.ROOT,'jobs','ai-first-signoff-')), job = dir.split(/[\\/]/).pop();
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  // prepareBoard gives every card the board-wide revision; a resubmit changes it for all 19 cards when 2 changed (Will 12-10)
  const card = (n, why, revision) => ({ n, start: n * 2, end: n * 2 + 2, said: 'line ' + n, revision, plain: 'plain ' + n, choices: [{ why }], placements: [], events: [], captions: [], cuts: [] });
  for (const c of [card(1, 'count', 'r1'), card(2, 'pause', 'r1')]) SBR.setReady(C.ROOT, job, c, true);
  assert.deepEqual(SBR.status(C.ROOT, job, [card(1, 'count', 'r2'), card(2, 'a longer pause', 'r2')]).map(x => x.ready), [true, false]);
  assert.deepEqual(SBR.status(C.ROOT, job, [card(1, 'count', 'r3'), card(2, 'pause', 'r3')]).map(x => x.ready), [true, true], 'a revision alone reopens nothing');
});

test('a failing set of book scores remains available to the editor', t => {
  mkdirSync(join(C.ROOT,'jobs'),{recursive:true});
  const dir = mkdtempSync(join(C.ROOT,'jobs','ai-first-score-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const scores = requireBooks(dir.split('/').pop());
  assert.equal(scores.card.pass,false);
  assert.ok(scores.flags.length);
});

test('the renderer session owns cloud status even if the MCP child has a different setup', async () => {
  const previous = process.env.STUDIO_CLOUD;
  process.env.STUDIO_CLOUD = 'modal';
  try { assert.equal(Cloud.status('/missing/python-for-this-test').mode,'modal'); }
  finally { if (previous === undefined) delete process.env.STUDIO_CLOUD; else process.env.STUDIO_CLOUD = previous; }
  const mode = 'modal', configured = true, on = true;
  const result = await agentStatus(async path => {
    assert.equal(path,'/api/setup?agent=1');
    return {cloud:{mode,configured,on}};
  }, () => assert.fail('unexpected MCP-side probe'));
  assert.deepEqual(result.cloud,{mode,configured,on});
  const fresh = C.defaultState();
  assert.equal(fresh.pack, null);
  assert.equal(fresh.reference.mode, 'off');
  assert.equal(fresh.finish.from, 'take');
  const selected = C.defaultState();
  selected.reference.extracted = {pack:'cinematic', captionStyle:'kinetic'};
  C.applyPatch(selected, {pack:'magazine', reference:{mode:'recreate'}});
  assert.equal(selected.pack, 'magazine');
  assert.deepEqual(selected.picks, {});
  const {args} = C.compose(C.defaultState());
  assert.ok(!args.includes('--brain'));
  assert.ok(args.includes('--no-punch'));
  assert.ok(args.includes('behind'));
});

test('brand art uses rounded clipping, depth and a light gradient across the mark', () => {
  const ops = [], stops = [];
  const ctx = new Proxy({}, {get(_t,k) {
    if(k==='createLinearGradient') return () => ({addColorStop:(t,color)=>stops.push([t,color])});
    return (...a) => ops.push([k,...a]);
  },set(_t,k,v){ops.push([k,v]);return true;}});
  Logo.drawPlate(ctx,{naturalWidth:100,naturalHeight:100},100);
  assert.ok(ops.find(x=>x[0]==='roundRect')[5]>0);
  assert.ok(ops.some(x=>x[0]==='shadowOffsetY' && x[1]>0));
  assert.ok(ops.findIndex(x=>x[0]==='clip') < ops.findIndex(x=>x[0]==='drawImage'));
  assert.ok(stops.length>=3 && ops.some(x=>x[0]==='stroke'));
});

test('a clip excerpt uses the approved picture clock, even after a pause is cut', () => {
  const cut = {segs:[{file:'clip.mp4',in:1,out:4},{file:'clip.mp4',in:5,out:8}]};
  const clips = [{file:'clip.mp4',take:'my-take.mp4',ranges:[[10,14],[20,24]]}];
  assert.deepEqual(excerptRanges('/build',cut,'my-take.mp4',[[11,23]],()=>({clips})),[[0,3],[3,5]]);
  assert.deepEqual(excerptRanges('/build',cut,'another.mp4',[[11,23]],()=>({clips})),[]);
});

test('only reference transition sounds follow edited seams and can be retimed again', () => {
  const ordinary = {id:'tap',t:1.5};
  const cut = {segs:[{file:'a',in:0,out:2},{file:'a',in:2,out:5,transition:'whip-pan'}],sfxHits:[ordinary,{id:'whoosh',look:true,on:'cuts',t:1.9}]};
  TransitionSounds.retime(cut);
  assert.deepEqual(cut.sfxHits.map(h=>h.t),[1.5,2]);
  cut.segs[0].out = 3;
  TransitionSounds.retime(cut);
  assert.deepEqual(cut.sfxHits.map(h=>h.t),[1.5,3]);
});

test('generic render and Studio render use the same approval decision', async () => {
  const session = {job:'demo',export:'reels',sizes:[]};
  const needsBoard = async (_args,route) => {
    assert.equal(route,'/api/render');
    throw new Error(SBR.gateMessage(null));
  };
  await assert.rejects(renderApproved({name:'demo'},session,needsBoard),/approve/);
  assert.deepEqual(await renderApproved({name:'demo',rebuild:true},session,async () => ({task:1})),{task:1});
  await assert.rejects(renderApproved({name:'another'},session,needsBoard),/open job/);
});

test('the homework check asks the editor to page through the whole effects library, never what to pick', async t => {
  const { mkdtempSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(),'aifirst-pages-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  record(dir,'studio_effect_index',{},{total:250,items:Array(100).fill({})});
  let gap = consultation(dir,{}).missing.find(x => x.includes('whole effects library'));
  assert.match(gap,/offset 100 .*100 of 250/);
  record(dir,'studio_effect_index',{offset:100},{total:250,items:Array(100).fill({})});
  record(dir,'studio_effect_index',{offset:200},{total:250,items:Array(50).fill({})});
  assert.ok(!consultation(dir,{}).missing.some(x => x.includes('whole effects library')));
});
