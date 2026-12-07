// In: adjacent native and attached titles, rapid words, a presenter and an occupied caption baseline.
// Out: complete eight-frame words, an exclusive handoff and encoded judge faults on the affected frames.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import handoff from '../kit/caption-handoff.cjs';
import evidence from '../kit/caption-evidence.cjs';
import reading from '../kit/reading-layout.cjs';
import block from '../kit/speech-block.cjs';
import spoken from '../kit/spoken.cjs';

const caption=(start,end,text)=>({start,end,text,mode:0,fill:true});
const end=1, boundary=24, first=caption(0,1.3,'we walked');
const short={...caption(.8,1,'up the'),mode:7,phrase:true,wordEdit:true,words:[[.8,.84,'up'],[.96,1,'the']]};
const incoming={mode:7,start:end,end:2,key:'HILL',each:[{i:0,size:'small',at:[.6,.4]}]};
const cuts=[first,short,incoming];
const saved=structuredClone(incoming);
handoff.prepare(cuts);
assert.deepEqual(incoming,saved);
assert.equal(short.mode,0);assert.equal(short.start,(boundary-8)/24);assert.equal(first.end,short.start);
assert.deepEqual(short.words.map(w=>w[2]),['up','the']);assert.equal(short.end,incoming.start);
const html={mode:39,html:'<span>{{text}}</span>',text:'Then',start:1.8,end:2.25};
const head={mode:39,html:'<span>Climb</span>',start:2,end:3};
handoff.prepare([html,head]);
assert.equal(html.end,head.start);assert.equal(html.hold,true);assert.equal(Math.round((html.end-html.start)*24),8);
const across={...caption(0,2,'a b'),words:[[.2,.4,'a'],[1.2,1.4,'b']]};
const cues=[across,incoming];
handoff.prepare(cues);assert.deepEqual(cues.filter(f=>f.mode===0).map(f=>f.text),['a','b']);
assert.equal(across.end,1);
const quick={...caption(0,1,'we can go'),words:[[0,.18,'we'],[.2,.48,'can'],[.5,.88,'go']]};
handoff.prepare([quick],{captionStyle:'one-word'});
assert.deepEqual(quick.readGroups,[{frame:0,text:'we can'},{frame:12,text:'go'}]);
const tokens=[{a:1.9,z:2,e:{}},{a:1.9,z:2,e:{stay:.1}}];
handoff.tokens(tokens,1,2);assert.equal(tokens[0].a,40/24);assert.equal(tokens[1].a,1.9);

// The two text boxes never intersect horizontally. They still need separate bands.
const box=(x0,y0,x1,y1)=>({x0,y0,x1,y1});
const cue=(kind,f,b)=>({kind,s:0,e:1,c:[0,1,f.text,f.mode,f],raw:b,box:b,hide:[],smin:1});
const cap=cue('caption',caption(0,1,'again'),box(20,60,95,80)), title=cue('graphic',head,box(210,55,295,95));
const safe=box(0,0,320,220),face=box(0,0,320,52);title.takeover=true;
reading.place([cap,title],[],{safe,subject:()=>[face],measure:c=>[{w:c[2],box:c===cap.c?cap.raw:title.raw}],
  layout:new Map(),ground:block.groundAt,inkBox:q=>q.box,panels:[],full:[],last:1});
assert.equal(cap.c.readingOffsets.length,1);
assert.ok(cap.raw.y0+cap.c.readingOffsets[0].dy>title.raw.y1);
const tracker=evidence.tracker(q=>q.box);
for(let f=0;f<12;f++){
  const q={el:'a',start:0,w:'again',kind:'caption',alpha:1,color:'rgb(240, 210, 108)',box:{...cap.raw,px:20}};
  tracker.frame(f,[q,{...q,el:'b',w:'climb',kind:'scene',headline:true,box:{...title.raw,px:20}}]);
}
const tracks=tracker.end();assert.equal(tracks[0].runs[0].color,'#f0d26c');
const python=process.env.PYTHON||path.resolve('.venv/bin/python');
const encoded=JSON.parse(execFileSync(python,['-c',`import json,sys
sys.path.insert(0,'kit')
from encoded_captions import CaptionFrames
tracks=json.loads(sys.argv[1])
p=CaptionFrames(tracks,.1)
for n in range(12):
    p.observe(n,None,lambda image,r: [1 if n<8 or r is tracks[1]['runs'][0] and n!=9 else 0])
print(json.dumps(p.finish()))`,JSON.stringify(tracks)],{timeout:15000,stdio:['ignore','pipe','pipe']}));
const transcript=['again','climb','out'].map(word=>({word,start:0,end:.4}));
let [over,min,all]=evidence.rows(transcript,{fps:24,captionEvidence:tracks},encoded,spoken.sameWord);
assert.equal(over.frames,8);assert.equal(all.covered,2);assert.equal(all.coverage,2/3);assert.equal(min.frames,0);
encoded.longest[1]=7;
[over,min,all]=evidence.rows(transcript.slice(0,2),{fps:24,captionEvidence:tracks},{...encoded,overlap:[]},spoken.sameWord);
assert.ok(over.ok && all.ok);assert.equal(min.frames,7);assert.equal(min.ok,false);
console.log('Frame handoffs, caption bands, word holds and coverage passed');

const spec={emph:1}, glyphs=['WE','SAVED','A','TRIP'].map((txt,i)=>({txt,i,a:i*.1}));
assert.ok(block.place(glyphs,2,spec,{safe:box(0,0,1000,1000),head:()=>null,avoid:[],
  measure:(k,size)=>({asc:size*.75,desc:size*.04,w:size*.42*k.txt.length,track:0})}));
const [setup,accent,article,finish]=glyphs;
assert.equal(article.y,finish.y);
assert.ok(accent.box[1]-setup.box[3]<accent.asc*.12 && article.box[1]-accent.box[3]<accent.asc*.12);
const attached={...head,wordEdit:true,html:'<span>WE</span><span class="brush">SAVED</span><span>A TRIP</span>'};
const spread=glyphs.map((k,i)=>({at:attached.start,w:k.txt,role:'headline',runs:[{box:[.2,[.1,.45,.8,.8][i],.3,.08]}]}));
assert.equal(evidence.brushWarnings([attached],spread).length,1);
