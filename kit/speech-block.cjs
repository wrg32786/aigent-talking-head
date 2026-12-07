// Fit a spoken list or payoff as one reserved block of measured ink.
// In: timed tokens, title roles, safe bounds, occupied zones and sampled ground.
// Out: token positions, baselines, equal list sizes and joined function-word onsets.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.SpeechBlock=make();})(this,()=>{
  const small=/^(a|an|the|of|to|our|my|your|in|on|for|and|or)$/i;
  const touches=(b,z)=>b.x0<z.x1+12 && b.x1>z.x0-12 && b.y0<z.y1+12 && b.y1>z.y0-12;
  function prepare(flips,spec,roles) {
    for(const f of flips){
      const p=spec?.[f.start];
      if(f.mode!==7 || !p || f.speechBlock?.anchor || f.speechBlock?.supportKey!=null || f.speechBlock?.width)continue;
      const sameItems=p.items && p.items.flat().join(' ').toLowerCase()===f.text.toLowerCase().split(/[|\s]+/).filter(Boolean).join(' ');
      if(p.emph!=null && !p.brushOver || f.build==='built-list' && sameItems)f.speechBlock=p;
      if(f.lock || f.place && !f.moved || f.size || f.y!=null ||
          p.items && (f.wordEdit || f.pinned || f.cardEdit) && p.items.flat().join(' ').toLowerCase()!==f.text.replaceAll('|',' ').toLowerCase() ||
          p.brushOver && (f.overShare!=null || f.declaredHero) || f.each?.some(e=>e.at || e.place || e.size || e.delay!=null || e.stay) ||
          p.items && f.authoredBuild && f.build!=='built-list' || p.brushOver && f.authoredBuild && f.build!=='word')continue;
      f.speechBlock=p;
      if(p.completion!=null){
        const cap=flips.find(q=>q.mode===0 && q.start===p.completion);
        if(cap && cap.joinedTitle==null && !cap.cardEdit && !cap.pinned && !cap.lock && cap.y==null && !cap.place && !cap.size){
          const upper=f.text===f.text.toUpperCase();
          const lower=f.text===f.text.toLowerCase();
          const tail=cap.words.map(([a,b,w])=>[a,b,upper?w.toUpperCase():lower?w.toLowerCase():w]);
          f.text+=' '+tail.map(w=>w[2]).join(' ');f.words=f.words.concat(tail);
          f.end=Math.max(f.end,...tail.map(w=>w[1]));cap.joinedTitle=f.start;
        }
      }
      if(p.brushOver){
        const parts=f.text.split(/[\s|]+/),setup=f.color || roles?.pair?.key;
        f.key=parts[p.emph];f.build='pile';f.keyFont='accent';
        f.color=f.stackColor || roles?.pair?.over;
        f.each=parts.map((_,i)=>({i,color:i===p.emph?f.color:setup,...(p.support && i!==p.emph?{font:p.support}:{}),...(f.each||[]).find(e=>e.i===i && (e.n||1)===1)}));
        delete f.stack;
      }
      if(!p.items)continue;
      f.end=p.end??f.end;f.build='built-list';f.text=p.items.map(w=>w.join(' ')).join('|');
      f.color=f.color||p.color;
      // Per-word fonts, colors and layers stay attached to their word.
    }
    for(const f of flips)if(f.mode===7 && f.speechBlock?.items)f.handoffEnd=f.end;
  }
  function groundAt(grid,b,quiet=false) {
    if(!grid)return null;
    const xs=Math.max(0,Math.floor(b.x0/40)),xe=Math.min(27,Math.ceil(b.x1/40));
    const ys=Math.max(0,Math.floor(b.y0/40)),ye=Math.min(48,Math.ceil(b.y1/40));
    const ratios=[],edges=[];let texture=0;
    for(let y=ys;y<ye;y++)for(let x=xs;x<xe;x++){
      ratios.push(grid[0][y*27+x]);texture+=grid[1][y*27+x];if(quiet)edges.push(grid[1][y*27+x]);
    }
    if(!ratios.length)return null;
    ratios.sort((a,b)=>a-b);
    if(quiet)edges.sort((a,b)=>a-b);
    return {contrast:ratios[Math.floor((ratios.length-1)*(quiet ? .10 : .20))],
      texture:quiet?edges[Math.ceil((edges.length-1)*.85)]:texture/ratios.length};
  }
  function place(tokens,end,spec,{safe,head,avoid,measure}) {
    const list=!!spec.items, emph=spec.supportKey??spec.emph;
    let rows;
    if(list){
      let i=0;
      rows=spec.items.map(item=>item.map(()=>tokens[i++]));
    }else{
      const setup=tokens.slice(0,emph),hero=[tokens[emph]],completion=tokens.slice(emph+1);
      while(spec.supportKey==null && setup.length && small.test(setup.at(-1).txt))hero.unshift(setup.pop());
      rows=[setup,hero,completion].filter(r=>r.length);
    }
    if(rows.some(r=>r.some(k=>!k)))return false;
    if(!list && Number.isFinite(spec.emphasisAt))tokens[emph].a=spec.emphasisAt;
    // Set an article and its noun on the same frame, even on legacy individual pins.
    for(const [i,row] of rows.entries()){
      const t=list ? spec.times[i]??row[0].a : null;
      for(let j=row.length-1;j>=0;j--){
        const k=row[j];k.z=end;
        if(list)k.a=t;
        else if(small.test(k.txt) && row[j+1])k.a=row[j+1].a;
      }
    }
    const walls=[head(tokens[0].a,end),...avoid.filter(w=>w.a<end && w.z>tokens[0].a).map(w=>w.box)].filter(Boolean);
    let best=null;
    for(let cap=list?136:184;cap>=25;cap*=.9){
      const lines=rows.map(row=>{
        let left=0,asc=0,desc=0;
        const glyphs=row.map(k=>{
          const size=100*cap*(list || k.i===emph?1:.54)/Math.max(1,list?measure(k,100,'H').asc:measure(k,100,k.txt).asc);
          const m=measure(k,size,k.txt);
          const glyph={k,size,m,left};
          asc=Math.max(asc,m.asc);desc=Math.max(desc,m.desc);left+=m.w+size*.21;
          return glyph;
        });
        return {glyphs,w:left-glyphs.at(-1).size*.21,asc,desc};
      });
      const w=Math.max(...lines.map(l=>l.w)), gap=list?Math.max(12,cap*.17):Math.max(5,cap*.09);
      const h=lines.reduce((v,l)=>v+l.asc+l.desc+gap,-gap);
      if(spec.width && w>1080*spec.width)continue;
      const roomX=safe.x1-safe.x0-w,roomY=safe.y1-safe.y0-h;
      if(roomX<0 || roomY<0)continue;
      for(let iy=0;iy<=Math.ceil(roomY/40);iy++)for(let ix=0;ix<=Math.ceil(roomX/40);ix++){
        const x=safe.x0+Math.min(roomX,ix*40),y=safe.y0+Math.min(roomY,iy*40);
        let top=y,contrast=21,texture=0;
        const spots=[];
        for(const l of lines){
          const left=x+(list?0:(w-l.w)/2), baseline=top+l.asc;
          for(const g of l.glyphs){
            const gx=left+g.left,b={x0:gx,x1:gx+g.m.w,y0:baseline-g.m.asc,y1:baseline+g.m.desc};
            spots.push({g,x:gx,y:baseline,b});
          }
          top+=l.asc+l.desc+gap;
        }
        if(spots.some(s=>walls.some(z=>touches(s.b,z))))continue;
        for(const {b} of spots){
          const ground=groundAt(spec.ground,b);
          if(ground){contrast=Math.min(contrast,ground.contrast);texture=Math.max(texture,ground.texture);}
        }
        const score=cap - Math.max(0,3-contrast)*180 - texture*1100 +
          Math.min(8,contrast)*1.5 - (y-safe.y0)*.025 - (list?0:Math.abs(x+w/2-(spec.anchor?.[0]??.5)*1080)*.04 + (spec.anchor ? Math.abs(y+h/2-spec.anchor[1]*1920)*.04 : 0));
        if(!best || score>best.score)best={score,spots};
      }
      if(!spec.ground && best)break;
      if(best && cap<best.score-15)break;
    }
    if(!best)return false;
    for(const {g,x,y,b} of best.spots){
      Object.assign(g.k,{size:g.size,track:g.m.track,w:g.m.w,asc:g.m.asc,x,y,box:[b.x0,b.y0,b.x1,b.y1],al:true,group:list?g.k.li:undefined});
    }
    return true;
  }
  function labels(elements,layoutOf,xfBox){
    for(const x of elements){
      const at=x.c[4].speechBlock?.labelFor;
      if(x.fixed || at==null)continue;
      const payoff=elements.find(q=>q.kind==='title' && q.s===at);
      if(payoff?.c[4].speechBlock?.emph==null)continue;
      const hero=layoutOf(payoff.c).toks.find(k=>k.i===payoff.c[4].speechBlock.emph);
      if(!hero)continue;
      const lim=hero.asc*(payoff.xf?.s||1)*.88/(x.raw.y1-x.raw.y0);
      const xf=x.xf||{cx:(x.raw.x0+x.raw.x1)/2,cy:(x.raw.y0+x.raw.y1)/2,dx:0,dy:0,s:1};
      if(lim<xf.s){x.xf={...xf,s:lim};x.box=xfBox(x.raw,x.xf);}
    }
  }
  return {prepare,place,groundAt,labels};
});
