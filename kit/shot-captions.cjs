// Recover caption copy attached to automatic titles and give each occurrence one shot.
// In: saved flips, their original word edits, picture cuts and timed speech.
// Out: replacements by source index and extra caption cues on the original reel clock.
'use strict';
const {sameWord}=require('./spoken.cjs');
const {fixed}=require('./authored-layout.cjs');
const {minFrames}=require('./caption-handoff.cjs');
const norm=t=>String(t||'').trim().toLowerCase().replaceAll('|',' ').replace(/\s+/g,' ');
const frame=t=>Math.ceil(t*24-1e-6);
function owner([start,end],cuts){
  const cross=cuts.find(c=>start<c && end>c);
  return cross!=null && frame(cross)-frame(start)<minFrames ? cross : start;
}
function originalCase(words,spoken){
  return words.map(([a,b,text,...style])=>{
    if(text!==text.toUpperCase())return [a,b,text,...style];
    const match=spoken.find(w=>w.start<b && w.end>a && sameWord(w.word,text));
    const copy=match ? text.replace(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/u,token=>
      token.toLowerCase()===match.word.toLowerCase()?match.word:token) : text;
    return [a,b,copy,...style];
  });
}
function caption(words,start,end){
  return {mode:0,fill:true,style:'classic',readTogether:true,words,start,end,text:words.map(w=>w[2]).join(' ')};
}
function divide(f,cuts){
  if(f.mode!==0 || !f.words?.length || fixed(f) || f.pinned || f.cardEdit)return [f];
  const edges=cuts.filter(c=>frame(c)>frame(f.start) && frame(c)<frame(f.end));
  if(!edges.length)return [f];
  const bounds=[f.start,...edges,f.end];
  return bounds.slice(1).flatMap((end,i)=>{
    const start=bounds[i];
    const words=f.words.filter(w=>{
      const at=Math.max(f.start,Math.min(f.end-1e-6,owner(w,edges)));
      return at>=start && at<end;
    }).map(([a,b,...rest])=>[Math.max(start,a),Math.min(end,b),...rest]);
    return words.length?[{...f,start,end,words,text:words.map(w=>w[2]).join(' '),shotStart:start}]:[];
  });
}
function changes(flips,edits,cuts,spoken){
  const byCue=flips.map(f=>[f]);
  for(const [i,f] of flips.entries()){
    if(f.mode!==7 || !f.words?.length || f.cardEdit || f.pinned)continue;
    const [first,...rest]=String(f.text).split('|');
    const legacy=f.moved && rest.length && edits.some(e=>norm(e.text)===norm(first)) &&
      !edits.some(e=>norm(e.text)===norm(f.text));
    if((f.captionTail || legacy) && !fixed(f)){
      const count=f.captionTail?.words.length || rest.join(' ').trim().split(/\s+/).length;
      const words=f.words.slice(0,-count),tail=f.words.slice(-count);
      if(!words.length || !tail.length)continue;
      const cap=f.captionTail || caption(originalCase(tail,spoken),tail[0][0],tail.at(-1)[1]);
      const title={...f,text:f.text.split('|').slice(0,-1).join('|'),words};
      delete title.captionTail;
      byCue[i]=[title,{...cap,headlineCandidate:false,style:cap.style||'classic',fill:true,readTogether:true}];
    }else if(f.build==='line' && f.wordEdit && !f.authoredBuild && f.declaredHero===false &&
      !f.each?.length && !f.size && !f.asWritten &&
      !edits.some(e=>norm(e.text||e.say)===norm(f.text) && (e.hero || e.key || fixed({...e,mode:7}))) &&
      (f.shotFragment || edits.some(e=>e.plan && !e.hero && !e.key && norm(e.text)!==norm(f.text) &&
        (' '+norm(e.text)+' ').includes(' '+norm(f.text)+' ') &&
        cuts.some(c=>Math.abs(c-f.start)<.002 || Math.abs(c-f.end)<.002)))){
      byCue[i]=[caption(originalCase(f.words,spoken),f.start,f.end)];
    }
  }
  // Older split titles clipped a crossing word into both pieces. Only merge
  // those copies when the transcript contains exactly one matching occurrence.
  const caps=byCue.flat().filter(f=>f.mode===0 && f.words?.length && !fixed(f) && !f.cardEdit && !f.pinned);
  for(const cut of cuts){
    const left=caps.find(f=>Math.abs(f.end-cut)<.002),right=caps.find(f=>Math.abs(f.start-cut)<.002);
    if(!left || !right || left===right)continue;
    const a=left.words.at(-1),b=right.words[0];
    if(!a || !b || !sameWord(a[2],b[2]) || Math.abs(a[1]-cut)>.002 || Math.abs(b[0]-cut)>.002)continue;
    const hits=spoken.filter(w=>sameWord(a[2],w.word) && w.start<b[1] && w.end>a[0]);
    if(hits.length!==1)continue;
    const drop=owner([a[0],b[1]],[cut])===cut ? left : right;
    const group=byCue.find(g=>g.includes(drop)),words=drop===left?drop.words.slice(0,-1):drop.words.slice(1);
    group.splice(group.indexOf(drop),1,...(words.length?[{...drop,words,text:words.map(w=>w[2]).join(' ')}]:[]));
  }
  return byCue.flatMap((group,i)=>{
    const cues=group.flatMap(f=>divide(f,cuts));
    return cues.length===1 && cues[0]===flips[i]?[]:[{i,cues}];
  });
}
function cards(inserts,fps=24){
  return (inserts||[]).filter(s=>!s.skip && s.dur>0 && (s.image || s.page || s.card || s.repo || /\.(png|webp|jpe?g)$/i.test(s.file)))
    .map(s=>{
      const first=Math.round(s.at*fps),last=Math.round((+s.at + +s.dur)*fps);
      return {at:first/fps,dur:Math.max(1,last-first)/fps};
    });
}
module.exports={owner,changes,cards};
