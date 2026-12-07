// Match continuous talking-head views to the measured shot length of a picked reference.
// In: the cut, phrase onsets, source scene changes and reference shot lengths in seconds.
// Out: straight reframes on the existing audio clock, and intervals held longer than the reference allows.
'use strict';
const fs = require('fs'), path = require('path');
const {timeline} = require('../rules.cjs');
const {takeOfFor} = require('../shot-clock.cjs');
const read = f => { try { return JSON.parse(fs.readFileSync(f,'utf8')); } catch { return null; } };
const ordered = times => [...new Set(times.map(t=>Math.round(t*24)/24))].sort((a,b)=>a-b);
const gaps = times => times.slice(1).map((end,i)=>({at:times[i],end}));
function referenceMeans(refs) {
  return refs.flatMap(ref=>{
    const shots=read(path.join(ref.dir,'extras.json'))?.shots, seconds=read(path.join(ref.dir,'frames.json'))?.seconds;
    return shots?.length>1 && seconds>0 ? [seconds/shots.length] : [];
  });
}
function ratesFor(build) {
  const plan=read(path.join(build,'plan.json'));
  const rates=require('../plan-fidelity/index.cjs').planOf(build)?.referenceShotSeconds;
  if(rates?.length) return rates;
  if(plan?.mode!=='look' || !plan.recipe) return [];
  const recipe=read(path.resolve(build,plan.recipe));
  return recipe?.from?.reference && recipe.pace?.shots>1 ? [recipe.pace.shotMean] : [];
}
function row(average,times,end) {
  const at=average>0?gaps(ordered([0,...times.filter(t=>t>0 && t<end),end])).filter(g=>g.end-g.at>2*average+1/24):[];
  return {id:'single view held longer than twice the reference average',ok:average>0?!at.length:null,target:average,at,fix:'Change framing on a spoken phrase within the long view.'};
}
function plan(cut,lines,rates,takeOf,sourceCuts) {
  const tl=timeline(cut), end=tl.segs.at(-1)?.end;
  if(!end || !rates.some(x=>x>0) || !lines.length || cut.cadence) return null;
  const visible=[0,end], protectedSpans=[], inserts=(cut.inserts||[]).filter(s=>!s.skip && s.dur>0);
  let lastTake, lastZoom;
  for(const {s,start,end:stop} of tl.segs){
    const take=takeOf(s)||s.file, zoom=s.zoom||1;
    if(take!==lastTake || Math.abs(Math.log(zoom/lastZoom))>=Math.log(1.12) || s.wordCut || s.jump){
      visible.push(start);lastZoom=zoom;
    }
    lastTake=take;
    const cuts=sourceCuts(s.file);
    if(cuts===null || cuts.some(t=>t>s.in+.05 && t<s.out-.05) || s.norm || s.asked || s.push || s.bigPunch || s.camera || s.wordCut || s.pad) protectedSpans.push([start,stop]);
    for(const t of cuts||[]) if(t>s.in && t<s.out) visible.push(start+t-s.in);
  }
  for(const s of inserts){visible.push(+s.at,+s.at + +s.dur);protectedSpans.push([+s.at,+s.at + +s.dur]);}
  const clock=ordered(visible.filter(t=>t>=0 && t<=end)), current=end/(clock.length-1);
  const means=rates.filter(x=>x>0).sort((a,b)=>Math.abs(a-current)-Math.abs(b-current));
  const average=means[0], fastest=Math.min(...means);
  const phrases=ordered(lines.map(l=>l.a)), jumps=[];
  for(const {at,end:stop} of gaps(clock)){
    let prev=at;
    while(stop-prev>average*1.6){
      const options=phrases.filter(t=>t-prev>=fastest-1/24 && stop-t>=fastest-1/24 && !protectedSpans.some(([a,b])=>t>=a && t<b));
      if(!options.length) break;
      const next=options.sort((a,b)=>Math.abs(a-prev-average)-Math.abs(b-prev-average))[0];
      jumps.push({at:next,end:stop});prev=next;
    }
  }
  const edits=[];
  for(const {s,start,end:stop} of tl.segs){
    const marks=[start,...jumps.map(j=>j.at).filter(t=>t>start+.045 && t<stop-.045),stop];
    for(let i=1;i<marks.length;i++){
      const a=marks[i-1],b=marks[i],active=jumps.filter(j=>j.at<=a+.045 && j.end>a+.045);
      const piece={...s};
      if(i>1){piece.in=s.in+a-start;piece.cadenceCut=true;piece.recut=true;piece.transition='cut';piece.fadeIn=0;}
      if(i<marks.length-1){piece.out=s.in+b-start;delete piece.more;delete piece.pad;delete piece.fadeOut;}
      if(active.length && !protectedSpans.some(([p,q])=>a<q && b>p)){
        const z=s.zoom||1, focus=s.punchY??.5;
        let shifted=z>=1.16 ? z/1.16 : z*1.16;
        if(s.head) for(const [point,bound] of [[s.head[0],.12],[s.head[1],.85]])
          if((point-focus)*(bound-focus)>0) shifted=Math.min(shifted,(bound-focus)/(point-focus));
        piece.zoom=active.length%2 ? Math.max(1,+shifted.toFixed(3)) : z;
        piece.cadence=true;piece.punchDelay=0;piece.punchRoom=false;
        if(jumps.some(j=>Math.abs(j.at-a)<.045)){piece.cadenceCut=true;piece.transition='cut';}
      }
      edits.push(piece);
    }
  }
  cut.segs=edits;
  const actual=timeline(cut).segs.filter(({s,i})=>i && s.cadenceCut && Math.abs(Math.log((s.zoom||1)/(edits[i-1].zoom||1)))>=Math.log(1.08)).map(g=>g.start);
  const measured=ordered([...clock.filter(t=>Math.abs(t-end)>.04),...actual]);
  cut.cadence={average,fastest,added:actual,views:measured,holds:row(average,measured,tl.total).at};
  return cut.cadence;
}
function apply(build,cut,lines){
  const rates=ratesFor(build);if(!rates.length || cut.cadence)return null;
  const cache=new Map();
  return plan(cut,lines,rates,takeOfFor(build),file=>{
    if(!cache.has(file))cache.set(file,require('../picturecheck.cjs').sceneCuts(path.resolve(build,file)));
    return cache.get(file);
  });
}
function judge(cut,refs,observed,end) {
  const rates=refs.filter(r=>r.cuts?.length).map(r=>r.seconds/(r.cuts.length+1));
  const reference=cut.cadence?.average || rates.sort((a,b)=>Math.abs(a-end/(observed.length+1))-Math.abs(b-end/(observed.length+1)))[0];
  const views=cut.cadence?.views;
  return row(reference,views?observed.filter(t=>views.some(v=>Math.abs(v-t)<.12)):observed,end);
}
module.exports={referenceMeans,apply,plan,row,judge};
