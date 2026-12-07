// Track each drawn word through the overlay, then score its confirmed frames in the export.
// In: per-frame lettering, transcript occurrences and the encoded word probe results.
// Out: caption/headline band conflicts, consecutive readable frames and transcript coverage.
(function(root,make){
  if(typeof module==='object' && module.exports)module.exports=make();
  else root.CaptionEvidence=make();
})(this,()=>{
  function tracker(inkBox){
    const tracks=new Map();
    function frame(n,words){
      const counts=new Map();
      for(const q of words){
        const role=q.kind==='caption'||q.caption?'caption':q.kind==='title'||q.headline?'headline':null;
        if(!role || q.part || q.alpha<.3 || !q.box.px)continue;
        const key=q.el+' '+q.w, ordinal=counts.get(key)||0;
        counts.set(key,ordinal+1);
        const id=key+'#'+ordinal,b=inkBox(q);
        if(!tracks.has(id))tracks.set(id,{w:q.w,role,at:q.start,runs:[]});
        const track=tracks.get(id),box=[b.x0/1080,b.y0/1920,(b.x1-b.x0)/1080,(b.y1-b.y0)/1920].map(v=>+v.toFixed(4));
        const rgb=/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(q.color);
        const color=rgb?'#'+rgb.slice(1).map(v=>(+v).toString(16).padStart(2,'0')).join(''):q.color;
        const last=track.runs.at(-1);
        if(last && last.b===n && last.color===color && box.every((v,i)=>v===last.box[i]))last.b++;
        else track.runs.push({a:n,b:n+1,box,color});
      }
    }
    return {frame,end:()=>[...tracks.values()]};
  }
  // Mark widely spaced attached brush lockups for review. Their authored CSS
  // remains the authority, including when the three rows have separate pins.
  function brushWarnings(flips,tracks){
    const warnings=[];
    for(const f of flips.filter(f=>f.mode===39 && f.wordEdit)){
      const spans=[...String(f.html||'').matchAll(/<span\b([^>]*)>([^<>]+)<\/span>/gi)];
      const i=spans.findIndex(s=>/\bbrush\b/i.test(s[1]));
      if(i<=0 || i>=spans.length-1)continue;
      const drawn=tracks.filter(t=>t.at===f.start && t.role==='headline');
      const boxes=s=>s[2].trim().split(/\s+/).map(w=>drawn.find(t=>t.w===w)?.runs.at(-1)?.box).filter(Boolean);
      const rows=spans.slice(i-1,i+2).map(boxes);
      if(rows.some(r=>!r.length))continue;
      const top=r=>Math.min(...r.map(b=>b[1])),bottom=r=>Math.max(...r.map(b=>b[1]+b[3]));
      const gap=Math.max(top(rows[1])-bottom(rows[0]),top(rows[2])-bottom(rows[1]));
      if(gap>(bottom(rows[1])-top(rows[1]))*.42)
        warnings.push({at:f.start,word:spans[i][2],gap:Math.round(gap*1920),what:'Authored brush rows are farther apart than the payoff spacing.'});
    }
    return warnings;
  }
  function rows(spoken,shown,result,sameWord){
    const tracks=shown.captionEvidence,ready=!!(tracks && result);
    const used=new Set(),missing=[],short=[];
    let minimum=Infinity;
    if(ready)for(const w of spoken){
      const time=w.start*shown.fps;
      const match=tracks.map((t,i)=>({t,i,frames:result.longest[i]||0})).filter(({t,i,frames})=>
        frames && !used.has(i) && sameWord(w.word,t.w) && t.runs.some(r=>r.a<=w.end*shown.fps+1 && r.b>=time-2))
        .sort((a,b)=>Math.abs(a.t.runs[0].a-time)-Math.abs(b.t.runs[0].a-time))[0];
      if(match)used.add(match.i);
      const frames=match?.frames||0;
      minimum=Math.min(minimum,frames);
      const note={at:w.start,word:w.word,frames};
      if(!frames)missing.push(note);
      if(frames<8)short.push(note);
    }
    const covered=spoken.length-missing.length;
    return [
      {id:'caption–headline overlap',ok:ready?!result.overlap.length:null,frames:result?.overlap.length??null,at:result?.overlap||[],limit:'0 frames in a shared band'},
      {id:'minimum spoken word visibility',ok:ready&&spoken.length?!short.length:null,frames:Number.isFinite(minimum)?minimum:null,at:short,limit:'8 consecutive frames'},
      {id:'spoken word coverage',ok:ready&&spoken.length?!missing.length:null,covered:ready?covered:null,total:spoken.length,coverage:ready&&spoken.length?covered/spoken.length:null,at:missing,limit:'100% of transcript occurrences'}
    ];
  }
  return {tracker,rows,brushWarnings};
});
