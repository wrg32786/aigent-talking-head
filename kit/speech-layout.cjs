// Resolve spoken title roles, preserving the job's selected fonts and inks.
// In: the draft, its timed script and the picture underlying the word layers.
// Out: layout instructions by title onset, including contrast samples for held lists.
'use strict';
const fs=require('fs'), path=require('path'), {execFileSync}=require('child_process');
const {open}=require('./look.cjs'), {timeline,fontFaces}=require('./rules.cjs');
const {linesFor}=require('./plan-fidelity/index.cjs'), spoken=require('./spoken.cjs');
const {rows}=require('./built-list.cjs');
const brushTitle=require('./brush-title.cjs');
const norm=spoken.norm;
const isBrush=id=>/brush/.test(fontFaces()[id]?.kind||'');
function plan(flips,lines,words,roles,names=[],sections=[]) {
  const titles=flips.filter(f=>f.mode===7), out={};
  for(const f of titles){
    if(!f.text)continue;
    const parts=f.text.trim().split(/[\s|]+/);
    const line=lines.find(l=>l.a<f.end && l.b>f.start && l.items?.length &&
      norm(l.items.join(' '))===norm(f.text));
    if(f.build==='built-list' || line && ['cluster','pile'].includes(f.build)){
      let i=0;
      const items=line?.items.map(w=>{
        const group=parts.slice(i,i+w.split(/\s+/).length);
        i+=group.length;
        return group;
      }) || rows(f.text);
      let from=(line?.a ?? f.start)-.05;
      const times=items.map(item=>{
        const noun=words.find(w=>w.start>=from && w.start<f.end && norm(w.word)===norm(item.at(-1)));
        if(!noun)return null;
        from=noun.start+.005;
        return noun.heard ?? noun.start;
      });
      const next=titles.find(t=>t.start>f.start);
      out[f.start]={items,times,end:Math.min(f.end,next?.start??f.end)};
      continue;
    }
    const brush=(f.each||[]).filter(e=>(e.n||1)===1 && isBrush(e.font));
    const key=parts.findIndex(w=>norm(w)===norm(f.key));
    const emph=brush.length===1 ? brush[0].i : f.keyFont==='accent' && isBrush(roles?.accent) ? key : -1;
    let accent=emph;
    const over=f.stack==='italic-over' && isBrush(roles?.accent) && f.overShare==null;
    if(accent<0 && over && key>=0){
      const plan=brushTitle.rows(parts,key,key);
      if(plan.over>=0)accent=plan.rows.slice(0,plan.over+1).flat().length-1;
    }
    if(!Number.isInteger(accent) || accent<0 || accent>=parts.length || parts.length<2 || f.cta ||
      (!over && f.build && !['word','pile','cluster'].includes(f.build)))continue;
    out[f.start]={emph:accent,...(accent!==emph?{brushOver:true}:{})};
    const section=sections.find(s=>s.start<=f.start && s.end>f.start);
    const prior=titles.filter(t=>t.start<f.start && t.end<=f.start+.04).at(-1);
    const label=prior && (!section || prior.start>=section.start-.05) &&
      (names.some(n=>norm(n)===norm(prior.text)) || lines.some(l=>l.a<prior.end && l.b>prior.start &&
        ['brand','name'].includes(l.cls) && norm(l.hero.join(' '))===norm(prior.text))) ? prior : null;
    if(label)out[label.start]={...out[label.start],labelFor:f.start};
  }
  return out;
}
function forBuild(build,cut,picture){
  const {caps,look:{words:style}}=open(build);
  if(!caps.flips?.length)return {};
  const speech=spoken.timeline((cut.segs||[]).filter(s=>s.file),build), lines=linesFor(build,{words:speech});
  const sections=[];
  for(const {s,start,end} of timeline(cut).segs){
    if(sections.length && s.section===sections.at(-1).name)sections.at(-1).end=end;
    else sections.push({start,end,name:s.section});
  }
  const cuts=require('./shot-phrases.cjs').picture(cut,build).captionCuts.filter(t=>t>0);
  const edit=require('./word-edits.cjs');
  const job=path.dirname(path.basename(build)==='quick'?path.dirname(build):build);
  const source=edit.read(job);
  const changes=require('./shot-captions.cjs').changes(caps.flips,source?.titles||[],cuts,speech);
  require('./caption-handoff.cjs').restore(caps.flips,changes);
  const spec=plan(caps.flips,lines,speech,style.fontRoles,caps.names,sections);
  spec.heroEdits=require('./hero-edit.cjs').roles(caps.flips,source?.titles||[],id=>isBrush(id||style.fontRoles?.accent));
  spec.captionChanges=changes;spec.cuts=cuts;
  const segments=timeline(cut).segs;
  const reading=require('./reading-plan.cjs');
  const cues=reading.roles(caps.flips,lines,speech,style.fontRoles,caps.names,spec);
  spec.reading=reading.ground(build,cut,picture,caps,style,cues);
  require('./speech-stress.cjs').align(caps.flips,spec,speech,segments,build);
  const lists=caps.flips.filter(f=>spec[f.start]?.items && f.mode===7);
  if(!lists.length)return spec;
  const queries=lists.map(f=>{
    const item=spec[f.start];
    item.color=[f.color,style.titleRoles?.pair?.key,style.lockup?.heroColor,style.theme?.colors?.accent,style.theme?.colors?.text].find(v=>/^#[a-f\d]{6}$/i.test(v));
    const reads=[...item.times.filter(Number.isFinite),Math.min(f.end-.05,segments.at(-1)?.end-.05)].map(t=>{
      if(picture)return [picture,t];
      const g=segments.find(g=>t>=g.start && t<g.end);
      return g?.s.file && [path.resolve(build,g.s.file),g.s.in+t-g.start];
    }).filter(Boolean);
    return {reads:item.color?reads:[],color:item.color};
  });
  const python=process.env.PYTHON || (fs.existsSync(path.join(__dirname,'../.venv/bin/python'))?path.join(__dirname,'../.venv/bin/python'):'python3');
  try{
    const grids=JSON.parse(execFileSync(python,[path.join(__dirname,'list-ground.py'),JSON.stringify(queries)],{timeout:60000,stdio:['ignore','pipe','pipe']}));
    lists.forEach((f,i)=>spec[f.start].ground=grids[i]);
  }catch{ /* geometry still places the list when the picture is unavailable */ }
  return spec;
}
module.exports={plan,forBuild};
