// A B-roll shot stays on the words it was put on. In Loop 4d "trim the pauses" moved every word after them, and the elk and the Skool page kept their old
// spots and seconds: both slid off "fly fishing cod" and "AIgent Academy", and the agent moved them back by hand and drafted again. Now a shot keeps the words
// said where it comes in (three of them, which time they are said, and how far after the first it starts), and after a new cut it moves to where those words
// are now, on whatever spot holds them.
// In: a slot ({ at, ... } on the reel's clock), the words of the draft ([{ start, end, word }] on that clock, kit/spoken.cjs timeline), and its spots
//     ([{ n, start, end }])
// Out: mark() the words a shot is put on, or null; follow() the slots on the spots where their words are now, and the ones that moved
const bare = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), r2 = x => +(+x).toFixed(2);
const LEN = 3; // words that say where a shot is: enough to find it again, few enough to survive a trim
// the words said where it comes in: the first that starts at it or after (a shot comes in as a word is said), else the last before it
export function mark(slot, words = []) {
  const W = words.filter(w => bare(w.word)), i = W.findIndex(w => w.start >= +slot.at - 0.15), k = i >= 0 ? i : W.length - 1; if (k < 0 || slot.at == null) return null;
  const say = W.slice(k, k + LEN).map(w => bare(w.word)), nth = W.slice(0, k).filter((w, j) => say.every((x, q) => W[j + q] && bare(W[j + q].word) === x)).length + 1;
  return { say: say.join(' '), nth, delta: r2(+slot.at - W[k].start) };
}
// where those words are said now: the start of the first of them, or null
function find(words, { say, nth }) {
  const W = words.filter(w => bare(w.word)), S = String(say).split(' '); let seen = 0;
  for (let j = 0; j + S.length <= W.length; j++) if (S.every((x, q) => bare(W[j + q].word) === x) && ++seen === nth) return W[j].start;
  return null;
}
// slots: { [spot n]: slot }. A shot whose words are on another spot now moves there with its seconds, unless a shot is there already; one whose words are gone stays
export function follow(slots = {}, beats = [], words = []) {
  const out = { ...slots }, moved = [];
  for (const [k, sl] of Object.entries(slots)) {
    if (!sl || !sl.anchor || sl.at == null) continue; const t = find(words, sl.anchor); if (t == null) continue;
    const at = r2(t + (+sl.anchor.delta || 0)), b = beats.find(x => at >= x.start && at < x.end); if (!b || Math.abs(at - +sl.at) < 0.05 && +k === b.n) continue;
    if (+k !== b.n && out[b.n] && out[b.n] !== sl) continue;
    delete out[k]; out[b.n] = { ...sl, at, offset: r2(at - b.start) }; moved.push({ from: +k, to: b.n, at, was: +sl.at, say: sl.anchor.say });
  }
  return { slots: out, moved };
}
