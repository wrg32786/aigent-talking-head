// Cross-line editorial advice and selection of the closing end card.
// In: classified lines with treatments and timing.
// Out: the closing ask and advisory notes for the planner.
'use strict';
const MOST_FX = 4, GRAPHIC_GAP = 6, HOOK_FREE = 1.2;
const QUIET = ['plain', 'symbol', 'name']; // the lines that stay quiet before a set piece; a tagline, a count that announces the panels or a price keep theirs
const PIECE = { panels: 'panels', broll: 'B-roll in full', takeover: 'colour takeover', brand: 'brand moment', 'end-card': 'end card' };
const note = (L, rule, result, why) => L.rules.push({ rule, result, why });
function apply(lines) {
  for (const L of lines) L.rules ||= [];
  // the end card is the close: of the lines that ask, the last one has it, the others keep their words
  const asks = lines.filter(L => L.piece === 'end-card'); for (const L of asks.slice(0, -1)) { L.size = 'title'; L.piece = null; L.fires = L.fires.filter(f => !/^line:end-card$|^graphic:cta-card$/.test(f)); }
  // The beat planner owns the effect budget. Script sense can suggest a pause.
  lines.forEach((L, i) => {
    const next = lines[i + 1];
    if (i && next?.size === 'set-piece' && QUIET.includes(L.class) && L.hero.kind !== 'number')
      note(L, 'quiet before loud', 'advisory', `Consider a quieter line before the ${PIECE[next.piece] || next.piece}.`);
  });
  return lines;
}
module.exports = { apply, MOST_FX, GRAPHIC_GAP, HOOK_FREE };
