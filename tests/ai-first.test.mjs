// Exercise the default editor workflow against local artifacts without launching Studio or rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as C from '../kit/studio/core.mjs';
import { libraryTools, effectsIndex, effectDetail, skillIndex, skillText } from '../kit/studio/editor-library.mjs';
import { consultation, record } from '../kit/studio/consulted.mjs';
import { prepareBoard } from '../kit/studio/storyboard-export.mjs';
import { storyboard } from '../kit/studio/storyboard.mjs';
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

// a job folder under jobs/, removed after the test, and jobs/ with it when the test made it
const jobOf = (t, prefix) => {
  const jobs = join(C.ROOT,'jobs'), made = !existsSync(jobs); mkdirSync(jobs,{recursive:true});
  const dir = mkdtempSync(join(jobs,prefix));
  t.after(() => { rmSync(dir,{recursive:true,force:true}); if (made && !readdirSync(jobs).length) rmSync(jobs,{recursive:true,force:true}); });
  return {dir, job: dir.split(/[\\/]/).pop()};
};
// a drafted job of two cards, built by kit/studio/storyboard.mjs as Studio builds it: "one two three." 0 to 2.04 s, "four five six." from when "four" is heard to 4 s
const twoCards = (t, cut = {}) => {
  const was = process.env.STUDIO_PREVIEWS; process.env.STUDIO_PREVIEWS = 'off'; t.after(() => { if (was === undefined) delete process.env.STUDIO_PREVIEWS; else process.env.STUDIO_PREVIEWS = was; }); // no pictures are drawn here, so no text check is waited for
  const {dir,job} = jobOf(t,'ai-first-own-'), s = {...C.defaultState(),job}, put = (f,x) => { mkdirSync(join(dir,f,'..'),{recursive:true}); writeFileSync(join(dir,f),typeof x === 'string' ? x : JSON.stringify(x)); };
  put('build/words.json',{'take.mp4':[[0.1,0.5,'one'],[0.55,1,'two'],[1.05,1.5,'three.'],[2.1,2.5,'four'],[2.55,3,'five'],[3.05,3.5,'six.']]});
  put('build/take.mp4','take one');
  const cutIs = x => put('build/cut.json',{segs:[{file:'take.mp4',in:0,out:4}],tail:0,...cut,...x}), caps = (flips, more = {}) => put('build/captions.js','window.CAPTIONS='+JSON.stringify({flips,...more})+';\n');
  cutIs({}); caps([]);
  const cards = () => storyboard(C.ROOT,s,null).cards;
  const sign = () => { const c = cards(); assert.deepEqual(c.map(x => [x.start,x.end]),[[0,2.04],[2.04,4]]); for (const x of c) SBR.setReady(C.ROOT,job,x,true); };
  return {dir,job,s,put,cutIs,caps,sign,cards,ready: () => SBR.status(C.ROOT,job,cards()).map(x => x.ready)};
};

test('a plan change reopens only the cards it changed, not every sign-off', t => {
  const {job} = jobOf(t,'ai-first-signoff-');
  // prepareBoard gives every card the board-wide revision; a resubmit changes it for all 19 cards when 2 changed (Will 12-10)
  const card = (n, why, revision) => ({ n, start: n * 2, end: n * 2 + 2, said: 'line ' + n, revision, plain: 'plain ' + n, choices: [{ why }], placements: [], events: [], captions: [], cuts: [] });
  for (const c of [card(1, 'count', 'r1'), card(2, 'pause', 'r1')]) SBR.setReady(C.ROOT, job, c, true);
  assert.deepEqual(SBR.status(C.ROOT, job, [card(1, 'count', 'r2'), card(2, 'a longer pause', 'r2')]).map(x => x.ready), [true, false]);
  assert.deepEqual(SBR.status(C.ROOT, job, [card(1, 'count', 'r3'), card(2, 'pause', 'r3')]).map(x => x.ready), [true, true], 'a revision alone reopens nothing');
});

// PR 192 round 2, Titus's table: a change that belongs to a card reopens it (rows 1 to 4); the whole video's look and sound reopen none (row 5)
test('sign-off row 1: what a card prints from its beat reopens it (why, skill, source, sense, a placement with no draft event)', t => {
  const {job} = jobOf(t,'ai-first-row1-');
  const card = x => ({ n: 1, start: 0, end: 2, said: 'line', revision: 'r1', plain: 'p', choices: [], placements: [{ id: 'sfx:a' }], events: [], captions: [], cuts: [], skill: 'k', source: 's', why: 'w', sense: { kind: 'claim' }, unmatchedPlacements: [], ...x });
  for (const x of [{ why: 'w2' }, { skill: 'k2' }, { source: 's2' }, { sense: { kind: 'proof' } }, { unmatchedPlacements: [{ id: 'sfx:a' }] }]) {
    SBR.setReady(C.ROOT, job, card(), true);
    assert.equal(SBR.status(C.ROOT, job, [card(x)])[0].ready, false, JSON.stringify(x));
  }
  assert.equal(SBR.status(C.ROOT, job, [card({ revision: 'r2' })])[0].ready, true);
});

