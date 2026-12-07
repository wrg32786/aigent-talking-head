// Cut between the filmed and closer views on the script's turns.
// In: a cut, timed words, tracked speech sections, reserved inserts and lists.
// Out: source-contiguous segments on the same audio clock, using the existing static crop.
'use strict';
const fs=require('fs'),path=require('path');
const R=require('../rules.cjs'),reframe=require('../reframe.cjs'),spoken=require('../spoken.cjs');
const {takeOfFor}=require('../shot-clock.cjs');
const frame=t=>Math.round(t*24),sec=n=>n/24;
const MAX=84, MIN=21;
const norm=w=>spoken.norm(w.word);
const join=/^(and|but|yet|so|although|however|instead|except|until|because)$/;
function candidates(words,lines){
  const times=new Map();
  const mark=(t,w)=>times.set(frame(t),Math.max(w,times.get(frame(t))||0));
  for(const l of lines)mark(l.a,['turn','contrast-pair','bad-consequence'].includes(l.cls)?9:4);
  for(let i=1;i<words.length;i++){
    const w=words[i],last=words[i-1],word=norm(w);
    let weight=1;
    if(join.test(norm(last)) && /^(we|it|they|he|she|our|their|each|every|i|the|my|your|that|this)$/.test(word))weight=10;
    else if(!['and','or'].includes(word) && join.test(word))weight=7;
    else if(/[,;:.!?]$/.test(last.word) || w.start-last.end>.24)weight=5;
    mark(w.start,weight);
  }
  return times;
}
function reserved(cut,lines,flips,total){
  const spans=(cut.inserts||[]).filter(s=>!s.skip && s.dur>0).map(s=>[frame(s.at),frame(s.at+s.dur),'insert']);
  for(const f of flips){
    const isList=f.build==='built-list'||f.liveGroups?.length>1||f.lines==='stack' ||
      lines.some(l=>l.items && l.a<f.end && l.b>f.start && spoken.norm(l.items.join(' '))===spoken.norm(f.text));
    const end=f.cta && (f.holdLast || f.end>=90) || (f.build==='card' || f.scene==='end-card') && f.end>=total/24;
    if(isList||end)spans.push([frame(f.start),Math.min(total,frame(f.end)),end?'end':'list']);
  }
  return spans;
}
function intervals(lo,hi,startsClose,endsClose,options) {
  const marks=[lo];
  while(hi-marks.at(-1)>MAX){
    const start=marks.at(-1);
    const choices=[...options].filter(([f])=>f>=start+MIN && f<=start+MAX && f<=hi-MIN);
    const cost=([f,rank])=>Math.abs(f-start-65)/16-rank;
    choices.sort((a,b)=>cost(a)-cost(b));
    marks.push(choices[0]?.[0]??start+MAX);
  }
  // Between two lists, both ends need a close view. Keep a single short close
  // view, or open out in the middle when there is room for all three beats.
  if(startsClose && endsClose && marks.length%2===0){
    const ends=[...marks,hi];
    const longest=marks.map((a,i)=>({a,b:ends[i+1]})).sort((u,v)=>(v.b-v.a)-(u.b-u.a))[0];
    if(longest.b-longest.a>=2*MIN){
      const mid=(longest.a+longest.b)/2;
      const valid=[...options.keys()].filter(f=>f>=longest.a+MIN && f<=longest.b-MIN);
      marks.push(valid.sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid))[0]??Math.round(mid));
      marks.sort((a,b)=>a-b);
    }
  }
  const close=startsClose || endsClose && marks.length%2===1;
  return marks.map((a,i)=>({a,b:marks[i+1]??hi,close:i%2?!close:close}));
}
function windows(cut,lines,flips,words,takeOf,sourceCuts){
  const tl=R.timeline(cut),end=frame(tl.segs.at(-1).end);
  const protectedViews=reserved(cut,lines,flips,end),edges=new Set([0,end]);
  let last;
  for(const {s,start,end:stop} of tl.segs){
    const src=takeOf(s)||s.file;
    if(!last || src!==last.src || Math.abs((s.zoom||1)-(last.s.zoom||1))>.09)edges.add(frame(start));
    if(s.camera || s.asked || s.push || s.bigPunch || s.norm || s.wordCut || s.zoom>1.05)
      protectedViews.push([frame(start),frame(stop),'fixed']);
    if(s.pad)protectedViews.push([frame(stop-s.pad),frame(stop),'fixed']);
    for(const t of sourceCuts(s.file)||[])if(t>s.in && t<s.out)edges.add(frame(start+t-s.in));
    last={src,s};
  }
  for(const [a,b] of protectedViews){edges.add(a);edges.add(b);}
  const cuts=[...edges].filter(f=>f>=0 && f<=end).sort((a,b)=>a-b);
  const options=candidates(words,lines),close=[];
  for(let i=1;i<cuts.length;i++){
    const a=cuts[i-1],b=cuts[i];
    if(protectedViews.some(([x,y])=>a<y && b>x))continue;
    const byList=(f,j)=>protectedViews.some(s=>s[j]===f && s[2]==='list');
    close.push(...intervals(a,b,byList(a,1),byList(b,0),options).filter(v=>v.close));
  }
  return close;
}
function split(cut,views,crop){
  const pieces=[];
  for(const {s,start,end} of R.timeline(cut).segs){
    const matches=[];
    for(const v of views){
      const a=Math.max(v.a,frame(start)),b=Math.min(v.b,frame(end));
      if(a>=b)continue;
      const framing=crop(s,s.in+(a===frame(start)?0:sec(a)-start),b===frame(end)?s.out:s.in+sec(b)-start);
      if(framing?.zoom>=1.25)matches.push({a,b,framing});
    }
    const edges=[...new Set(matches.flatMap(v=>[v.a,v.b]))].filter(f=>f>frame(start) && f<frame(end)).sort((a,b)=>a-b);
    let from=start;
    for(const to of [...edges.map(sec),end]){
      const piece={...s};
      if(from!==start)Object.assign(piece,{in:s.in+from-start,transition:'cut',fadeIn:0,cadenceCut:true,recut:true});
      if(to!==end){piece.out=s.in+to-start;delete piece.pad;delete piece.more;delete piece.fadeOut;}
      const view=matches.find(v=>v.a<=frame(from) && v.b>=frame(to));
      if(view)Object.assign(piece,view.framing,{cadence:true,cadenceCut:piece.cadenceCut || from>start || undefined,punchDelay:0,punchRoom:false});
      pieces.push(piece);from=to;
    }
  }
  return pieces;
}
function apply(build,cut,lines){
  if(!cut.segs?.length || cut.refShots?.length)return null;
  const file=path.join(build,'plan.json');
  let plan;try{plan=JSON.parse(fs.readFileSync(file));}catch{return null;}
  if(!['brain','look'].includes(plan.mode) || plan.brain?.repo)return null;
  if(!lines.length)lines=(plan.brain?.beats||[]).map(b=>({a:b.start,b:b.end,cls:b.cls,
    items:b.cls==='list'?require('../line-graphics/index.cjs').stickyOf(b.text,true)?.big:null}));
  if(!lines.length)return null;
  const flips=require('../look.cjs').open(build).caps.flips.filter(f=>f.mode===7 || f.scene==='end-card');
  const old=cut.turnFraming;
  const digest=data=>require('crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex');
  const source=old && digest(cut.segs)===old.result ? old.source : cut.segs;
  const signature=digest([source,cut.inserts?.map(s=>[s.at,s.dur,s.skip]),flips.map(f=>[f.start,f.end,f.build,f.liveGroups?.length,f.lines,f.cta,f.text,f.scene,f.holdLast]),lines.map(l=>[l.a,l.b,l.cls,l.items])]);
  if(signature===old?.signature)return null;
  const original={...cut,segs:source};
  const words=spoken.timeline(source,build);
  if(!words.length)return null;
  const fileCuts=new Map();
  const views=windows(original,lines,flips,words,takeOfFor(build),f=>{
    if(!fileCuts.has(f))fileCuts.set(f,require('../picturecheck.cjs').sceneCuts(path.resolve(build,f)));
    return fileCuts.get(f);
  });
  const local=path.resolve(__dirname,'../../.venv/bin/python');
  const python=process.env.PYTHON || (fs.existsSync(local)?local:'python3');
  const edits=split(original,views,(s,a,b)=>{
    const file=path.resolve(build,s.file),face=reframe.measure(python,file,[[a,b]])[0];
    if(!face)return null;
    const {spawnSync}=require('child_process');
    const probe=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',file],{encoding:'utf8'});
    const [w,h]=String(probe.stdout).split(',').map(Number);
    const target={...face,faceH:face.faceH*1.42,eyeY:face.eyeY};
    const got=reframe.cropFor(face,target,{maxZoom:Math.min(1.6,reframe.maxZoom(w,h))});
    // Anchor near the crown on a titled span to keep the available headroom.
    return {zoom:got.zoom,punchX:got.punchX,punchY:Math.min(1,Math.max((got.head[1]*got.zoom-.97)/(got.zoom-1||1),Math.min(got.punchY,got.head[0]),0)),reframed:true};
  });
  if(!old && !edits.some(s=>s.cadence))return null;
  cut.segs=edits;
  cut.turnFraming={source,signature,result:digest(edits)};
  return edits.filter(s=>s.cadence).length;
}
module.exports={apply,windows,split,reserved};
