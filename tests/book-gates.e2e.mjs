// A scripted editor uses Studio's live MCP and HTTP paths. The memory preflight stops before rendering.
// In: a two-second synthetic draft with local transcript timings
// Out: asserts independent approval/render checks, targeted repair and person-only waiver
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import * as C from '../kit/studio/core.mjs';
import * as Notes from '../kit/studio/notes.mjs';

const root = resolve(import.meta.dirname,'..'), job = 'book-e2e-'+process.pid;
const state = join(root,'jobs','.'+job), dir = join(root,'jobs',job), build = join(dir,'build');
mkdirSync(build,{recursive:true}); mkdirSync(state,{recursive:true});
const save = (path,x) => writeFileSync(path,JSON.stringify(x));
save(join(state,'state.json'),{...C.defaultState(),job});
save(join(build,'cut.json'),{segs:[{file:'sample.mp4',in:0,out:2}],titles:'ovlt/%04d.png',mask:'mask.mkv',tail:0});
save(join(build,'words.json'),{'sample.mp4':[[0,.25,'Why'],[.25,.5,'three'],[.5,.8,'cameras?'],[1,1.2,'Save'],[1.3,1.7,'time.']]});
writeFileSync(join(build,'captions.js'),'window.CAPTIONS={"flips":[]};');
const opts = {...process.env,STUDIO_MODE:'gated',CI:'1',STUDIO_DIR:state,STUDIO_CHAT:'agent',STUDIO_PREVIEWS:'off',STUDIO_VLM:'off',STUDIO_CLOUD:'off',MASK_MODEL:'fast',MEMCHECK_FREE_GB:'4'};
const child = spawn(process.execPath,['kit/studio/server.mjs','--port','0','--no-open'],{cwd:root,env:opts,stdio:['ignore','pipe','ignore']});
const client = new Client({name:'book-editor',version:'1'});
try {
  const url = await new Promise((yes,no) => { let out=''; child.stdout.on('data',d => {out+=d;const m=/Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out);if(m) yes(m[1]);});child.once('exit',()=>no(Error('Studio exited before startup'))); });
  await client.connect(new StdioClientTransport({command:process.execPath,args:['kit/mcp.mjs'],cwd:root,env:{...opts,STUDIO_PORT:new URL(url).port},stderr:'ignore'}));
  const call = (name,args={}) => client.callTool({name,arguments:args});
  const api = async (path,body) => {
    const r = await fetch(url+path,body === undefined ? {} : {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    return {status:r.status,data:await r.json()};
  };
  const say = async text => { await api('/api/chat',{text});return (await api('/api/state')).data.state.chat.filter(m=>m.role==='user').at(-1).id; };
  const first = await call('studio_plan_video'); assert.ok(!first.isError,first.content[0].text);
  const {bookRules,plan} = first.structuredContent, id = 'grammar-of-the-edit', good = plan.books[id];
  assert.deepEqual(bookRules.map(b=>b.id),Object.keys(plan.books));
  const incomplete = {books:{[id]:{...good,decisions:[]}}};
  const edit = await call('studio_plan_video',incomplete);
  assert.ok(edit.structuredContent.missingDecisions.some(f=>f.book === id));
  const message = await say('Looks good');
  const refused = await call('approve_storyboard',{message,textOk:true});
  assert.ok(refused.isError); assert.match(refused.content[0].text,/grammar-of-the-edit\/motivate-cut at seam-1-2/);
  assert.equal((await api('/api/storyboard/ready',{n:1,ready:true,textOk:true})).status,409);
  const board = (await api('/api/storyboard')).data;
  const card = board.cards.find(c=>c.problems.some(p=>p.book===id));
  const flag = card.problems.find(p=>p.book===id);
  assert.ok((await call('waive_flag',{card:card.n,drift:flag.drift,why:'Keep this seam',message})).isError);
  const revised = await call('studio_plan_video',{books:{[id]:good}});
  assert.deepEqual(revised.structuredContent.missingDecisions,[]);
  assert.ok(!(await call('approve_storyboard',{message:await say('The revised storyboard looks good')})).isError);
  // All decisions are present. An editor's cited 3/10 for motivation still stops
  // both boundaries; a located editorial revision is measured on the next call.
  const weak = structuredClone(good);
  for (const d of weak.decisions) d.review = {score:3,evidence:d.at+' cuts before the answer lands.'};
  const below = (await call('studio_plan_video',{books:{[id]:weak}})).structuredContent;
  assert.deepEqual(below.missingDecisions,[]);
  assert.equal(below.scorecard.books[id].score,3); assert.equal(below.scorecard.pass,false);
  assert.match(below.bookReview,/cuts before the answer lands/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'scorecard.json'),'utf8')),below.scorecard);
  const lowBoard = (await call('get_storyboard')).structuredContent;
  assert.equal(lowBoard.scorecard.pass,false);
  assert.ok((await call('approve_storyboard',{message:await say('Looks good to me')})).isError);
  const lowRender = await api('/api/render',{}); assert.equal(lowRender.status,409); assert.match(lowRender.data.error,/3\/10/);
  const better = structuredClone(good);
  for (const d of better.decisions) {
    d.choice += ' Reveal the second angle when the answer arrives.';
    d.review = {score:9,evidence:d.at+' changes angle on the answer to the opening question.'};
  }
  const fixed = (await call('studio_plan_video',{books:{[id]:better}})).structuredContent;
  assert.equal(fixed.scorecard.pass,true); assert.equal(fixed.scorecard.books[id].score,9);
  assert.deepEqual(fixed.plan.beats,below.plan.beats);
  assert.ok(!(await call('approve_storyboard',{message:await say('The revised cut looks good')})).isError);
  const reply = await call('studio_reply',{text:'I’ll use the revised cut you approved.'});
  assert.ok(!reply.isError,reply.content[0].text);
  const damaged = Notes.read(job).plan;
  damaged.books[id].decisions = []; Notes.setPlan(job,damaged);
  const blocked = await api('/api/render',{}); assert.equal(blocked.status,409); assert.match(blocked.data.error,/grammar-of-the-edit/);
  const direct = await call('render',{name:job,rebuild:true});assert.ok(direct.isError);assert.match(direct.content[0].text,/motivate-cut/);
  await call('studio_plan_video',{books:{[id]:good}});
  const allowed = await api('/api/render',{});
  assert.equal(allowed.status,409);assert.ok(allowed.data.memory?.needed); // genuine next preflight, no render worker
  Notes.setPlan(job,damaged);
  const words = 'waive '+flag.drift;
  const waived = await call('waive_flag',{card:card.n,drift:flag.drift,why:'Hold for the reaction',message:await say(words)});
  assert.equal(waived.structuredContent.waived.said,words);
  assert.ok((await api('/api/render',{})).data.memory?.needed);
} finally {
  await client.close();
  const stopped = new Promise(r => child.exitCode !== null ? r() : child.once('exit',r));child.kill();await stopped;
  rmSync(dir,{recursive:true,force:true,maxRetries:5});rmSync(state,{recursive:true,force:true,maxRetries:5});
}
