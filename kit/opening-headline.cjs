// Reserve a reel-wide cap height for its first headline and reflow the words at that size.
// In: title flips, measured font widths and the settled word boxes of a render.
// Out: the opening height reservation, line breaks and the judge comparison.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.OpeningHeadline=make();})(this,()=>{
  const floor = .10;
  const headline = f => f.mode===7 && !f.cta && !f.keyFont && !f.shotRoom && !['pile','cluster','ring','built-list','arc','card'].includes(f.build);
  const peers = (flips=[]) => flips.filter(headline).sort((a,b)=>a.start-b.start);
  function reserve(beats) {
    const beat=beats.find(b=>!b.plain && !['cta','list'].includes(b.sense?.class) &&
      (b.fires||[]).some(f=>/^title(Style|Build|Effect):/.test(f.id)) &&
      !(b.fires||[]).some(f=>/^titleBuild:(cluster|pile|arc|ring|built-list|card)$/.test(f.id)));
    return beat ? {beat:beat.n,minCap:floor,matchLargest:true} : null;
  }
  function plan(flips) {
    const first=peers(flips)[0];
    let stale=false;
    for(const f of flips)if(f!==first && f.minCap===floor){delete f.minCap;stale=true;}
    if(!first || first.minCap===floor) return stale?['Updated the opening cap reservation after the edit.']:[];
    first.minCap=floor;
    return ['Opening headline reserves at least '+Math.round(floor*100)+'% of the picture height.'];
  }
  function wrap(rows,wordWidth,space,room) {
    return rows.flatMap(line=>{
      const out=[[]]; let used=0;
      for(const w of line){
        const width=wordWidth(w);
        if(used && used+space+width>room){out.push([]);used=0;}
        out.at(-1).push(w); used+=(used?space:0)+width;
      }
      return out;
    });
  }
  function row(flips,shown,height=1920){
    const titles=peers(flips), first=titles[0], selected=titles.filter(f=>(f.tier||'headline')===(first?.tier||'headline'));
    const caps=selected.map(f=>Math.max(0,...shown.words.filter(w=>w.kind==='title' && Math.abs(w.at-f.start)<.002).map(w=>w.px)));
    const target=Math.max(floor*height,...caps.slice(1));
    return {id:'opening headline cap height',ok:first?(caps[0]+2>=target):null,ours:caps[0],target:Math.round(target),at:first?[{at:first.start}]:[],fix:'Stack the claim at the largest headline size in its tier.'};
  }
  // Use the resolved placements of the later headlines, including authored width locks.
  function target(c,flips,capOf,height=1920){
    const tier=c[4].tier||'headline';
    return Math.max(c[4].minCap*height,...flips.filter(x=>x!==c && x[0]>=c[0] && headline({...x[4],mode:x[3]}) && (x[4].tier||'headline')===tier).map(capOf));
  }
  // Find a clear band before subsequent layout passes place captions around it.
  function clearFace(box,safe,face) {
    const dy=Math.max(safe.y0-box.y0,Math.min(0,safe.y1-box.y1));
    if(!face || box.x1<=face.x0 || box.x0>=face.x1 || box.y1+dy<=face.y0 || box.y0+dy>=face.y1) return dy;
    const offsets=[face.y0-12-box.y1,face.y1+12-box.y0];
    return offsets.filter(d=>box.y0+d>=safe.y0 && box.y1+d<=safe.y1).sort((a,b)=>Math.abs(a)-Math.abs(b))[0] ?? dy;
  }
  function headroom(cut,flips,safeTop,shown) {
    const first=peers(flips)[0];
    if(!first || String(first.text).trim().split(/[|\s]+/).length<2) return [];
    const cap=Math.max(.12,(shown?.words?.length?row(flips,shown).target:0)/1920);
    const room=safeTop+2.25*cap+.012,log=[];
    let at=0;
    for(const s of cut.segs||[]){
      const a=at;at+=s.out-s.in+(s.pad||0);
      if(a>=first.end || at<=first.start || !s.head || s.asked || !(s.zoom>1))continue;
      const py=s.punchY??.5,z=s.zoom,top=s.head[0]*z-(z-1)*py;
      if(top>=room)continue;
      const target=Math.max(0,(s.head[1]*z-.86)/(z-1),(s.head[0]*z-room)/(z-1));
      if(target<py-.001){s.punchY=Math.ceil(target*1000)/1000;log.push('Camera crop leaves room for the opening headline.');}
    }
    return log;
  }
  return {reserve,plan,wrap,row,target,clearFace,headroom};
});
