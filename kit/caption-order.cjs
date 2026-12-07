// Audit the order and ownership of spoken words using the lettering actually drawn.
// In: reel-clock transcript, title/caption cues, measured word boxes and optional encoded visibility.
// Out: coverage and timed faults for missing, extra, repeated, reordered or mixed-sentence words.
'use strict';
const {sameWord}=require('./spoken.cjs');
const {matcher,terminal}=require('./caption-phrases.cjs');

function visualOrder(a,b){
  // Words arriving together read by line and then from left to right. The
  // recorder releases its settled words in reverse order when a cue clears.
  const [x,y,,h]=a.box, [u,v,,k]=b.box;
  return Math.min(y+h,v+k)-Math.max(y,v)>.25*Math.min(h,k) ? x-u : y+h/2-v-k/2;
}
const readingOrder=(a,b)=>a.a-b.a || visualOrder(a,b);
function row(words,caps,shown,seen,everyWord=true){
  const id='caption word order and coverage', at=[], counts=words.map(()=>0);
  if(!words.length || !shown?.fps || !everyWord)return {id,ok:null,at};
  const indexOf=matcher(words), groups=new Map(), events=[];
  for(const [i,q] of shown.words.entries()){
    if(!['title','caption'].includes(q.kind) || seen?.[i]===false)continue;
    const key=q.kind+'@'+q.at;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(q);
  }
  let lastCaption=-1;
  for(const group of [...groups.values()].sort((a,b)=>a[0].at-b[0].at)){
    const {kind,at:start}=group[0], caption=kind==='caption';
    const cue=caps.flips.find(f=>f.start===start && f.mode===(caption?0:7));
    const timed=(cue?.words||[]).map(indexOf);
    const used=new Set(), placed=[];
    let prev=-1;
    for(const q of group.sort(readingOrder)){
      const live=i=>i>=0 && sameWord(words[i].word,q.w) &&
        q.a/shown.fps<words[i].end+1/shown.fps && q.b/shown.fps>words[i].start-1/shown.fps;
      const matching=timed.filter(live);
      const i=matching.find(i=>!used.has(i)) ?? matching[0] ??
        words.findIndex((w,i)=>live(i) && !counts[i]);
      if(i<0){at.push({at:start,word:q.w,what:'extra or mistimed word'});continue;}
      if(++counts[i]>1)at.push({at:start,word:q.w,what:'word appears twice'});
      if(i<prev || (caption && i<lastCaption))at.push({at:start,word:q.w,what:'words out of spoken order'});
      else if(caption && prev>=0 && (i!==prev+1 || terminal(words[prev].word)))
        at.push({at:start,word:q.w,what:'caption crosses a phrase boundary'});
      // Compare simultaneous settled ink too. A word can enter on time and
      // still settle on the wrong side of the preceding word.
      if(caption || cue?.coveragePile){
        const full=q.full||[q.a,q.b];
        const reversed=placed.some(p=>p.i<i && p.full[0]<full[1] && full[0]<p.full[1] && visualOrder(p.q,q)>0);
        if(reversed)at.push({at:start,word:q.w,what:'word placement reverses reading order'});
        placed.push({i,q,full});
      }
      events.push({i,q});
      used.add(i);prev=i;
      if(caption)lastCaption=i;
    }
  }
  // Read the arrivals across elements as well. An early authored hook can be
  // intentional. Report its actual order and leave its timing to the editor.
  events.sort((a,b)=>readingOrder(a.q,b.q));
  for(let j=1;j<events.length;j++){
    const {i,q}=events[j], prior=events[j-1];
    if(i<prior.i && (prior.q.at!==q.at || prior.q.kind!==q.kind))
      at.push({at:q.a/shown.fps,word:q.w,what:'words arrive out of spoken order'});
  }
  for(const [i,n] of counts.entries())if(!n)at.push({at:words[i].start,word:words[i].word,what:'missing word'});
  const covered=counts.filter(Boolean).length;
  return {id,ok:!at.length,covered,total:words.length,coverage:covered/words.length,
    ours:`${covered}/${words.length} spoken words visible`,limit:'100% in spoken order, once each',at,
    fix:'Return the affected words to their own caption in transcript order.'};
}
module.exports={row,visualOrder};
