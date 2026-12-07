// Replay the saved geometry, speech onsets and frame intervals that exposed the reading faults.
// In: an early position-only claim, an exact brush pin, a counted list and a caption on a cut.
// Out: assertions on the prepared cues, final ink transforms and decoded visibility rows.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import opening from '../kit/opening-headline.cjs';
import entrance from '../kit/entrance.cjs';
import authored from '../kit/authored-layout.cjs';
import speech from '../kit/speech-block.cjs';
import built from '../kit/built-list.cjs';
import handoff from '../kit/caption-handoff.cjs';
import clearance from '../kit/word-clearance.cjs';
import page from '../kit/page-caption.cjs';
import titleSafe from '../kit/title-safe.cjs';
import reading from '../kit/reading-layout.cjs';
import judge from '../kit/phrase-reading-judge.cjs';
import ink from '../kit/text-ink.cjs';

const hook={mode:7,start:.666,end:1.75,build:'cluster',key:'HIGH TIDE',text:'HIGH TIDE',
  lock:{at:[.47,.22]},geometry:'position',phrase:true,hookWord:true,words:[[.666,.85,'HIGH'],[.75,1.05,'TIDE']]};
const late={mode:7,start:6.875,end:8.27,minCap:.1,text:'WIND'};
const cut={segs:[{in:0,out:4.875,zoom:2.079,punchY:.239,head:[.272,.371]}]};
assert.ok(opening.headroom(cut,[hook,late],.13).length);
assert.ok(cut.segs[0].punchY<.2);
opening.plan([hook,late]);
assert.equal(hook.start,0);assert.equal(hook.minCap,.1);assert.equal(late.minCap,undefined);
assert.equal(hook.words[0][0],.666);
const safe={x0:65,x1:950,y0:250,y1:1490};
const rows=opening.compose({4:hook},[['HIGH','TIDE']],()=>({w:200,asc:75}),safe,null,480,900,1920);
assert.deepEqual(rows,[['HIGH'],['TIDE']]);
const tokens=hook.words.map(([a,,txt],i)=>({a,ta:a,txt,i}));
entrance.opening(tokens,hook.openingWords);
assert.ok(tokens.every(k=>k.readTogether && k.a===0 && k.ta===0));

const title={mode:7,start:12,end:13.375,text:'WE MADE A MAP',build:'pile',geometry:'exact',
  each:[{i:0,at:[.47,.171],size:153},{i:1,at:[.47,.264],size:224},{i:2,n:2,at:[.47,.346],size:74}]};
speech.prepare([title],{12:{emph:1}});
const glyphs=title.text.split(' ').map((txt,i)=>({txt,i,x:0,y:0,w:40,size:48,track:0}));
const metric=(k,s)=>({asc:s*(k.i===1?.77:.80),desc:s*.03,w:s*.40*k.txt.length});
authored.settle(glyphs,title,metric,Number);
const [setup,brush]=glyphs;
const height=g=>g.box[3]-g.box[1];
assert.ok(height(brush)>=1.6*height(setup));assert.equal(brush.size,224);

const box=(x0,y0,x1,y1)=>({x0,y0,x1,y1});
const transform=(b,k)=>!k?b:box(k.cx+(b.x0-k.cx)*k.s+k.dx,k.cy+(b.y0-k.cy)*k.s+k.dy,
  k.cx+(b.x1-k.cx)*k.s+k.dx,k.cy+(b.y1-k.cy)*k.s+k.dy);
const union=(a,b)=>box(Math.min(a.x0,b.x0),Math.min(a.y0,b.y0),Math.max(a.x1,b.x1),Math.max(a.y1,b.y1));
const el=(f,raw)=>({s:f.start,e:f.end,c:[f.start,f.end,f.text,f.mode,f],kind:f.mode===7?'title':'caption',
  fixed:authored.fixed(f),smin:.95,raw,box:raw,hide:[]});
const rectangles=glyphs.map(g=>box(...g.box));
const pinned=el(title,rectangles.reduce(union));
const face=t=>box(440,t<13.2?740:660,830,1150);
clearance.place([pinned],{safe,column:null,layout:new Map(),head:face,offset:page.offset,fit:titleSafe.fit,
  measure:()=>rectangles.map(box=>({box})),inkBox:q=>q.box,xfBox:transform,last:title.end});
assert.ok(pinned.xf);assert.deepEqual(pinned.hide,[]);
for(let n=288;n<321;n++)for(const b of rectangles){
  const q=transform(b,pinned.xf);
  assert.ok(q.y1<=face(n/24).y0 || q.y0>=face(n/24).y1 || q.x1<=440 || q.x0>=830);
}
const wish={mode:0,start:29.33,end:29.54,text:'Next',words:[[29.33,29.49,'Next']]};
const next={mode:7,start:29.541,end:30.666,speechBlock:{emph:2,emphasisAt:29.875}};
handoff.prepare([wish,next],{cuts:[29.333,30.666]});
assert.equal(Math.round((wish.end-wish.start)*24),8);
assert.equal(next.showAfter,wish.end);

const list={mode:7,start:17.583,end:20.877,build:'built-list',text:'FIELD | NOTES | MAPS',geometry:'exact',
  each:[{i:0,at:[.35,.19],size:145},{i:1,at:[.64,.31],size:145},{i:2,at:[.25,.405],size:145}]};
