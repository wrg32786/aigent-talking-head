// Reserve a reel-wide cap height for its first headline and reflow the words at that size.
// In: title flips, measured font widths and the settled word boxes of a render.
// Out: the opening height reservation, line breaks and the judge comparison.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.OpeningHeadline=make();})(this,()=>{
  const floor = .10;
  // Word placement can turn a single headline into a pile in a saved draft.
  const placedClaim = f => f.build==='pile' && f.phrase && typeof f.key==='string' && f.key.toLowerCase()===String(f.text).replaceAll('|',' ').toLowerCase() &&
    f.each?.length && f.each.every(e=>!e.angle && !e.curve && e.place===f.each[0].place && JSON.stringify(e.at)===JSON.stringify(f.each[0].at));
  const headline = f => f.mode===7 && !f.cta && !f.keyFont && !f.shotRoom && (placedClaim(f) || !['pile','cluster','ring','built-list','arc','card'].includes(f.build));
  const peers = (flips=[]) => flips.filter(headline).sort((a,b)=>a.start-b.start);
  function reserve(beats) {
    const beat=beats.find(b=>!b.plain && !['cta','list'].includes(b.sense?.class) &&
      (b.fires||[]).some(f=>/^title(Style|Build|Effect):/.test(f.id)) &&
      !(b.fires||[]).some(f=>/^titleBuild:(cluster|pile|arc|ring|built-list|card)$/.test(f.id)));
    return beat ? {beat:beat.n,minCap:floor,matchLargest:true} : null;
  }
  // A move-only hook can acquire an automatic cluster on a later edit. Its
  // transcript clock still describes speech, while the whole claim starts at zero.
  function hook(f){
    if(!f?.hookWord || f.pinned || f.cardEdit || f.authoredBuild || f.start>2 ||
       !['position','plan'].includes(f.geometry) || !['word','line','pile','cluster'].includes(f.build) ||
       f.each?.some(e=>e.at || e.place || e.size || e.delay>0 || e.angle || e.curve) ||
       !f.key || String(f.key).toLowerCase()!==String(f.text).trim().toLowerCase())return false;
    const count=f.text.trim().split(/\s+/).length;
    if(f.start===0 && f.openingWords===count && f.build==='word' && f.flicker===false)return false;
    Object.assign(f,{start:0,openingWords:count,build:'word',flicker:false});
    return true;
  }
  function plan(flips,allowHook=true) {
    const moved=allowHook && hook(flips.filter(f=>f.mode===7).sort((a,b)=>a.start-b.start)[0]);
    const first=peers(flips)[0];
    let stale=!!moved;
    if(first && !first.wordEdit && !first.cardEdit && !first.pinned && !first.lock && !first.each?.some(e=>e.size||e.at) && !first.authoredBuild && first.start<=.3 && placedClaim(first)){
      const position=first.each[0];
      first.build='word';
      if(position.at) first.lock={...first.lock,at:position.at};
      else if(position.place) {
        first.place=position.place;
        first.each=first.each.map(({place,...word})=>word);
      }
      first.openingWords=String(first.text).split(/[|\s]+/).length;
      stale=true;
    }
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
  // An anchor can choose a sky position without choosing letter size. Width
  // locks and per-word geometry still take precedence over automatic reflow.
  function automatic(f) {
    return !!f.minCap && !f.size && !f.lock?.width && !f.lock?.height &&
      !f.each?.some(e=>e.at || e.place || e.size || e.angle || e.curve);
  }
  function skyRows(rows,width,space,room,cap,sky,meetsHead) {
    const wrapped=wrap(rows,width,space,room);
    if(wrapped.length!==1 || !meetsHead || sky<2.18*cap)return wrapped;
    const words=wrapped[0], lineWidth=line=>line.reduce((n,w)=>n+width(w),0)+(line.length-1)*space;
    let best=null;
    for(let i=1;i<words.length;i++){
      const pair=[words.slice(0,i),words.slice(i)];
      const widest=Math.max(...pair.map(lineWidth));
      if(widest<=room && (!best || widest<best.widest))best={widest,pair};
    }
    return best?.pair || wrapped;
  }
  function compose(c,rows,metrics,rect,head,preferredY,width,height) {
    const cap=c.capAim||c[4].minCap*height;
    const px=cap*100/metrics(100,'H').asc;
    const center=c[4].lock?.at?.[1]*1920 || c[4].y || preferredY;
    if(c[4].openingWords===2 && rows.length===1 && rows[0].length===2){
      c.skyStack=true;return rows[0].map(w=>[w]);
    }
    const lines=skyRows(rows,w=>metrics(px,w).w,px*.24,Math.min(width,(c[4].rowWidth||1)*1080,rect.x1-rect.x0-8),cap,
      (head?.y0||0)-rect.y0-12,head && center+cap/2>=head.y0 && center-cap/2<=head.y1);
    c.skyStack=lines.length>1;
    return lines;
  }
  function row(flips,shown,height=1920){
    const titles=peers(flips), first=titles[0], selected=titles.filter(f=>(f.tier||'headline')===(first?.tier||'headline'));
    const caps=selected.map(f=>Math.max(0,...shown.words.filter(w=>w.kind==='title' && Math.abs(w.at-f.start)<.002).map(w=>w.px)));
    const target=Math.max(floor*height,...caps.slice(1));
    return {id:'opening headline cap height',ok:first?(caps[0]+2>=target):null,ours:caps[0],target:Math.round(target),at:first?[{at:first.start}]:[],fix:'Stack the claim at the largest headline size in its tier.'};
  }
  function deadline(flips,fps){
    const first=peers(flips)[0];
    if(!first || first.start>.3 || !(first.phrase || first.openingWords))return null;
    return {frame:Math.floor(.3*fps),start:first.start};
  }
  function sample(words,start){
    return words.filter(w=>w.kind==='title' && w.start===start && !w.part && w.alpha>=.94)
      .map(w=>({w:w.w,px:w.box.px,box:[w.box.x/1080,w.box.y/1920,w.box.w/1080,w.box.h/1920]}));
  }
  function firstFrames(flips,shown,height,rect){
    const first=peers(flips)[0];
    if(!first || first.start>.3 || !(first.phrase || first.openingWords))return [];
    const count=first.openingWords || String(first.text).split('|')[0].trim().split(/\s+/).length;
    const at=Math.floor(.3*shown.fps);
    const ink=shown.openingFrame ?? shown.words.filter(w=>w.kind==='title' && Math.abs(w.at-first.start)<.002 && w.full && w.full[0]<=at && w.full[1]>at);
    const main=ink.filter(w=>w.px >= (first.minCap||floor)*height-2);
    const mid=ink.length?(Math.min(...ink.map(w=>w.box[0]))+Math.max(...ink.map(w=>w.box[0]+w.box[2])))/2:null;
    const placed=first.place || first.each?.[0]?.place;
    const x=first.lock?.at?.[0] ?? first.each?.find(e=>e.at)?.at[0] ?? (rect.x0+rect.x1)/2160;
    return [{id:'opening headline by 0.3 s',ok:ink.length>=count && main.length>0 && (['left','right'].includes(placed) || Math.abs(mid-x)<.045),
      ours:{settled:ink.length,cap:Math.max(0,...ink.map(w=>w.px)),center:mid},target:{words:count,center:x},at:[{at:at/shown.fps}],fix:'Fit and center the complete opening claim inside its safe area.'}];
  }
  // Use the resolved placements of the later headlines, including authored width locks.
  function target(c,flips,capOf,height=1920){
    const tier=c[4].tier||'headline';
    return Math.max(c[4].minCap*height,...flips.filter(x=>x!==c && x[0]>=c[0] && headline({...x[4],mode:x[3]}) && (x[4].tier||'headline')===tier).map(capOf));
  }
  // Find a clear band before subsequent layout passes place captions around it.
  function aimScale(c,planned,asc) {
    const size=c.capAim/Math.max(1,...asc);
    return c[4].groupCap && !c[4].coveragePile ? Math.max(planned,size) : size;
  }
  function clearFace(box,safe,face) {
    const dy=Math.max(safe.y0-box.y0,Math.min(0,safe.y1-box.y1));
    if(!face || box.x1<=face.x0 || box.x0>=face.x1 || box.y1+dy<=face.y0 || box.y0+dy>=face.y1) return dy;
    const offsets=[face.y0-12-box.y1,face.y1+12-box.y0];
    return offsets.filter(d=>box.y0+d>=safe.y0 && box.y1+d<=safe.y1).sort((a,b)=>Math.abs(a)-Math.abs(b))[0] ?? dy;
  }
  function fitSky(c,xf,raw,asc,safe,head) {
    const width=raw.x1-raw.x0,height=raw.y1-raw.y0;
    const sky=head && head.y0-safe.y0-12;
    const target=aimScale(c,xf.s,asc), room=safe.y1-safe.y0;
    xf.s=Math.min(target,Math.min(safe.x1-safe.x0,(c[4].rowWidth||1)*1080)/width,room/height);
    // Once reflowed, keep both rows in the sky if its height is the limiting dimension.
    const fitsBelow=c[4].openingWords && head && height*xf.s<=safe.y1-head.y1-12;
    if(c.skyStack && sky>0 && !fitsBelow)xf.s=Math.min(xf.s,sky/height);
    const radius=width*xf.s/2,half=height*xf.s/2;
    const x=Math.max(safe.x0+radius,Math.min(safe.x1-radius,xf.cx+xf.dx));
    const y=xf.cy+xf.dy;
    xf.dx=x-xf.cx;
    if(c.skyStack && sky>=height*xf.s-0.01){
      xf.dy=Math.max(safe.y0+half,Math.min(head.y0-12-half,y))-xf.cy;
    }else xf.dy+=clearFace({x0:x-radius,x1:x+radius,y0:y-half,y1:y+half},safe,head);
  }
  function headroom(cut,flips,safeTop,shown,allowHook=true) {
    const candidate={...(flips||[]).filter(f=>f.mode===7).sort((a,b)=>a.start-b.start)[0]};
    const first=allowHook && hook(candidate) ? candidate : peers(flips)[0];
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
  return {hook,reserve,plan,wrap,skyRows,automatic,fitSky,compose,row,deadline,sample,firstFrames,target,aimScale,clearFace,headroom};
});
