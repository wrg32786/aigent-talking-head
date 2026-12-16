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
    return !!(f.authoredBox || f.lock || f.mode === 7 &&
      (f.pinned || f.each?.some(w => Array.isArray(w.at))) ||
      f.mode === 39 && f.wordEdit && f.html);
  }
  // the agent said where this title stands, or how big it is: a lock, a height, a size, or a place of its own for a word. Without any of them the layout
  // finds its place: clear of the face, and over the head or behind it where it can still be read
  function placed(f) { return fixed(f) || f.y != null || f.size != null; }
  function replacement(card, sources) {
    const list = words(card.text);
    const same = sources.find(f => norm(f.text) === norm(card.text));
    const donor = same || sources.find(f => words(f.text).some(w => list.some(t => norm(t) === norm(w))));
    const result = {};
    if (!donor) return result;
    for (const key of ['size','color','stackColor','keyFont','keyCaps','asWritten','layer','lock','place','y','shadow','glow','outline','entrance','overShare','lockup'])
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
    for (const entry of entries) {
      if (!entry.at && entry.size == null) continue;
      const run = tokens.filter(k => k.i >= entry.i && k.i < entry.i + (entry.n || 1));
      if (!run.length) continue;
      let left = 0, ascent = 0, descent = 0;
      const glyphs = run.map(k => {
        const size = entry.size == null ? k.size : pixels(entry.size);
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
    if(f.mode!==7 || !(f.lock || f.authoredBox && f.y != null))return null;
    const owned=new Set(words(f.text).map(norm));
    const ink=times.flatMap(t=>measure(t).filter(q=>owned.has(norm(q.w))).map(inkBox));
    if(!ink.length)return null;
    return {x0:Math.min(...ink.map(b=>b.x0)),x1:Math.max(...ink.map(b=>b.x1)),
      y0:Math.min(...ink.map(b=>b.y0)),y1:Math.max(...ink.map(b=>b.y1))};
  }
  function titleLock(f,box) {
    if (!f.authoredBox || f.y == null || f.lock?.at) return f.lock || {};
    return {...f.lock,at:[(box.x0+box.x1)/2160,f.y/1920]};
  }
  // Sample the same back-layer letters as the composite, separately for each
  // title. Removing the scratch canvas padding puts them in picture coordinates.
  function titleInk(titles,t,draw,canvas,pad,runs) {
    return titles.filter(c => c.layer === 'behind' && c[0] <= t && t < c[1]).map(c => {
      const capture = layer => {
        draw(c,layer);
        const ink = document.createElement('canvas');
        ink.width = canvas.width-2*pad;
        ink.height = canvas.height-2*pad;
        ink.getContext('2d').drawImage(canvas,-pad,-pad);
        return ink.toDataURL().split(',')[1];
      };
      return {start:c[0],text:c[4].text,png:capture('titles'),allPng:capture('all'),
        runs:runs(c,t).map(({w,box}) => ({w,box}))};
    });
  }
  function warnings(flips, plan, flags, shown, safe) {
    const out = [];
    for (const f of flips.filter(fixed)) {
      const own = words(f.text).map(norm);
      const line = plan.find(l => l.a <= f.start && f.start < l.b);
      if (line?.items && f.build === 'built-list' && own.join(' ') !== line.items.flatMap(words).map(norm).join(' '))
        out.push({at:f.start, word:f.text, what:'Suggested list order differs from the authored title.'});
      for (const flag of flags) if (f.start <= flag.at && flag.at < f.end && flag.words?.some(w => own.includes(norm(w))))
        out.push({at:flag.at, word:f.text, what:flag.what});
      const outside = shown.words.some(w => w.at === f.start && own.includes(norm(w.w)) &&
        (w.box[0]*1080 < safe.x0-2 || (w.box[0]+w.box[2])*1080 > safe.x1+2 ||
         w.box[1]*1920 < safe.y0-2 || (w.box[1]+w.box[3])*1920 > safe.y1+2));
      if (outside) out.push({at:f.start, word:f.text, what:'Authored lettering crosses the posting margin.'});
    }
    return out;
  }
  function row(shown) {
    const at = shown.authoredWarnings;
    return {id:'authored placement disagreements', ok:at ? !at.length : null, at:at || [],
      fix:'Review the saved placement with the editor.'};
  }
  return {fixed,placed,replacement,settle,lockBounds,titleLock,titleInk,warnings,row};
});
