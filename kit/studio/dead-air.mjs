// Dead air: a second or more with nobody talking, where a take ends or between two words. After a draft Studio says where it is, once, in plain words, and offers
// to take it out. Loop 4c had two seconds of it after each of the first two takes, and the person heard of it at the very end, when they had stopped reading.
// In: the session, and the storyboard of its draft (the pauses of each card, and where the shots meet)
// Out: the pauses of a second or more, with where each one is; and the note for the chat, or null when there are none or these were said already
export const LONG = 1;
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, list = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
// [{ card, at, seconds, where: 'takes' | 'words' }]: a pause with a cut in it is where a take ends
export function gaps(board) {
  const seams = ((board || {}).seams || []).map(x => +x.at);
  return ((board || {}).cards || []).flatMap(c => (c.deadAir || []).filter(g => g.seconds >= LONG && g.at > 0.05).map(g => ({ card: c.n, at: g.at, seconds: g.seconds, where: seams.some(t => t >= g.at - 0.05 && t <= g.at + g.seconds + 0.05) ? 'takes' : 'words' })));
}
// said once for the pauses there are, and again only when they are others
export function note(s, board) {
  const l = gaps(board), sig = l.map(g => `${g.at.toFixed(1)}:${g.seconds.toFixed(1)}`).join(); if (sig === (s.deadAirTold || '')) return null; s.deadAirTold = sig; if (!l.length) return null;
  const takes = l.every(g => g.where === 'takes'), one = g => `${g.seconds.toFixed(1)} s at ${clock(g.at)}${!takes && g.where === 'takes' ? ' (where a take ends)' : ''}`, end = takes ? `, where ${l.length > 1 ? 'takes end' : 'a take ends'}` : '';
  return l.length === 1 ? `There is a pause of ${l[0].seconds.toFixed(1)} seconds with nobody talking at ${clock(l[0].at)}${end}. Want it trimmed? Say "trim the pause" and it comes out. Your words stay whole.`
    : `There are ${l.length} pauses of a second or more with nobody talking: ${list(l.slice(0, 6).map(one))}${l.length > 6 ? ', and more' : ''}${end}. Want them trimmed? Say "trim the pauses" and they come out. Your words stay whole.`;
}
