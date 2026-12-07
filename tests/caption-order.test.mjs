// In: the full12 transcript, recorded times and final cue boundaries.
// Out: regression checks for default-off, exact ownership, per-frame promotion and the judge.
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import clusters from '../kit/word-clusters.cjs';
import promotion from '../kit/caption-promotion.cjs';
import order from '../kit/caption-order.cjs';
import phrases from '../kit/caption-phrases.cjs';
import {defaultState,applyPatch} from '../kit/studio/core.mjs';
import {coverage} from '../kit/studio/ref-clusters.mjs';

const session=defaultState();
assert.equal(coverage(session),null);
assert.deepEqual(applyPatch(session,{pace:{headlineFill:true}}).errs,[]);
assert.equal(coverage(session).headlineFill,true);
assert.deepEqual(applyPatch(session,{pace:{headlineFill:false}}).errs,[]);
assert.equal(coverage(session),null);

const fixture=JSON.parse(readFileSync(new URL('./fixtures/full12-caption-timing.json',import.meta.url)));
const words=fixture.words.map(([start,end,word])=>({start,end,word}));
const flips=fixture.cues.map(([mode,start,end,text,words])=>({mode,start,end,text,words,fill:mode===0}));
const captions=()=>({runningCaptions:false,flips:structuredClone(flips)});
const job=mkdtempSync(join(tmpdir(),'caption-order-')),build=join(job,'build');
const cut={segs:[{file:'take.mp4',in:0,out:33.625}],inserts:[{at:5.38,dur:.86}]};
const titles=c=>c.flips.filter(f=>f.mode===7);
try {
  mkdirSync(build);
  writeFileSync(join(build,'cut.json'),JSON.stringify(cut));
  const save=pick=>writeFileSync(join(job,'clusters.json'),JSON.stringify(pick));
  const legacy={need:3,continuous:true,steady:true,rate:76};
  save(legacy);
  const caps=captions(),original=titles(captions());
  clusters.cover(build,caps,words);
  assert.deepEqual(titles(caps),original);
  assert.ok(!caps.flips.some(f=>f.headlineCandidate));
  assert.ok(caps.flips.some(f=>f.text==="while you're AWAY."));
  assert.ok(caps.flips.some(f=>f.text==='Want' && f.start===29.33));
  assert.deepEqual(clusters.cover(build,caps,words),[]);
  save({...legacy,headlineFill:true});
  clusters.cover(build,caps,words);
  assert.ok(caps.flips.some(f=>f.headlineCandidate));
  assert.deepEqual(titles(caps),original);
  assert.ok(caps.flips.filter(f=>f.headlineCandidate).every(f=>titles(caps).every(t=>f.end<=t.start || f.start>=t.end)));
  const owned=caps.flips.flatMap(f=>f.words.map(phrases.matcher(words))).sort((a,b)=>a-b);
  assert.deepEqual(owned,words.map((_,i)=>i));

  // A legacy auto cue lifted part of this sentence, leaving it absent from the small line.
  const legacyCaps=captions(),line=legacyCaps.flips.find(f=>f.text.includes('owns a job'));
  const lifted=line.words.splice(-3);
  line.text=line.words.map(w=>w[2]).join(' ');
  legacyCaps.flips.push({mode:7,coveragePile:true,start:lifted[0][0],end:line.end,text:'OWNS',words:[lifted[0]]});
  save(legacy);
  clusters.cover(build,legacyCaps,words);
  assert.ok(!legacyCaps.flips.some(f=>f.coveragePile || f.headlineCandidate));
  assert.deepEqual(legacyCaps.flips.flatMap(f=>f.words.map(phrases.matcher(words))).sort((a,b)=>a-b),owned);

  // Replay the actual times, with simultaneous words returned in reverse recorder order.
  function shown(c){
    const actual=c.flips.flatMap(f=>f.words.map(([a,b,w],i)=>({w,at:f.start,
      a:Math.round((f.mode===7?a:f.start)*24),b:Math.ceil(Math.max(b,f.end)*24),
      kind:f.mode===7?'title':'caption',box:[i*.1,.3,.08,.04]})).reverse());
    return {fps:24,words:actual};
  }
  const mixed=words.filter(w=>w.start>=28.33 && w.start<29.54);
  const archived=order.row(mixed,captions(),{fps:24,words:fixture.archivedMixedCaption});
  assert.equal(archived.coverage,1);
  assert.deepEqual(archived.at.map(f=>[f.word,f.what]),[['Want','caption crosses a phrase boundary']]);
  const drawn=shown(caps);
  assert.equal(order.row(words,caps,drawn).ok,true);
  const broken=structuredClone(drawn);
  const woods=broken.words.find(w=>w.w==='woods'),the=broken.words.find(w=>w.at===woods.at && w.w==='the');
  [woods.box,the.box]=[the.box,woods.box];
  broken.words=broken.words.filter(w=>w.w!=='owns');
  broken.words.push({...woods});
  const result=order.row(words,caps,broken);
  assert.equal(result.covered,114);
  for(const why of ['words out of spoken order','missing word','word appears twice'])
    assert.ok(result.at.some(f=>f.what===why));
  assert.ok(order.row(words,captions(),shown(captions())).at.some(f=>f.what==='caption crosses a phrase boundary'));
} finally {rmSync(job,{recursive:true,force:true});}

// The layout must explicitly prove every frame, including the last frame of a handoff.
const safe={x0:0,x1:1080,y0:0,y1:1500}, raw={x0:400,x1:680,y0:900,y1:940};
function layout({faceAt,extra=[],reverse=false}={}){
  const c=[0,.5,'clear line',0,{headlineCandidate:true,words:[[0,.2,'clear'],[.2,.5,'line']]}];
  const x={c,s:0,e:.5,kind:'caption',raw,box:raw,hide:[]},layout=new Map();
  const xfBox=(b,k)=>({x0:k.cx+(b.x0-k.cx)*k.s+k.dx,x1:k.cx+(b.x1-k.cx)*k.s+k.dx,
    y0:k.cy+(b.y0-k.cy)*k.s+k.dy,y1:k.cy+(b.y1-k.cy)*k.s+k.dy});
  const measure=()=>['clear','line'].map((w,i)=>{
    const j=reverse?1-i:i,b=xfBox({...raw,x0:raw.x0+j*140,x1:raw.x0+j*140+100},layout.get(c).xf);
    return {w,box:{...b,x:b.x0},alpha:1};
  });
  promotion.place([x,...extra],{safe,layout,measure,inkBox:q=>q.box,head:faceAt||(()=>raw),xfBox});
  return x;
}
assert.equal(layout().action,'headline');
assert.ok(!layout({faceAt:t=>t>.4?safe:raw}).xf);
assert.ok(!layout({faceAt:()=>null}).xf);
assert.ok(!layout({reverse:true}).xf);
assert.ok(!layout({extra:[{c:[0,1,'out',7,{}],kind:'title',s:-.3,e:.04}]}).xf);
console.log('PASS full12 caption ownership, default-off, sentence boundaries, safe promotion and word order');
