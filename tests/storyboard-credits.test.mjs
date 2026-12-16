// Test the plan tool, exported decisions and the served card markup without starting Studio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync, readFileSync, mkdirSync, mkdtempSync, rmSync, statSync, utimesSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {tools} from '../kit/studio/memory-tools.mjs';
import {author} from '../kit/studio/authored-plan.mjs';
import {ROOT} from '../kit/studio/core.mjs';
import {editsOf,plan as writePlan} from '../kit/studio/beat-plan.mjs';
import {prepareBoard, eventsOf} from '../kit/studio/storyboard-export.mjs';
import {record} from '../kit/studio/consulted.mjs';
import Words from '../kit/word-edits.cjs';

delete process.env.STUDIO_MODE;
const skill = 'video-ai-skills/designing-with-type/SKILL.md';
const base = {skill,source:'transition:cut',why:'Hold on the speaker through the question.'};
const line = {n:1,said:'Look again',start:0,end:4};

test('the MCP schema and author require independent credit on beats, word cues and placements', () => {
  const beat = tools({}).find(t => t.name === 'studio_plan_video').inputSchema.properties.beats.items;
  const cue = {id:'titleLayer:behind',say:'again',...base};
  const placement = {kind:'B-roll',id:'demo.mp4',...base};
  for (const [key,schema] of [['beat',beat],['fires',beat.properties.fires.items],['placements',beat.properties.placements.items]]) {
    for (const field of ['skill','source','why']) {
      assert.ok(schema.required.includes(field),key+' requires '+field);
      const b = {...line,...base,fires:[{...cue}],placements:[{...placement}]};
      delete (key === 'beat' ? b : b[key][0])[field];
      assert.throws(() => author([line],null,{beats:[b]},editsOf),new RegExp(field));
    }
  }
  const saved = author([line],null,{beats:[{n:1,...base}]},editsOf);
  assert.throws(() => author([line],saved,{beats:[{n:1,why:'Change the focus.'}]},editsOf),/skill/);
  for (const invalid of [{source:'user brief'},{source:'effect:invented-nonexistent'},{source:'3@bad'},{why:'first\nsecond'}]) {
    assert.throws(() => author([line],null,{beats:[{...line,...base,...invalid}]},editsOf),/source|one-line why/);
  }
});

test('a plan that is wrong in three places says all three, and where the words are; a phrase may run on into the next beat', () => {
  const lines = [{n:1,said:'See, AI is the internet',start:0,end:2},{n:2,said:'all over again and most businesses',start:2,end:4},{n:3,said:'are about to miss it.',start:4,end:6}], fire = (id,say) => ({id,say,...base});
  const plan = fires => author(lines,null,{beats:lines.map((l,i) => ({n:l.n,...base,fires:fires[i]}))},editsOf);
  assert.throws(() => plan([[fire('titleLayer:behind','miss it')],[fire('titleBuild:word','never said'),{...fire('titleBuild:line','all over again'),source:'nope'}],[]]),e => {
    assert.equal(e.message.split('\n').length,3); assert.match(e.message,/Beat 1 \(titleLayer:behind\): "miss it" is not said there, it starts in beat 3\. Beat 1 is "See, AI is the internet"\./); assert.match(e.message,/Beat 2 \(titleBuild:word\): "never said" is not said there\. /); assert.match(e.message,/Beat 2 \(titleBuild:line\): use a reference id/); return true; });
  const ok = plan([[fire('titleLayer:behind','AI is the internet all over again')],[fire('titleBuild:word','most businesses are about to miss it.')],[]]); assert.deepEqual(editsOf(ok).titles.map(t => t.say),['AI is the internet all over again','most businesses are about to miss it.']);
  assert.throws(() => plan([[],[],[fire('titleLayer:behind','most businesses are about to miss it.')]]),/it starts in beat 2/);
});

