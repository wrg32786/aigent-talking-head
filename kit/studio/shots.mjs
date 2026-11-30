// The B-roll step's shot list (SPEC 9.3): what each placed brain shot shows in its row, and the rules that keep
// Remove, Put back and Swap working across drafts. Pure: kit/studio/broll-api.mjs passes in what it knows.
//
// A removed shot is kept by its time, not its spot number, so it stays removed when a new draft numbers the spots
// again: a later slot whose middle falls inside a removed window (with a quarter second either side) is the same shot.
export const removedAt = (j, rs) => ((j && j.removed) || []).find(x => { const m = (+rs.start + +rs.end) / 2; return m >= x.start - 0.25 && m <= x.end + 0.25; }) || null;
export const KIND_LABEL = { counter: 'Counter', chart: 'Chart', quote: 'Quote', kinetic: 'Key words', list: 'List', icon: 'Icon', diagram: 'Diagram', versus: 'Versus', mockup: 'Screen', emoji: 'Emoji', headline: 'Headline', still: 'Picture', clip: 'Stock clip', photo: 'Photo' };
const LIBS = { openverse: 'Openverse', commons: 'Wikimedia Commons', nasa: 'NASA', pexels: 'Pexels', pixabay: 'Pixabay' };
// the badge: what the row shows ("Counter", "Stock clip", "Your clip")
export const typeLabel = (rs, c) => (c && LIBS[c.source] ? (c.kind === 'image' ? 'Photo' : 'Stock clip') : c && c.source !== 'agent' ? 'Your clip' : KIND_LABEL[rs.type] || 'B-roll');
// the source and license line of a found asset ("Wikimedia Commons, CC BY 4.0, by Jane"); null for your own and made clips
export const srcLine = c => { if (!c || c.source === 'agent' || c.source === 'upload' || c.source === 'screen') return null;
  return [LIBS[c.source] || c.source, c.license && c.license.name ? c.license.name : null, c.author && c.author.name ? `by ${c.author.name}` : null].filter(Boolean).join(', '); };
// the Swap choices of a shot, at most three: the clips it had before (a late find keeps the built-in), then the
// brain's other picks for that line (alt[] in kit/brain.cjs), made as cards when you pick one
export const altOf = (sl, rs, byId, titleOf = c => c.kind) => [
  ...((sl && sl.alt) || []).filter(id => byId[id] && id !== (sl && sl.clip)).map(id => ({ clip: id, label: byId[id].name, src: srcLine(byId[id]), kind: byId[id].kind })),
  ...((rs.alt || []).filter(a => (a.card || a.clip) && !(a.clip && sl && a.clip === sl.clip)).map(a => (a.clip ? { clip: a.clip, label: (byId[a.clip] || {}).name || 'From your Vault', src: srcLine(byId[a.clip]) } : { card: a.card, label: titleOf(a.card), type: KIND_LABEL[a.card.kind] || a.type })))].slice(0, 3);
// after a swap: the clip that was on is the first choice to swap back to
export const keepAlt = (sl, nextId) => (sl && sl.clip && sl.clip !== nextId ? [sl.clip, ...((sl.alt || []).filter(x => x !== sl.clip && x !== nextId))].slice(0, 4) : ((sl && sl.alt) || []).filter(x => x !== nextId));
