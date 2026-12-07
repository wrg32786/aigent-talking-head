// Fit the CTA and choose section-wide caption baselines against sampled picture and live obstacles.
// In: measured word boxes, scene grids, safe frame, face/hands, page panels and other lettering.
// Out: stable placements at reading size, preserving existing clearances and all word timings.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make(require("./caption-handoff.cjs"));else root.ReadingLayout=make(root.CaptionHandoff);})(this,handoff=>{
  const union=(a,b)=>a?{x0:Math.min(a.x0,b.x0),x1:Math.max(a.x1,b.x1),y0:Math.min(a.y0,b.y0),y1:Math.max(a.y1,b.y1)}:b;
  const mid=b=>(b.x0+b.x1)/2,foot=b=>b.y1;
  const hit=(a,b)=>a.x0<b.x1+4 && a.x1>b.x0-4 && a.y0<b.y1+4 && a.y1>b.y0-4;
  function axis(lo,hi,prefer,step){
    if(lo>hi)return [];
    const out=new Set([lo,hi,Math.min(hi,Math.max(lo,prefer))]);
    for(let v=Math.ceil(lo/step)*step;v<hi;v+=step)out.add(v);
    return [...out];
  }
  // Search one baseline for all phrases. X can change with phrase width.
  function choose(cues,safe,ground,baselines){
    let best;
    for(const y of baselines || axis(safe.y0,safe.y1,cues[0].preferredY,24).concat(cues.flatMap(c=>[c.preferredY,safe.y0+c.h]))){
      const places=[];let cost=0;
      for(const c of cues){
        let pick;
        const scales=c.minScale<1 ? [1,(1+c.minScale)/2,c.minScale] : [1];
        for(const scale of scales){
          const h=c.h*scale,w=c.w*scale;
          if(y-h<safe.y0 || y>safe.y1)continue;
          for(const x of axis(safe.x0+w/2,safe.x1-w/2,c.cx,36)){
            const box={x0:x-w/2,x1:x+w/2,y0:y-h,y1:y};
            if(c.walls.some(z=>hit(box,z)))continue;
            const g=ground(c.grid,box,true);
            const score=(g?Math.max(0,(c.contrast||3)-g.contrast)*250+g.texture*4200-Math.min(7,g.contrast)*2:0)+
              Math.abs(x-c.cx)*(c.nearList ? .7 : .012)+Math.abs(y-c.preferredY)*(c.nearList?1.5:.012)+(1-scale)*300;
            if(!pick || score<pick.score)pick={x,y,scale,score,c};
          }
          if(pick)break;
        }
        if(pick){places.push(pick);cost+=pick.score;}
      }
      if(!best || places.length>best.places.length || places.length===best.places.length && cost<best.cost)
        best={places,cost};
    }
    return best?.places||[];
  }
  function place(els,reading,{safe,column,panels,subject,measure,inkBox,layout,ground,last,xfBox,full,wrap,finishTitle}){
    reading=reading||[];
    for(const x of els)layout.set(x.c,x);
    const role=x=>reading.find(r=>r.at===x.s && (r.kind==='caption')===(x.kind==='caption'));
    function sample(x){
      const frames=[],obs=els.filter(o=>o!==x && o.s<x.e && o.e>x.s && (!x.c[4].cta || o.kind!=='caption' || o.fixed) && (!o.takeover || handoff.headline(o.c[4])));
      for(let n=Math.ceil(x.s*24-1e-6);n/24<Math.min(x.e,last);n++){
        const t=n/24,words=measure(x.c,t);
        if(!words.length)continue;
        const boxes=words.map(inkBox);
        const walls=[...subject(t),...panels.filter(p=>p.at<=t && p.at+p.dur>t && p.panel)
          .map(({panel:[x0,y0,x1,y1]})=>({x0,x1,y0,y1}))];
        if(column)walls.push({x0:column.x0,x1:safe.x1,y0:column.y0,y1:safe.y1});
        for(const o of obs)if(o.s<=t && o.e>t){
          const bands=x.kind==='caption' && (handoff.headline(o.c[4]) || o.action==='headline');
          for(const word of measure(o.c,t,.05)){
            const b=inkBox(word);
            walls.push(bands?{...b,x0:safe.x0,x1:safe.x1}:b);
          }
        }
        frames.push({n,b:boxes.reduce(union),walls,words});
      }
      return frames;
    }
    const titles=els.filter(x=>x.kind==='title'),ctas=titles.filter(x=>x.c[4].cta);
    let ceiling=Infinity,areaCeiling=Infinity;
    function fit(x,frames,factor,minimum=factor,quiet=false){
      if(x.fixed || !frames.length)return;
      const b=frames.map(f=>f.b).reduce(union),w=b.x1-b.x0,h=b.y1-b.y0, cx=mid(b),cy=(b.y0+b.y1)/2;
      const grid=role(x)?.grid;
      const walls=frames.flatMap(f=>f.walls);
      let best;
      for(let s=factor;s>=minimum-.001;s-=.025){
        const cue={w:w*s,h:h*s,cx,preferredY:cy+h*s/2,walls,grid};
        const [p]=choose([cue],safe,ground);
        if(!p)continue;
        const cost=p.score+(factor-s)*150;
        if(!best || cost<best.cost)best={p,s,cost};
        if(!quiet)break;
      }
      if(best){
        const {p,s}=best;
        const prev=x.xf||{s:1,cx,cy,dx:0,dy:0};
        const dx=p.x-cx,dy=p.y-h*s/2-cy;
        x.xf={...prev,s:prev.s*s,dx:prev.dx*s+(1-s)*(cx-prev.cx)+dx,
          dy:prev.dy*s+(1-s)*(cy-prev.cy)+dy};
        x.box=xfBox(x.raw,x.xf);layout.set(x.c,x);
        if(finishTitle)finishTitle(x);
        return s;
      }
    }
    // Measure the key in its own typeface. The safe width limits the CTA and, in turn, the other ranks.
    for(const x of ctas){
      const frames=sample(x),key=String(x.c[4].key||'').toUpperCase().split(/\s+/);
      const ink=frames.flatMap(f=>f.words.filter(q=>key.includes(q.w.toUpperCase())).map(q=>q.box));
      const cap=Math.max(0,...ink.map(b=>b.h));
      if(!cap)continue;
      const b=frames.map(f=>f.b).reduce(union);
      const factor=Math.min((safe.y1-safe.y0-8)/(b.y1-b.y0),(safe.x1-safe.x0-8)/(b.x1-b.x0));
      const size=fit(x,frames,factor,Math.min(.85,factor))??1;
      const settled=sample(x).flatMap(f=>f.words.filter(q=>key.includes(q.w.toUpperCase())).map(q=>q.box));
      ceiling=Math.min(ceiling,settled.length ? Math.max(...settled.map(b=>b.h)) : cap*size);
      areaCeiling=Math.min(areaCeiling,settled.length ? Math.max(...settled.map(b=>b.w*b.h)) : Math.max(...ink.map(b=>b.w*b.h))*size*size);
    }
    for(const x of titles.filter(x=>!x.c[4].cta)){
      const r=role(x),label=r?.kind==='label';
      if(!Number.isFinite(ceiling) && !r?.grid)continue;
      const frames=sample(x);
      const cap=Math.max(0,...frames.flatMap(f=>f.words.map(q=>q.box.h)));
      const area=Math.max(1,...frames.flatMap(f=>f.words.map(q=>q.box.w*q.box.h)));
      const factor=Math.min(1,(x.c[4].minCap ? ceiling-1 : ceiling*(label ? .72 : .96))/Math.max(1,cap),x.c[4].minCap ? 1 : Math.sqrt(areaCeiling*.95/area));
      const b=frames.length && frames.map(f=>f.b).reduce(union);
      const g=b && ground(r?.grid,b,true);
      const busy=g && (g.contrast<3 || g.texture>.015);
      if(factor<1 || busy)fit(x,frames,factor,label && busy ? Math.min(factor,Math.max(76/cap,factor*.45)) : factor,!!(label && busy));
    }
    const sections=new Map();
    for(const x of els.filter(x=>!x.fixed && x.kind==='caption')){
      const r=role(x);
      const alongside=els.some(o=>o!==x && (handoff.headline(o.c[4]) || o.action==='headline') && o.s<x.e && o.e>x.s);
      if(x.action==='headline' || !alongside && (!r?.grid || full.some(p=>!p.split && p.at<x.e && p.at+p.dur>x.s)))continue;
      // An earlier clearance pass can have hidden a word. Re-measure the
      // whole cue here so a free band can restore those frames.
      if(alongside && x.action!=='hide')x.hide=[];
      x.c.readingBand=true;
      const frames=sample(x);
      if(!frames.length)continue;
      const b=frames.map(f=>f.b).reduce(union);
      // A split can move the original caption partway through a cue. Plan the absolute baseline,
      // then shift each of its existing layouts to that baseline over its own frames.
      const cue={x,frames,minScale:Math.max(.90,x.smin/(x.xf?.s||1)),section:r?.section??x.s,grid:r?.grid,cx:mid(b),preferredY:foot(b),
        w:Math.max(...frames.map(f=>f.b.x1-f.b.x0)),h:Math.max(...frames.map(f=>f.b.y1-f.b.y0)),
        walls:frames.flatMap(f=>f.walls)};
      cue.contrast=x.c.cardContrast ? 4.5 : 3;
      const list=titles.find(o=>o.c[4].speechBlock?.items && o.s<x.e+.04 && o.e>x.s);
      if(list){
        const spec=list.c[4].speechBlock;
        // Reserve the complete list, including rows the speaker has yet to
        // name. All lead-ins read on one line outside that block.
        const settled=Math.min(list.e-1/24,Math.max(list.s,...(spec.times||[]).filter(Number.isFinite))+.08);
        const nouns=measure(list.c,settled).map(inkBox);
        if(nouns.length){
          const block=nouns.reduce(union),gap=24;
          const band={...safe,y0:block.y0-gap,y1:block.y1+gap};
          cue.walls.push(band);
          for(const frame of frames)frame.walls.push(band);
          cue.cx=mid(safe);cue.preferredY=block.y1+gap+cue.h+6;cue.nearList=true;
          cue.section='list@'+list.s;x.c.readingSection=cue.section;
        }
      }
      if(!sections.has(cue.section))sections.set(cue.section,[]);
      sections.get(cue.section).push(cue);
    }
    function apply(p,offsets=[]){
      for(const {n,b} of p.c.frames){
        const dx=Math.round(p.x-mid(b)),dy=Math.round(p.y-foot(b));
        const scale=p.scale;
        const anchor=scale<1 ? {s:scale,x:mid(b),y:foot(b)} : {};
        const prev=offsets.at(-1);
        if(prev && prev.dx===dx && prev.dy===dy && prev.x===anchor.x && prev.y===anchor.y && prev.end===n/24)prev.end=(n+1)/24;
        else offsets.push({at:n/24,end:(n+1)/24,dx,dy,...anchor});
      }
      p.c.x.c.readingOffsets=offsets;
    }
    for(const cues of sections.values()){
      const places=choose(cues,safe,ground);
      places.forEach(p=>apply(p));
      for(const c of cues.filter(c=>!places.some(p=>p.c===c))){
        const y=places[0]?.y, line=c.x.c, old=line.capLayout;
        if(wrap && old?.rows.length===1 && y!=null){
          wrap(line,c.w*.75);
          const frames=sample(c.x);
          if(frames.length){
            const smaller={...c,frames,w:Math.max(...frames.map(f=>f.b.x1-f.b.x0)),
              h:Math.max(...frames.map(f=>f.b.y1-f.b.y0)),minScale:1};
            const [p]=choose([smaller],safe,ground,[y]);
            if(p){apply(p);continue;}
          }
          line.capLayout=old;
        }
        const [single]=choose([c],safe,ground);
        if(single){apply(single);continue;}
        const offsets=[];
        for(const f of c.frames){
          const current={...c,frames:[f],walls:f.walls,w:f.b.x1-f.b.x0,h:f.b.y1-f.b.y0};
          const [p]=choose([current],safe,ground);
          if(p)apply(p,offsets);
        }
      }
    }
  }
  function transform(k,r){
    if(!r)return k;
    const s=r.s||1;
    return {...k,s:(k.s||1)*s,dx:(k.dx||0)*s+r.dx+(1-s)*((r.x||0)-k.cx),
      dy:(k.dy||0)*s+r.dy+(1-s)*((r.y||0)-k.cy)};
  }
  return {choose,place,transform};
});
