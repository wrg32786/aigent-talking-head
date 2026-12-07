// Measure continuous talking-head framing, leaving out actual insert and end-card spans.
// In: decoded framing changes on the reel clock, cut, title flips and duration.
// Out: the longest held view, its bounds and every hold over the target.
'use strict';
function row(cut,flips,changes,end){
  const id='longest uninterrupted talking-head framing';
  if(!changes)return {id,ok:null,at:[]};
  const exclude=(cut.inserts||[]).filter(s=>!s.skip && s.dur>0).map(s=>[s.at,+s.at+s.dur]);
  for(const f of flips||[])if((f.cta && (f.holdLast || f.end>=90) || f.build==='card' || f.scene==='end-card') && f.end>=end-.05)exclude.push([f.start,end]);
  const sorted=[...new Set([0,end,...changes,...exclude.flat()])].filter(t=>t>=0 && t<=end).sort((a,b)=>a-b);
  const spans=sorted.slice(1).map((b,i)=>({at:sorted[i],end:b,seconds:+(b-sorted[i]).toFixed(3)}))
    .filter(s=>!exclude.some(([a,b])=>(s.at+s.end)/2>=a && (s.at+s.end)/2<b));
  const longest=spans.sort((a,b)=>b.seconds-a.seconds)[0],at=spans.filter(s=>s.seconds>3.5+1/24);
  return {id,ok:longest ? !at.length : null,ours:longest?.seconds,longest,at,target:3.5,fix:'Cut to a closer view on a spoken turn and open back out for the list.'};
}
module.exports={row};
