// Keep the first row of a built list on screen continuously from its planned frame.
// In: planned title fires, resolved caption flips and the cut's frame clock.
// Out: duplicate-row warnings, one anchored list in the draft, and a judge row.
'use strict';
const BL = require('./built-list.cjs');
const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const first = text => norm(String(text || '').split('|')[0]);
const near = 6;
function duplicates(titles) {
  const sorted = titles.filter(t => t.mode === 7).sort((a, b) => a.start - b.start);
  return sorted.flatMap((title, i) => {
    const row = title.build === 'built-list' ? norm(BL.rows(title.text)[0]?.join(' ')) : first(title.text);
    if (!row) return [];
    const previous = sorted.slice(0, i).reverse().find(t => title.start - t.start <= near &&
      (first(t.text) === row || (title.build === 'built-list' && norm(t.key) === row && String(t.text).split('|').some(line => norm(line) === row))));
    return previous ? [{ previous, title, row }] : [];
  });
}
const warning = row => `Two nearby titles start with “${row}”. Keep the list in one title.`;
function judge(flips) {
  const at = duplicates(flips).map(({title, row}) => ({at: title.start, what: warning(row)}));
  return {id: 'repeated title row', ok: !at.length, ours: at.length, at, fix: 'Keep the first row up as the later items join.'};
}
// Old plans described the frame in the reason on the separate first-row fire.
function anchorOf(fire) {
  if (fire.fields?.anchor != null) return fire.fields.anchor;
  if (/\b(?:on|at|from) the (?:hard )?cut\b/i.test(fire.why)) return 'cut';
  if (/\bfirst (?:[\w-]+ ){0,3}frame\b|\bstart of (?:the |this )?take\b/i.test(fire.why)) return 'take';
}
function restoreAnchors(titles, build) {
  if (!titles.some(t => [].concat(t.effect).includes('titleBuild:built-list'))) return;
  const plan = require('./plan-fidelity/index.cjs').planOf(build);
  const fires = (plan?.beats || []).flatMap(b => b.fires || []);
  for (const title of titles) {
    const fire = fires.find(f => f.say === title.say && (f.nth || 1) === (title.nth || 1) &&
      anchorOf(f) != null && (!f.fields?.text || norm(f.fields.text) === norm(title.text)));
    if (fire && title.anchor == null) {
      title.anchor = anchorOf(fire);
      if (fire.fields?.anchorSay) title.anchorSay = fire.fields.anchorSay;
    }
  }
}
function checkPlan(beats, {repair = false} = {}) {
  const titles = beats.flatMap(b => {
    const fires = (b.fires || []).filter(f => /^title(?:Build|Style|Effect):/.test(f.id));
    return [...new Set(fires.map(f => f.say))].map(say => {
      const same = fires.filter(f => f.say === say), fields = Object.assign({}, ...same.map(f => f.fields));
      const words = norm(b.said).split(' '), phrase = norm(say).split(' ');
      const index = same[0].at ?? words.findIndex((_, i) => phrase.every((w, j) => words[i + j] === w));
      // Fires store a word index, not seconds. A pre-draft beat has just its time bounds.
      const start = b.start + (b.end - b.start) * Math.max(0, index) / words.length;
      return {mode: 7, text: fields.text || say, start, beat: b, fires: same,
        build: same.some(f => f.id === 'titleBuild:built-list') ? 'built-list' : null};
    });
  });
  const repeats = duplicates(titles);
  if (repair) for (const {previous, title, row} of repeats) {
    const anchor = previous.fires.map(anchorOf).find(a => a != null);
    if (title.build !== 'built-list' || previous.build === 'built-list' || norm(previous.text) !== row || anchor == null) continue;
    // Keep the earlier cue even when another cut falls before the spoken list.
    for (const f of title.fires) f.fields = {...f.fields, anchor, anchorSay: previous.fires[0].say};
    const beat = previous.beat;
    beat.fires = beat.fires.filter(f => !previous.fires.includes(f));
    if (!beat.fires.length) beat.plain = 'Spoken lead-in in the small captions.';
  }
  return repeats.map(({row}) => ({rule: 'repeated title row', why: warning(row)}));
}
function repair(caps, clock, log, words = [], find) {
  const pairs = duplicates(caps.flips);
  for (const list of caps.flips.filter(t => t.build === 'built-list')) {
    const pair = pairs.find(p => p.title === list);
    const lead = pair?.previous;
    const merge = lead && lead.build !== 'built-list' && (norm(lead.text) === pair.row || norm(lead.key) === pair.row);
    const anchor = list.anchor ?? (merge ? lead.anchor : undefined);
    if (!merge && anchor == null) continue;
    let from = merge ? lead.start : list.start;
    if (list.anchorSay && find) {
      for (let nth = 1; ; nth++) {
        const hit = find(words, list.anchorSay, nth);
        if (!hit || hit.start > list.start) break;
        from = hit.start;
      }
    }
    const edge = clock.filter(c => c.at <= from + .001 && (anchor === 'cut' || c.take)).at(-1);
    const fixed = Number.isInteger(anchor) ? require('./word-onset/index.cjs').show(anchor / 24) : null;
    list.start = fixed ?? (anchor != null && edge ? edge.at : from);
    if (list.start >= list.end) {
      log.push(`WARNING: list start at ${list.start} s falls after its last item; keeping its spoken start`);
      list.start = from;
    }
    list.firstRowAt = list.start;
    list.flicker = false;
    if (merge) caps.flips = caps.flips.filter(t => t !== lead);
    log.push(`list: the first row stays from ${list.start} s as the later rows join`);
  }
  caps.flips.sort((a, b) => a.start - b.start || a.mode - b.mode);
}
module.exports = { anchorOf, restoreAnchors, checkPlan, repair, judge };