test('sign-off row 2: a timed event reopens every card it plays over (an effect setting under the same id, a sound tail into the next card)', t => {
  const b = twoCards(t,{sfx:{whoosh:[0.9]}}); // the whoosh sounds 0.21 to 1.96 s, on card 1 only
  b.put('build/fx/plan.resolved.json',{effects:[{fx:'zoom-punch',start:1.5,end:2.5,params:{amount:1.2}}]}); b.sign();
  b.put('build/fx/plan.resolved.json',{effects:[{fx:'zoom-punch',start:1.5,end:2.5,params:{amount:1.6}}]});
  assert.deepEqual(b.ready(),[false,false],'the effect plays over both cards');
  b.sign(); b.cutIs({sfx:{whoosh:[1.2]}}); // now 0.51 to 2.26 s: its tail plays over card 2
  assert.deepEqual(b.ready(),[false,false],'the sound starts on card 1 and now ends on card 2');
  const pop = vol => b.cutIs({sounds:{pop:{file:'sfx/whoosh.wav',vol,peak:0.69,duration:1.752}},sfx:{pop:[1.2]}});
  pop(0.5); b.sign(); pop(0.9);
  assert.deepEqual(b.ready(),[false,false],'a sound of its own, louder: its hits have no gain of their own');
  const tx = transitionDur => b.cutIs({segs:[{file:'take.mp4',in:0,out:1.02},{file:'take.mp4',in:1.02,out:4,transition:'whip-pan',transitionDur}]});
  tx(0.3); b.sign(); tx(0.6);
  assert.deepEqual(b.ready(),[false,true],'a longer transition at 1.02 s: card 2, later in the same cut piece, stays signed');
});

test('sign-off row 3: a caption reopens every card it shows over (its word timing, its animation)', t => {
  const b = twoCards(t), cap = (x = {}) => b.caps([{mode:0,start:1.05,end:2.5,text:'three four',land:'spoken',words:[[1.05,1.5,'three.'],[2.1,2.5,'four']],...x}]);
  cap(); b.sign(); cap({words:[[1.05,1.5,'three.'],[2.2,2.5,'four']]});
  assert.deepEqual(b.ready(),[false,false],'its middle is on card 1, its last word on card 2');
  cap(); b.sign(); cap({land:'pop'});
  assert.deepEqual(b.ready(),[false,false],'its animation');
});

test('sign-off row 4: the picture source reopens the cards it covers (a B-roll in-point, another take, a motion scene\'s settings)', t => {
  const b = twoCards(t,{inserts:[{file:'broll.mp4',at:2.2,dur:1,in:0,place:'full'}]});
  b.put('build/broll.mp4','b'); b.sign(); b.cutIs({inserts:[{file:'broll.mp4',at:2.2,dur:1,in:3,place:'full'}]});
  assert.deepEqual(b.ready(),[true,false],'the same B-roll file and seconds, from 3 s into it');
  b.sign(); b.put('build/take.mp4','another take, the same words');
  assert.deepEqual(b.ready(),[false,false],'another take at the same words and times');
  const track = text => b.put('motion/t1/track.json',{scenes:[{id:'a',start:0,end:1.8,template:'x',params:{text:'A'}},{id:'b',start:'w:3',end:'end',template:'x',params:{text}}]});
  b.put('motion.json',{track:'t1',motionDir:join(b.dir,'motion')}); track('B'); b.sign(); track('B2');
  assert.deepEqual(b.ready(),[true,false],'scene b starts on "four", card 2');
  b.sign(); b.cutIs({segs:[{file:'take.mp4',in:0,out:3.8}],inserts:[{file:'broll.mp4',at:2.2,dur:1,in:3,place:'full'}]});
  assert.deepEqual(b.ready(),[true,false],'one cut piece covers both cards: a trim at the end of card 2 leaves card 1 as it was');
});

