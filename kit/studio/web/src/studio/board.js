// The storyboard of the new Studio page (studio.html, behind ?ui=next) as data: the rules of drawBoard, boardRow, stripHtml,
// firing, decisionHtml and cardEdit in static/chat.html, with no React and no DOM, so the Node tests read what the page
// draws (test/studio-board-view.test.mjs). Storyboard.jsx and BoardCard.jsx only draw what these return.
// In:  the board GET /api/storyboard sends: cards, preview, signoff, pins, take, versions, canvas, editorMode, music
// Out: ts, fileUrl, videoUrl, ratio, isWide, head, readyLine, stopsOf, firing, framesOf, pointT, stripOf, cardAt, tagsOf, creditsOf, keptOf,
//      doublesOf, uncheckedOf, editRows, mineCount, previewLabel, lostLine, list, stepTo, SIZE, clampSize

// 1:03.5, from seconds (the chat page's ts)
export const ts = x => { x = +x || 0; return Math.floor(x / 60) + ':' + String((x % 60).toFixed(1)).padStart(4, '0'); };
export const fileUrl = p => (p ? '/files/' + String(p).split('/').map(encodeURIComponent).join('/') : '');
// the draft's video (board.preview): a new render can write over the same file, so when it was written is part of the address
export const videoUrl = p => (p && p.file ? fileUrl(p.file) + (p.stamp ? '?v=' + p.stamp : '') : '');
// the frame of the edit: 9 by 16 for a reel, 16 by 9 for a wide cut (board.canvas)
const canvas = b => { const c = (b && b.canvas) || []; return [+c[0] || 1080, +c[1] || 1920]; };
export const ratio = b => canvas(b).join(' / ');
export const isWide = b => { const [w, h] = canvas(b); return w > h; };

// the frame size on the Board, in px of a 9 by 16 frame (a wide frame is twice as wide); kept in this browser
export const SIZE = { min: 72, max: 240, step: 8, start: 120 };
export const clampSize = x => Math.min(SIZE.max, Math.max(SIZE.min, Math.round((+x || SIZE.start) / SIZE.step) * SIZE.step));

const n1 = x => (Math.round((+x || 0) * 10) / 10).toString();
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
export { list };

// the line over the cards: how many, how long, how many effects
export const head = b => `${b.cards.length} card${b.cards.length === 1 ? '' : 's'}, ${n1(b.seconds)} s, ${b.effectsPlaced || 0} effect${b.effectsPlaced === 1 ? '' : 's'} placed`;

// the text nobody can read: what stops a sign-off and a render (sb-ready.mjs summary), one card's or all of them
export const stopsOf = (b, n) => ((b && b.signoff && b.signoff.text) || []).filter(p => n == null || +p.n === +n);

// the sign-off line: how many cards are checked, and what Render waits for. tone: ok, warn or quiet
export function readyLine(b) {
  const so = b.signoff || {}, total = so.total || b.cards.length, count = `${so.readyCount || 0} of ${total} card${total === 1 ? '' : 's'} signed`, bad = stopsOf(b);
  if (bad.length) return { tone: 'warn', count, text: `Not ready to look at yet: ${bad.length === 1 ? 'one place has' : bad.length + ' places have'} text nobody can read. Your agent fixes that first.` };
  if (so.allReady) return { tone: 'ok', count, text: 'Every card is signed, so Render can start.' };
  return { tone: 'quiet', count, text: 'Render waits until every card is signed. Tick \u201cLooks good\u201d on a card, or sign every card that has nothing to fix in one go.' };
}

// what fires at a moment of a card: its cut, effects, titles and B-roll
export function firing(c, t, p) {
  const on = (a, z) => t >= a - 0.02 && t < z;
  return [...(p && p.transition ? [p.transition] : []), ...(c.effects || []).filter(x => on(x.at, x.at + (x.seconds || 0))).map(x => String(x.id).replace(/-/g, ' ')),
    ...(c.titles || []).filter(x => on(x.at, x.end)).map(x => 'title: ' + x.text), ...(c.broll || []).filter(x => on(x.at, x.at + (x.seconds || 0))).map(() => 'B-roll')];
}

