// Resolve a title move separately from its letter dimensions and spoken timing.
// In: word/card edit intent, prepared title roles and the output frame clock.
// Out: wrapping bounds, grouped supporting words and readable emphasis windows.
(function(root,make){if(typeof module==='object' && module.exports)module.exports=make();else root.HeroEdit=make();})(this,()=>{
  const norm=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  function intent(edit) {
    if(edit.geometry)return edit.geometry;
    if(edit.plan)return 'plan';
    if(edit.lock?.at && !edit.lock.width && !edit.size && !edit.words?.some(w=>w.size))return 'position';
  }
  function roles(flips,edits,isBrush){
    const out={}, titles=flips.filter(f=>f.mode===7);
    for(const f of titles){
      // Existing drafts predate the intent field. Match only an unambiguous saved edit.
      const matches=edits.filter(e=>norm(e.text||e.say)===norm(f.text));
      const mode=f.geometry || (f.wordEdit && !f.pinned && !f.cardEdit && matches.length===1 && intent(matches[0]));
      const parts=f.text.trim().split(/[|\s]+/);
      const brush=f.each?.find(e=>(e.n||1)===1 && isBrush(e.font));
      const solo=parts.length===1 && (brush || f.keyFont==='accent' && isBrush());
      const structured=mode==='plan' && !f.each?.some(e=>e.at || e.angle || e.curve || e.place || e.size==='small') &&
        f.liveGroups?.length>1 && f.declaredHero && parts.length>1;
      const key=parts.findIndex(w=>norm(w)===norm(f.key));
      if(mode || solo)out[f.start]={mode,solo:!!solo,...(structured && (key===0 || key===parts.length-1)?{supportKey:key}:{})};
    }
    return out;
  }
  function prepare(flips,spec,fps=24){
    const heads=flips.filter(f=>f.mode===7).sort((a,b)=>a.start-b.start);
    for(const [i,f] of heads.entries()){
      const role=spec?.heroEdits?.[f.start], p=spec?.[f.start];
      if(!role)continue;
      const opening=i===0 && f.start<=.3;
      const group=role.supportKey!=null || p?.emph!=null && f.stack && !f.each?.some(e=>e.at||e.place);
      if(role.mode==='position' || role.mode==='plan' && (opening || group || f.cta)){
        // A plan's width bounds the composed rows. A direct resize retains its exact lock.
        f.positionFit=true;
        const shared=f.each?.[0]?.at;
        if(opening && shared && f.each.every(e=>e.at?.[0]===shared[0] && e.at?.[1]===shared[1])){
          f.lock={...f.lock,at:shared};f.build='word';
          f.each=f.each.map(({at,...e})=>e);
        }
        if(f.lock?.width && role.mode==='plan')f.rowWidth=f.lock.width;
        if(f.lock)f.lock=f.lock.at?{at:f.lock.at}:undefined;
        delete f.size;
        if(f.each)f.each=f.each.map(({size,...e})=>e);
        if(group){
          f.speechBlock={...(p||{}),supportKey:role.supportKey,anchor:f.lock?.at,width:f.rowWidth};
          delete f.lock;delete f.liveGroups;delete f.groupCap;
        }
      }
      if(!role.solo)continue;
      const next=heads[i+1], linked=next?.handoffFrom===f.start;
      const start=Math.ceil(f.start*fps-1e-6);
      const limit=Math.min(...(spec.cuts||[]).filter(t=>t>f.start),linked?next.end-1/fps:next?.start??Infinity);
      // A lone word never borrows time beyond its phrase or across a shot.
      const finish=Math.min((start+Math.ceil(.45*fps))/fps,linked?limit:Math.min(limit,f.end));
      f.brushHold=true;
      if(finish<=f.end)continue;
      f.end=f.handoffEnd=finish;
      delete f.heroUntil;
      if(linked)next.showAfter=finish;
    }
  }
  return {intent,roles,prepare};
});