test('editing just a credit reuses the draft and changes the approval revision', t => {
  const job = 'credit-'+randomUUID();
  const dir = join(ROOT,'jobs',job);
  mkdirSync(dir,{recursive:true});
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const s = {job,drafted:{at:Date.now()+1000}};
  const write = why => writePlan(s,[line],{skills:[skill],beats:[{n:1,...base,why}]}).plan;
  const first = write('Leave space for the question.');
  const edits = join(dir,'word-edits.json');
  assert.equal(JSON.parse(readFileSync(join(dir,'notes.json'),'utf8')).plan.soundsIn,true,'the plan says its timed sounds are word edits now');
  write('Leave space for the question.'); assert.equal(JSON.parse(readFileSync(join(dir,'notes.json'),'utf8')).plan.soundsIn,true,'also when the same plan is sent again');
  utimesSync(edits,1,1);
  const before = statSync(edits).mtimeMs;
  record(dir,'studio_read_skill',{id:skill},{id:skill,text:'type'});
  record(dir,'studio_effect_index',{},{total:1,items:[{}]});
  record(dir,'find_reference_recipes',{text:'question'},{results:[]});
  const board = {ready:true,cards:[line],changedAt:2,events:[]};
  const original = prepareBoard(ROOT,s,board,first).cards[0].revision;
  // a title without a reason is named by its words; its id is a number, and the placement needs that too
  assert.deepEqual(prepareBoard(ROOT,s,{...board,events:[{kind:'title',id:'7',start:1.5,end:3,text:'look | again'},{kind:'transition',id:'cut',at:2}]},first).missing,
    ['On beat 1, add a placement for title "7" (the words "look again") at 1.5 s with skill, source and why.','On beat 1, add a placement for transition "cut" at 2 s with skill, source and why.']);
  // the same plan sent again is no change: what they were shown, and signed, stays
  const again = {...write('Leave space for the question.'), at:first.at+5}, same = prepareBoard(ROOT,s,board,again); assert.equal(same.cards[0].revision,original); assert.equal(same.changedAt,prepareBoard(ROOT,s,board,first).changedAt);
  const revised = write('Let the listener finish reading.');
  assert.equal(revised.drawAt,first.drawAt);
  assert.equal(statSync(edits).mtimeMs,before);
  assert.notEqual(prepareBoard(ROOT,s,board,revised).cards[0].revision,original);
});

test('a plan sent again keeps what was set on its graphic and a plan cannot say: that it holds its last frame, and its layer', t => {
  const job = 'hold-'+randomUUID(), dir = join(ROOT,'jobs',job);
  mkdirSync(dir,{recursive:true});
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const send = (id,fields = {}) => { writePlan({job,drafted:{at:Date.now()+1000}},[line],{skills:[skill],beats:[{n:1,...base,fires:[{id,say:'look again',...base,fields}]}]}); return Words.read(dir).graphics.map(g => [g.graphic,g.hold,g.layer]); };
  assert.deepEqual(send('graphic:iris'),[['iris',undefined,undefined]]);
  const set = Words.read(dir); Object.assign(set.graphics[0],{hold:1,layer:'behind'}); Words.write(dir,set);
  assert.deepEqual(send('graphic:iris'),[['iris',1,'behind']],'the scene faded out over its last frames, because the plan took the hold away');
  assert.deepEqual(send('graphic:iris',{layer:'front'}),[['iris',1,undefined]],'a layer the plan does say is the plan\'s');
  assert.deepEqual(send('graphic:drifting-light'),[['drifting-light',undefined,undefined]],'another graphic on those words starts clean');
});

test('a plan keeps what was set apart from it: the phrases kept together in one caption and the density', t => {
  const job = 'together-'+randomUUID(), dir = join(ROOT,'jobs',job);
  mkdirSync(dir,{recursive:true});
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  Words.write(dir,{...Words.EMPTY(),density:'dense',together:['Look again']});
  writePlan({job,drafted:{at:Date.now()+1000}},[line],{skills:[skill],beats:[{n:1,...base}]});
  const kept = Words.read(dir);
  assert.deepEqual([kept.together,kept.density],[['Look again'],'dense']);
});

