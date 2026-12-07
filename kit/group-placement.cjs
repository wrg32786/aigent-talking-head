// Place each live speech group near the speaker, clear of faces and occupied words.
// In: timed groups, measured tokens, safe area, head and previous overlapping ink.
// Out: settled glyph positions and their exclusive exit times.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.GroupPlacement=make();})(this,()=>{
  function place(tokens,groups,{safe,head,avoid,measure,listSize,hands,ground,quality}){
    const blocked=avoid.slice(), margin=14;
    const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
    const fits=(box,z)=>box.x0<z.x1+margin && box.x1>z.x0-margin && box.y0<z.y1+margin && box.y1>z.y0-margin;
    let previous;
    for(const g of groups){
      const words=tokens.filter(k=>k.i>=g.i && k.i<g.i+g.n);
      if(!words.length)continue;
      const z=head(g.at,g.end),obstacles=[z,...blocked.filter(b=>b.a<g.end && b.z>g.at).map(b=>b.box)].filter(Boolean);
      const faceMid=(z.x0+z.x1)/2, width=safe.x1-safe.x0;
      const mid=listSize ? clamp(faceMid,safe.x0+width*.32,safe.x1-width*.32) : faceMid;
      const anchors=[[safe.x0,z.y0],[safe.x1,z.y0],[mid,z.y0-80],[mid,z.y1+100]];
      const side = listSize && g.slot < 2;
      let [ax,ay]=side ? [g.slot ? safe.x1 : safe.x0,z.y1+margin] : anchors[g.slot];
      if(listSize)ay=previous ? previous.y0 : Math.min(z.y0,safe.y0+(safe.y1-safe.y0)*.25);
      const gesture=listSize && (hands?.(g.at)||[]).find(b=>!side || ((b.x0+b.x1)/2>mid)===(g.slot===1));
      if(gesture)ax=(gesture.x0+gesture.x1)/2;
      if(listSize)obstacles.push(...(hands?.(g.at)||[]));
      let chosen=null;
      for(let size=listSize || (words.some(k=>k.key)?225:100);size>=(listSize || 36);size*=.9){
        const m=words.map(k=>measure(k,size)),w=m.reduce((v,k)=>v+k.w,0)+(m.length-1)*size*.21;
        const asc=Math.max(...m.map(k=>k.asc)),h=asc+Math.max(...m.map(k=>k.desc));
        if(w>safe.x1-safe.x0 || h>safe.y1-safe.y0)continue;
        if(side && w>(safe.x1-safe.x0)*.58)continue;
        const xs=[clamp(ax-w/2,safe.x0,safe.x1-w),safe.x0,safe.x1-w,...obstacles.flatMap(b=>[b.x0-margin-w,b.x1+margin])];
        const ys=[clamp(ay-h/2,safe.y0,safe.y1-h),safe.y0,safe.y1-h,...obstacles.flatMap(b=>[b.y0-margin-h,b.y1+margin])];
        if(listSize){
          if(previous)ys.unshift(previous.y0,previous.y1+margin);
          for(let x=safe.x0;x+w<=safe.x1;x+=64)xs.push(x);
          for(let y=safe.y0;y+h<=safe.y1;y+=64)ys.push(y);
        }
        for(const x of xs)for(const y of ys){
          const box={x0:x,x1:x+w,y0:y,y1:y+h};
          if(x<safe.x0||y<safe.y0||box.x1>safe.x1||box.y1>safe.y1||obstacles.some(b=>fits(box,b)))continue;
          if(side && (g.slot ? x+w/2<safe.x0+width*.57 : x+w/2>safe.x0+width*.43))continue;
          if(listSize && previous && !(y>=previous.y1+margin ||
            Math.abs(y-previous.y0)<=1 && x>=previous.x1+margin))continue;
          const read=ground?.(box);
          const penalty=read ? Math.max(0,3-read.contrast)*220+read.texture*1800 : 0;
          const cost=Math.hypot(x+w/2-ax,y+h/2-ay)+penalty+(listSize && previous ? Math.abs(y-previous.y0)*.8 : 0);
          if(!chosen||cost<chosen.cost)chosen={x,y,box,cost,m,size,asc};
        }
        if(chosen)break;
      }
      if(!chosen)return false;
      if(quality)quality.cost+=chosen.cost;
      const {box,m,size,asc,y}=chosen;let x=chosen.x;
      words.forEach((k,i)=>{
        const glyph=m[i];
        Object.assign(k,{x,y:y+asc,size,asc:glyph.asc,w:glyph.w,track:glyph.track,al:true,group:g.i,z:g.end,
          box:[x,y+asc-glyph.asc,x+glyph.w,y+asc+glyph.desc]});
        x+=glyph.w+size*.21;
      });
      previous=box;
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
    let best;
    for(let size=180;size>=24;size*=.90){
      const placed=tokens.map(k=>({...k}));
      const quality={cost:0};
      if(!place(placed,groups,{...options,listSize:size,quality}))continue;
      const score=quality.cost/groups.length+Math.max(0,100-size)*5-size*.8;
      if(!best || score<best.score)best={score,placed};
      if(!options.hands && !options.ground)break;
    }
    if(!best)return false;
    tokens.forEach((k,i)=>Object.assign(k,best.placed[i]));
    return true;
  }
  function speech(c,rows,end,options,block){
    const spec=c[4].speechBlock;
    if(spec?.items){
      rows.forEach((row,i)=>row.forEach(k=>{k.a=spec.times[i]??k.a;k.z=end;}));
      if(c[4].listLayout!=='column' && rows.length>=2 && rows.length<=4){
        const zones={...options,ground:b=>block.groundAt(spec.ground,b)};
        if(list(rows,end,zones)){spec.twoSides=true;return true;}
        // A corner stack is a fault only if two readable rows could use opposing zones.
        const pair=rows.slice(0,2).map(row=>row.map(k=>({...k})));
        spec.twoSides=rows.length>2 && list(pair,end,zones);
      }
    }
    if(spec && (spec.items || spec.emph!=null || spec.supportKey!=null) && block.place(rows.flat(),end,spec,options))return true;
    return c.spatial && list(rows,end,options);
  }
  return {place,layout,list,speech};
});
