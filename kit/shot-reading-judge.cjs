// Judge list order, caption contrast on cards and cut ownership in the exported frames.
// In: ordered nouns, timed word tracks, transcript occurrences and decoded contrast.
// Out: independent rows with the words and frames that failed.
'use strict';
const {visualOrder}=require('./caption-order.cjs');
const {sameWord}=require('./spoken.cjs');
function rows(shown,encoded,cuts,spoken){
  const lists=shown.speechRead?.lists||[],cards=shown.captionCards||[],tracks=shown.captionEvidence||[];
  const visible=encoded?.visible, order=[],duplicates=[],contrast=[];
  const active=(i,n)=>visible?.[i]?.some(([a,b])=>a<=n && n<b);
  function words(n){
    return tracks.flatMap((t,i)=>{
      if(!active(i,n))return [];
      const box=t.runs.find(r=>r.a<=n && n<r.b)?.box;
      return box?[{...t,i,box}]:[];
    });
  }
  for(const l of lists){
    // The first settled final-list frame must contain every noun simultaneously.
    const start=Math.max(l.at,...(l.times||[]).filter(Number.isFinite));
    let completed=false;
    for(let n=Math.ceil(start*shown.fps);n<Math.min(shown.frames,Math.ceil(l.end*shown.fps));n++){
      const labels=words(n).filter(w=>w.role==='headline' && w.at===l.at).sort(visualOrder);
      if(labels.length!==(l.items||[]).length)continue;
      completed=true;
      if(labels.some((w,i)=>!sameWord(w.w,l.items[i]))){order.push({at:n/shown.fps,read:labels.map(w=>w.w),spoken:l.items});break;}
    }
    if(!completed)order.push({at:l.at,what:'complete list missing'});
  }
  for(const cut of cuts){
    const n=Math.ceil(cut*shown.fps-1e-6);
    // A short fade can leave an empty frame between two draws of the same word.
    const near=offsets=>[...new Map(offsets.flatMap(d=>words(n+d)).map(w=>[w.i,w])).values()];
    const after=near([0,1,2]);
    for(const left of near([-1,-2])){
      const right=after.find(w=>sameWord(w.w,left.w));
      if(!right)continue;
      // A deliberately held headline/list is one continuous drawing. A new
      // cue showing the same occurrence again is a repeated word.
      if(left.i===right.i && left.role==='headline' && active(left.i,n-1) && active(left.i,n))continue;
      const occurrences=spoken.filter(w=>sameWord(w.word,left.w) &&
        w.end>=cut-.35 && w.start<=cut+.35);
      if(left.i!==right.i && occurrences.some(w=>w.start<cut) && occurrences.some(w=>w.start>=cut))continue;
      duplicates.push({at:cut,word:left.w});
    }
  }
  for(const [i,t] of tracks.entries()){
    if(t.role!=='caption' || !cards.some(c=>t.runs.some(r=>r.a/shown.fps<c.at+c.dur && r.b/shown.fps>c.at)))continue;
    const ratio=encoded?.contrast?.[i];
    if(!(ratio>=4.5))contrast.push({at:t.at,word:t.w,ratio:ratio??null});
  }
  const row=(id,count,at)=>({id,ok:visible && count ? !at.length : null,at});
  const cardCaptions=tracks.some(t=>t.role==='caption' && cards.some(c=>t.runs.some(r=>r.a/shown.fps<c.at+c.dur && r.b/shown.fps>c.at)));
  return [row('list glance order equals spoken order',lists.length,order),row('card caption contrast at least 4.5:1',cardCaptions,contrast),
    row('no spoken word repeated across a cut',cuts.length,duplicates)];
}
module.exports={rows};
