// Place each live speech group near the speaker, clear of faces and occupied words.
// In: timed groups, measured tokens, safe area, head and previous overlapping ink.
// Out: settled glyph positions and their exclusive exit times.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.GroupPlacement=make();})(this,()=>{
  function place(tokens,groups,{safe,head,avoid,measure,listSize}){
    const blocked=avoid.slice(), margin=14;
    const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
    const fits=(box,z)=>box.x0<z.x1+margin && box.x1>z.x0-margin && box.y0<z.y1+margin && box.y1>z.y0-margin;
    for(const g of groups){
      const words=tokens.filter(k=>k.i>=g.i && k.i<g.i+g.n);
      if(!words.length)continue;
      const z=head(g.at,g.end),obstacles=[z,...blocked.filter(b=>b.a<g.end && b.z>g.at).map(b=>b.box)].filter(Boolean);
      const faceMid=(z.x0+z.x1)/2, width=safe.x1-safe.x0;
      const mid=listSize ? clamp(faceMid,safe.x0+width*.32,safe.x1-width*.32) : faceMid;
      const anchors=[[safe.x0,z.y0],[safe.x1,z.y0],[mid,z.y0-80],[mid,z.y1+100]];
      const side = listSize && g.slot < 2;
      const [ax,ay]=side ? [g.slot ? safe.x1 : safe.x0,z.y1+margin] : anchors[g.slot];
      let chosen=null;
      for(let size=listSize || (words.some(k=>k.key)?225:100);size>=(listSize || 36);size*=.9){
        const m=words.map(k=>measure(k,size)),w=m.reduce((v,k)=>v+k.w,0)+(m.length-1)*size*.21;
        const asc=Math.max(...m.map(k=>k.asc)),h=asc+Math.max(...m.map(k=>k.desc));
        if(w>safe.x1-safe.x0 || h>safe.y1-safe.y0)continue;
        if(side && w>(safe.x1-safe.x0)*.58)continue;
        const xs=[clamp(ax-w/2,safe.x0,safe.x1-w),safe.x0,safe.x1-w,...obstacles.flatMap(b=>[b.x0-margin-w,b.x1+margin])];
        const ys=[clamp(ay-h/2,safe.y0,safe.y1-h),safe.y0,safe.y1-h,...obstacles.flatMap(b=>[b.y0-margin-h,b.y1+margin])];
        for(const x of xs)for(const y of ys){
          const box={x0:x,x1:x+w,y0:y,y1:y+h};
          if(x<safe.x0||y<safe.y0||box.x1>safe.x1||box.y1>safe.y1||obstacles.some(b=>fits(box,b)))continue;
          if(side && (g.slot ? x+w/2<mid : x+w/2>mid))continue;
          const cost=Math.hypot(x+w/2-ax,y+h/2-ay);
          if(!chosen||cost<chosen.cost)chosen={x,y,box,cost,m,size,asc};
        }
        if(chosen)break;
      }
      if(!chosen)return false;
      const {box,m,size,asc,y}=chosen;let x=chosen.x;
      words.forEach((k,i)=>{
        const glyph=m[i];
        Object.assign(k,{x,y:y+asc,size,asc:glyph.asc,w:glyph.w,track:glyph.track,al:true,group:g.i,z:g.end,
          box:[x,y+asc-glyph.asc,x+glyph.w,y+asc+glyph.desc]});
        x+=glyph.w+size*.21;
      });
      blocked.push({box,a:g.at,z:g.end});
    }
    return true;
  }
  function layout(c,tokens,end,{titles,safe,column,prior,head,avoid,measure}){
    const walls=avoid.slice();
    if(column)walls.push({a:c[0],z:end,box:column});
    for(const cue of titles.filter(q=>q[0]<c[0] && q[1]>c[0] && q[4].liveGroups)){
      for(const k of prior(cue))if(k.box){
        const [x0,y0,x1,y1]=k.box;
        walls.push({a:k.a,z:Math.min(k.z,cue[1]),box:{x0,y0,x1,y1}});
      }
    }
    const placed=tokens.map(k=>({...k}));
    if(!place(placed,c[4].liveGroups,{safe,head,avoid:walls,measure}))return false;
    tokens.forEach((k,i)=>Object.assign(k,placed[i]));
    return true;
  }
  // Reserve every row before the first onset. Retry the entire group at one size
  // so a long item cannot reduce just the last word to caption size.
  function list(rows,end,options) {
    const groups=rows.map((row,slot)=>({i:row[0].i,n:row.length,at:row[0].a,end,slot}));
    const tokens=rows.flat();
    for(let size=180;size>=24;size*=.90){
      const placed=tokens.map(k=>({...k}));
      if(!place(placed,groups,{...options,listSize:size}))continue;
      tokens.forEach((k,i)=>Object.assign(k,placed[i]));
      return true;
    }
    return false;
  }
  function speech(c,rows,end,options,block){
    const spec=c[4].speechBlock;
    if(spec && (spec.items || spec.emph!=null) && block.place(rows.flat(),end,spec,options))return true;
    return c.spatial && list(rows,end,options);
  }
  return {place,layout,list,speech};
});
