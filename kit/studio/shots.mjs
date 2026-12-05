// The B-roll step's shot list (SPEC 9.3): what each placed brain shot shows in its row, and the rules that keep
// Remove, Put back and Swap working across drafts. Pure: kit/studio/broll-api.mjs passes in what it knows.
//
// A removed shot is kept by its words, not its spot number or its time, so it stays removed when a new draft numbers
// the spots again or a pacing change moves every shot. With no words on either side it is kept by time: a later slot
// whose middle falls inside a removed window (with a quarter second either side) is the same shot.
// shortcut: two shots with the very same words count as one, give removed entries a shot id if the plan gets stable ids
const hit = (x, rs, line) => { if (x.line && line) return x.line === line; const m = (+rs.start + +rs.end) / 2; return m >= x.start - 0.25 && m <= x.end + 0.25; };
export const removedAt = (j, rs, line) => ((j && j.removed) || []).find(x => hit(x, rs, line)) || null;
// the removed list without this shot (Put back, or you placed a clip there yourself)
export const putBack = (j, rs, line) => ((j && j.removed) || []).filter(x => !hit(x, rs, line));
export const KIND_LABEL = { counter: 'Counter', chart: 'Chart', quote: 'Quote', kinetic: 'Key words', list: 'List', icon: 'Icon', diagram: 'Diagram', versus: 'Versus', mockup: 'Screen', emoji: 'Emoji', headline: 'Headline', still: 'Picture', clip: 'Stock clip', photo: 'Photo' };
const LIBS = { openverse: 'Openverse', commons: 'Wikimedia Commons', nasa: 'NASA', nps: 'National Park Service', pexels: 'Pexels', pixabay: 'Pixabay' };
// the badge: what the row shows ("Counter", "Stock clip", "Your clip")
export const typeLabel = (rs, c) => (c && LIBS[c.source] ? (c.kind === 'image' ? 'Photo' : 'Stock clip') : c && c.source !== 'agent' ? 'Your clip' : KIND_LABEL[rs.type] || 'B-roll');
// the source and license line of a found asset ("Wikimedia Commons, CC BY 4.0, by Jane"); null for your own and made clips
export const srcLine = c => { if (!c || c.source === 'agent' || c.source === 'upload' || c.source === 'screen') return null;
  return [LIBS[c.source] || c.source, c.license && c.license.name ? c.license.name : null, c.author && c.author.name ? `by ${c.author.name}` : null].filter(Boolean).join(', '); };
// the Swap choices of a shot, at most three: the clips it had before (a late find keeps the built-in), then the
// brain's other picks for that line (alt[] in kit/brain.cjs), made as cards when you pick one
export const altOf = (sl, rs, byId, titleOf = c => c.kind) => {
  // a card a swap already made (sl.cards: clip id to its spec) is on or is a way back: not offered again from the plan
  const have = new Set([sl && sl.clip, ...((sl && sl.alt) || [])].map(id => ((sl && sl.cards) || {})[id]).filter(Boolean));
  return [
    ...((sl && sl.alt) || []).filter(id => byId[id] && id !== sl.clip).map(id => ({ clip: id, label: byId[id].name, src: srcLine(byId[id]), kind: byId[id].kind })),
    ...(rs.alt || []).filter(a => (a.clip ? byId[a.clip] && !(sl && (a.clip === sl.clip || (sl.alt || []).includes(a.clip))) : a.card && !have.has(JSON.stringify(a.card))))
      .map(a => (a.clip ? { clip: a.clip, label: byId[a.clip].name, src: srcLine(byId[a.clip]), kind: byId[a.clip].kind } : { card: a.card, label: titleOf(a.card), type: KIND_LABEL[a.card.kind] || a.type }))].slice(0, 3);
};
// after a swap: the clip that was on is the first choice to swap back to
export const keepAlt = (sl, nextId) => (sl && sl.clip && sl.clip !== nextId ? [sl.clip, ...((sl.alt || []).filter(x => x !== sl.clip && x !== nextId))].slice(0, 4) : ((sl && sl.alt) || []).filter(x => x !== nextId));
