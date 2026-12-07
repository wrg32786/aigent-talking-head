// Fit a caption spanning a picture cut to the sharp panel only while the insert plays.
// In: final caption transforms, measured frame ink, safe bounds and insert windows.
// Out: a per-window translation shared by the preview, frame recorder and renderer.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.InsertCaption=make();})(this,()=>{
  function place(els,inserts,{safe,column,measure,inkBox,offset}){
    const shift=(b,dx,dy)=>({x0:b.x0+dx,x1:b.x1+dx,y0:b.y0+dy,y1:b.y1+dy});
    for(const s of inserts.filter(s=>s.sharp)){
      const [left,top,right,bottom]=s.sharp, floor=Math.min(bottom,safe.y1);
      for(const x of els.filter(x=>!x.fixed && x.kind==='caption' && x.s<s.at+s.dur && x.e>s.at)){
        const samples=[];
        for(let i=Math.ceil(Math.max(s.at,x.s)*24-1e-6);i/24<Math.min(s.at+s.dur,x.e)-1e-6;i++){
          const t=i/24, ink=measure(x.c,t).map(inkBox);
          if(!ink.length)continue;
          const avoid=els.filter(e=>e!==x && e.kind!=='caption' && t>=e.s && t<e.e).flatMap(e=>measure(e.c,t).map(inkBox));
          samples.push({t,ink,avoid});
        }
        if(!samples.length)continue;
        const all=samples.flatMap(s=>s.ink), low=Math.min(...all.map(b=>b.y0)), high=Math.max(...all.map(b=>b.y1));
        const band={x0:Math.max(left,safe.x0),x1:Math.min(right,safe.x1),y0:Math.max(top,safe.y0),y1:floor};
        const lower=top+(bottom-top)*2/3;
        if(!s.quietBand && lower+high-low<=floor)band.y0=Math.max(band.y0,lower);
        const dy=Math.round(Math.min(floor-high,Math.max(band.y0-low,s.y-(low+high)/2)));
        const rightEdge=column && high+dy>column.y0 ? Math.min(band.x1,column.x0) : band.x1;
        const minX=Math.min(...all.map(b=>b.x0)),maxX=Math.max(...all.map(b=>b.x1));
        const preferred=s.quietBand ? s.cx-(minX+maxX)/2 : 0;
        const dx=Math.round(Math.min(rightEdge-maxX,Math.max(preferred,band.x0-minX)));
        const placed=samples.map(q=>({...q,ink:q.ink.map(b=>shift(b,dx,dy))}));
        const hits=placed.filter(q=>q.ink.some(b=>q.avoid.some(z=>b.x0<z.x1+8 && b.x1>z.x0-8 && b.y0<z.y1+8 && b.y1>z.y0-8)));
        const move=hits.length && offset(placed,band,column);
        if(!move)for(const q of hits)x.hide.push([q.t,q.t+1/48]);
        (x.c.insertOffsets ||= []).push({at:s.at,end:s.at+s.dur,dx:dx+(move?.dx||0),dy:dy+(move?.dy||0)});
      }
    }
  }
  return {place};
});
