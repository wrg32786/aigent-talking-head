// Compare the visible ink of opening, payoff and closing titles.
// In: prepared roles, normalized word rectangles and decoded frame confirmations.
// Out: separate judge rows for opening size, payoff dominance, handoff and CTA rank.
'use strict';
function rows(flips,shown,frames,height=1920){
  const tracks=shown.captionEvidence||[], visible=frames?.visible;
  const atFrame=(t,n)=>t.runs.find(r=>r.a<=n && n<r.b)?.box;
  const ink=tracks.map((t,i)=>({...t,spans:visible?.[i]||[]}));
  const live=(t,n)=>t.spans.some(([a,b])=>a<=n && n<b);
  const heads=ink.filter(t=>t.role==='headline');
  const cap=t=>Math.max(0,...t.runs.filter(r=>t.spans.some(([a,b])=>a<r.b && b>r.a)).map(r=>r.box[3]*height));
  const opening=shown.openingClaim?.target ? {start:0,minCap:shown.openingClaim.target/height} : flips.find(f=>f.mode===7 && f.minCap);
  const asks=flips.filter(f=>f.mode===7 && f.cta),payoffs=shown.payoffs||[];
  const row=(id,count,at)=>({id,ok:visible && count ? !at.length : null,at});
  const short=[],levels=[],late=[],rank=[];
  if(opening){
    const actual=Math.max(0,...heads.filter(t=>t.at===opening.start).map(cap));
    if(actual+2<opening.minCap*height)short.push({at:opening.start,actual,target:opening.minCap*height});
  }
  for(const p of payoffs){
    const group=heads.filter(t=>t.at===p.at),hero=group.find(t=>t.w.toLowerCase()===p.hero.toLowerCase());
    const first=Math.min(...group.flatMap(t=>t.spans.map(s=>s[0])));
    if(!Number.isFinite(first) || ink.some(t=>(t.at<p.at || t.at===p.at && t.role==='caption') && live(t,first)))late.push({at:p.at});
    let pair=false,failed=false;
    for(const [a,b] of hero?.spans||[])for(let n=a;n<b && !failed;n++){
      const h=atFrame(hero,n);
      for(const t of group.filter(t=>t!==hero && live(t,n))){
        pair=true;
        const s=atFrame(t,n);
        const overlap=h[0]<s[0]+s[2] && s[0]<h[0]+h[2] && h[1]<s[1]+s[3] && s[1]<h[1]+h[3];
        if(overlap || h[3]+1/height<1.6*s[3]){
          levels.push({at:n/shown.fps,word:hero.w,other:t.w,overlap});failed=true;break;
        }
      }
    }
    if(!pair)levels.push({at:p.at,word:p.hero,what:'pair missing'});
  }
  for(const f of asks){
    const keys=String(f.key||f.text).toLowerCase().split(/\s+/);
    const actual=Math.max(0,...heads.filter(t=>t.at===f.start && keys.includes(t.w.toLowerCase())).map(cap));
    const peer=Math.max(0,...heads.filter(t=>t.at<f.start).map(cap));
    if(actual<=peer)rank.push({at:f.start,actual,largestEarlier:peer});
  }
  return [row('opening hero target on export',opening,short),row('brush payoff dominance on export',payoffs.length,levels),
    row('setup cleared at payoff onset',payoffs.length,late),row('CTA strictly largest letters on export',asks.length,rank)];
}
module.exports={rows};
