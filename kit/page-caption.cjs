// Keep captions clear of a page's measured rows and other lettering during its insert.
// In: card geometry, timed word ink, the safe frame, its button column and the tracked face.
// Out: one stable offset for the caption and frame-level collision evidence for the judge.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.PageCaption=make();})(this,()=>{
  const gap=8;
  const touch=(a,b)=>a.x0<b.x1+gap && a.x1>b.x0-gap && a.y0<b.y1+gap && a.y1>b.y0-gap;
  const shift=(b,dx,dy)=>({x0:b.x0+dx,x1:b.x1+dx,y0:b.y0+dy,y1:b.y1+dy});
  const up=(pages,t)=>pages.filter(p=>t>=p.at && t<p.at+p.dur);
  function obstacles(pages,t,others){
    const live=up(pages,t);
    return live.length?[...live.flatMap(p=>p.rows),...others]:[];
  }
  function offset(samples,safe,column,lowest=false) {
    if(!samples.some(({ink,avoid})=>ink.some(b=>avoid.some(z=>touch(b,z)))))return null;
    const dy=new Set([0]),dx=new Set([0]);
    for(const {ink,avoid,face} of samples)for(const b of ink){
      for(const z of face?[...avoid,face]:avoid){
        dy.add(Math.floor(z.y0-gap-b.y1));dy.add(Math.ceil(z.y1+gap-b.y0));
        dx.add(Math.floor(z.x0-gap-b.x1));dx.add(Math.ceil(z.x1+gap-b.x0));
      }
    }
    const ok=(x,y)=>samples.every(({ink,avoid,face})=>ink.every(b=>{
      const q=shift(b,x,y);
      return q.x0>=safe.x0 && q.x1<=safe.x1 && q.y0>=safe.y0 && q.y1<=safe.y1 &&
        !(column && q.x1>column.x0 && q.y1>column.y0) && !(face && touch(q,face)) && !avoid.some(z=>touch(q,z));
    }));
    const nearest=set=>[...set].sort((a,b)=>Math.abs(a)-Math.abs(b));
    if(lowest){
      dy.add(Math.floor(safe.y1-Math.max(...samples.flatMap(s=>s.ink.map(b=>b.y1)))));
      for(const y of [...dy].sort((a,b)=>b-a))for(const x of nearest(dx))if(ok(x,y))return {dx:x,dy:y};
      return null;
    }
    for(const y of nearest(dy))if(ok(0,y))return {dx:0,dy:y};
    for(const x of nearest(dx))if(ok(x,0))return {dx:x,dy:0};
    for(const y of nearest(dy))for(const x of nearest(dx))if(x && y && ok(x,y))return {dx:x,dy:y};
    return null;
  }
  function place(els,pages,{layout,safe,column,measure,inkBox,face,xfBox,subject}){
    if(!pages.length && !subject)return;
    for(const x of els) layout.set(x.c,x);
    for(const x of els.filter(e=>!e.fixed && e.kind==='caption' && (subject || pages.some(p=>p.at<e.e && p.at+p.dur>e.s)))){
      const samples=[];
      for(let i=Math.ceil(x.s*24-1e-6);i/24<x.e;i++){
        const t=i/24,ink=measure(x.c,t).map(inkBox);
        if(!ink.length)continue;
        const others=els.filter(o=>o!==x && o.kind!=='caption' && t>=o.s && t<o.e).flatMap(o=>measure(o.c,t).map(inkBox));
        const body=subject?.(t)||[],avoid=up(pages,t).length?obstacles(pages,t,others):others;
        samples.push({ink,avoid:avoid.concat(body),face:face(t),hit:ink.some(b=>body.some(z=>touch(b,z)))});
      }
      const hit=samples.some(s=>s.hit);
      if(!hit && !pages.some(p=>p.at<x.e && p.at+p.dur>x.s))continue;
      const move=offset(samples,safe,column,hit);
      if(!move)continue;
      const prev=x.xf||{cx:0,cy:0,s:1,dx:0,dy:0};
      x.xf={...prev,dx:prev.dx+move.dx,dy:prev.dy+move.dy};
      x.box=xfBox(x.raw,x.xf);x.action=hit?'subject-caption':'page-caption';layout.set(x.c,x);
    }
  }
  function flags(pages,t,words,inkBox){
    if(!up(pages,t).length)return [];
    const avoid=obstacles(pages,t,words.filter(w=>w.kind!=='caption').map(inkBox));
    return words.filter(w=>w.kind==='caption' && avoid.some(z=>touch(inkBox(w),z))).map(w=>({at:t,word:w.w}));
  }
  function row(shown,pages,pairs=[]){
    const legacy=pairs.filter(p=>p.kinds?.includes('caption') && pages.some(s=>s.at<p.to+.001 && s.at+s.dur>p.from)).map(p=>({at:p.from,word:p.a}));
    const at=shown.pageCollisions??legacy;
    return {id:'caption clearance on page cards',ok:pages.length?(at.length?false:Array.isArray(shown.pageCollisions)?true:null):null,at,fix:'Move the caption into a clear band through the page and its animated lettering.'};
  }
  return {offset,place,flags,row};
});
