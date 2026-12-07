// A built list reserves all its rows before the first item appears. The whole row joins on its item's onset.
// In: the displayed items with optional | row breaks, and their word tokens on the reel clock.
// Out: rows for the existing title typesetter and their synchronized start times.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.BuiltList = make(); })(this, () => {
  function rows(text) {
    const s = String(text).trim();
    const parts = s.includes('|') ? s.split('|') : s.includes(',') ? s.split(',') : s.split(/\s+/);
    return parts.map(p => p.trim().split(/\s+/).filter(Boolean)).filter(r => r.length);
  }
  function time(rows, opening = false, firstRowAt, onsets) {
    for (const [index,row] of rows.entries()) {
      const item = row.find(w => !/^(and|or)$/i.test(w.txt)) || row[0];
      const onset=onsets?.[index] ?? item.a;
      const start = index===0 ? (firstRowAt ?? (opening ? 0 : onset)) : onset;
      for (const word of row) word.a = start;
    }
  }
  // Older drafts pinned the rows as individual pile words, all on one vertical axis.
  // Leave their coordinates and delays in place and use the list ink for uncolored rows.
  function pinned(text, each = []) {
    if (!text.includes('|')) return false;
    const lines = rows(text);
    return lines.length > 1 && lines.length === each.length && lines.every((line, i) => {
      const anchor = each[i].at;
      return line.length === 1 && each[i].i === i && Array.isArray(anchor) &&
        (!i || (Math.abs(anchor[0] - each[0].at[0]) < .001 && anchor[1] > each[i - 1].at[1]));
    });
  }
  const pile = id => /^titleBuild:(pile|cluster)$/.test(id);
  function spatial(title, picked) {
    const count = rows(title.text).length;
    return title.build === 'built-list' && title.listLayout !== 'column' &&
      (picked || title.listLayout === 'zones') && count >= 2 && count <= 4;
  }
  return { rows, time, pinned, pile, spatial };
});
