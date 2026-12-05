// No caption flashes by, and none stops in the middle of a phrase. Words left over next to a title, one or two for a blink ("I", "spent" before TWO WEEKS in
// Loop 4c), or the start of a phrase whose end is the title ("with only a" over the elk, then STARLINK MINI), are read with the title: they become its small
// line. A blink of a caption next to another caption joins it. It runs when the titles and captions of a draft are in place (kit/reel.cjs).
// In: the captions and titles of captions.js, and how the look draws its captions
// Out: the same without flashes and half phrases, and a line for the log
'use strict';
const fs = require('fs'), path = require('path'), R = require('./rules.cjs'), CB = require('./caption-breaks.cjs'), LK = require('./look.cjs');
// FLASH: a caption of one or two words that is up for less than this is a blink. NEAR: how close in time two things are said to belong together. HALF: the most
// words the start of a phrase has that goes into a title
const said = ws => ws.map(w => String(w[2]).replace(/[,;:]+$/, '')).join(' '), lines = t => String(t).split('|').length;
const FLASH = 0.75, NEAR = 0.35, HALF = 4, T = R.TITLE_MODE, r2 = x => +(+x).toFixed(2);
// two captions fit in one: as many words as a caption holds (kit/caption-breaks.cjs), and a few letters more
const fits = (a, b) => a.words.length + b.words.length <= CB.MAX.words && said([...a.words, ...b.words]).length <= CB.MAX.chars + 4;
const plain = f => f.mode === 0 && Array.isArray(f.words) && f.words.length > 0 && !f.cardEdit && !f.pinned;
// a title whose lines the layout sets, so it can take one more: no pile, ring, card or curve, nothing locked or placed by hand
const open = f => f.mode === T && typeof f.text === 'string' && !R.FREE_BUILDS.includes(f.build) && !['arc', 'ring', 'card', 'letter'].includes(f.build) && !f.lock && !f.each && !Array.isArray(f.hero) && !f.cardEdit && !f.pinned && !f.effect && !f.swap && !f.count && !f.cta && f.ask == null; // and never the word they are asked to write: nothing stands over it
const leans = c => CB.leans([...c.words.map(w => String(w[2])), 'x'], c.words.length - 1) >= 2; // it ends on a word that leans on the next one
// a caption joins the one after it (or before it)
const join = (a, b) => { a.words = [...a.words, ...b.words].sort((x, y) => x[0] - y[0]); a.text = said(a.words); a.start = Math.min(a.start, b.start); a.end = Math.max(a.end, b.end); if (!(a.fill && b.fill)) delete a.fill; delete a.hero; };
// a caption becomes the small line of a title: on top when it is said before the title's own words, else at its foot. Four lines at most
function into(t, c, top) {
  t.text = top ? `${said(c.words)}|${t.text}` : `${t.text}|${said(c.words)}`; if (Array.isArray(t.words) && t.words.length) t.words = top ? [...c.words, ...t.words] : [...t.words, ...c.words];
  t.start = r2(Math.min(t.start, c.start)); if (c.keep) t.keep = [...new Set([...(t.keep || []), ...c.keep])];
}
// captions that show a phrase at a time. Where they come a word or two at a time on purpose (kinetic, one word), a short one is the style
const PHRASES = ['classic', 'pill', 'karaoke'];
// style: how the captions of the look are drawn (kit/look.cjs)
function tidy(caps, style = 'classic') {
  const log = []; if (!PHRASES.includes(style)) return log;
  for (let pass = 0; pass < 40; pass++) {
    const all = caps.flips || [], C = all.filter(plain).sort((a, b) => a.start - b.start), titles = all.filter(f => f.mode === T), drop = c => { caps.flips = all.filter(f => f !== c); };
    const hit = C.find((c, i) => {
      const flash = c.words.length <= 2 && c.end - c.start < FLASH, half = c.words.length <= HALF && leans(c); if (!flash && !half) return false;
      const last = c.words[c.words.length - 1][1], next = C[i + 1], prev = C[i - 1], first = t => (Array.isArray(t.words) && t.words.length ? t.words[0][0] : t.start);
      // the title that says the next words, or the one that is up while these are said without saying them
      const ahead = titles.find(t => open(t) && lines(t.text) < 4 && first(t) > c.start && first(t) - last < NEAR + 0.1 && t.start >= c.start - 0.05), up = titles.find(t => open(t) && lines(t.text) < 4 && t.start <= c.start + 0.05 && c.start < t.end - 0.2);
      if (flash && next && next.words[0][0] - last < NEAR && fits(c, next)) { join(next, c); drop(c); log.push(`"${next.text}" is one caption`); return true; }
      if (ahead && !(next && next.words[0][0] - last < NEAR)) { into(ahead, c, true); drop(c); log.push(`"${said(c.words)}" is read with the title "${ahead.text.replace(/\|/g, ' / ')}"`); return true; }
      if (flash && up) { into(up, c, Array.isArray(up.words) && up.words.length ? c.start < up.words[0][0] : c.start < (up.start + up.end) / 2); drop(c); log.push(`"${said(c.words)}" is read with the title "${up.text.replace(/\|/g, ' / ')}"`); return true; }
      if (flash && prev && c.words[0][0] - prev.words[prev.words.length - 1][1] < NEAR && fits(prev, c)) { join(prev, c); drop(c); log.push(`"${prev.text}" is one caption`); return true; }
      return false;
    });
    if (!hit) break;
  }
  return log;
}
// a draft is done, or a render starts. Only runs in Node
function apply(build) {
  const file = path.join(build, 'captions.js'); if (!fs.existsSync(file)) return [];
  const caps = R.readCaptions(file), log = tidy(caps, LK.open(build).look.words.captionStyle); if (!log.length) return []; fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return [`captions: ${log.length} that flashed by or stopped in the middle of a phrase ${log.length === 1 ? 'is' : 'are'} read with what comes next (${log.slice(0, 4).join('; ')}${log.length > 4 ? '; ...' : ''})`];
}
module.exports = { FLASH, tidy, into: apply };
