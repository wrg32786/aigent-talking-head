// Preserve the dimensions and word treatments supplied with a Studio card.
// In: a saved flip, or replacement text and the titles it supersedes.
// Out: authored geometry, inherited title roles, and advisory layout findings.
(function(root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.AuthoredLayout = make();
})(this, () => {
  const words = text => String(text || '').trim().split(/[\s|]+/).filter(Boolean);
  const norm = text => String(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function fixed(f) {
    if (f.mode === 39) return !!(f.authoredBox || f.wordEdit && f.html);
    if (![0, 7].includes(f.mode)) return !!f.authoredBox;
    return !!(f.lock && !f.positionFit || f.size || f.y != null || f.place && !f.moved ||
      f.each?.some(w => w.at || w.place || w.size || w.angle || w.curve));
  }
  function replacement(card, sources) {
    const list = words(card.text);
    const same = sources.find(f => norm(f.text) === norm(card.text));
    const donor = same || sources.find(f => words(f.text).some(w => list.some(t => norm(t) === norm(w))));
    const result = {};
    if (!donor) return result;
    for (const key of ['size','color','stackColor','keyFont','keyCaps','asWritten','layer','geometry','lock','place','y','shadow','glow','outline','entrance','overShare','lockup'])
      if (donor[key] != null) result[key] = donor[key];
    if (same) {
      for (const key of ['phrase','build','stack','key','hero','lines','each','listLayout'])
        if (donor[key] != null) result[key] = donor[key];
      if ((same.build || same.phrase) && same.words?.length === list.length && same.words.every(([a]) => a >= card.start && a < card.end))
        result.words = same.words.map(([a,b],i) => [a,Math.min(b,card.end),list[i]]);
    } else {
      const old = words(donor.text);
      const each = list.flatMap((w,i) => {
        const j = old.findIndex(t => norm(t) === norm(w));
        const style = donor.each?.find(e => e.i <= j && j < e.i + (e.n || 1));
        return style ? [{...style,i,n:1}] : [];
      });
      if (each.length) result.each = each;
      if (donor.stack === 'italic-over' && list.length === 1 &&
          old.findIndex(t => norm(t) === norm(list[0])) === old.findIndex(t => norm(t) === norm(donor.key)) + 1) {
        result.phrase = true;
        result.keyFont = 'accent';
        result.key = list[0];
        result.color = donor.stackColor;
      }
    }
    return result;
  }
  // Resolve the authored run once after native typesetting. A word with a font
  // or colour alone still uses the automatic geometry.
  function settle(tokens, f, measure, pixels) {
    const entries = [...(f.each || [])];
    if (f.size) for (const k of tokens.filter(k => k.key && !entries.some(e => e.size && e.i <= k.i && k.i < e.i+(e.n || 1))))
      entries.unshift({i:k.i,size:f.size});
    const emph=tokens.find(k=>k.i===f.speechBlock?.emph);
    const brushSize=entries.find(e=>e.i===emph?.i && (e.n||1)===1)?.size;
    const height=(k,size)=>{
      const m=measure(k,size,k.track*size/k.size);
      return m.asc+m.desc;
    };
    const brushHeight=emph && brushSize ? height(emph,pixels(brushSize)) : null;
    for (const entry of entries) {
      if (!entry.at && entry.size == null) continue;
      const run = tokens.filter(k => k.i >= entry.i && k.i < entry.i + (entry.n || 1));
      if (!run.length) continue;
      let left = 0, ascent = 0, descent = 0;
      // Preserve the anchor and type of each pinned run. Where the two
      // faces have different cap metrics, give the brush a clear size lead.
      const sizeOf=k=>entry.size==null ? k.size : pixels(entry.size);
      const supportScale=brushHeight && !run.includes(emph)
        ? Math.min(1,brushHeight/(1.67*Math.max(...run.map(k=>height(k,sizeOf(k)))))) : 1;
      const glyphs = run.map(k => {
        const size = sizeOf(k)*supportScale;
        const track = k.track * size / k.size;
        const m = measure(k,size,track);
        const x = left;
        left += m.w + size * .24;
        ascent = Math.max(ascent,m.asc);
        descent = Math.max(descent,m.desc);
        return {k,size,track,x,...m};
      });
      const width = left - glyphs.at(-1).size * .24;
      const center = entry.at ? entry.at[0]*1080 : (run[0].x + run.at(-1).x + run.at(-1).w)/2;
      const baseline = entry.at ? entry.at[1]*1920 + (ascent-descent)/2 : run[0].y;
      for (const g of glyphs) {
        const x = center-width/2+g.x;
        Object.assign(g.k,{x,y:baseline,size:g.size,track:g.track,w:g.w,asc:g.asc,
          box:[x,baseline-g.asc,x+g.w,baseline+g.desc]});
      }
    }
  }
  // A saved lock names the centre and width of the letters. A shadow or an
  // invisible helper in a cluster can extend far outside that ink.
  function lockBounds(f,times,measure,inkBox){
    if(f.mode!==7 || !f.lock)return null;
    const owned=new Set(words(f.text).map(norm));
    const ink=times.flatMap(t=>measure(t).filter(q=>owned.has(norm(q.w))).map(inkBox));
    if(!ink.length)return null;
    return {x0:Math.min(...ink.map(b=>b.x0)),x1:Math.max(...ink.map(b=>b.x1)),
      y0:Math.min(...ink.map(b=>b.y0)),y1:Math.max(...ink.map(b=>b.y1))};
  }
  function disagreements(flips,speech){
    const at=[];
    for(const f of flips){
      const plan=speech?.[f.start];
      if(!plan || !(fixed(f)||f.wordEdit||f.pinned||f.cardEdit||f.authoredBuild))continue;
      const label={at:f.start,word:f.text};
      if(plan.items && words(f.text).map(norm).join(' ')!==plan.items.flat().map(norm).join(' '))
        at.push({...label,what:'Suggested list order differs from the authored title.'});
      if(plan.items && f.each?.some(e=>e.at||e.place))
        at.push({...label,what:'Gesture-based list placement was deferred to the authored positions.'});
      if(plan.brushOver && f.declaredHero && norm(f.key)!==norm(words(f.text)[plan.emph]))
        at.push({...label,what:'Suggested brush emphasis differs from the authored hero.'});
    }
    return at;
  }
  function row(shown) {
    const at = shown.authoredWarnings;
    return {id:'authored placement disagreements', ok:at ? !at.length : null, at:at || [],
      fix:'Review the saved placement with the editor.'};
  }
  return {fixed,replacement,settle,lockBounds,disagreements,row};
});
