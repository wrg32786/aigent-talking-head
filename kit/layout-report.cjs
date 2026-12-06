// What the layout pass did to the words and graphics, in plain words (fleet 41, brief26 C1). It hid "people TYPE" for 1.3 s and moved a title 290 px,
// and the render log said only how many. Here every hide (with its seconds), every move of more than 40 px (how far, which way, why) and every line
// sent to the chest band (kit/place-side.cjs) is one line, the earliest first. kit/render.mjs prints them under one count that is their number.
// In:  layout.json as kit/overlay.html writes it: { elements: [{ start, text, action, hide: [[a, z]], move: { dx, dy, s }, place, texts }] }
// Out: lines(L) [{ at, text, what, line }]
'use strict';
const BIG = 40, SMALLER = 0.85;
const WHY = { 'safe-area': "to stay inside the frame's safe area", face: 'off the face', shift: 'clear of a graphic', text: 'clear of other words', locked: 'where it was locked' };
const why = action => String(action || '').split('+').map(a => WHY[a]).filter(Boolean).join(' and ') || 'by the layout';
const way = (dx, dy) => (Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'up' : 'down') : dx < 0 ? 'left' : 'right');
const s2 = x => (+x).toFixed(2);
function lines(L) {
  const out = [], add = (at, text, what, line) => out.push({ at: +at, text, what, line });
  for (const e of (L && L.elements) || []) {
    const q = `"${String(e.text || '').trim()}"`, m = e.move || {}, d = Math.hypot(+m.dx || 0, +m.dy || 0), s = +m.s || 1;
    if (d > BIG || s < SMALLER) add(e.start, e.text, 'moved', `${q} moved ${Math.round(d)} px ${way(+m.dx || 0, +m.dy || 0)} at ${s2(e.start)} s${s < 1 ? `, at ${Math.round(s * 100)}% of its size` : ''}, ${why(e.action)}.`);
    if (e.place) add(e.start, e.text, 'placed', `${q} at ${s2(e.start)} s is on the chest band, not ${e.place.asked} of the head: there it would be ${Math.round(e.place.share * 100)}% of its size.`);
    for (const [a, z] of e.hide || []) add(a, e.text, 'hidden', `${q} hidden ${s2(a)} to ${s2(z)} s, ${e.action === 'hide' ? 'while a graphic that fills the frame shows the same words. Move the graphic, or say the line another way.' : e.action === 'face-veto' ? 'because inside the safe area it could only sit on the face. Make it smaller, or give it a place away from the head.' : 'while there was no free place for it. Move what is next to it, or shorten the line.'}`);
    for (const x of e.texts || []) for (const [a, z] of x.hide || []) add(a, e.text, 'hidden', `"${x.word || String(e.text || '').trim()}" hidden ${s2(a)} to ${s2(z)} s, where it would sit on other words. Give one of them another place.`);
  }
  return out.sort((a, b) => a.at - b.at);
}
module.exports = { BIG, lines };
