// Keep ordinary headline words at one cap height and measure their entrance frames.
// In: the planned emphasis, timed title words, and glyph metrics after the final transform.
// Out: a uniform headline when no emphasis was requested and frame evidence for the judge.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.PhraseHeight=make();})(this,()=>{
  function headline(f){
    return f.speechBlock?.emph==null && f.mode===7 && f.phrase && !f.stack && !f.cta && !f.effect && !f.keyFont &&
      !['built-list','arc','ring','card','letter','line'].includes(f.build) &&
      (!['cluster','pile'].includes(f.build) || f.headlinePhrase || f.asWritten);
  }
  function uniform(f){
    return headline(f) && (f.declaredHero===false || !(f.key || f.hero) || f.key===String(f.text).replaceAll('|',' '));
  }
  function prepare(f){
    if(!uniform(f)) return;
    f.key=f.text.replaceAll('|',' ');
    f.build='word';
    const sizes=(f.each||[]).map(e=>e.size).filter(Number.isFinite);
    if(sizes.length)f.size=Math.max(...sizes);
    if(f.each)f.each=f.each.map(({size,font,...rest})=>rest);
  }
  function tracker(flips){
    const phrases=new Map(flips.filter(headline).map(f=>[f.start,f])), samples=new Map();
    return {
      frame(t,words){
        for(const q of words){
          const f=phrases.get(q.start);
          if(!f || q.kind!=='title' || q.exiting || q.part)continue;
          const key=q.el+'|'+q.w, list=samples.get(key)||[];
          list.push({at:t,cap:q.cap,alpha:q.alpha,f,w:q.w});
          samples.set(key,list);
        }
      },
      end(){
        const faults=[],caps=new Map();
        for(const list of samples.values()){
          const {f,w,at}=list[0], sorted=list.map(s=>s.cap).sort((a,b)=>a-b);
          const settled=sorted[Math.floor(sorted.length*.75)];
          if(uniform(f))caps.set(f,[...(caps.get(f)||[]),settled]);
          const onset=f.openingWords?f.start:(f.words||[]).find(row=>String(row[2]).toLowerCase()===w.toLowerCase())?.[0]??at;
          const landed=list.find(s=>s.alpha>=.94 && s.cap>=settled*.95);
          if(!landed || landed.at-Math.max(f.start,onset)>.15+1e-6)faults.push({at,word:w,what:'headline entrance took over 0.15 s'});
        }
        for(const [f,values] of caps)if(Math.min(...values)<Math.max(...values)*.95)
          faults.push({at:f.start,what:'words in the headline have different cap heights'});
        return faults;
      }
    };
  }
  return {headline,uniform,prepare,tracker};
});
