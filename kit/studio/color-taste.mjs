// The colors somebody does not want ("I'm kinda over lime", "no red"), remembered for every video on this computer, so they are never offered again. Asking for one of
// them takes it off the list.
// In: what they write in the chat
// Out: which color names to leave out
import * as MEM from './memory.mjs';

// a word they use, and the names of colors it stands for (kit/studio/palettes.mjs NAMES)
const WORDS = { gold: ['gold'], yellow: ['yellow'], lime: ['lime'], 'lime green': ['lime'], neon: ['lime', 'yellow'], 'neon green': ['lime'], green: ['green', 'lime', 'mint'], mint: ['mint'], teal: ['teal'], turquoise: ['teal'], 'sky blue': ['sky blue'], 'light blue': ['sky blue'], blue: ['blue', 'sky blue'], purple: ['purple'], violet: ['purple'], pink: ['pink'], red: ['red', 'red-orange'], orange: ['orange', 'red-orange'], white: ['white'], cream: ['cream'], beige: ['cream'], gray: ['gray'], grey: ['gray'], black: ['black'], brown: ['brown'] };
const COLOR = `(${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})(?![\\w-])`, MORE = `(?:\\s*(?:,|and|or|&)\\s*(?:no |any )?${COLOR})?`;
// "red over gold" is a title, and "no red dot", "no white outline" and "no black bars" are things: only a color that stands for itself counts. It does when the
// sentence ends there or goes on about something else, or when the next word is the text itself ("no red titles"). It is remembered for every video, so when in doubt it is not
const ITSELF = `(?=\\s*(?:$|[.,;:!?)\\n]|(?:please|pls|anymore|any more|at all|either|again|though|tho|thanks|thank you|this time|anywhere|ever|in|on|for|and|or|but|so|text|titles?|words?|letters?|captions?|fonts?|colou?rs?|palettes?|swatch(?:es)?|ones?|stuff)\\b))`;
const OUT = new RegExp(`(?:\\b(?:i'?m|im|i am|kinda|kind of|sorta|so|really|totally|getting|pretty)\\s+over|\\b(?:sick|tired) of|\\bhate|\\b(?:don'?t|do not|dont) (?:like|want|use|love)|\\bnot a fan of|\\banything but|\\bno more|\\bwithout|\\b(?:skip|avoid|drop|lose)|\\bno)\\s+(?:the |any |that |so much )?${COLOR}${MORE}${ITSELF}`, 'gi');
const BACK = new RegExp(`\\b(?:i (?:do )?(?:like|love|want)|use|go with|make (?:it|them|the \\w+)|back to|try)\\s+(?:the |some |more )?${COLOR}(?:\\s+(?:again|back|after all))?`, 'gi');

// what one message says: { out: [words], back: [words] }
export function hear(text) {
  const T = ` ${String(text || '').replace(/’/g, "'")} `, out = [], back = []; for (const m of T.matchAll(OUT)) out.push(...[m[1], m[2]].filter(Boolean).map(w => w.toLowerCase()));
  for (const m of T.matchAll(BACK)) { const w = m[1].toLowerCase(), before = T.slice(Math.max(0, m.index - 12), m.index); if (!/(?:don'?t|do not|not|never)\s*$/i.test(before)) back.push(w); } return { out: [...new Set(out)], back: [...new Set(back.filter(w => !out.includes(w)))] };
}
// each color is a lesson (kit/studio/memory.mjs): every agent reads those first, and they can be deleted on the Memory page
const name = w => 'no-color-' + MEM.slug(w), all = () => MEM.list('lessons').filter(e => e.color);
export function learn(text) {
  const h = hear(text); for (const w of h.back) if (MEM.get('lessons', name(w))) MEM.remove('lessons', name(w));
  for (const w of h.out) if (!MEM.get('lessons', name(w))) MEM.put('lessons', name(w), { title: `Never offer ${w} for titles or graphics: they said "${(String(text).split(/[.,;!?\n]/).find(x => x.toLowerCase().includes(w)) || w).trim().slice(0, 100)}"`, when: 'colors', tags: ['colors'], count: 1, color: w }, {}, { big: true });
  return h;
}
// the names of colors that are never offered, and the words they used for them
export const unwanted = () => [...new Set(all().flatMap(e => WORDS[e.color] || []))];
export const words = () => all().map(e => e.color);
