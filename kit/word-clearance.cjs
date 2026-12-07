// Reserve the head and outgoing lettering on the actual frames of a handoff.
// In: placed title and caption cues, their measured ink, tracked head and safe frame.
// Out: stable offsets or frame-specific waits, and evidence for the Studio judge.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.WordClearance=make();})(this,()=>{
  const touches=(b,z)=>b.x0<z.x1 && b.x1>z.x0 && b.y0<z.y1 && b.y1>z.y0;
  const lettering=x=>x.kind==='title' || x.kind==='caption';
  function place(els,{safe,column,layout,measure,inkBox,head,offset,fit,xfBox,last,framings=[]}) {
    const cues=els.filter(lettering).sort((a,b)=>(a.kind==='caption')-(b.kind==='caption') || a.s-b.s);
    for(const x of els)layout.set(x.c,x);
    const done=[];
    for(const x of cues){
      const prior=done.filter(o=>o.kind==='title' && o.s<x.e && x.s<o.e);
      done.push(x);
      // A pinned phrase keeps its relative geometry. Resolve an actual head
      // collision with one translation of the group for the entire shot.
      const pinned=x.fixed;
      if(pinned && x.c[4].place==='face')continue;
      const keepHead=framings.length>0 || x.c.spatial || (x.c.layer || x.c[4].layer)!=='behind';
      if(!prior.length && !keepHead)continue;
      const samples=[];
      for(let frame=Math.ceil(x.s*24-1e-6);frame/24<Math.min(last,x.e);frame++){
        const t=frame/24;
        const face=keepHead && head(t);
        const live=prior.filter(o=>t>=o.s && t<o.e);
        const avoid=live.flatMap(o=>measure(o.c,t).map(inkBox));
        if(face)avoid.push(face);
        const ink=measure(x.c,t).map(inkBox);
        if(ink.length)samples.push({t,ink,avoid,head:face});
      }
      if(pinned && !samples.some(q=>q.head && q.ink.some(b=>touches(b,q.head))))continue;
      const edges=pinned ? [x.s,x.e] : [x.s,...framings.filter(t=>t>x.s && t<x.e),x.e];
      for(let i=1;i<edges.length;i++){
        const part=samples.filter(s=>s.t>=edges[i-1] && s.t<edges[i]);
        settle(x,part,edges.length>2 ? [edges[i-1],edges[i]] : null);
      }
    }
    function settle(x,samples,span){
      const hits=samples.filter(s=>s.ink.some(b=>s.avoid.some(z=>touches(b,z))));
      if(!hits.length)return;
      const move=offset(samples,safe,column);
      if(!move && x.fixed && fit){
        const heads=samples.map(s=>s.head).filter(Boolean);
        const head={x0:Math.min(...heads.map(b=>b.x0))-8,x1:Math.max(...heads.map(b=>b.x1))+8,
          y0:Math.min(...heads.map(b=>b.y0))-8,y1:Math.max(...heads.map(b=>b.y1))+8};
        const boxes=samples.flatMap(s=>s.ink), k=fit(boxes,safe,column,head,true);
        if(k){
          const prev=x.xf||{cx:k.cx,cy:k.cy,s:1,dx:0,dy:0};
          x.xf={...prev,s:prev.s*k.s,dx:(prev.cx+prev.dx-k.cx)*k.s+k.cx+k.dx-prev.cx,
            dy:(prev.cy+prev.dy-k.cy)*k.s+k.cy+k.dy-prev.cy};
          x.box=xfBox(x.raw,x.xf);
        }
        return;
      }
      if(x.fixed && (!move || !samples.every(q=>q.ink.every(b=>
        b.x0+move.dx>=safe.x0 && b.x1+move.dx<=safe.x1 &&
        b.y0+move.dy>=safe.y0 && b.y1+move.dy<=safe.y1))))return;
      if(move && span){
        (x.c.framingOffsets ||= []).push({at:span[0],end:span[1],...move});
      }else if(move){
        const k=x.xf || {cx:0,cy:0,s:1,dx:0,dy:0};
        x.xf={...k,dx:k.dx+move.dx,dy:k.dy+move.dy};
        x.box=xfBox(x.raw,x.xf);
      }else{
        for(const {t} of hits)x.hide.push([t,t+1/48]);
      }
      x.action+=' + clearance';
    }
  }
  function flags(words,head,inkBox){
    const at=[];
    for(const q of words.filter(lettering)){
      const b=inkBox(q);
      if(head && (q.spatial || !q.back) && touches(b,head))at.push({word:q.w,what:'word crosses the head'});
      for(const p of words)if(p.kind==='title' && p.el!==q.el &&
        (q.kind==='caption' || p.start<q.start) && touches(b,inkBox(p))){
        at.push({word:q.w,what:'word overlaps a separate title',title:p.w});break;
      }
    }
    return at;
  }
  function row(shown){
    const at=shown?.wordCollisions;
    return {id:'head and outgoing title clearance',ok:at ? !at.length : null,at:at||[],
      fix:'Place the incoming words clear of the head and the outgoing lettering through the handoff.'};
  }
  return {place,flags,row};
});
