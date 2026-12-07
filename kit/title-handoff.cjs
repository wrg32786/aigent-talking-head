// Hand a sentence from one title to the next on the same shot.
// In: timed titles, shot boundaries, transcript punctuation and placed title boxes.
// Out: outgoing hold, incoming landed cue, and a shared placement family.
(function(root, make) { if(typeof module==='object' && module.exports) module.exports=make(); else root.TitleHandoff=make(); })(this, () => {
  const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const stop = s => /[.!?]["”’)]*$/.test(s);
  function apply(flips, cuts, speech) {
    const titles = flips.filter(f=>f?.mode===7).sort((a,b)=>a.start-b.start);
    const before = JSON.stringify(titles);
    for (const f of titles) {
      if (f.handoffEnd != null && f.end===f.handoffEnd) f.end=f.beforeHandoff;
      delete f.handoffEnd; delete f.beforeHandoff; delete f.handoffFrom; delete f.heroUntil;
    }
    for (let i=1;i<titles.length;i++) {
      const a=titles[i-1], b=titles[i];
      if (a.coveragePile && a.groupCap || b.coveragePile && b.groupCap || a.liveGroups || b.liveGroups || !a.phrase || !b.phrase || !a.words?.length || !b.words?.length ||
          a.carryOver || b.carryOver || a.build==='built-list' || b.build==='built-list') continue;
      const last=a.words.at(-1), first=b.words[0];
      if (b.start<=a.start || last[0]>=first[0] ||
          cuts.some(t=>t>a.start+.001 && t<=Math.max(first[0],b.start)+.001)) continue;
      const between = speech.filter(w=>w.start>=last[0]-.025 && w.start<first[0]-.025);
      if (first[0]-last[1]>.6 && !between.some(w=>norm(w.word)===norm(last[2]))) continue;
      if (stop(last[2]) || between.some(w=>stop(w.word) || norm(w.word)!==norm(last[2]))) continue;
      // The first incoming word is set on its frame. Two frames of supporting
      // text can bridge to it, but the outgoing hero clears when the new hero appears.
      const key = typeof b.key==='string' ? norm(b.key.split(/\s+/)[0]) : '';
      const hero = b.words.find(w=>norm(w[2])===key) || first;
      const lands = Math.max(b.start,first[0]);
      b.handoffFrom = a.start;
      a.beforeHandoff = a.end;
      a.handoffEnd = Math.max(last[1], Math.min(lands+2/24, Math.max(lands,hero[0])));
      a.end=a.handoffEnd;
      if (a.end>hero[0]) a.heroUntil=Math.max(lands,hero[0]);
    }
    return before===JSON.stringify(titles) ? [] : ['titles: consecutive phrases hand over on their spoken line'];
  }

  function align(elements, safe, face) {
    const byStart = new Map(elements.map(x=>[x.s,x]));
    for (const x of elements) {
      const prior = byStart.get(x.c[4].handoffFrom);
      if (x.fixed || !prior || x.c[4].shotRoom) continue;
      const box=x.box, old=prior.box, width=box.x1-box.x0, height=box.y1-box.y0;
      if(width>safe.x1-safe.x0 || height>safe.y1-safe.y0) continue;
      const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
      const left=clamp((old.x0+old.x1-width)/2,safe.x0,safe.x1-width);
      const top=clamp((old.y0+old.y1-height)/2,safe.y0,safe.y1-height);
      const zone=face(x.s,x.e), target={x0:left,x1:left+width,y0:top,y1:top+height};
      if (zone && target.x0<zone.x1 && target.x1>zone.x0 && target.y0<zone.y1 && target.y1>zone.y0) continue;
      const k=x.xf || {cx:(box.x0+box.x1)/2,cy:(box.y0+box.y1)/2,s:1,dx:0,dy:0};
      x.xf={...k,dx:k.dx+left-box.x0,dy:k.dy+top-box.y0};
      x.box=target;
    }
  }
  return {apply,align};
});