const spec={items:[['FIELD'],['NOTES'],['MAPS']],times:[18.268,19.096,20.401],end:list.end};
speech.prepare([list],{[list.start]:spec});
assert.equal(list.speechBlock,spec);assert.ok(authored.fixed(list));assert.equal(list.handoffEnd,list.end);
const nouns=spec.items.map(([txt])=>[{txt,a:0}]);
built.time(nouns,false,undefined,list.speechBlock.times);
const nounBoxes=[box(98,303,621,428),box(395,534,947,659),box(76,716,428,839)];
const labels=el(list,nounBoxes.reduce(union));
const caps=[[17.58,18.27,'we mark'],[18.71,19.46,'and save'],[19.58,20.41,'then draw']].map(([start,end,text])=>el({mode:0,start,end,text},box(280,476,620,529)));
function measure(c,t){
  if(c===labels.c)return nouns.flat().flatMap((k,i)=>t>=k.a?[{w:k.txt,box:nounBoxes[i]}]:[]);
  const x=caps.find(x=>x.c===c), r=c.readingOffsets?.find(r=>r.at<=t && t<r.end);
  return [{w:c[2],box:r?transform(x.raw,reading.transform({cx:0,cy:0,s:1},r)):x.raw}];
}
reading.place([labels,...caps],[],{safe,column:null,panels:[],full:[],subject:()=>[box(460,732,910,1300)],
  measure,inkBox:q=>q.box,layout:new Map(),ground:()=>null,last:21,xfBox:transform});
const baseline=measure(caps[0].c,18)[0].box.y1;
for(const c of caps)for(let n=Math.ceil(c.s*24);n/24<c.e;n++){
  const b=measure(c.c,n/24)[0].box;
  assert.ok(Math.abs(b.y1-baseline)<=1);assert.ok(b.y0>=839+20 || b.y1<=303-20);
}
const track=(w,role,at,a,b,y,h)=>({w,role,at,runs:[{a,b,box:[.1,y,.2,h]}]});
const n=t=>Math.ceil(t*24-1e-6);
const tracks=[...tokens.map(k=>track(k.txt,'headline',0,0,42,.16+k.i*.12,.101)),
  ...nouns.flat().map((k,i)=>track(k.txt,'headline',list.start,n(k.a),n(list.end),nounBoxes[i].y0/1920,.065)),
  ...caps.map(x=>track(x.c[2],'caption',x.s,n(x.s),n(x.e),(baseline-50)/1920,50/1920))];
const shown={fps:24,frames:804,openingClaim:{text:hook.text,openingWords:2,allHero:true,target:192},
  speechRead:{lists:[{...spec,nouns:nouns.flat().map(k=>k.txt),at:list.start}]},captionEvidence:tracks};
const encoded={visible:tracks.map(t=>[[t.runs[0].a,t.runs[0].b]])};
const verdict=()=>judge.rows([hook,list,...caps.map(x=>x.c[4])],shown,encoded).map(r=>r.ok);
assert.deepEqual(verdict(),[true,true,true]);
tracks[1].runs[0].box[1]=tracks[0].runs[0].box[1];
assert.equal(verdict()[0],false);
tracks[1].runs[0].box[1]=.28;
encoded.visible[1][0][0]=1;tracks.at(-1).runs[0].box[1]=.26;encoded.visible[3][0][1]--;
assert.deepEqual(verdict(),[false,false,false]);

// A font can overhang its advance width. The contrast backing must cover that ink too.
let backing;
ink.captionShade({save(){},restore(){},measureText:()=>({width:80,actualBoundingBoxLeft:50,actualBoundingBoxRight:55,
  actualBoundingBoxAscent:38,actualBoundingBoxDescent:9}),fillRect(...args){backing=[this.fillStyle,...args]}},
  'proof','50px serif',400,900,'#e2c983');
assert.equal(backing[0],'black');assert.ok(backing[1]<350 && backing[1]+backing[3]>455);
const painted=[],saved=[];
const ctx={fillStyle:'rgba(22, 31, 40, 0.55)',globalAlpha:.45,
  save(){saved.push([this.fillStyle,this.globalAlpha]);},restore(){[this.fillStyle,this.globalAlpha]=saved.pop();},
  measureText:()=>({actualBoundingBoxLeft:5,actualBoundingBoxRight:45,actualBoundingBoxAscent:20,actualBoundingBoxDescent:5}),
  fillRect(){painted.push([this.fillStyle,this.globalAlpha]);},fillText(){painted.push([this.fillStyle,this.globalAlpha]);}};
const draw=ctx.fillText;
ink.cardRuns(ctx,()=>ctx.fillText('Map',104,90));
assert.deepEqual(painted,[['white',1],['#161f28',1]]);
assert.equal(ctx.fillText,draw);assert.equal(ctx.globalAlpha,.45);
const local=resolve(import.meta.dirname,'../.venv/bin/python');
execFileSync(process.env.PYTHON || (existsSync(local)?local:'python3'),
  [resolve(import.meta.dirname,'fixtures/card-caption-frames.py'),resolve(import.meta.dirname,'../kit'),backing[0]],{stdio:'inherit'});
console.log('Frame-zero claim, payoff, head clearance, list holds, caption band, card backing and eight-frame handoff passed');
