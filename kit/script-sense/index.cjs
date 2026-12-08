// Script sense: knowing when to do what, and which words to accent, from the script itself and what the person says (Will, 2026-12-05: "what higgsfield did
// so well"). Each line is classified by what it is doing (classes.cjs, Higgsfield 6.2), gets its hero words (heroes.cjs, 4.4), the treatment of its class,
// then the rules across the whole edit (rules.cjs, 6.3) and one coloured word group per shot. Every decision says why in plain words, for the plan, the
// storyboard cards and the log. Studio's agent classifies with the same table (skills/aigent-studio/topics/script-sense.md) and its reading wins; without
// a model this makes the whole plan by itself. Nothing in it is about one ad: the Skool ad is a reference example in kit/library, not a rule here.
// This is the module's one open file; its parts are private: words.cjs, heroes.cjs, classes.cjs, rules.cjs, caption-hero.cjs (the bold word of a caption line),
// titles.cjs (a title put on a line keeps what the line does: its hero big, a list a list, words round the head with company), pitch.cjs (the hook, the ask
// and the claims on screen, after Drew Eric Whitman's Cashvertising and Chip Heath and Dan Heath's Made to Stick: warnings on the rules of their line, result 'warning', never a block).
// In:  lines [{ n, start, end, said }] (the script as it is cut), and what is known: brand (the video's own brand names), names (products named), broll
//      (numbers of the lines that have a clip), ad (the video is an ad), and the agent's own reading, classes { n: class id } and heroes { n: [words] }
// Out: sense(lines, o) { lines: [{ n, start, end, said, class, label, how, hero: { words, kind, roles, why }, tone, size, piece, fires, fields, fx, later,
//      quiet, rules, why, desires (the first line: the core desires it speaks to) }], log: [plain lines], pitch }; TABLE (the classes with their treatment,
//      when, where, avoid), RULES (the rules in plain words), PITCH (the pitch's rules) and DESIRES (the core desires), heroes; from pitch.cjs claims(beats)
//      the claims on screen nobody said, desiresOf(text) and numbers(text) (every amount in a text);
//      captionHero(words, o) { i, why } or null and captionHeroes(flips, o), the bold word of each caption line; words, the word tables
//      guard(titles, lines) { titles, notes }: titles as word edits made to keep what their line does, and why, in plain words
'use strict';
const W = require('./words.cjs');
const { heroes } = require('./heroes.cjs');
const { TABLE, BY, classify } = require('./classes.cjs');
const R = require('./rules.cjs');
const { captionHero, captionHeroes } = require('./caption-hero.cjs');
const { guard, MOST, COMPANY } = require('./titles.cjs');
const PT = require('./pitch.cjs');
const RULES = [
  ['each set piece once', 'Panels, B-roll in full, a colour takeover, the brand moment and the end card each happen once, and no two work the same way.'],
  ['one takeover a chapter', 'A chapter ends at a turn or a bridge; a colour takeover marks that break, once.'],
  ['quiet before loud', 'The line before a set piece stays plain, so the set piece lands.'],
  ['scarce effects', `A focus zoom or a flicker only on the strongest ${R.MOST_FX} words of the video: the hook first, then the brand, a credential and the tagline.`],
  ['graphics have room', `A small graphic at most every ${R.GRAPHIC_GAP} s, and none in the hook's first ${R.HOOK_FREE} s.`],
  ['one coloured group a shot', 'Only the hero words of a line take a color: the charged word one, numbers, prices and "do this" words the other; two lines in a row never share it.'],
];
const words = s => String(s || '').split(/\s+/).filter(Boolean), clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const up = s => String(s).replace(/[^\p{L}\p{N}$'’%]+$/u, '').toUpperCase();
const bare = w => String(w).replace(/^[^\p{L}\p{N}$£€]+|[^\p{L}\p{N}%]+$/gu, ''); // a hero word as it is said, without the comma or full stop after it
// the agent's hero words, as indices of the line's words
const own = (ws, want) => { const k = want.map(w => ws.findIndex(x => W.norm(x) === W.norm(w))).filter(i => i >= 0); return k.length ? { hero: k, kind: 'agent', roles: ws.map((_, i) => (i < k[0] ? 'lead' : k.includes(i) ? 'hero' : 'tail')), why: 'the agent read it so' } : null; };
// one coloured group a shot: numbers, prices and "do this" words one tone, the charged word of a line the other; never the same tone twice in a row
function tone(lines) {
  let last = null;
  for (const L of lines) {
    let t = !L.hero.words.length || L.size === 'plain' ? null : ['number', 'ask', 'imperative'].includes(L.hero.kind) ? 'number' : ['hook', 'contrast-pair', 'bad-consequence', 'tagline', 'brand'].includes(L.class) || L.hero.kind === 'negation' ? 'charged' : null;
    if (t && t === last) { L.rules.push({ rule: 'one coloured group a shot', result: 'blocked', why: 'the line before has the same color: this one takes the other' }); t = t === 'number' ? 'charged' : 'number'; }
    L.tone = t; last = t;
  }
}
function whyOf(L) {
  const T = BY[L.class], hero = L.hero.words.map(up).join(L.hero.kind === 'list' ? ' / ' : ' ');
  if (L.quiet) return `${L.quiet[0].toUpperCase()}${L.quiet.slice(1)}${hero ? `; ${hero} carries it` : ''}.`;
  const blocked = L.rules.filter(r => r.result === 'blocked' && r.rule !== 'one coloured group a shot').map(r => r.why);
  return `${hero ? `${hero}: ` : ''}${T.does}. Why: ${T.why}${blocked.length ? `. Not here: ${blocked.join('; ')}` : ''}.`;
}
function sense(lines, o = {}) {
  const L0 = (lines || []).map((l, i) => ({ n: l.n ?? i + 1, start: +l.start || 0, end: +l.end || 0, said: String(l.said || '') }));
  const ctx = { brand: o.brand || [], names: o.names || [], broll: new Set((o.broll || []).map(n => L0.findIndex(l => l.n === +n)).filter(i => i >= 0)) };
  const out = L0.map((l, i) => {
    const mine = o.classes && BY[o.classes[l.n]] ? { id: o.classes[l.n], how: 'the agent read it so' } : classify(L0, i, ctx), T = BY[mine.id], ws = words(l.said);
    const h = (o.heroes && o.heroes[l.n] && own(ws, [].concat(o.heroes[l.n]))) || heroes(ws, mine.id, mine.name);
    return { ...l, class: mine.id, label: T.label, how: mine.how, hero: { words: h.hero.map(k => bare(ws[k])), kind: h.kind, roles: h.roles, why: h.why }, glyph: mine.id === 'symbol' ? W.SYMBOL[W.norm(ws[h.hero[0]])] || null : null, size: T.size, piece: T.piece || null, fires: T.fires.slice(), fields: T.fields ? { ...T.fields } : null, fx: (T.fx || []).slice(), later: T.later || null, quiet: null, rules: [] };
  });
  R.apply(out); tone(out);
  // the hook, the ask and the core desires: warnings on their lines, and a pitch that cannot be read is no reason to hold up the plan
  let P = { warnings: [], desires: [] }; try { P = PT.pitch(out, o); } catch {}
  for (const w of P.warnings) { const L = out.find(x => x.n === w.n); if (L) L.rules.push({ rule: w.rule, result: 'warning', why: w.why, fix: w.fix }); }
  if (out[0]) out[0].desires = P.desires;
  for (const L of out) L.why = whyOf(L);
  return { lines: out, log: [...out.map(L => `${clock(L.start)} "${L.said.slice(0, 60)}": ${L.label.toLowerCase()}, as ${L.how}. ${L.why}`), ...P.warnings.map(w => `warning on line ${w.n}, ${w.rule}: ${w.why}.`)], pitch: P };
}
module.exports = { sense, guard, GUARD: { MOST, COMPANY }, TABLE, RULES, pitch: PT.pitch, PITCH: PT.RULES, DESIRES: PT.DESIRES, claims: PT.claims, desiresOf: PT.desiresOf, numbers: PT.numbers, stick: PT.stick, heroes: (ws, cls, name) => heroes(ws, cls, name), classes: TABLE.map(c => c.id), captionHero, captionHeroes, words: W };
