// Keep caption words in their spoken phrase and select whole captions for optional enlargement.
// In: final flips, reel-clock transcript, hidden intervals, cut and saved selection.
// Out: sentence-safe ordinary captions, with proven candidates marked for the frame layout.
'use strict';
const {sameWord} = require('./spoken.cjs');
const terminal = word => /[.!?]["'”’)]*$/.test(String(word).trim());
const overlaps = (a,b) => a.start < b.end && b.start < a.end;
const editable = f => f.mode === 0 && !f.cardEdit && !f.pinned && Array.isArray(f.words);

function matcher(words) {
  const times=new Map();
  words.forEach((w,i)=>{
    const tick=Math.round(w.start*100);
    if (!times.has(tick)) times.set(tick,[]);
    times.get(tick).push(i);
  });
  // Caption times are rounded to hundredths. Reject ambiguous occurrences.
  return ([start,,word])=>{
    const tick=Math.round(start*100);
    const hits=[tick-1,tick,tick+1].flatMap(t=>times.get(t)||[]).filter(i=>
      Math.abs(words[i].start-start)<=.011 && sameWord(words[i].word,word));
    return hits.length===1 ? hits[0] : -1;
  };
}
function sentences(f,words,indexOf) {
  if (!editable(f) || f.words.length<2) return [f];
  const starts=[0];
  for (let i=1;i<f.words.length;i++) {
    const prev=f.words[i-1], next=f.words[i];
    const a=indexOf(prev), b=indexOf(next);
    if (terminal(prev[2]) || (a>=0 && b>a && words.slice(a,b).some(w=>terminal(w.word)))) starts.push(i);
  }
  if (starts.length===1) return [f];
  return starts.map((i,k)=>{
    const end=starts[k+1], slice=f.words.slice(i,end);
    const part={...f,start:i?slice[0][0]:f.start,end:end?f.words[end][0]:f.end,
      text:slice.map(w=>w[2]).join(' '),words:slice};
    delete part.was;
    if (f.hero!=null) part.hero=[].concat(f.hero).filter(j=>j>=i && j<i+slice.length).map(j=>j-i);
    return part;
  });
}
function prepare(caps,words,off,cut,pick,style) {
  const indexOf=matcher(words);
  caps.flips=caps.flips.flatMap(f=>sentences(f,words,indexOf));
  for (const f of caps.flips) delete f.headlineCandidate;
  if (pick?.headlineFill!==true || cut.locks?.maxTitles!=null || style.everyWord===false) return;
  const blocks=off.concat((cut.inserts||[]).filter(s=>!s.skip).map(s=>({start:s.at,end:s.at+s.dur})));
  const cuts=require('./rules.cjs').timeline(cut).segs.slice(1).map(s=>s.start);
  const visible=caps.flips.filter(f=>f.mode!==0 || style.runningCaptions!==false || f.fill);
  const owners=new Map();
  for(const f of visible)for(const w of f.words||[]){
    const i=indexOf(w);
    owners.set(i,(owners.get(i)||0)+1);
  }
  let next=0;
  for (const f of visible.slice().sort((a,b)=>a.start-b.start)) {
    if (!editable(f) || f.start<next || !f.words.length || f.words.length>(pick.maxWords||4)) continue;
    if (blocks.some(b=>overlaps(f,b)) || cuts.some(t=>t>f.start && t<f.end) ||
        visible.some(other=>other!==f && overlaps(f,other))) continue;
    const indices=f.words.map(indexOf);
    if (indices.some((i,k)=>i<0 || (k && i!==indices[k-1]+1))) continue;
    // No other spoken occurrence may fall into this caption's hold. This also
    // catches a missing lead or tail word, which a contiguous sublist alone cannot.
    const inSpan=words.filter(w=>w.start>=f.start-.011 && w.start<f.end-.011);
    if (inSpan.length!==indices.length || inSpan.some((w,i)=>w!==words[indices[i]])) continue;
    if (f.text.trim().split(/\s+/).length!==indices.length ||
        !f.text.trim().split(/\s+/).every((w,k)=>sameWord(w,words[indices[k]].word))) continue;
    if (indices.some(i=>words[i].start<f.start-.011 || words[i].start>=f.end ||
        owners.get(i)!==1)) continue;
    f.headlineCandidate=true;
    next=f.start+(pick.rate>0 ? 60/pick.rate : 2.5);
  }
}
module.exports={prepare,matcher,terminal};
