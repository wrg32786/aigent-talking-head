// Enlarge an existing caption only when its final ink proves safe on every frame.
// In: settled caption layout, its measured words, head track and export bounds.
// Out: a stable headline-size transform or the original caption at its original size.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.CaptionPromotion=make();})(this,()=>{
  const token=s=>String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const touches=(a,b)=>a.x0<b.x1 && b.x0<a.x1 && a.y0<b.y1 && b.y0<a.y1;
  function place(els,{safe,column,layout,measure,inkBox,head,xfBox,height=1920}) {
    for(const x of els){
      const c=x.c;
      if(x.fixed || !c[4].headlineCandidate || x.kind!=='caption' || c[4].layer==='behind' || x.hide.length || c.insertOffsets?.length ||
         c.framingOffsets?.length || els.some(o=>o!==x && o.s<x.e && x.s<o.e))continue;
      const expected=c[4].words.map(w=>token(w[2]));
      const old=x.xf, raw=x.raw, cx=(raw.x0+raw.x1)/2, cy=(raw.y0+raw.y1)/2;
      const scale=Math.min((safe.x1-safe.x0)/(raw.x1-raw.x0),(.08*height)/(raw.y1-raw.y0));
      if(!Number.isFinite(scale) || scale<=(old?.s||1))continue;
      const xf={cx,cy,s:scale,dx:(safe.x0+safe.x1)/2-cx,dy:safe.y0+(raw.y1-raw.y0)*scale/2+12-cy};
      const previous=layout.get(c);
      layout.set(c,{xf,hide:[]});
      let safeFrames=0,valid=true;
      for(let n=Math.ceil(x.s*24);n/24<x.e;n++){
        const t=n/24, face=head(t), drawn=measure(c,t).sort((a,b)=>a.box.x-b.box.x);
        const boxes=drawn.map(inkBox);
        if(!face || !(face.x1>face.x0 && face.y1>face.y0) || drawn.length!==expected.length ||
           !boxes.some(b=>b.y1-b.y0>=height*.055) || drawn.some((w,i)=>token(w.w)!==expected[i] || w.alpha<.3) ||
           boxes.some((b,i)=>b.x0<safe.x0 || b.x1>safe.x1 || b.y0<safe.y0 || b.y1>safe.y1 ||
             touches(b,face) || (column && b.x1>column.x0 && b.y1>column.y0) ||
             (i && (boxes[i-1].x1>b.x0 || boxes[i-1].y1<=b.y0 || b.y1<=boxes[i-1].y0)))){
          valid=false;break;
        }
        safeFrames++;
      }
      if(valid && safeFrames){
        x.xf=xf;x.box=xfBox(raw,xf);x.action='headline';layout.set(c,x);
      }else if(previous)layout.set(c,previous);
      else layout.delete(c);
    }
  }
  return {place};
});
