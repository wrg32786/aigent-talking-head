// Keep one small leading word from appearing on its own before a pile's hero.
// In: laid-out tokens with their final size, starts and ends (including word edits and split piles).
// Out: intervals to omit before the hero and adjusted entrance starts. The hero keeps its spoken onset.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.PileLead = make(); })(this, () => {
  function group(words, end) {
    const placed = words.filter(w => w.a < Math.min(end, w.z));
    const heroes = placed.filter(w => w.key);
    if (!heroes.length) return [];
    const first = Math.min(...heroes.map(w => w.a));
    const lead = placed.filter(w => w.a < first);
    if (!lead.length) return [];

    const bigSize = Math.max(...heroes.filter(w => w.a === first).map(w => w.size));
    const changes = [...new Set([first, ...lead.flatMap(w => [w.a, Math.min(w.z, first)])])].sort((a,b) => a-b);
    const quiet = [];
    for (let i = 0; i + 1 < changes.length; i++) {
      const at = changes[i], next = changes[i + 1];
      const up = lead.filter(w => w.a <= at && at < w.z);
      if (up.length !== 1) continue;
      const w = up[0];
      // A second large word in a mixed pile can introduce it; pinned list rows are one such case.
      if (w.size >= bigSize * .75) continue;
      quiet.push([at, next]);
      if (w.a === at) w.a = next; // both words now animate in together
    }
    return quiet;
  }
  return { group };
});
