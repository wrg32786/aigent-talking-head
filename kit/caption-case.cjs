// Captions in one case. Where the caption style sets the captions in capitals, a name of the word list is in capitals in them too: its spelling sets the
// letters, the style the case (lap5e: "IN The AIgent Academy", every word of the caption in capitals but the name). Where the style writes them as said,
// the name keeps its spelling, and nothing here changes. Titles are kit/names.cjs's.
// In: the folder of a draft, after kit/names.cjs into (its captions.js, whose captions carry "keep": the names in them, and keepCase: the words the glossary
//     keeps as written), and the look of its words
// Out: its captions.js with those names to be drawn in capitals ("upper", which the page and the name check of kit/names.cjs read), and a line for the log
'use strict';
const fs = require('fs'), path = require('path'), R = require('./rules.cjs');
const bare = w => String(w).toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
// does the caption style set every word in capitals (kit/overlay.html): karaoke and hormozi always, one word unless its case is small or as said, kinetic
// when its pairing sets the small words of a lockup in capitals
function capitals(w = {}) {
  const s = w.captionStyle || 'kinetic';
  if (s === 'karaoke' || s === 'hormozi') return true;
  if (s === 'one-word') return !['lower', 'as-said'].includes(w.captionCase);
  if (s === 'kinetic') { const p = (require('./fonts/pairings.json').pairings || {})[String(w.fonts || '').split(',')[0].trim()]; return !!(p && p.lockup && p.lockup.partnerUpper); }
  return false;
}
function into(build) {
  const file = path.join(build, 'captions.js'); if (!fs.existsSync(file)) return [];
  const caps = R.readCaptions(file); let w = caps; try { w = { ...caps, ...require('./look.cjs').open(build).look.words }; } catch { /* no look: what captions.js says */ }
  if (!capitals(w)) return [];
  const always = (caps.keepCase || []).filter(x => typeof x === 'string' && x.trim());
  let n = 0;
  for (const f of caps.flips || []) {
    if (!f || f.mode !== 0 || typeof f.text !== 'string') continue;
    const said = f.text.split(/\s+/).map(bare), mine = [...(f.keep || []), ...always.filter(k => said.includes(bare(k)))].filter(x => !(f.upper || []).includes(x));
    if (!mine.length && !f.keep) continue;
    f.upper = [...new Set([...(f.upper || []), ...mine])]; delete f.keep; n++;
  }
  if (!n) return [];
  fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return [`captions: the names in ${n} caption${n === 1 ? '' : 's'} in capitals too, as the ${w.captionStyle} captions are`];
}
module.exports = { into, capitals };