test('every type of decision on one card shows its own skill, cited entry or timestamp and reason', t => {
  const root = mkdtempSync(join(tmpdir(),'credit-'));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const s = {job:'demo',drafted:{at:2}};
  const dir = join(root,'jobs',s.job);
  mkdirSync(dir,{recursive:true});
  const events = eventsOf({flips:[{mode:7,text:'again',start:.2,end:1},{mode:5,brand:'Starlink',start:.3,end:1},{mode:11,src:'clip.mp4',start:.4,end:1}],
    cuts:[{transition:'cut',at:.5}],effects:[{id:'grain',at:.6,seconds:.4},{id:'grain',at:2,seconds:.5}],
    cut:{sfxHits:[{id:'01-cinematic-hit-a',t:1}]}});
  const placements = events.filter(e => e.kind !== 'title').map((e,i) => ({
    kind:e.kind,id:e.id,at:e.at ?? e.start,skill,source:i%2 ? 'paris@00:02.5' : 'transition:cut',why:'Decision '+i+' for '+e.kind+' at '+e.start,
  }));
  const fire = {id:'titleLayer:behind',say:'again',skill,source:'titleLayer:behind',why:'Let the face overlap <again>.'};
  const entrance = {...fire,id:'entrance:stagger-rise',why:'Let each word arrive as the speaker counts.'};
  const beat = {...line,...base,placements,fires:[fire,entrance]};
  const plan = {...author([line],null,{skills:[skill],beats:[beat]},editsOf),at:1};
  const card = {...line,previews:[{at:.5,file:'frame.jpg'}],titles:[],graphics:[],effects:[],broll:[]};
  copyFileSync(new URL('../showcase/source/presenter.jpg',import.meta.url),join(root,'frame.jpg'));
  const board = {ready:true,cards:[card],changedAt:2,events};
  const prepare = () => prepareBoard(root,s,board,plan,{publish:true});
  record(dir,'studio_read_skill',{id:skill},{id:skill,text:'Timing and type.'});
  record(dir,'studio_effect_index',{},{total:1,items:[{}]});
  record(dir,'find_reference_recipes',{text:'travel'},{results:[{id:'unrelated'}]});
  assert.ok(prepare().missing.some(m => m.includes('cited reference paris')));
  record(dir,'find_reference_recipes',{id:'paris'},{id:'paris'});
  const removed = beat.placements.pop();
  assert.ok(prepare().missing.some(m => m.includes('placement') && m.includes(removed.id)));
  beat.placements.push(removed);
  const unread = 'video-ai-skills/in-the-blink-of-an-eye/SKILL.md';
  removed.skill = unread;
  assert.ok(prepare().missing.some(m => m.includes(unread)));
  record(dir,'studio_read_skill',{id:unread},{id:unread,text:'Choose the cut.'});
  const shown = prepare();
  const exported = JSON.parse(readFileSync(shown.exported.json));
  const markdown = readFileSync(shown.exported.markdown,'utf8');
  const ui = readFileSync(new URL('../kit/studio/public/chat.html',import.meta.url),'utf8');
  const drawing = ui.slice(ui.indexOf('function decisionHtml'),ui.indexOf('async function drawLib'));
  const html = runInNewContext(drawing+'\ndrawBoard()', {
    board:shown,cmp:'',ts:String,fileUrl:String,esc:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),
    fontsHtml:()=>'',motionHtml:()=>'',cardEdit:()=>'',
  }).split('data-cardn="1"')[1];
  const sections = [...html.matchAll(/<section class="decision">([\s\S]*?)<\/section>/g)].map(m=>m[1]);
  assert.equal(sections.length,events.length+1);
  assert.ok(sections[0].includes(base.why));
  for (const e of exported.cards[0].events) {
    const p = e.kind === 'title' ? fire : placements.find(p=>p.kind===e.kind && p.id===e.id && p.at===(e.at ?? e.start));
    const expected = e.kind === 'title' ? [fire,entrance] : [p];
    const credits = rows => rows.map(({skill,source,why})=>({skill,source,why}));
    assert.deepEqual(credits(e.attributions),credits(expected));
    const section = sections.find(part => part.includes(p.why.replace('<again>','&lt;again&gt;')));
    for (const text of [e.kind,p.skill,p.source,'<dt>Why</dt>',p.source.includes('@')?'<dt>Reference</dt>':'<dt>Library entry</dt>']) assert.ok(section?.includes(text),p.why+' · '+text);
    if (e.kind === 'title') {
      assert.ok(section.includes(entrance.id) && section.includes(entrance.why));
      assert.ok(section.includes(fire.id));
    }
    assert.ok(markdown.includes(p.why));
  }
  delete plan.beats[0].fires[0].skill;
  assert.ok(prepare().missing.some(m=>m.includes('titleLayer:behind') && m.includes('skill')));
});
