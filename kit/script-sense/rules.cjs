// The rules across the whole edit (Higgsfield section 6.3): what one line may have depends on the lines round it. Each rule says, for each line it touches,
// whether it allowed or blocked something and why, in plain words.
//   each set piece once      panels, B-roll in full, a takeover, the brand moment and the end card each happen once
//   one takeover a chapter   a chapter ends at a turn or a bridge
//   quiet before loud        the line before a set piece stays plain, so the set piece lands ("on live calls every week" before the brand moment)
//   scarce effects           a focus zoom or a flicker only on the strongest four words of the video
//   graphics have room       a small graphic at most every 6 s, none in the hook's first 1.2 s
// In:  the lines with their class, size, piece and fx (index.cjs), and their times
// Out: apply(lines) the same lines with what was blocked taken off, and per line rules: [{ rule, result: 'allowed' | 'blocked', why }]
'use strict';
const STRONG = { hook: 5, brand: 4, credential: 4, tagline: 4, price: 3, 'contrast-pair': 3, turn: 2, count: 2, list: 2 }, MOST_FX = 4, GRAPHIC_GAP = 6, HOOK_FREE = 1.2;
const QUIET = ['plain', 'symbol', 'name']; // the lines that stay quiet before a set piece; a tagline, a count that announces the panels or a price keep theirs
const PIECE = { panels: 'panels', broll: 'B-roll in full', takeover: 'colour takeover', brand: 'brand moment', 'end-card': 'end card' };
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const note = (L, rule, result, why) => L.rules.push({ rule, result, why });
const plain = (L, why) => { L.size = 'plain'; L.fires = []; L.fx = []; L.quiet = why; };

function apply(lines) {
  const used = {}, chapters = []; let chapter = 0;
  for (const L of lines) { L.rules = L.rules || []; if (['turn', 'bridge'].includes(L.class) && L !== lines[0]) chapter++; chapters.push(chapter); }
  // the end card is the close: of the lines that ask, the last one has it, the others keep their words
  const asks = lines.filter(L => L.piece === 'end-card'); for (const L of asks.slice(0, -1)) { L.size = 'title'; L.piece = null; L.fires = L.fires.filter(f => !/^line:end-card$|^graphic:cta-card$/.test(f)); }
  // each set piece once, and one takeover a chapter
  lines.forEach((L, i) => {
    if (L.size !== 'set-piece') return;
    const k = L.piece === 'takeover' ? `takeover ${chapters[i]}` : L.piece, was = used[k];
    if (was) { note(L, 'each set piece once', 'blocked', `the ${PIECE[L.piece] || L.piece} is used once, at ${clock(was.start)}: no two set pieces work the same way`); L.size = 'title'; L.fires = L.fires.filter(f => !/^line:|^broll$|^graphic:chapter-card$|^effect:spotlight$/.test(f)); if (!L.fires.length) L.fires = ['titleBuild:word']; return; }
    used[k] = L; note(L, 'each set piece once', 'allowed', `the first ${PIECE[L.piece] || L.piece} of the video`);
  });
  // quiet before loud
  lines.forEach((L, i) => { const N = lines[i + 1]; if (i && N && N.size === 'set-piece' && QUIET.includes(L.class) && L.hero.kind !== 'number') { note(L, 'quiet before loud', 'blocked', `kept plain so the ${PIECE[N.piece] || N.piece} right after it lands`); plain(L, `kept plain so the ${PIECE[N.piece] || N.piece} after it lands`); } });
  // scarce effects: the strongest lines keep them, ties to the earlier one
  const want = lines.filter(L => (L.fx || []).some(f => f === 'focus-zoom' || f === 'flicker')), top = new Set(want.slice().sort((a, b) => (STRONG[b.class] || 1) - (STRONG[a.class] || 1) || a.start - b.start).slice(0, MOST_FX));
  for (const L of want) { if (top.has(L)) note(L, 'scarce effects', 'allowed', 'one of the strongest four words of the video'); else { note(L, 'scarce effects', 'blocked', 'only the strongest four words of the video get a focus zoom or a flicker'); L.fx = L.fx.filter(f => f !== 'focus-zoom' && f !== 'flicker'); } }
  // graphics have room
  let lastG = -Infinity; const hook = lines[0];
  for (const L of lines) {
    if (L.size !== 'graphic') continue;
    const why = hook && L !== hook && L.start < (hook.start || 0) + HOOK_FREE ? 'nothing in the hook\'s first 1.2 s' : L.start - lastG < GRAPHIC_GAP ? `a small graphic at most every ${GRAPHIC_GAP} s` : null;
    if (why) { note(L, 'graphics have room', 'blocked', why); L.size = 'title'; L.fires = L.fires.filter(f => !/^line:|^graphic:/.test(f)); if (!L.fires.length) L.fires = ['titleBuild:word']; continue; }
    lastG = L.start; note(L, 'graphics have room', 'allowed', 'room round it');
  }
  return lines;
}
module.exports = { apply, STRONG, MOST_FX, GRAPHIC_GAP, HOOK_FREE };
