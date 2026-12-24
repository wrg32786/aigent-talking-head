// The b-roll lane: one slot per beat of the drafted reel. A beat is one segment of build/cut.json (output time, after
// the cut), with the caption words that fall in it. A slot puts a library clip over part of its beat:
//   { clip, place: full | top | pip | frame, offset (seconds into the beat), dur, in (seconds into the clip), box, span (runs on over the next spots), hold (its last frame stays up after the clip ends, for dur or until the spot ends: kit/assemble.cjs pads an insert with it), plain (cuts in and out) }
// box { x, y, w } (shares of the frame: its middle and its width) is where a pip or a panel sits. It never covers the face (kit/placing.cjs insets)
// and becomes a cut.json insert at render (kit/studio/broll-run.mjs, kit/assemble.cjs).
// top: the split, its panel behind the top of your head; frame: two rounded cards, you in the smaller one with your head
// over its top edge (kit/split.cjs)
// card (1.28.0): a framed panel under your face, drawn as a screen card in the overlay (kit/broll-slots.cjs flipOf)
// stacked-bands: the clip above and below you, your face in a band across the middle; flicker: the clip strobes in, then holds (kit/broll-places.cjs)
import { gated } from './editor-mode.mjs';
import BS from '../broll-slots.cjs';
export const PLACES = ['full', 'top', 'pip', 'frame', 'card', 'stacked-bands', 'flicker'];
export const PLACE_LABEL = { full: 'Full cutaway', top: 'Split top panel', pip: 'Picture in picture', frame: 'Framed cards', card: 'Panel under you', 'stacked-bands': 'Bands round you', flicker: 'Flicker in' };
// how a reference B-roll slot sits, by its kind (kit/broll-slots.cjs)
export const KIND_PLACE = BS.KIND_PLACE;
const r2 = x => +(+x).toFixed(2);
// a page they captured (not a picture by its own address): over the talking take it is always a split, the page on the top half and the person
// below, the head in front of its edge, whatever place was asked. Loop 4e: put on full, a tall phone page showed as a small strip on black
export const isPage = c => !!(c && c.kind === 'image' && c.from && c.from.what === 'page' && !/\.(jpe?g|png|webp|gif)([?#]|$)/i.test(c.sourceUrl || ''));
export const placeFor = (c, asked) => (isPage(c) && (!asked || gated() && !c.from.exact) ? 'top' : asked);
export const PAGE_SPLIT = 'A page over you is always a split screen: the page fills the top half, you stay in the bottom half with your head in front of its edge.';

export function beats(cut, caps) {
  const out = []; let t = 0;
  const flips = ((caps && caps.flips) || []).filter(f => f && (f.mode == null || f.mode === 0) && f.text);
  (cut && cut.segs || []).forEach((s, i) => {
    const len = (+s.out - +s.in) + (+s.pad || 0), start = t, end = t + len; t = end;
    const text = flips.filter(f => +f.start < end - 0.05 && +f.end > start + 0.05).map(f => String(f.text)).join(' ').replace(/\s+/g, ' ').trim();
    out.push({ n: i + 1, start: r2(start), end: r2(end), seconds: r2(len), text });
  });
  return out;
}
// where a slot sits in its beat: a small lead in, then up to 3.5 s (the clip's length and the beat's room allowing). A span slot (span: true:
// a band clip was cut at a spot edge) is not held to its spot: it runs on, one clip, until the next filled slot of the lane ({ slots, beats }), the end
// of its clip or the end of the reel
export function timing(slot, beat, clip, lane = null) {
  const lead = beat.ref && beat.ref.slot ? Math.max(0, +beat.ref.slot.start - beat.start) : Math.min(0.2, beat.seconds * 0.1);
  // An animation can start on the last word of a spot and continue through the next one.
  const minimum = slot.animation && slot.span ? 0 : 0.4;
  const offset = Math.max(0, Math.min(slot.offset != null ? +slot.offset : lead, Math.max(0, beat.seconds - minimum)));
  const until = slot.span && lane ? nextAt(lane, beat) : null;
  // a plan slot can run past its spot (a spot ends at a cut, the slot at a word): it keeps its own length
  const room = until != null ? until - (beat.start + offset) : beat.ref && beat.ref.slot ? Math.max(beat.seconds - offset, +beat.ref.slot.end - (beat.start + offset)) : beat.seconds - offset, cl = clip && clip.kind === 'video' && clip.seconds && !slot.hold ? Math.max(0.4, clip.seconds - (+slot.in || 0)) : Infinity;
  const dur = Math.max(0.4, Math.min(slot.dur != null ? +slot.dur : until != null || slot.hold ? Infinity : beat.ref && beat.ref.slot ? Math.max(0.8, +beat.ref.slot.end - (beat.start + offset)) : 3.5, room, cl));
  return { offset: r2(offset), dur: r2(dur), at: r2(beat.start + offset), in: r2(+slot.in || 0) };
}
// where the next filled slot after this spot comes in, else the end of the reel
function nextAt({ slots = {}, beats = [] }, beat) {
  const nb = beats.find(x => x.n > beat.n && slots[x.n] && slots[x.n].clip);
  return nb ? timing(slots[nb.n], nb).at : beats.length ? +beats[beats.length - 1].end : null;
}
// the spot whose span slot runs on over this one (so nothing else is put there), or null
export function spanOver(lane, beat, clipOf = () => null) {
  const b = lane.beats.filter(x => x.n < beat.n && lane.slots[x.n] && lane.slots[x.n].span && lane.slots[x.n].clip).pop(); if (!b) return null;
  const t = timing(lane.slots[b.n], b, clipOf(lane.slots[b.n].clip), lane); return t.at + t.dur > beat.start + 0.05 ? b.n : null;
}
const FREE = new Set(['openverse', 'commons', 'nasa', 'nps', 'pixabay', 'pexels']), OWN = new Set(['upload', 'screen']);
// cut.json inserts for every filled slot (absolute paths; broll-run.mjs makes them relative to build/)
export function inserts(slots, bts, clipOf, pathOf) {
  const out = [];
  for (const b of bts) {
    const sl = slots && slots[b.n]; if (!sl || !sl.clip) continue;
    const c = clipOf(sl.clip); if (!c) continue;
    const t = timing(sl, b, c, { slots, beats: bts });
    // a spot that is a reference B-roll slot keeps the slot's treatment (kit/broll-slots.cjs): its effects, border and place. Where its panel sat (y, w) stays in
    // the plan: on an insert "y" is the line of the captions, so a panel's height sent the captions to the top of the frame
    const rs = b.ref && b.ref.slot ? b.ref.slot : null;
    out.push({ file: pathOf(c), at: t.at, dur: t.dur, in: c.kind === 'image' ? 0 : t.in, place: placeFor(c, PLACES.includes(sl.place) ? sl.place : rs?.kind === 'split' ? BS.placeOf(rs) : 'full'), ...(sl.hold && c.kind === 'video' ? { hold: true } : {}), ...(sl.box ? { box: sl.box } : {}), ...(sl.region ? { region: sl.region } : {}), ...(c.kind === 'image' ? { image: true } : {}), beat: b.n, clip: c.id, studio: true, ...(c.source === 'agent' ? { card: true } : {}), // a made card has its own text: titles stay off it (kit/overlay.html)
      ...(sl.animation && sl.cleanPicture === true && sl.place === 'full' ? { cleanPicture:true } : {}),
      ...(OWN.has(c.source) ? { own: true } : {}), // a file they put in themselves: the people in it are theirs to show (kit/clean-still.mjs)
      ...(c.from?.what === 'page' && c.from.exact || isPage(c) && !gated() ? { fit: 'whole' } : isPage(c) ? { page: { name: c.name, url: c.sourceUrl } } : {}), // a captured page, not a picture by its own address: it is shown as a page card (kit/page-card.mjs)
      // a fast run goes to the render as its own clips: kit/reel.cjs cuts them again on the real beats of the bed
      // (kit/fastrun.cjs), starting on the beat nearest this spot. The library clip is the preview, and what plays if
      // one of its clips is gone. It is shown whole.
      ...(c.run ? { fit: 'whole', ...(() => { const m = (c.run.clips || []).map(clipOf); return m.length >= 2 && m.every(Boolean) ? { run: m.map(pathOf), step: c.run.beat === 'beat' ? 'beat' : 'half', max: +(t.dur + 0.08).toFixed(3) } : {}; })() } : {}),
      // a plain slot (plain: true) cuts in and out: the reference slot's moves (its effects, takeover, entrance type, layer) stay off this clip
      ...(rs ? { slot: rs.n, ...(sl.plain ? {} : { fx: rs.fx, ...(rs.takeover ? { takeover: true } : {}), ...(rs.type ? { type: rs.type } : {}), ...(rs.layer ? { layer: rs.layer } : {}) }), ...(rs.src ? { src: rs.src } : {}), ...(rs.border ? { border: rs.border } : {}) } : {}),
      // a free-library find carries its license and where it came from, for the plan check's brain-license row
      ...(FREE.has(c.source) ? { src: { stage: sl.stage === 'research' ? 'research' : 'search', source: c.source, extId: c.extId || null, license: { ...(c.license || {}), id: (c.license && c.license.id) || (['pexels', 'pixabay', 'nasa'].includes(c.source) ? c.source : null) }, author: c.author || null, sourceUrl: c.sourceUrl || null } } : {}) });
  }
  return out;
}
const STOP = new Set('the a an and or but so of to in on at for with by from is are was were be been it its this that these those i you we they he she my your our their me us them just really very like about into than then there here what when where which who how all any some more most much can will would could should do does did have has had get got going gonna not no yes one two three because if as up out over also only even still now'.split(' '));
// a stock search for a line: its two strongest words
export function queryOf(text) {
  const ws = String(text || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).map(w => w.replace(/'s$|'/g, '')).filter(w => w.length > 3 && !STOP.has(w));
  return [...new Set(ws.sort((a, b) => b.length - a.length))].slice(0, 2).join(' ');
}

// ---------- spots (1.13.0): where b-roll can go ----------
// A spot is a moment of the drafted reel with room for one b-roll. Every draft segment is a spot, and a segment longer
// than SPOT_MAX splits at caption ends into spots of about SPOT_AIM seconds (a 27 s take is no longer one beat that
// holds every word). marks are your own split times (Add a spot); refs are the times the reference cuts to b-roll
// ({ at, label, detail } on the draft's clock), and each one also splits and tags the spot it lands in. pins are times a clip was
// placed at (fill_slot at): a spot starts exactly there, not moved to a caption end, so clips at fixed times need no word cuts.
export const SPOT_MAX = 10, SPOT_AIM = 7;
const capFlips = caps => ((caps && caps.flips) || []).filter(f => f && (f.mode == null || f.mode === 0) && f.text).map(f => ({ start: +f.start, end: +f.end, text: String(f.text) })).sort((a, b) => a.start - b.start);
// a spot's words: the captions centred in it (so a caption split by a spot shows once), else any that touch it
const textIn = (flips, a, b) => { const j = l => l.map(f => f.text).join(' ').replace(/\s+/g, ' ').trim(), mid = flips.filter(f => (f.start + f.end) / 2 >= a && (f.start + f.end) / 2 < b);
  return j(mid.length ? mid : flips.filter(f => f.start < b - 0.05 && f.end > a + 0.05)); };
export function spots(cut, caps, { marks = [], refs = [], pins = [] } = {}) {
  const base = beats(cut, caps), flips = capFlips(caps), out = [];
  const snap = (t, a, b) => { const e = flips.map(f => f.end).filter(x => x > a + 1.5 && x < b - 1.5); if (!e.length) return t; const n = e.reduce((p, x) => (Math.abs(x - t) < Math.abs(p - t) ? x : p)); return Math.abs(n - t) <= 1.2 ? n : t; };
  const extra = [...marks.map(t => +t), ...refs.map(r => +r.at)].filter(Number.isFinite);
  for (const b of base) {
    const cuts = [];
    if (b.seconds > SPOT_MAX) { let last = b.start; for (const e of flips.map(f => f.end).filter(x => x > b.start && x < b.end)) if (e - last >= SPOT_AIM - 1 && b.end - e >= 2.5) { cuts.push(e); last = e; } }
    for (const t of extra) { if (!(t > b.start + 1.5 && t < b.end - 1.5)) continue; const x = snap(t, b.start, b.end); if (cuts.every(c => Math.abs(c - x) >= 1.5)) cuts.push(x); }
    // a B-roll slot from the plan is its own spot: a cut where it starts and where it ends, so no two slots share one
    for (const r of refs) { if (!r.slot) continue; for (const t of [+r.slot.start, +r.slot.end]) if (t > b.start + 0.4 && t < b.end - 0.4 && cuts.every(c => Math.abs(c - t) >= 0.4)) cuts.push(t); }
    for (const t of pins) if (t > b.start + 0.2 && t < b.end - 0.2 && cuts.every(c => Math.abs(c - t) >= 0.2)) cuts.push(+t);
    const edges = [b.start, ...cuts.sort((p, q) => p - q), b.end];
    for (let k = 0; k + 1 < edges.length; k++) { const a = edges[k], z = edges[k + 1]; out.push({ start: r2(a), end: r2(z), seconds: r2(z - a), text: flips.length ? textIn(flips, a, z) : b.text, seg: b.n }); }
  }
  out.forEach((s, i) => { s.n = i + 1; });
  for (const r of refs) { const s = (r.slot && out.find(x => !x.ref && x.start < +r.slot.end - 0.3 && x.end > +r.slot.start + 0.3 && +r.at >= x.start - 0.45)) || out.find(x => +r.at >= x.start - 0.05 && +r.at < x.end) || out[out.length - 1];
    if (s && !s.ref) s.ref = { label: r.label || 'B-roll', detail: r.detail || '', ...(r.seconds > 0 ? { seconds: +(+r.seconds).toFixed(2) } : {}), ...(r.what ? { what: String(r.what) } : {}), ...(r.slot ? { slot: r.slot } : {}) }; }
  for (const t of marks) { const s = out.find(x => Math.abs(x.start - t) < 1.6); if (s) s.mark = true; }
  return out.map(s => ({ n: s.n, start: s.start, end: s.end, seconds: s.seconds, text: s.text, seg: s.seg, ...(s.ref ? { ref: s.ref } : {}), ...(s.mark ? { mark: true } : {}) }));
}
// a clip placed by time t (seconds of the reel) for dur seconds: the spot it starts in, how far into that spot, and span when it runs
// past the spot's end (one clip over the next spots, kit/studio/lane.mjs timing), so a long piece takes several clips at their own times
export function placeAt(bts, t, dur) {
  const b = bts.find(x => t >= x.start - 0.01 && t < x.end) || null; if (!b) return null;
  return { beat: b.n, offset: r2(Math.max(0, t - b.start)), ...(dur > 0 && t + dur > b.end + 0.05 ? { span: true } : {}) };
}
// fill_slot at (POST /api/broll/slot { at, clip, dur }, take 3A 12-13): a spot starts exactly there (a pin, kit/studio/broll-api.mjs
// keeps them beside the marks), filled slots and ideas stay on their moment, and with dur the clip runs its own length over the spot's
// edge (span), so several clips go on one long piece at their own times with no word cuts. d: the server's helpers. -> { v, beat }
export function fillAt(b, { s, req, draftOf, jobState, update, fill, lockGuard, beatOk, known, load, bad, by }) {
  const d0 = draftOf(s.job, s); if (!d0) throw bad('make a draft first: the spots come from it');
  const t = +b.at; if (!Number.isFinite(t) || t < 0 || t >= d0.len) throw bad(`at: seconds into the reel, between 0 and ${d0.len.toFixed(1)}`);
  if (b.dur != null && !(+b.dur > 0)) throw bad('dur: seconds, more than 0');
  if (!b.clip) throw bad('clip: the library clip to put at that time');
  const cur = placeAt(d0.beats, t); if (!cur) throw bad(`no spot at ${t} s`);
  lockGuard(req, s, beatOk(s, cur.beat)); if (!known(b.clip)) fill(s, cur.beat, b.clip); // a clip that cannot go in says why, before any spot changes
  update(st => { const j = jobState(st), before = draftOf(st.job, st).beats; j.pins = [...j.pins.filter(x => Math.abs(x - t) > 0.05), +t.toFixed(2)].sort((x, y) => x - y).slice(0, 60);
    const after = draftOf(st.job, st).beats; j.slots = remap(j.slots, before, after); j.ideas = remap(j.ideas, before, after); });
  const s1 = load(), pl = placeAt(draftOf(s1.job, s1).beats, t, +b.dur || 0);
  return { v: fill(s1, pl.beat, b.clip, { ...b, offset: pl.offset, ...(b.span != null ? { span: b.span } : pl.span ? { span: true } : {}), by }), beat: pl.beat };
}
// when the spots change (a spot added or removed, a new draft), move each filled slot and idea to the spot that now
// holds the moment it was on, so nothing jumps to other words
export function remap(map, from, to) {
  const out = {};
  for (const [k, v] of Object.entries(map || {})) {
    const o = from.find(x => x.n === +k); if (!o) continue;
    const t = v && v.at != null ? +v.at : o.start + (v && v.offset != null ? +v.offset : 0.2);
    const s = to.find(x => t >= x.start - 0.01 && t < x.end) || to.find(x => x.n === +k); if (!s || out[s.n]) continue;
    out[s.n] = v && v.offset != null ? { ...v, offset: r2(Math.max(0, t - s.start)) } : v;
  }
  return out;
}

// ---------- what to show on a spot, from its words ----------
// a number said becomes a counter card, a quote becomes a quote card, anything else a search on its strongest nouns.
// role: proof (a number or a result), tip (a how-to, a tool or a screen), story or other; Suggest uses it to prefer your
// testimonials and product clips on proof spots and screen recordings on tips.
const GROW = { doubled: [2, 'x'], tripled: [3, 'x'], quadrupled: [4, 'x'] };
const VERBS = new Set('make made makes want wants know think need needs said says tell told start started build built show shows take took give gave keep kept thing things people time work works look looks feel right good best great actually literally every never always something someone everything nothing follow follows trying try tried using went come came getting doing done let lets maybe pretty little lot lots stuff okay yeah well whole entire real same other first last next used able sure kind sort'.split(' '));
const PROOF = /\b(\d|doubled|tripled|quadrupled|grew|growth|revenue|sales|clients?|customers?|results?|leads|views|followers|percent|months? later|proof|testimonial|review)\b/i;
const TIP = /\b(how to|here is how|step|setup|set up|tool|app|prompt|screen|click|type|dashboard|website|code|template|use this|try this)\b/i;
const STORY = /\b(when i|i was|years ago|my first|story|remember|back then|one day)\b/i;
export function roleOf(text) { const t = String(text || ''); return PROOF.test(t) ? 'proof' : TIP.test(t) ? 'tip' : STORY.test(t) ? 'story' : 'other'; }
export function nounQuery(text) {
  const ws = String(text || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).map(w => w.replace(/'s$|'/g, '')).filter(w => w.length > 3 && !STOP.has(w) && !VERBS.has(w) && !/^\d+$/.test(w) && !/(ing|ly)$/.test(w));
  const seen = new Map(); ws.forEach((w, i) => { if (!seen.has(w)) seen.set(w, i); });
  return [...seen.keys()].sort((a, b) => b.length - a.length).slice(0, 2).sort((a, b) => seen.get(a) - seen.get(b)).join(' ');
}
export function pick(spot) {
  const t = String(spot.text || ''), role = roleOf(t), query = nounQuery(t);
  const m = t.match(/(\$)?\b(\d[\d,]*(?:\.\d+)?)\s*(%|percent\b|k\b|x\b|times\b)?\s*([a-z]+)?/i);
  if (m) {
    const n = Math.round(+m[2].replace(/,/g, '')), unit = (m[3] || '').toLowerCase(), word = (m[4] || '').toLowerCase();
    if (Number.isFinite(n) && n > 0 && n < 1e9) {
      const suffix = unit === '%' || unit === 'percent' ? '%' : unit === 'k' ? 'K' : unit === 'x' || unit === 'times' ? 'x' : '', label = !unit && word && !STOP.has(word) ? word : unit && word && !STOP.has(word) ? word : '';
      const shown = `${m[1] || ''}${n}${suffix}${label ? ' ' + label : ''}`;
      return { role: 'proof', query, word: m[2], idea: `Counter card: ${shown}`, card: { kind: 'counter', to: n, prefix: m[1] || '', suffix, label }, why: `You say "${m[0].trim()}". A number on screen lands harder.` };
    }
  }
  const g = Object.keys(GROW).find(k => new RegExp('\\b' + k + '\\b', 'i').test(t));
  if (g) return { role: 'proof', query, word: g, idea: `Counter card: ${GROW[g][0]}x`, card: { kind: 'counter', to: GROW[g][0], suffix: GROW[g][1], label: nounQuery(t).split(' ')[0] || '' }, why: `You say "${g}". Show it as a number.` };
  const q = t.match(/\b(?:said|says|told me|asked me)\b[,:]?\s*(.{12,140})/i);
  if (q) return { role, query, word: q[0].split(/\s+/)[0], idea: 'Quote card', card: { kind: 'quote', text: q[1].replace(/[.!?]+$/, '') }, why: 'Someone is quoted here. Put their words on screen.' };
  if (!query) return null;
  return { role, query, word: query.split(' ')[0], idea: `Show ${query}`, why: `You talk about ${query.split(' ').join(' and ')} here.` };
}
// where in the spot the b-roll starts: on the word it is about, a beat before it; never in the first 1.2 s of the
// reel (the hook shows your face first)
export function offsetFor(spot, word, flipsOrCaps) {
  const flips = Array.isArray(flipsOrCaps) ? flipsOrCaps : capFlips(flipsOrCaps), w = String(word || '').toLowerCase();
  const f = w && flips.find(x => x.start >= spot.start - 0.05 && x.start < spot.end && x.text.toLowerCase().includes(w));
  const min = spot.start < 0.05 ? Math.min(1.2, spot.seconds * 0.4) : Math.min(0.2, spot.seconds * 0.1);
  const o = f ? f.start - spot.start - 0.1 : min;
  return r2(Math.max(min, Math.min(o, Math.max(min, spot.seconds - 1))));
}
