// A big word from the first frame (lap5d item 3: the first title started on "content" at 0.7 s, so the first 0.7 s had only a small caption). When the first
// title of the reel starts on a later word in the hook, it starts at 0 and its first word stands landed on the first frame, with no flicker (its "each" delay
// pulls it forward LAND s more than its time, as long as a word takes to land; the word keeps the time it is said, so the captions and the checks still match
// it to the voice). The words after it come as they are said.
// Left alone: a title the person locked, pinned or edited on a card, a reel whose captions.js says hookWord: false, a first title later than HOOK s (it says
// words of another line), one with no times for its words (all of them would come up before they are said), and a reel with no titles.
// In:  caps (captions.js, changed in place)
// Out: hookFirst(caps) [plain lines] what moved
'use strict';
const HOOK = 2, LAND = 0.3, FRAME = 1 / 24, r3 = x => +(+x).toFixed(3);
function hookFirst(caps) {
  const f = ((caps && caps.flips) || []).filter(x => x && x.mode === 7).sort((a, b) => a.start - b.start)[0];
  if (!f || caps.hookWord === false || f.hookWord === false || f.pinned || f.cardEdit || f.firstRowAt != null || (f.each || []).some(e => e.delay > 0) ||
      !(f.start >= 0 && (f.start <= HOOK || f.hookWord === true))) return [];
  if(require('../opening-headline.cjs').hook(f))return ['titles: the complete opening claim is on frame zero'];
  // A small supporting row can precede the headline. Pull both into the opening,
  // keeping the transcript times intact for word coverage and karaoke captions.
  const rows = String(f.text || '').split('|').map(line => line.trim().split(/\s+/).filter(Boolean));
  const hero = typeof f.key === 'string' ? f.key.trim().toLowerCase() : '';
  const secondIsHeadline = hero && rows[1]?.join(' ').toLowerCase() === hero;
  if ((f.phrase || f.build) && !['built-list','pile','cluster','arc','ring','card'].includes(f.build) &&
      (rows[0].length > 1 || secondIsHeadline)) {
    const count = rows[0].length + (secondIsHeadline ? rows[1].length : 0);
    if (f.openingWords === count && f.start === 0 && f.flicker === false) return [];
    f.start = 0;
    f.openingWords = count;
    f.flicker = false;
    return ['titles: the complete opening claim is on frame zero'];
  }
  if (f.lock || !Array.isArray(f.words?.[0])) return [];
  if (f.build === 'built-list') {
    if (f.start === 0 && f.openingList && f.flicker === false) return [];
    f.start = 0;
    f.openingList = true;
    f.flicker = false;
    return ['titles: the first item of the opening list is on frame zero'];
  }
  const originalOnset = +f.words[0][0];
  const firstDelay = f.each?.find(e => e.i === 0)?.delay || 0;
  if (f.start <= FRAME && originalOnset + firstDelay <= FRAME) return [];
  if (['pile', 'cluster'].includes(f.build)) {
    const hero = f.key ?? f.hero ?? f.emph;
    const first = s => String(s || '').trim().split(/[\s|]+/)[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (Array.isArray(hero) ? !hero.includes(0) : first(hero) !== first(f.words[0][2])) return [];
  }
  const was = f.start, w0 = +f.words[0][0]; f.start = 0; if (f.flicker == null) f.flicker = false;
  // the first word's own style entry: one of its own, so only it is pulled forward
  const each = Array.isArray(f.each) ? f.each : [], k = each.findIndex(e => +e.i <= 0 && +e.i + (+e.n || 1) > 0), e = k >= 0 ? each[k] : null;
  const mine = { ...(e || {}), i: 0, n: 1, delay: r3(-(w0 + LAND)) }, rest = e && (+e.n || 1) > 1 ? [{ ...e, i: 1, n: (+e.n || 1) - 1 }] : [];
  f.each = [...each.filter((_, j) => j !== k), mine, ...rest].sort((a, b) => a.i - b.i);
  return [`titles: "${String(f.text || '').replace(/\|/g, ' ')}" is up from the first frame, not from ${was} s: the reel opens on its big word`];
}
module.exports = { hookFirst, HOOK, LAND };
