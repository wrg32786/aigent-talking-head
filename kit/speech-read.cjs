// Judge payoff hierarchy on drawn frames and list contrast on decoded picture samples.
// In: timed title specifications, visible ink boxes and the encoded word readings.
// Out: two Studio judge rows with the failing words and their times.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.SpeechRead=make();})(this,()=>{
  function tracker(flips,inkBox){
    const titles=flips.filter(f=>f.mode===7 && f.speechBlock);
    const payoff=titles.filter(f=>f.speechBlock.emph!=null);
    const seen=new Set(), faults=new Map();
    function frame(t,words){
      for(const f of payoff.filter(f=>f.start<=t && f.end>t)){
        const live=words.filter(q=>q.kind==='title' && q.start===f.start && q.alpha>=.5);
        const name=f.text.split(/[\s|]+/)[f.speechBlock.emph];
        const hero=live.find(q=>q.w.toUpperCase()===name.toUpperCase());
        if(!hero)continue;
        seen.add(f.start);
        const b=inkBox(hero);
        for(const q of live.filter(q=>q!==hero)){
          const a=inkBox(q);
          const overlap=a.x1>b.x0 && a.x0<b.x1 && a.y1>b.y0 && a.y0<b.y1;
          if(overlap || !faults.has(f.start) && b.y1-b.y0+1<(a.y1-a.y0)*1.6)
            faults.set(f.start,{at:t,word:name,other:q.w,what:overlap?'overlapping ink':'emphasis below 1.6 times support height'});
        }
      }
    }
    function end(){
      for(const f of payoff)if(!seen.has(f.start))faults.set(f.start,{at:f.start,what:'missing emphasis'});
      return {payoffs:payoff.length,at:[...faults.values()],lists:titles.filter(f=>f.speechBlock.items).map(f=>({at:f.start,items:f.speechBlock.items.flat()}))};
    }
    return {frame,end};
  }
  function rows(shown,pixels){
    const s=shown.speechRead,lists=s?.lists||[],at=[];
    for(const l of lists)for(const item of l.items){
      const i=shown.words.findIndex(w=>w.at===l.at && w.kind==='title' && w.w.toLowerCase()===item.toLowerCase());
      const read=pixels?.[i];
      if(!read || read.contrast<3 || read.texture>.055)at.push({at:l.at,word:item,...read});
    }
    return [{id:'payoff emphasis size and clearance',ok:s?.payoffs ? !s.at.length : null,at:s?.at||[]},
      {id:'list background texture and contrast',ok:lists.length ? !at.length : null,at,fix:'Hold the list on one edge of a quieter area with at least 3:1 contrast.'}];
  }
  return {tracker,rows};
});
