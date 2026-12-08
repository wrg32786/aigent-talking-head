// The titles of a video are the ones in the plan the person said yes to, and no others. In Loop 4c BACK HERE came up on card 4: a brush title the draft had made
// by itself from the look it copied, in no plan. With a plan that is signed off the draft makes no title of its own, and a title an edit puts on words where the
// plan has none is named on the storyboard until they are asked. It runs in the draft (kit/word-edits.cjs) and, as a check of every frame, in the overlay's page
// (kit/word-checks.mjs).
// In: the folder of the video (the plan and their yes are in notes.json, kit/studio/notes.mjs) and of its draft, what is said with its times, and the captions of a draft
// Out: the captions without the titles nobody planned, "unplanned" on a title that stands where the plan has none; and a flag for each of those that is on screen
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.PlannedTitles = make(); })(this, () => {
  const TITLE = 7, text = f => String(f.text).replace(/\|/g, ' '), FIX = 'Take it out. If they want it, plan it and wait for their yes (studio_plan_video), or when they asked for it themselves put asked: the id of their message on it.';
  // the plan they said yes to, or null: no plan, or one that is waiting for their answer. Only runs in Node
  function signed(jobDir) { try { const p = JSON.parse(require('fs').readFileSync(require('path').join(jobDir, 'notes.json'), 'utf8')).plan; return p && (p.authored || p.ok != null) ? p : null; } catch { return null; } }
  // where the plan has a title: [[start, end]] on the clock of this cut. find: kit/word-edits.cjs find. A phrase that is not said like that any more (the
  // transcript was put right since) counts for the whole of its line, so no title is called unplanned because a word changed
  function where(plan, words, find) {
    const out = []; for (const b of plan.beats || []) for (const f of b.fires || []) if (/^(title\w*|entrance|learned):/.test(f.id)) { let n = 0; for (let k = 1; k < 20; k++) { const w = find(words, f.say, k); if (!w) break; out.push([w.start, w.end]); n++; } if (!n && b.end > b.start) out.push([+b.start, +b.end]); }
    return out;
  }
  // caps: changed in place. density: the edits ask for words on screen all the time (then the piles are theirs). Returns the titles that went, or null with no signed plan
  function only(caps, { jobDir, build, words = [], find, density } = {}, log = []) {
    // a remake has the titles of its reel where the reel has them: those are its plan, and they stay (kit/look.cjs knows which kind of draft this is)
    const remake = build && ((require('./look.cjs').kept(build) || {}).mode === 'recreate'), plan = remake ? null : signed(jobDir); if (!plan) { for (const f of caps.flips || []) delete f.unplanned; return null; }
    // what an edit, the person's own hand or the call to action put there stays. The rest was made by the draft
    const kept = f => f.mode !== TITLE || f.wordEdit || f.pinned || f.cardEdit || (!plan.authored && f.made === 'cta'), gone = (caps.flips || []).filter(f => !kept(f)); caps.flips = (caps.flips || []).filter(kept);
    if (!density) delete caps.density; // words on screen all the time are planned too, or they are not there
    const at = where(plan, words, find), planned = f => f.asked != null || at.some(([a, b]) => f.start < b + 0.05 && f.end > a - 0.05);
    for (const f of caps.flips) if (f.mode === TITLE && f.wordEdit && !planned(f)) f.unplanned = true; else delete f.unplanned;
    if (gone.length) log.push(`titles: ${gone.length} that the draft made by itself ${gone.length === 1 ? 'is' : 'are'} left out, the plan they said yes to has none there (${gone.slice(0, 4).map(f => `"${text(f)}" at ${f.start}s`).join(', ')}${gone.length > 4 ? ', ...' : ''})`);
    return gone;
  }
  // the check of every frame. flips: captions.js flips
  function start({ fps = 24, flips = [] } = {}) {
    const bad = new Map((flips || []).filter(f => f && f.mode === TITLE && f.unplanned).map(f => [f.start, { f, n: 0, at: null, to: null }]));
    function frame(n, t, L) { const up = new Set(); for (const q of L) { const b = q.kind === 'title' && q.alpha >= 0.35 ? bad.get(q.start) : null; if (b && !up.has(b)) { up.add(b); b.n++; if (b.at == null) b.at = t; b.to = t; } } }
    const end = () => [...bad.values()].filter(b => b.n / fps >= 0.15).map(b => ({ check: 'unplanned', at: +b.at.toFixed(2), end: +b.to.toFixed(2), words: text(b.f).split(/\s+/).filter(Boolean), what: `the title "${text(b.f)}" is not in the plan they said yes to`, fix: FIX, start: b.f.start }));
    return { frame, end };
  }
  return { signed, where, only, start, FIX };
});
