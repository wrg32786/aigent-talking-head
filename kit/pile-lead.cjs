// Keep a pile's small words together as the title arrives and clears.
// In: laid-out tokens with their final size, starts and ends (including word edits and split piles).
// Out: a shared exit before placing the pile, then adjusted entrance starts and quiet intervals after placement.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.PileLead = make(); })(this, () => {
  const large = .75; // the same size boundary on entrance and exit
  function shareExit(words, end, sizeOf) {
    const up = words.filter(w => w.a < Math.min(end, w.z));
    const heroes = up.filter(w => w.key);
    if (!heroes.length) return;
    const bigSize = Math.max(...heroes.map(sizeOf));
    const partners = up.filter(w => !w.key && sizeOf(w) < bigSize * large);
    if (!partners.length) return;
    const heroEnd = Math.max(...heroes.map(w => w.z));
    // An untimed partner takes the hero's hold. A word arriving later still gets its turn.
    const holds = partners.filter(w => w.e?.stay || w.a >= heroEnd);
    const clear = Math.max(heroEnd, ...holds.map(w => w.z));
    for (const w of [...heroes, ...partners]) w.z = clear;
  }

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
      if (w.size >= bigSize * large) continue;
      quiet.push([at, next]);
      if (w.a === at) w.a = next; // both words now animate in together
    }
    return quiet;
  }
  return { group, shareExit };
});
