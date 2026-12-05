// The title styles the person chose from references (--title-mix), put on the titles of a draft. Several take turns.
//   italic-over[=#rrggbb]        an italic word laid over the bold key word (kit/overlay.html "stack")
//   cluster | pile | word | letter | line | arc   how the words come on (kit/rules.cjs TITLE_BUILDS)
//   behind | shadow-soft | shadow-strong | slash   on every title, or in turns (slash)
//   no-cluster                   the reference builds word clusters and the person did not choose them
'use strict';
const { TITLE_BUILDS, FREE_BUILDS } = require('./rules.cjs');
const PT = require('./phrase-titles.cjs');
const OVER = /^italic-over(?:=(#[0-9a-f]{6}))?$/i;

// words: [{ start, end, word }] on the edit's clock; off: no titles allowed. Changes caps, returns lines for the log.
function apply(caps, mix, { words = [], len = Infinity, cuts = [], off = false } = {}) {
  const ALL = /^(behind|shadow-(soft|strong))$/, all = String(mix).split(',').map(x => x.trim()).filter(Boolean), want = all.filter(x => !ALL.test(x)), bad = want.filter(x => x !== 'no-cluster' && x !== 'slash' && !TITLE_BUILDS.includes(x) && !OVER.test(x));
  if (bad.length) throw new Error(`--title-mix: italic-over, ${TITLE_BUILDS.join(', ')} or slash, behind, shadow-soft, shadow-strong or no-cluster (not ${bad.join(', ')})`);
  const styles = want.filter(x => x !== 'no-cluster'), titles = () => (caps.flips || []).filter(f => f.mode === 7).sort((a, b) => a.start - b.start);
  const dress = log => { for (const f of titles()) for (const x of all) if (x === 'behind') f.layer = 'behind'; else if (ALL.test(x)) f.shadow = x.slice(7); return all.length > want.length ? [...log, `on every title: ${all.filter(x => ALL.test(x)).join(', ')}`] : log; };
  if (off) return styles.length ? ['title styles: not used, titles are off'] : [];
  // titles made from what you say, when the draft has none of the kind the style needs
  const make = (shapes, all) => {
    const m = PT.mapPhrases(shapes.map(x => PT.shapeOf({ lines: ['a', 'b'], key: 'b', end: x.start + 2, ...x })), words, { k: 1, len, cuts }), layer = (titles()[0] || {}).layer; if (!m.flips.length) return;
    if (layer) m.flips.forEach(f => { f.layer = layer; });
    caps.flips = (caps.flips || []).filter(f => f.mode !== 7).concat(m.flips).sort((a, b) => a.start - b.start); if (all) caps.runningCaptions = false;
  };
  const had = titles().some(f => f.build === 'cluster'), all1 = ['pile', 'cluster'].find(b => styles.includes(b)); // these two show every word that is said
  if (all1 && !titles().some(f => f.build === all1)) make([{ start: 0, build: all1 }], true);
  else if (styles.length && !titles().length && words.length) make(Array.from({ length: Math.ceil(Math.min(len, words[words.length - 1].end) / 4) }, (_, i) => ({ start: i * 4, build: 'word' })));
  if (!styles.length) { if (want.includes('no-cluster')) titles().forEach(f => { if (f.build === 'cluster') f.build = 'word'; }); return dress(had && want.includes('no-cluster') ? ['word clusters: not chosen, the same words come on as phrases'] : []); }
  const fl = titles(); let turn = 0;
  for (const f of fl) {
    const s = styles[turn % styles.length], o = OVER.exec(s);
    if (!o && s !== 'slash') { f.build = s; turn++; continue; }
    if (f.build === 'letter' || FREE_BUILDS.includes(f.build)) f.build = 'word';
    if (!o) { f.stack = 'slash'; delete f.effect; delete f.swap; delete f.count; turn++; continue; }
    // a title of one word has nothing to lay over it: the next one gets this style
    if (String(f.text).split(/[\s|]+/).filter(Boolean).length < 2) continue;
    f.stack = 'italic-over'; if (o[1]) f.stackColor = o[1]; delete f.effect; delete f.swap; delete f.count; turn++;
  }
  return dress([`title styles: ${styles.join(', ')} on ${fl.length} title${fl.length === 1 ? '' : 's'}`]);
}
module.exports = { apply };
