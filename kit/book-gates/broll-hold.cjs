// Measures inserts against frame-counted reference holds and extends short shots in available space.
// In: a B-roll shot, planned beats or the assembled timeline, and its available output duration
// Out: minimum hold in seconds, located findings and non-destructive timing edits
'use strict';
const {insertSamples} = require('./precedence.json');
const {duration,beatType} = require('./scope.cjs');
const floor = role => Math.floor(100 * Math.min(...insertSamples.flatMap(s =>
  s[role].map(([first,after]) => (after-first)/s.fps)))) / 100;
const min = floor('ordinary'), payoffMin = floor('payoff');
function hero(b) {
  const roles = [b,b.broll].filter(item => item && typeof item === 'object');
  if (roles.some(r => ['hero-broll','payoff'].includes(beatType(r)) || r.moments?.some(m => ['reveal','payoff','hero-broll'].includes(m)))) return true;
  return [b.broll,b.shot,b.brief?.shot].some(label => typeof label === 'string' &&
    /\b(?:hero[ -]?(?:shot|insert|b-?roll)|payoff)\b/i.test(label));
}
const r3 = x => +x.toFixed(3);
const panelCards = caps => (caps?.flips || []).filter(f => f?.slot != null && f.src);
const placed = s => !s.skip && !['skipped','needs'].includes(s.state);
function brollHold(shot) {
  const need = hero(shot) ? payoffMin : min;
  return {min,payoffMin,need,ok:duration(shot)+1e-8 >= need};
}
function annotate(shot, beat) {
  return {...shot,beatType:hero(shot) || beat && hero(beat) ? 'hero-broll' : 'broll'};
}
function shotsOf(plan = {}, measured) {
  const beats = plan.beats || [];
  const list = measured ?? plan.timeline?.broll ?? plan.inserts ?? plan.broll;
  if (Array.isArray(list)) return list
    .filter(placed).map((s,i) => {
      const start = +(s.at ?? s.start);
      return {...annotate(s,beats.find(b => b.start <= start && b.end > start)),key:s.key || 'insert-'+(i+1),at:start};
    });
  return beats.filter(b => b.broll).map(b => {
    const s = typeof b.broll === 'object' ? b.broll : b.brollTiming || {at:b.start,dur:b.end-b.start};
    return {...annotate(s,b),key:'beat-'+b.n+'/broll',at:+(s.at ?? s.start ?? b.start)};
  });
}
function findings(plan) {
  return shotsOf(plan).flatMap(s => {
    const held = duration(s), {need,ok} = brollHold(s);
    if (ok) return [];
    const rule = hero(s) ? 'broll-payoff-hold' : 'broll-min-hold';
    return [{check:'broll-hold',drift:rule,at:s.at,end:r3(s.at+held),
      what:(hero(s) ? 'The payoff insert' : 'The insert')+' is visible for '+r3(held)+' s. It needs '+need+' s.',
      fix:'Retime the same shot to hold for at least '+need+' s. If the clip or timeline is too short, report the available room.'}];
  });
}
// Change the duration only when the complete floor fits. A camera cut under a full insert is fine.
// A following insert, locked interval, exhausted source or end of the reel is a real constraint.
function retime(shots, total, {limit = () => Infinity, locked = () => false, context = () => ({}), obstacles = []} = {}) {
  const edits = [], visible = shots.filter(s => !s.skip);
  const start = s => +(s.at ?? s.start);
  const ordered = [...visible,...obstacles.filter(s => !s.skip)].sort((a,b) => start(a)-start(b));
  for (const s of visible) {
    const at = start(s), beat = context(s) || {}, annotated = annotate(s,beat), {ok,need} = brollHold(annotated);
    if (ok || !Number.isFinite(at) || at < 0) continue;
    const i = ordered.indexOf(s), previous = ordered[i-1], next = ordered[i+1];
    const left = previous ? start(previous)+duration(previous) : 0;
    const right = Math.min(total,next ? start(next) : Infinity);
    // Prefer the authored onset. If the far edge is occupied, borrow unused time from
    // the same spoken beat. A reference slot or an explicit word anchor keeps its cue.
    const from = r3(Math.min(at,right-need));
    if (from < at && (s.slot != null || s.anchor || !Number.isFinite(beat.start) || from < beat.start)) continue;
    if (from+1e-8 < left || locked(from,Math.max(at+duration(s),from+need)) || limit(s)+1e-8 < need) continue;
    if (s.at != null) s.at = from;
    if (s.start != null) s.start = from;
    if (s.end != null) s.end = r3(from+need);
    if (s.dur != null || s.end == null) s.dur = need;
    if (s.duration != null) s.duration = need;
    if (s.seconds != null) s.seconds = need;
    edits.push('Retimed the '+(hero(annotated) ? 'payoff ' : '')+'insert at '+from+' s to hold for '+need+' s.');
  }
  return edits;
}
function planHolds(plan) {
  const beats = plan.beats || [];
  if (!beats.length || plan.timeline?.broll?.length) return;
  const shots = [], owners = new Map();
  const inserts = plan.inserts || (Array.isArray(plan.broll) ? plan.broll : null);
  if (inserts) {
    shots.push(...inserts.filter(placed));
  } else {
    for (const b of beats.filter(b => b.broll)) {
      const s = typeof b.broll === 'object' ? b.broll : (b.brollTiming ??= {at:b.start,dur:b.end-b.start});
      if (s.at == null && s.start == null) s.at = b.start;
      owners.set(s,b); shots.push(s);
    }
  }
  retime(shots,beats.at(-1).end,{context:s => owners.get(s) || beats.find(b => b.start <= (s.at ?? s.start) && b.end > (s.at ?? s.start))});
}
// Normalize both filmed cutaways and the filled panel cards that render via captions.
function onTimeline(cut,caps,beats,total) {
  const inserts = (cut.inserts || []).filter(s => !s.skip);
  const shots = [...inserts,...panelCards(caps)], counts = new Map();
  return shots.map((s,i) => {
    const at = +(s.at ?? s.start);
    const beat = beats.find(b => b.start <= at && b.end > at);
    const stop = Math.min(total,at+duration(s));
    const covers = i < inserts.length ? inserts.slice(i+1).filter(n => (!n.place || n.place === 'full') && +n.at < stop && +n.at+duration(n) > at) : [];
    let cursor = at, visibleAt = at, longest = 0;
    for (const n of covers.sort((a,b) => a.at-b.at)) {
      if (n.at-cursor > longest) { longest = n.at-cursor; visibleAt = cursor; }
      cursor = Math.max(cursor,+n.at+duration(n));
    }
    if (stop-cursor > longest) { longest = stop-cursor; visibleAt = cursor; }
    const dur = r3(longest);
    const key = 'insert/'+at, repeat = counts.get(key) || 0;
    counts.set(key,repeat+1);
    return {at,dur,...(visibleAt !== at ? {visibleAt:r3(visibleAt)} : {}),key:repeat ? key+'/'+repeat : key,beatType:annotate(s,beat).beatType};
  });
}
module.exports = {brollHold,annotate,shotsOf,findings,retime,planHolds,onTimeline,panelCards};
