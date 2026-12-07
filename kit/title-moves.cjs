// How the titles of a reel come in, and where they stand: some of them move and some stand across the chest, as often as in the reels it copies (jobs/<job>/motion.json,
// kit/studio/ref-motion.mjs). Still one clear title at a time, with two ways to come in and no more. A title somebody locked, placed or gave an entrance stays as it is.
// In: the titles of captions.js with what else is on screen, and how much the titles of those reels move
// Out: the same titles, some with an entrance or a place, and a flag when they all stand still while the reels' titles move
'use strict';
const fs = require('fs'), path = require('path'), R = require('./rules.cjs'), LK = require('./look.cjs');
const {fixed}=require('./authored-layout.cjs');
const WAYS = ['stagger-rise', 'slide-left'], r3 = x => +(+x).toFixed(3), json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const titles = caps => (caps.flips || []).filter(f => f.mode === R.TITLE_MODE).sort((a, b) => a.start - b.start), plain = f => !f.build || f.build === 'word', hits = (a, b) => a.start < b.end - 0.15 && b.start < a.end - 0.15;
// n of them, spread over the whole row, the first and the last of it among them
// none when there is no room (of < 1); one when there is room for one only, or 0/0 would make NaN
const spread = (n, of) => (n < 1 || of < 1 ? [] : Math.min(n, of) < 2 ? [0] : [...new Set(Array.from({ length: Math.min(n, of) }, (_, k) => Math.round(k * (of - 1) / (Math.min(n, of) - 1))))]);

// want: { moves, low, ways }: the shares of titles that move and that stand low, and the entrances to use. inserts: the B-roll. all: the one entrance the look has
// for every title, when somebody picked one
function give(caps, want, { inserts = [], all = null } = {}) {
  const T = titles(caps), log = []; if (!want || T.length < 2) return log;
  const can = T.slice(0, -1).filter(f => !fixed(f) && plain(f) && !f.entrance /* the last one, mostly the word they ask people to write, is there at once */ && !f.effect && !f.swap && !f.count && f.stack !== 'slash'), ways = (want.ways || []).filter(e => R.ENTRANCES.includes(e)), W = ways.length ? ways : WAYS;
  // one entrance picked for every title: they all move already, the way somebody chose
  if (!R.ENTRANCES.includes(all)) spread(Math.round(want.moves * T.length), can.length).filter(i => can[i]).forEach((i, k) => { can[i].entrance = W[k % W.length]; can[i].moved = true; log.push(can[i]); });
  // across the chest: with nothing else down there, and never the opening, the last title, or two in a row. A brush word over a bold one needs the room above the head. The
  // short caption that comes up meanwhile is a small line of the title; when the next words come while it only lingers, it leaves as they come
  const other = [...(caps.flips || []).filter(f => f.mode !== R.TITLE_MODE && f.text && !f.sound), ...inserts.filter(x => !x.skip).map(x => ({ start: +x.at, end: +x.at + +x.dur }))]; let left = Math.min(Math.round(want.low * T.length), Math.floor(T.length / 3)), last = -2;
  T.forEach((f, i) => {
    const w = f.words || [], said = w.length ? w[w.length - 1][1] : f.end, up = other.filter(o => hits(f, o)), c = up.length === 1 && up[0].mode === 0 && (up[0].words || []).length < 6 && w.length && String(up[0].text).length <= 28 && up[0].start >= said - 0.1 ? up[0] : null;
    const long = c ? { ...f, end: Math.max(f.end, c.end) } : f, on = c ? other.filter(o => o !== c && hits(long, o)) : up, gone = Math.min(long.end, ...on.map(o => o.start - 0.04));
    if (fixed(f) || c && fixed(c) || !left || i < 1 || i > T.length - 2 || i - last < 2 || !plain(f) || f.stack || f.place || f.lock || f.y || f.layer === 'behind' || (f.each || []).some(e => e.place || e.at) || gone < (c ? c.words[c.words.length - 1][1] : said) + 0.1 || gone - f.start < 1.2) return;
    if (c) { f.captionTail={...c}; const add = c.words.map(([a, b, x]) => [a, b, String(x).replace(/[.,;:]+$/, '')]); f.text += '|' + add.map(x => x[2]).join(' '); f.words = [...w, ...add]; if (c.keep) f.keep = [...new Set([...(f.keep || []), ...c.keep])]; caps.flips.splice(caps.flips.indexOf(c), 1); }
    f.place = 'chest'; f.end = r3(gone); f.moved = true; left--; last = i; if (!log.includes(f)) log.push(f);
  });
  return log;
}
// a draft is done, or a render starts. Titles that have it already keep it. Only runs in Node
function into(build) {
  const file = path.join(build, 'captions.js'), want = json(path.join(path.dirname(path.resolve(build)), 'motion.json')); if (!want || !fs.existsSync(file)) return [];
  const caps = R.readCaptions(file); if (titles(caps).some(f => f.moved)) return [];
  const on = f => (json(path.join(build, f)) || {}).inserts || [], g = give(caps, want, { inserts: [...on('cut.json'), ...on(path.join('storyboard', 'lane.json'))], all: LK.open(build).look.words.titleEntrance }); if (!g.length) return []; fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  const n = g.filter(f => f.entrance).length, low = g.filter(f => f.place).length; return [`titles that move like the reference: ${n} come in with a move${low ? `, ${low} stand${low > 1 ? '' : 's'} across the chest` : ''}`];
}
// the plan against the reels, before anybody sees the storyboard: titles that all stand still are one flag
function flags(build) {
  const want = json(path.join(path.dirname(path.resolve(build)), 'motion.json')) || json(path.join(path.dirname(path.resolve(build, '..')), 'motion.json')), file = path.join(build, 'captions.js'); if (!want || !fs.existsSync(file)) return [];
  const caps = R.readCaptions(file), T = R.resolveTitles(caps, json(path.join(build, 'cut.json')) || {}), on = T.filter(t => (t.entrance && t.entrance !== 'none') || !plain(t) || t.stack === 'slash'); if (T.length < 4 || on.length >= want.moves * T.length / 2) return [];
  return [{ check: 'motion', at: +T[0].start.toFixed(2), end: +T[0].end.toFixed(2), words: [], what: `${on.length ? `only ${on.length} of ${T.length} titles move` : `none of the ${T.length} titles moves`}, and in ${want.from || 'the reference'} ${Math.round(want.moves * 100)}% do`, fix: `Let some of them come in with a move: effect entrance:${WAYS.join(' or entrance:')} on those titles (set_word_edits).`, start: T[0].start }];
}
module.exports = { give, into, flags, WAYS };