// Studio row b406da83: take 3A's 12-13 render reopened cards 1, 2, 3 and 8 of the board it was made from, with what it wrote itself
test('a render does not take back the sign-off of the board it was made from (the B-roll lane snapped into cut.json, a word\'s click placed again, a title\'s arc measured on the base)', t => {
  const lane = {inserts:[{file:'broll.mp4',at:2.2,dur:1,in:0,place:'full'}]}, b = twoCards(t,{sfx:{whoosh:[0.9]},...lane}), arc = x => b.caps([{mode:7,start:2.1,end:3,text:'four five',build:'arc',...x}]);
  const rendered = () => { b.cutIs({sfx:{whoosh:[0.79]},inserts:[{file:'broll.mp4',at:2.208,dur:1.005,in:0,place:'full',wordWas:{at:2.2,dur:1},cutIn:{transition:'cut'},cutOut:{transition:'cut'}}]}); arc({arc:[[0,1257],[8,1250]]}); };
  const draft = () => { b.cutIs({sfx:{whoosh:[0.9]},...lane}); arc(); };
  b.put('build/broll.mp4','b'); draft(); b.sign();
  let was = SBR.renderStarted(C.ROOT,b.job,b.cards()); rendered();
  assert.deepEqual(b.ready(),[false,false],'what the render wrote changes both cards');
  assert.deepEqual(SBR.renderEnded(C.ROOT,b.job,b.cards(),was),[1,2]); assert.deepEqual(b.ready(),[true,true],'and the board it was made from stays signed');
  assert.deepEqual(SBR.renderEnded(C.ROOT,b.job,b.cards(),was),[],'a second look signs nothing more');
  // the person's own change while it ran is theirs to check: an edit file, or a note under a card
  draft(); b.sign(); was = SBR.renderStarted(C.ROOT,b.job,b.cards()); b.put('spoken-fx.json',{effects:[]}); rendered();
  assert.deepEqual(SBR.renderEnded(C.ROOT,b.job,b.cards(),was),[]); assert.deepEqual(b.ready(),[false,false]);
  // a card nobody had checked when the render started stays unchecked
  draft(); b.sign(); SBR.setReady(C.ROOT,b.job,b.cards()[1],false); was = SBR.renderStarted(C.ROOT,b.job,b.cards()); rendered();
  assert.deepEqual(SBR.renderEnded(C.ROOT,b.job,b.cards(),was),[1]); assert.deepEqual(b.ready(),[true,false]);
  // a card already changed since its check when the render starts stays reopened: the render signs only what was signed
  draft(); b.sign(); b.put('build/broll.mp4','another B-roll file'); was = SBR.renderStarted(C.ROOT,b.job,b.cards()); rendered();
  assert.deepEqual(SBR.renderEnded(C.ROOT,b.job,b.cards(),was),[1]); assert.deepEqual(SBR.status(C.ROOT,b.job,b.cards()).map(x => x.why),[null,'changed since you checked it']);
  // a B-roll or effect pick made in the session while it ran reaches the lane file: that is theirs to check too
  draft(); b.sign(); was = SBR.renderStarted(C.ROOT,b.job,b.cards()); b.put('build/storyboard/lane.json',{inserts:[{file:'broll.mp4',at:2.6,dur:1,in:0,place:'top'}]}); rendered();
  assert.deepEqual(SBR.renderEnded(C.ROOT,b.job,b.cards(),was),[]); assert.deepEqual(b.ready(),[false,false]);
  draft(); b.sign(); was = SBR.renderStarted(C.ROOT,b.job,b.cards()); SBR.addNote(C.ROOT,b.job,b.cards()[0],'make the whoosh softer',Date.now() + 1000); rendered();
  assert.deepEqual(SBR.renderEnded(C.ROOT,b.job,b.cards(),was),[1,2]); assert.deepEqual(SBR.status(C.ROOT,b.job,b.cards()).map(x => x.why),['you wrote under it after checking it',null]);
});

test('how much of a title behind the head the stills show hidden is a measurement: it reopens no card, and a sign-off stored with it stays', t => {
  const {job} = jobOf(t,'ai-first-occlusion-');
  const at = hidden => ({headOverlap:true,sampledAt:[1.58],occlusion:[{at:1.58,overlap:true,words:[{word:'business',hidden}]}],occlusionNote:'1.58 s business '+Math.round(hidden*100)+'% hidden'});
  const card = (occ, text = 'AI could change your business') => ({ n: 1, start: 0, end: 2, said: 'line', plain: 'p', choices: [], placements: [], events: [{kind:'title',id:'7',start:0.4,end:1.7,text,layer:'behind',...occ}], captions: [], cuts: [] });
  SBR.setReady(C.ROOT,job,card(at(0)),true);
  assert.deepEqual(SBR.status(C.ROOT,job,[card(at(0.03))]).map(x => x.ready),[true],'the stills measured again after a render');
  assert.deepEqual(SBR.status(C.ROOT,job,[card(at(0.03),'AI could change your life')]).map(x => x.ready),[false],'the title itself still reopens it');
  // 5b6bd2cfdcf6: what main (3385cf32) stored for this card, the measurements in it
  writeFileSync(SBR.fileOf(C.ROOT,job),JSON.stringify({version:1,ready:{1:{fp:'5b6bd2cfdcf6',at:1}},notes:[]}));
  assert.deepEqual(SBR.status(C.ROOT,job,[card(at(0.5))]).map(x => x.ready),[false],'measured otherwise than when it was checked: not carried');
  assert.deepEqual(SBR.status(C.ROOT,job,[card(at(0))]).map(x => x.ready),[true],'as it was: still signed');
  assert.deepEqual(SBR.status(C.ROOT,job,[card(at(0.03))]).map(x => x.ready),[true],'and stored again, so the next measurement keeps it');
});

