// Resolve reading roles and sample the picture under small captions and headlines.
// In: resolved look, timed words, title plan and graded picture on the edit clock.
// Out: cue roles, picture sections, brush completions and local contrast/texture grids.
'use strict';
const path=require('path'),fs=require('fs'),{execFileSync}=require('child_process');
const {norm}=require('./spoken.cjs');
const {timeline}=require('./rules.cjs');
const {terminal}=require('./caption-phrases.cjs');

function completion(title,flips,words){
  if(!title.words?.length)return;
  const last=title.words.at(-1);
  const i=words.findIndex(w=>Math.abs(w.start-last[0])<.12 && norm(w.word)===norm(last[2]));
  if(i<0 || terminal(words[i].word))return;
  const next=words[i+1];
  if(!next || next.start>title.end+.05 || !/^(a|an|the|my|our|your|their|his|her|its)$/i.test(norm(next.word)))return;
  const cap=flips.find(f=>f.mode===0 && f.fill && Math.abs(f.start-next.start)<.1 && f.words?.length>=2 && f.words.length<=4);
  if(!cap || require('./authored-layout.cjs').fixed(cap) || cap.cardEdit || cap.pinned || !cap.words.every(([start,,text],k)=>{
    const w=words[i+1+k];return w && Math.abs(start-w.start)<.12 && norm(w.word)===norm(text);
  }))return;
  if(flips.some(f=>f.mode===7 && f!==title && f.start>title.start && f.start<cap.end))return;
  return cap;
}
function roles(flips,lines,words,fontRoles,names,speech){
  const labels=new Set(lines.filter(l=>['brand','name'].includes(l.cls)).map(l=>norm(l.hero?.join(' '))));
  const out=[];
  for(const f of flips){
    if(f.mode===0){out.push({at:f.start,kind:'caption'});continue;}
    if(f.mode!==7 || !f.text)continue;
    const p=speech[f.start];
    const tail=f.stack==='italic-over' || p?.emph!=null ? completion(f,flips,words) : null;
    if(tail){
      const parts=f.text.split(/[\s|]+/), key=parts.findIndex(w=>norm(w)===norm(f.key));
      const accent=p?.emph ?? (key>=0 && key<parts.length-1 ? key+1 : -1);
      if(accent>=0 && fontRoles?.accent){
        speech[f.start]={...p,emph:accent,brushOver:f.stack==='italic-over' || p?.brushOver,
          completion:tail.start,support:fontRoles.hero};
      }
    }
    const name=norm(f.text);
    const kind=f.cta?'cta':labels.has(name) || (names||[]).some(n=>norm(n)===name && /\p{Ll}/u.test(n)) && !f.stack && f.build==='word' ? 'label' : 'headline';
    out.push({at:f.start,kind});
  }
  return out;
}
function ground(build,cut,picture,caps,style,cues){
  const segs=timeline(cut).segs;
  if(!segs.length)return [];
  let section=-1;
  for(const [i,g] of segs.entries()){
    const prev=segs[i-1]?.s;
    if(!prev || prev.file!==g.s.file || prev.section!==g.s.section)section++;
    g.section=section;
  }
  const queries=[],entries=[];
  for(const cue of cues){
    const caption=cue.kind==='caption',f=caps.flips.find(f=>f.start===cue.at && f.mode===(caption?0:7));
    if(!f || caption && (f.cardEdit || f.pinned || f.layer==='behind' || !['classic','bold','karaoke','pill','hormozi'].includes(f.style||style.captionStyle)))continue;
    if(!caption && !['cta','label'].includes(cue.kind) && (f.start<.3 || f.stack || !['word',undefined].includes(f.build)))continue;
    const color=[caption?(f.ink || f.captionColor || style.captionColor):f.color,caption?style.theme?.colors?.text:f.cta?style.theme?.colors?.accent:style.titleRoles?.pair?.key,style.theme?.colors?.accent].find(v=>/^#[\da-f]{6}$/i.test(v));
    const seg=segs.find(g=>g.end>f.start);
    if(!seg || !color)continue;
    const end=Math.min(f.end,segs.at(-1).end);
    const reads=[];
    for(let t=f.start+.02;t<end;t+=.45){
      const g=segs.find(g=>g.start<=t && g.end>t);
      if(g?.s.file)reads.push(picture?[picture,t]:[path.resolve(build,g.s.file),g.s.in+t-g.start]);
    }
    queries.push({reads,color});entries.push({...cue,section:seg.section});
  }
  if(queries.length){
    const local=path.join(__dirname,'../.venv/bin/python');
    const python=process.env.PYTHON || (fs.existsSync(local)?local:'python3');
    try{
      const grids=JSON.parse(execFileSync(python,[path.join(__dirname,'list-ground.py'),JSON.stringify(queries)],{timeout:120000,maxBuffer:32<<20,stdio:['ignore','pipe','pipe']}));
      entries.forEach((c,i)=>{c.grid=grids[i];});
    }catch{ /* Role sizing still works when the source picture is unavailable. */ }
  }
  return entries;
}
module.exports={roles,ground};
