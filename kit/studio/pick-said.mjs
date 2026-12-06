// What the person said about an effect they picked off the list, right after its number: "1 but only 2 or 3 words at a time and never lime, 3, 4, 5, 8"
// (lap5e). Their words go with the pick (kit/studio/ref-effects.mjs answer), and the most words it may have on screen at a time is read out of them, so
// the plan follows it (kit/studio/ref-clusters.mjs): a busy reel's word piles become a few words at a time, and are not asked for on more lines.
// In: the person's message, the numbers they picked
// Out: { [n]: { said, words } } for each number they said something after (words: the most they allow at a time, when they said one)
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }, num = v => +v || NUM[String(v).toLowerCase()];
const COUNT = /\b(\d+|one|two|three|four|five|six)\s*(?:(?:or|to|-)\s*(\d+|one|two|three|four|five|six)\s*)?words?\b/gi;
export function saidOf(text, nums = []) {
  const out = {};
  // the list is numbers between commas: what follows a number up to the next comma is about it (the 2 and the 3 of "2 or 3 words" are no picks)
  for (const part of String(text || '').split(/[,;]|\band\s+(?=\d+\s*(?:[,;.]|$))/)) {
    const m = /^\s*(?:number\s+)?(\d+)\b(.*)$/i.exec(part); if (!m || !nums.includes(+m[1])) continue;
    const said = m[2].split(/[.!?](?:\s|$)/)[0].trim(); if (!said) continue;
    const w = [...said.matchAll(COUNT)].map(x => Math.max(...[x[1], x[2]].filter(Boolean).map(num)));
    out[+m[1]] = { said, ...(w.length ? { words: Math.min(...w) } : {}) };
  }
  return out;
}