test('sign-off row 5: the whole video\'s look and music reopen no card', t => {
  const segs = frame => [{file:'take.mp4',in:0,out:2,...frame},{file:'take.mp4',in:2,out:4,...frame}];
  const b = twoCards(t,{bed:'calm',bedVol:0.3,segs:segs({})}); b.sign();
  b.cutIs({bed:'drive',bedVol:0.6,beatSync:true,segs:segs({zoom:1.2,punchX:0.1,punchY:-0.05,head:0.3})}); b.caps([],{captionStyle:'bold'}); b.put('build/theme.js','window.THEME={"font":"Inter"};\n');
  Object.assign(b.s,{grade:'warm',fontPair:'serif',pace:'fast'});
  assert.deepEqual(b.ready(),[true,true],'framing on every segment, the bed, caption style, theme and draft style');
});

test('a sign-off stored with the fingerprint before PR 192 stays signed while its card is as it was, and is stored again', t => {
  const {job} = jobOf(t,'ai-first-carry-');
  const card = (n, revision) => ({ n, start: n * 2, end: n * 2 + 2, said: 'line ' + n, revision, plain: 'p', choices: [], placements: [], events: [], captions: [], cuts: [] });
  // origin/main's cardFp before PR 192, written out so a change to it shows here
  const mainFp = c => createHash('sha1').update(JSON.stringify({ revision: c.revision, events: c.events, captions: c.captions, cuts: c.cuts, n: c.n, start: c.start, end: c.end, said: c.said, cutIn: null, titles: [], graphics: [], broll: [], effects: [], extras: [] })).digest('hex').slice(0, 12);
  writeFileSync(SBR.fileOf(C.ROOT, job), JSON.stringify({ version: 1, ready: { 1: { fp: mainFp(card(1, 'r1')), at: 1 }, 2: { fp: mainFp(card(2, 'r1')), at: 1 } }, notes: [] }));
  assert.deepEqual(SBR.status(C.ROOT, job, [card(1, 'r1'), card(2, 'r2')]).map(x => x.ready), [true, false], 'card 2 changed since');
  assert.equal(SBR.read(C.ROOT, job).ready[1].fp, SBR.cardFp(card(1, 'r1')));
  assert.equal(SBR.status(C.ROOT, job, [card(1, 'r3')])[0].ready, true, 'stored again: a later revision alone reopens nothing');
});

test('a failing set of book scores remains available to the editor', t => {
  const {dir} = jobOf(t,'ai-first-score-');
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
  // take 3A, 12-14: the library grew to 254 after the pass, one more look at its first page must not undo the pass (the approved board stopped rendering)
  record(dir,'studio_effect_index',{},{total:254,items:Array(100).fill({})});
  assert.ok(!consultation(dir,{}).missing.some(x => x.includes('whole effects library')));
  // a pass that never finished still asks for the rest, of the library as it is now
  const part = mkdtempSync(join(tmpdir(),'aifirst-pages-'));
  t.after(() => rmSync(part, {recursive:true, force:true}));
  record(part,'studio_effect_index',{},{total:250,items:Array(100).fill({})});
  record(part,'studio_effect_index',{},{total:254,items:Array(100).fill({})});
  assert.match(consultation(part,{}).missing.find(x => x.includes('whole effects library')),/offset 100 .*100 of 254/);
});

test('a board that is not ready says why at render, not "make a storyboard"', () => {
  assert.strictEqual(SBR.gateMessage(null, 'Page through the whole effects library: studio_effect_index with no q and offset 483 (you have seen 483 of 487).'),
    'The storyboard is not ready: Page through the whole effects library: studio_effect_index with no q and offset 483 (you have seen 483 of 487). Then have the person approve it before rendering.');
  assert.match(SBR.gateMessage(null, 'Draft the current storyboard edits'), /edits\. Then have the person approve it before rendering\.$/, 'a why with no full stop gets one');
  assert.match(SBR.gateMessage(null), /Make a storyboard/);
});