// A card's row on the Board: its stills and moving previews by time, each with its time and what fires there. A frame whose
// time is not a number is left out. A card with no previews shows its still (thumb), with no time.
export function framesOf(c) {
  const fin = x => x && x.file && Number.isFinite(x.at);
  const out = [...(c.previews || []).filter(fin).map(p => ({ kind: 'still', at: p.at, file: p.file, alt: `Card ${c.n} at ${ts(p.at)}`, fires: firing(c, p.at, p) })),
    ...(c.motionPreviews || []).filter(fin).map(m => ({ kind: 'moving', at: m.at, file: m.file, alt: `${m.label} at ${ts(m.at)}, moving`, fires: [m.label].filter(Boolean) }))].sort((a, b) => a.at - b.at);
  if (!out.some(f => f.kind === 'still') && c.thumb) out.unshift({ kind: 'still', at: null, file: c.thumb, alt: `Card ${c.n}`, fires: [] });
  return out;
}

// the moment Point at card 5 opens on: the one they were watching on it, else its first picture's, else its start
export const pointT = (c, watched) => watched ?? (framesOf(c).find(f => f.at != null) || {}).at ?? c.start;

// the whole video as one bar: a stretch per card as long as the card, a tick for each effect, title and B-roll
export function stripOf(b) {
  return b.cards.map(c => {
    const d = Math.max(c.end - c.start, 0.01), ev = [...(c.effects || []), ...(c.titles || []), ...(c.broll || [])].map(x => +x.at).filter(Number.isFinite), locked = !!(c.pin && c.pin.locked);
    return { n: c.n, grow: +d.toFixed(2), ticks: ev.map(t => +Math.min(100, Math.max(0, (t - c.start) / d * 100)).toFixed(1)), ready: !!c.ready, locked,
      label: `Card ${c.n}, ${ts(c.start)} to ${ts(c.end)}${ev.length ? `, ${ev.length} placed on it` : ''}${c.ready ? ', signed' : ''}${locked ? ', locked' : ''}` };
  });
}
// [ and ]: the card before or after the one playing (or last gone to); with neither, the first or the last card
export function stepTo(cards, from, d) {
  const ns = (cards || []).map(c => c.n); if (!ns.length) return null;
  const at = from == null ? -1 : ns.indexOf(from);
  return at < 0 ? (d > 0 ? ns[0] : ns[ns.length - 1]) : ns[Math.min(ns.length - 1, Math.max(0, at + d))];
}
// the card a moment of the video is in
export const cardAt = (b, t) => { const cs = (b && b.cards) || []; const c = cs.find(x => t >= x.start && t < x.end) || (cs.length && t >= cs[cs.length - 1].end ? cs[cs.length - 1] : null); return c ? c.n : null; };

