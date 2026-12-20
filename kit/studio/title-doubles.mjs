// Words a title and the running captions both show at the same time, so they read twice on screen. Found while making a
// real ad: a draft had 23 of them, each a title whose words the caption under it said again. Which flip shows which word
// is kit/word-cover.cjs's own call (plan, with shows); this only reads what it says and groups it by title.
// In:  a job's build folder (build/captions.js and build/cut.json, as kit/word-cover.cjs reads them); the storyboard's cards
// Out: doubles(build) -> [{ start, end, title, words }], one per title that a caption repeats, in time order;
//      mark(build, cards) -> the cards, each with doubles: the ones that start on it ([] when none)
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), WC = require('../word-cover.cjs'), R = require('../rules.cjs');
const r2 = x => +(+x).toFixed(2);

export function doubles(build) {
  let said, flips;
  try { said = WC.plan(build); flips = R.readCaptions(join(build, 'captions.js')).flips || []; } catch { return []; }
  const by = new Map();
  for (const w of said) {
    const title = w.in.find(i => flips[i] && flips[i].mode === R.TITLE_MODE);
    if (title == null || !w.in.some(i => flips[i] && flips[i].mode === 0)) continue;
    const d = by.get(title) || { start: w.start, end: w.end, title: String(flips[title].text || '').trim(), words: [] };
    d.start = Math.min(d.start, w.start); d.end = Math.max(d.end, w.end); d.words.push(String(w.word));
    by.set(title, d);
  }
  return [...by.values()].map(d => ({ start: r2(d.start), end: r2(d.end), title: d.title, words: d.words.join(' ') })).sort((a, b) => a.start - b.start);
}

// a double belongs to the card it starts on, the way a card's text problems do (kit/studio/storyboard.mjs)
export function mark(build, cards) {
  const all = doubles(build), last = cards.length - 1;
  cards.forEach((c, i) => { c.doubles = all.filter(d => d.start >= c.start - 0.01 && (d.start < c.end - 0.01 || i === last)); });
  return cards;
}
