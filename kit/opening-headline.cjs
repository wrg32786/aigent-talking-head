// Measure the fully visible ink of the opening headline at 0.3 seconds.
// In: title flips and visible words from the overlay frame callback.
// Out: a deadline sample and its alignment and size check, also readable from older shown.json.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.OpeningHeadline=make();})(this,()=>{
  const floor = .10;
  // Word placement can turn a single headline into a pile in a saved draft.
  const placedClaim = f => f.build==='pile' && f.phrase && f.key && f.key.toLowerCase()===String(f.text).replaceAll('|',' ').toLowerCase() &&
    f.each?.length && f.each.every(e=>!e.angle && !e.curve && e.place===f.each[0].place && JSON.stringify(e.at)===JSON.stringify(f.each[0].at));
  const headline = f => f.mode===7 && !f.cta && !f.keyFont && !f.shotRoom && (placedClaim(f) || !['pile','cluster','ring','built-list','arc','card'].includes(f.build));
  const peers = (flips=[]) => flips.filter(headline).sort((a,b)=>a.start-b.start);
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
  return {deadline, sample, firstFrames};
});