// the small labels under a card's words, in the chat page's order. tone: quiet, mine, lock or bad. asks: the effects the person
// asked for on this card, or asked to have off it (place.js asksOf); the effect that answers one says so, in place of its
// "Requested" label. fx: the effect a label stands for, so the card can ask to have it off; none once that is asked
export function tagsOf(c, asks = []) {
  const pn = c.pin || {}, ov = pn.overrides || {}, out = [];
  if (c.sense) out.push({ tone: 'quiet', text: c.sense.kind + (c.sense.hero && c.sense.hero.length ? ': ' + c.sense.hero.join(' / ') : ''), title: c.sense.why || '' });
  if (pn.locked) out.push({ tone: 'lock', text: 'locked by you' });
  for (const x of c.cuts || []) out.push({ tone: 'quiet', text: `${x.kind === 'scene' ? 'cut' : x.kind === 'broll in' ? 'B-roll in' : 'B-roll out'}: ${x.transition}${x.word ? ` on \u201c${x.word}\u201d` : ''} at ${ts(x.at)}` });
  for (const t of c.titles || []) out.push({ tone: 'quiet', text: `title: ${t.text} at ${ts(t.at)}` });
  for (const g of c.graphics || []) out.push({ tone: 'quiet', text: g.kind + (g.text ? ': ' + g.text : '') });
  for (const x of c.broll || []) out.push({ tone: 'quiet', text: `B-roll ${x.place} ${x.seconds} s at ${ts(x.at)}` });
  for (const m of c.missing || []) out.push({ tone: 'bad', text: String(m) });
  for (const d of c.deadAir || []) out.push({ tone: 'bad', text: `dead air ${d.seconds} s at ${ts(d.at)}` });
  if (c.beats && c.beats.length) out.push({ tone: 'quiet', text: `${c.beats.length} beats` });
  for (const x of c.effects || []) {
    const a = asks.find(k => k.e === x), name = String(x.id).replace(/[-_]+/g, ' ');
    if (a && a.state === 'off') { out.push({ tone: 'ask', text: 'Asked to take off: ' + name }); continue; }
    out.push({ fx: x, ...(a ? { tone: 'mine', text: `effect ${name} at ${ts(x.at)}, ${a.state === 'placed' ? 'as you asked' : 'in place of ' + String(a.id).replace(/[-_]+/g, ' ')}`, title: x.label || '' } : { tone: 'quiet', text: `effect ${x.label || x.id} at ${ts(x.at)}` }) });
  }
  for (const o of ov.titles || []) out.push({ tone: 'mine', text: 'your title: ' + o.text });
  for (const o of ov.captions || []) out.push({ tone: 'mine', text: 'your caption: ' + o.text });
  for (const o of ov.broll || []) out.push({ tone: 'mine', text: 'your B-roll: ' + o.name });
  return out;
}

// One credit as the chat page's decision box reads it: its choice, its skill, its source (a timed reference, a Lucide icon,
// a HyperFrames composition or a library entry) and why.
function rows(c) {
  const s = String(c.source || ''), kind = s.includes('@') ? 'Reference' : /^lucide:/.test(s) ? 'Icon' : /^hyperframes:/.test(s) ? 'Composition' : 'Library entry';
  const val = /^lucide:/.test(s) ? 'Lucide: ' + s.slice(7).split(',').join(', ') : /^hyperframes:/.test(s) ? 'HyperFrames: ' + s.slice(12).split(',').join(', ') : s;
  return [...(c.id ? [['Choice', String(c.id)]] : []), ['Skill', String(c.skill || '')], [kind, val], ['Why', String(c.why || '')]];
}
// what the card's beat, its draft events, its planned placements with no event and its other choices were made from
export function creditsOf(c) {
  if (!c.skill) return [];
  const out = [{ label: c.plain || 'Beat', credits: [rows(c)] }], covered = new Set(), key = a => JSON.stringify([a.id, a.say, a.skill, a.source, a.why]);
  for (const e of c.events || []) {
    const overlap = 'headOverlap' in e ? ', head overlap ' + (e.headOverlap == null ? 'unmeasured' : e.headOverlap ? 'seen in sampled stills' : 'absent in sampled stills') + (e.occlusionNote ? ', ' + e.occlusionNote : '') : '';
    const handle = e.handle ? '. Hard cut. ' + e.handle.fix : '';
    out.push({ label: `${e.kind}, ${e.text || e.id}, ${ts(e.start)} to ${ts(e.end)}${overlap}${handle}`, credits: (e.attributions || []).map(rows) });
    for (const a of e.attributions || []) if (a.id) covered.add(key(a));
  }
  for (const p of c.unmatchedPlacements || []) out.push({ label: `Planned ${p.kind}, ${p.id} (no matching draft event)`, credits: [rows(p)] });
  for (const f of c.choices || []) if (!covered.has(key(f))) out.push({ label: `${f.id} on \u201c${f.say}\u201d`, credits: [rows(f)] });
  return out;
}

// a check the person waved through earlier, with their reason
export const keptOf = c => (c.problems || []).filter(p => p.waived).map(p => `Kept as you chose: ${p.what} (${p.waived.why})`);

// a title whose words the running captions say again at the same time (kit/studio/storyboard.mjs titleDoubles): both read on screen
export const doublesOf = c => (c.doubles || []).map(d => ({ at: d.start, text: `A title and the captions both show \u201c${d.words}\u201d at ${ts(d.start)}${d.title && bare(d.title) !== bare(d.words) ? ` (title: \u201c${d.title}\u201d)` : ''}.` }));
const bare = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// the check for doubles could not read the draft: said on the card, never taken for none
export const uncheckedOf = c => (c.doublesUnchecked ? `Words shown twice by a title and the captions were not checked: ${c.doublesUnchecked.why}.` : null);

