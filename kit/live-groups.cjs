// Schedule short groups of spoken words to stay through their sentence or shot.
// In: titled words, speech punctuation, picture cuts and the selected pile treatment.
// Out: group lifetimes, the reference's concurrency and comparable plan and judge rows.
'use strict';
const eligible=f=>!(f.coveragePile && f.groupCap) && f.mode===7 && ['pile','cluster'].includes(f.build) && !f.minCap && !f.asWritten &&
  !f.cta && !f.stack && !f.shotRoom && !f.lock && !f.follow && !f.each?.some(e=>e.at||e.place||e.curve||e.angle||e.stay) && f.words?.length;
const ends=w=>/[.!?][”"')]*$/.test(w);
function cutsOf(cut,build,edges){
  return [...edges,...require('./shot-clock.cjs').starts(cut,build).filter(c=>c.shot).map(c=>c.at)];
}
function clean(flips){
  return flips.map(f=>{
    if(!f.liveGroups)return f;
    const {liveGroups,groupEnd,...rest}=f;
    return {...rest,end:groupEnd};
  });
}
function arrange(flips,cuts,speech,pick){
  if(!pick || pick.maxWords)return;
  const titles=flips.filter(f=>f.mode===7).sort((a,b)=>a.start-b.start);
  const groups=[];
  for(const f of titles.filter(eligible)){
    const next=titles.find(o=>o.start>f.start && !eligible(o));
    const end=Math.min(next?.start??Infinity,speech.at(-1)?.end??f.end);
    f.groupEnd=f.beforeHandoff??f.end;
    delete f.heroUntil;delete f.handoffFrom;delete f.handoffEnd;delete f.beforeHandoff;
    f.liveGroups=[];
    for(let i=0;i<f.words.length;){
      const [at,,word]=f.words[i], boundary=speech.find(w=>w.start>=at-.05 && ends(w.word));
      const z=Math.min(end,boundary?.end??end,...cuts.filter(t=>t>at+.001));
      const key=String(f.key||'').toLowerCase().split(/\s+/);
      let n=1;
      // A named hero stands as its own group. Supporting words form short phrases.
      if(key[0]===word.toLowerCase() && key.every((s,k)=>f.words[i+k]?.[2].toLowerCase()===s))n=Math.min(key.length,f.words.slice(i,i+key.length).filter(w=>w[0]<z).length)||1;
      else if(f.words[i+1] && f.words[i+1][0]<z && !key.includes(f.words[i+1][2].toLowerCase()) && !key.includes(word.toLowerCase()))n=2;
      const group={i,n,at,end:Math.max(at,Math.min(z,end)),slot:groups.length%4};
      f.liveGroups.push(group); groups.push(group); i+=n;
    }
  }
  groups.forEach((g,i)=>{if(groups[i+4])g.end=Math.min(g.end,groups[i+4].at)});
  for(const f of titles.filter(f=>f.liveGroups))f.end=Math.max(...f.liveGroups.map(g=>g.end));
}
function average(ranges,fps){
  const events=new Map();
  for(const [a,b] of ranges){
    const start=Math.ceil(a*fps-1e-6),end=Math.ceil(b*fps-1e-6);
    if(end<=start)continue;
    events.set(start,(events.get(start)||0)+1); events.set(end,(events.get(end)||0)-1);
  }
  let n=0,t=0,frames=0,total=0,max=0;
  for(const [now,change] of [...events].sort((a,b)=>a[0]-b[0])){
    if(n){frames+=now-t;total+=(now-t)*n;max=Math.max(max,n)}
    n+=change;t=now;
  }
  return {mean:frames?total/frames:0,max};
}
function reference(record){
  if(!record?.texts)return null;
  return average(record.texts.filter(w=>w.size!=='small').map(w=>[w.f0,w.f1+1]),1).mean||null;
}
function row(values,target){
  return {id:'simultaneous live word groups',ok:target>0?values.max<=4 && values.mean>=Math.min(4,target)*.80:null,
    ours:values.mean,peak:values.max,theirs:target??null,at:[],fix:'Hold earlier groups through the line and give incoming words their own free space.'};
}
const plan=(flips,target)=>row(average(flips.flatMap(f=>(f.liveGroups||[]).map(g=>[g.at,g.end])),24),target);
function beatPlan(beats,pick){
  const cues=[],speech=[];
  for(const b of beats){
    const words=b.said.trim().split(/\s+/),dt=(b.end-b.start)/words.length;
    const line=words.map((word,i)=>({word,start:b.start+i*dt,end:b.start+(i+1)*dt}));
    speech.push(...line);
    for(const fire of b.fires||[]){
      if(!/^title(?:Build|Style|Effect):/.test(fire.id))continue;
      const hit=require('./word-edits.cjs').find(line,fire.say);
      if(!hit)continue;
      cues.push({mode:7,start:hit.start,end:b.end,key:fire.fields?.hero,build:fire.id.split(':')[1],
        words:line.slice(hit.i,hit.i+hit.n).map(w=>[w.start,w.end,w.word])});
    }
  }
  arrange(cues,[],speech,pick);
  return plan(cues,pick.average);
}
function drawn(flips,shown,target){
  if(shown.groupCounts){
    const up=shown.groupCounts.filter(n=>n>0);
    return row({mean:up.length?up.reduce((a,b)=>a+b,0)/up.length:0,max:Math.max(0,...new Set(up))},target);
  }
  const ranges=[];
  for(const f of flips.filter(f=>f.liveGroups)){
    for(const group of f.liveGroups){
      const words=shown.words.filter(w=>w.at===f.start && w.kind==='title' && w.group===group.i);
      // A group is present on just the frames with actual ink, including a hide in mid-phrase.
      const intervals=words.map(w=>[w.a,w.b]).sort((a,b)=>a[0]-b[0]), merged=[];
      for(const [a,b] of intervals){
        const last=merged.at(-1);
        if(last && a<=last[1])last[1]=Math.max(last[1],b);else merged.push([a,b]);
      }
      ranges.push(...merged);
    }
  }
  return row(average(ranges,1),target);
}
module.exports={arrange,clean,cutsOf,reference,plan,beatPlan,drawn};
