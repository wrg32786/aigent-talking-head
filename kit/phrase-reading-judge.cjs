// Check early claims and the reserved list block against the encoded word tracks.
// In: title/caption cues, prepared noun onsets and consecutive decoded visibility.
// Out: frame-zero, list-band and uninterrupted noun-hold findings for Studio.
'use strict';
const {sameWord}=require('./spoken.cjs');
const {rows:items}=require('./built-list.cjs');
function rows(flips,shown,encoded){
  const fps=shown.fps, tracks=shown.captionEvidence||[];
  const frame=t=>Math.ceil(t*fps-1e-6);
  const spans=t=>encoded?.visible?.[tracks.indexOf(t)]||[];
  const live=(t,n)=>spans(t).some(([a,b])=>a<=n && n<b);
  const ready=Array.isArray(encoded?.visible);
  const row=(id,needed,at)=>({id,ok:ready && needed ? !at.length : null,at});
  const titles=flips.filter(f=>f.mode===7).sort((a,b)=>a.start-b.start);
  const first=titles[0], opening=shown.openingClaim || (first?.openingWords || first?.hookWord ? first : null);
  const short=[];
  if(opening){
    const expected=opening.text.split(/[|\s]+/).filter(Boolean).slice(0,opening.openingWords||1);
    const words=tracks.filter(t=>t.role==='headline' && t.at===0 && live(t,0));
    const boxes=[];
    for(const w of expected){
      const i=words.findIndex(t=>sameWord(t.w,w));
      if(i<0){short.push({at:0,word:w});continue;}
      const t=words.splice(i,1)[0],box=t.runs.find(r=>r.a===0)?.box;
      if(box)boxes.push(box);
      if(opening.allHero && (!box || box[3]*1920+2<opening.target))
        short.push({at:0,word:w,cap:box?.[3]*1920,target:opening.target});
    }
    if(opening.allHero && boxes.length===2 && boxes[0][1]+boxes[0][3]>boxes[1][1])
      short.push({at:0,what:'opening words do not occupy separate rows'});
  }
  const bands=[],holds=[];
  let leadIns=0,listCount=0;
  for(const f of titles.filter(f=>f.build==='built-list' || shown.speechRead?.lists?.some(l=>l.at===f.start))){
    const plan=shown.speechRead?.lists?.find(l=>l.at===f.start);
    const nouns=plan?.nouns || items(f.text).map(row=>row.at(-1));
    const group=tracks.filter(t=>t.role==='headline' && t.at===f.start);
    const end=Math.min(shown.frames,frame(plan?.end??f.end));
    const ink=group.flatMap(t=>t.runs.filter(r=>spans(t).some(([a,b])=>a<r.b && b>r.a)).map(r=>r.box));
    const top=Math.min(...ink.map(b=>b[1])),bottom=Math.max(...ink.map(b=>b[1]+b[3]));
    const used=new Set();
    for(const [i,noun] of nouns.entries()){
      const onset=plan?.times?.[i] ?? f.words?.find(w=>sameWord(w[2],noun))?.[0];
      const t=group.find(w=>!used.has(w) && sameWord(w.w,noun));
      used.add(t);listCount++;
      const a=spans(t)[0]?.[0],start=frame(i===0 ? f.firstRowAt??(f.openingList?0:onset) : onset);
      if(!Number.isFinite(start) || a!==start || !spans(t).some(([lo,hi])=>lo===a && hi>=end))
        holds.push({at:f.start,word:noun,expected:start,first:a,end});
    }
    let baseline;
    for(const c of plan?.leadIns ?? flips.filter(c=>c.mode===0 && c.start<f.end && c.end>f.start)){
      leadIns++;
      const caps=tracks.filter(t=>t.role==='caption' && Math.abs(t.at-c.start)<1/fps);
      let count=0;
      for(let n=Math.max(frame(f.start),frame(c.start));n<Math.min(end,frame(c.end));n++){
        const boxes=caps.filter(t=>live(t,n)).map(t=>t.runs.find(r=>r.a<=n && n<r.b)?.box).filter(Boolean);
        if(!boxes.length)continue;
        count++;
        const y0=Math.min(...boxes.map(b=>b[1])),y1=Math.max(...boxes.map(b=>b[1]+b[3]));
        baseline??=y1;
        if(!ink.length || (y1+20/1920>top && y0-20/1920<bottom) || Math.abs(y1-baseline)>3/1920){
          bands.push({at:n/fps,words:c.text});break;
        }
      }
      if(!count)bands.push({at:c.start,words:c.text,what:'lead-in missing'});
    }
  }
  return [row('complete opening claim on frame zero',opening,short),
    row('list lead-ins hold one separate line',leadIns,bands),
    row('list nouns stay from spoken onset to shared exit',listCount,holds)];
}
module.exports={rows};