// Edit by hand: each title, caption and B-roll of the card as a field, with the name a screen reader says for it. A field the
// person changed shows their text and can be taken back. The bodies go to POST /api/storyboard/pin (kit/card-pins.cjs).
export function editRows(c) {
  const ov = (c.pin && c.pin.overrides) || { titles: [], captions: [], broll: [] }, out = [];
  for (const t of c.titles || []) {
    const o = (ov.titles || []).find(x => x.start < t.end && t.at < x.end);
    out.push({ id: `t-${t.at}`, at: t.at, kind: 'title', label: 'Title', shown: `Title at ${ts(t.at)}`, more: `, card ${c.n}`, name: `Title at ${ts(t.at)}, card ${c.n}`, value: o ? o.text : t.text, mine: !!o, was: o ? o.text : null,
      set: text => ({ action: 'set', kind: 'title', start: t.at, end: t.end, text }), clear: o ? { action: 'clear', kind: 'title', start: o.start, end: o.end } : null });
  }
  for (const t of c.captions || []) {
    const o = (ov.captions || []).find(x => x.start === t.at && x.end === t.end);
    out.push({ id: `c-${t.at}`, at: t.at, kind: 'caption', label: 'Caption', shown: `Caption at ${ts(t.at)}`, more: `, card ${c.n}`, name: `Caption at ${ts(t.at)}, card ${c.n}`, value: o ? o.text : t.text, mine: !!o, was: o ? o.text : null,
      set: text => ({ action: 'set', kind: 'caption', start: t.at, end: t.end, text }), clear: o ? { action: 'clear', kind: 'caption', start: o.start, end: o.end } : null });
  }
  for (const x of c.broll || []) {
    const o = (ov.broll || []).find(y => Math.abs(y.at - x.at) < 0.01);
    out.push({ id: `b-${x.at}`, at: x.at, kind: 'broll', label: 'B-roll', shown: `B-roll at ${ts(x.at)}: ${o ? o.name : x.name}`, more: `, card ${c.n}. Swap it for`, name: `B-roll at ${ts(x.at)}: ${o ? o.name : x.name}, card ${c.n}. Swap it for`, value: '', now: o ? o.name : x.name, mine: !!o, was: o ? o.clip || null : null,
      set: clip => ({ action: 'set', kind: 'broll', at: x.at, clip }), clear: o ? { action: 'clear', kind: 'broll', at: x.at } : null });
  }
  return out;
}
export const mineCount = c => { const o = (c.pin && c.pin.overrides) || {}; return (o.titles || []).length + (o.captions || []).length + (o.broll || []).length; };

// the video on the stage: rough (a sample or quick render) or final (a render), and whether it is of an older draft
export function previewLabel(p) {
  if (!p) return null;
  const old = p.current === false, ck = p.checked;
  return { kind: p.kind === 'render' ? 'Final' : 'Rough', what: p.kind === 'render' ? 'render' : String(p.kind || 'preview').replace(/-/g, ' '), old,
    note: old ? `From an older draft${p.olderThan ? ` (${p.olderThan} changed since)` : ''}. Quick render makes one of this draft.` : '',
    checked: ck && ck.text ? { text: String(ck.text), tone: ck.open ? 'warn' : ck.open === 0 ? 'ok' : 'quiet' } : null };
}

// hand changes the new cut could not carry over (board.pins.lost)
export function lostLine(b) {
  const l = (b.pins && b.pins.lost) || []; if (!l.length) return null;
  const one = l.length === 1;
  return `${one ? 'One of your hand changes' : l.length + ' of your hand changes'} could not follow the new cut: ${l.map(x => `${x.kind === 'broll' ? 'B-roll swap' : x.kind} \u201c${x.what}\u201d, ${x.why}`).join('; ')}. Make ${one ? 'it' : 'them'} again on the new cards if you still want ${one ? 'it' : 'them'}.`;
}
