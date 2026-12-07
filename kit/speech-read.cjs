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
      return {payoffs:payoff.length,at:[...faults.values()],lists:titles.filter(f=>f.speechBlock.items).map(f=>({at:f.start,items:f.speechBlock.items.flat(),nouns:f.speechBlock.items.map(r=>r.at(-1)),times:f.speechBlock.times,
        spatial:f.listLayout!=='column' && f.speechBlock.twoSides!==false && f.speechBlock.items.length<=4,end:f.end,
        leadIns:flips.filter(c=>c.mode===0 && c.joinedTitle==null && c.start<f.end && c.end>f.start)
          .map(({start,end,text})=>({start,end,text}))}))};
    }
    return {frame,end};
  }
  function probe(shown,w){
    const list=shown.speechRead?.lists.find(l=>l.at===w.at && l.nouns);
    if(!list || w.kind!=='title')return {};
    const i=list.nouns.findIndex(noun=>noun.toLowerCase()===w.w.toLowerCase());
    if(i<0 || !Number.isFinite(list.times[i]))return {};
    const ref=w.full || [w.a,w.b];
    return {onset:[Math.max(0,Math.floor(list.at*shown.fps)-1),
      Math.min(shown.frames-1,Math.max(w.a,Math.ceil(list.times[i]*shown.fps))+3),Math.floor((ref[0]+ref[1]-1)/2)]};
  }
  function rows(shown,pixels,onsets){
    const s=shown.speechRead,lists=s?.lists||[],at=[];
    for(const l of lists)for(const item of l.items){
      const i=shown.words.findIndex(w=>w.at===l.at && w.kind==='title' && w.w.toLowerCase()===item.toLowerCase());
      const read=pixels?.[i];
      if(!read || read.contrast<3 || read.texture>.055)at.push({at:l.at,word:item,...read});
    }
    const timing=[],spacing=[];
    for(const l of lists.filter(l=>l.nouns)){
      const centers=[],used=new Set();
      for(const [i,noun] of l.nouns.entries()){
        const q=shown.words.find(w=>w.at===l.at && w.kind==='title' && !used.has(w) && w.w.toLowerCase()===noun.toLowerCase());
        used.add(q);
        const actual=onsets ? onsets[shown.words.indexOf(q)] : q?.a;
        if(!Number.isFinite(actual) || !q || !Number.isFinite(l.times[i]) || Math.abs(actual-Math.round(l.times[i]*shown.fps))>2 ||
            Math.abs(q.b-Math.min(shown.frames,Math.ceil(l.end*shown.fps-1e-6)))>1)
          timing.push({at:l.at,word:noun,onset:l.times[i],frame:actual,end:q?.b});
        if(q?.box)centers.push(q.box[0]+q.box[2]/2);
      }
      if(l.spatial && centers.length>1 && Math.max(...centers)-Math.min(...centers)<.18)spacing.push({at:l.at});
    }
    const checked=lists.some(l=>l.nouns);
    return [{id:'payoff emphasis size and clearance',ok:s?.payoffs ? !s.at.length : null,at:s?.at||[]},
      {id:'list background texture and contrast',ok:lists.length ? !at.length : null,at,fix:'Use quieter shoulder zones with at least 3:1 contrast.'},
      {id:'list noun onsets and shared exit',ok:checked ? !timing.length : null,at:timing},
      {id:'list shoulder zones',ok:lists.some(l=>l.spatial) ? !spacing.length : null,at:spacing}];
  }
  return {tracker,rows,probe};
});
