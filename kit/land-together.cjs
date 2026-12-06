// A short lockup lands as one stamp and holds (brief26 B2, item 12 of Pheme's report: "for a split second so you can see and read it"). Every word of the line
// takes the onset of its hero word, so the line lands at once, and it stays at least HOLD after that. The next caption gives up its start first; when that
// leaves it under 0.5 s it joins this one (kit/caption-flashes.cjs keeps a caption from flashing by the same way). Only lockups of two to four words that
// read as one thing land together: a price ("$9 a month"), an offer, an ask ("Comment DOORS"), a quoted phrase; every other line keeps its words as spoken.
// "together" in kit/caption-breaks.cjs means a line that must not break, so this is "land".
// In:  caption flips (mode 0) with their words ([[start, end, word]] on the reel's clock, kit/spoken.cjs) and hero ([index])
// Out: land(flips) { flips, log }: the flips with land "together" or "spoken" and holdMin, word starts moved for the together ones, the next one moved or
//      joined; log: one plain line a change. together(text) says whether a line is such a lockup
'use strict';
const HOLD = 0.45, SHORTEST = 0.5;
const r3 = x => +(+x).toFixed(3);
const ASK = /\b(?:[Cc]omment|DM|[Dd]m|[Tt]ype|[Rr]eply)\s+["“']?\p{Lu}{2,}|\b[Ll]ink in (?:my )?bio\b|\b[Ff]ollow for more\b/u; // an ask with its code word ("Comment DOORS"), not every line with a verb like start or join
// a price or a number with what it counts, an ask with its word, or a phrase in quotes: two to four words
const together = text => { const ws = String(text || '').trim().split(/\s+/).filter(Boolean); return ws.length >= 2 && ws.length <= 4 && (/[$£€]\s?\d|\d/.test(text) || ASK.test(text) || /["“”]/.test(text)); };
function land(flips) {
  const out = flips.map(f => ({ ...f })), log = [];
  for (let i = 0; i < out.length; i++) {
    const f = out[i]; if (f.mode !== 0 || !Array.isArray(f.words) || !f.words.length) continue;
    if (!(f.land === 'together' || (f.land == null && together(f.text)))) { f.land = 'spoken'; continue; }
    const h = Math.max(0, Math.min(f.words.length - 1, [].concat(f.hero || [0])[0])), at = f.words[h][0];
    f.words = f.words.map(w => [at, Math.max(w[1], r3(at + 0.05)), ...w.slice(2)]); f.start = at; f.land = 'together'; f.holdMin = HOLD; f.end = r3(Math.max(f.end, at + HOLD));
    log.push(`"${f.text}" lands at once on "${f.words[h][2]}" at ${at} s and holds to ${f.end} s`);
    const n = out[i + 1]; if (!n || n.start >= f.end) continue;
    if (n.mode === 0 && n.end - f.end < SHORTEST && Array.isArray(n.words)) { f.words = [...f.words, ...n.words]; f.text = `${f.text} ${n.text}`; f.end = Math.max(f.end, n.end); out.splice(i + 1, 1); log.push(`"${n.text}" joins it: after the hold it would flash by`); }
    else { log.push(`"${n.text}" starts at ${f.end} s, after the hold, not ${n.start} s`); n.start = f.end; if (Array.isArray(n.words)) n.words = n.words.map(w => [Math.max(w[0], f.end), Math.max(w[1], r3(f.end + 0.05)), ...w.slice(2)]); }
  }
  return { flips: out, log };
}
module.exports = { land, together, HOLD };
