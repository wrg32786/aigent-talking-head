// What the person picked stays in the video until they say otherwise. In Loop 4c the agent took out the line behind the head and the slow camera
// move, both picked by number from the list, to get round a preview that would not build, and said so afterwards.
// In: the session (what they picked from their references), the word edits as they are saved and as they would be, and the id of a chat message
// Out: nothing when every picked thing the saved edits carry is still carried, or when that message is theirs and came after they picked.
//      Else it throws, naming what would go, so the agent asks first
//   carried(edits)                        the catalog ids a set of word edits puts in the video
//   taken(s, before, after)               [{ id, description }] of what they picked that the change takes out
//   guard(s, before, after, message)      kit/studio/memory-tools.mjs calls it before word edits are saved
//   guardPicks(s, patch, message)         kit/mcp.mjs calls it before a pick is cleared or denied, or the list of what to use is sent again with less on it
import { personSaid } from './core.mjs';
import { chosen } from './ref-effects.mjs';

const list = v => (Array.isArray(v) ? v : v ? [v] : []);
export const carried = E => new Set([
  ...list((E || {}).titles).flatMap(t => [...list(t.effect), ...(t.layer === 'behind' || list(t.words).some(w => w.layer === 'behind') ? ['titleLayer:behind'] : []), ...(t.hero || t.key ? ['titleStyle:hero-word'] : [])]), // a shadow is on every title by itself, so leaving the word out takes nothing away
  ...list((E || {}).effects).map(e => 'effect:' + e.effect), ...list((E || {}).graphics).map(g => 'graphic:' + g.graphic), ...list((E || {}).cuts).filter(c => c.transition).map(c => 'transition:' + c.transition),
  ...((E || {}).density ? ['titleDensity:' + E.density] : []),
]);
export function taken(s, before, after) {
  const c = chosen(s); if (!c) return []; const was = carried(before), now = carried(after), seen = new Set();
  return c.use.filter(e => e.status !== 'missing' && was.has(e.studio_effect) && !now.has(e.studio_effect) && !seen.has(e.studio_effect) && seen.add(e.studio_effect)).map(e => ({ id: e.studio_effect, description: e.description }));
}
// gone: [{ description }]. A message of theirs from after they picked lets it through
function refuse(s, gone, message) {
  if (!gone.length) return; if (message != null) { personSaid(s, message, (chosen(s) || {}).at || 0, 'they picked it'); return; }
  throw Object.assign(new Error(`They picked this, and the change takes it out of the video: ${gone.map(e => `"${String(e.description).replace(/[.\s]+$/, '')}"`).join('; ')}. Ask them first, in plain words and with the reason. When they say yes, send it again with theySaid: the id of their message. To get round something that fails, never: say what fails.`), { code: 409 });
}
export const guard = (s, before, after, message) => refuse(s, taken(s, before, after), message);
// the same for a pick that was switched on with their choice and is cleared or denied in the menu (patch: what studio_set_selections was sent)
export function guardPicks(s, patch, message) {
  const c = chosen(s), p = (patch || {}).picks || {}; if (!c) return; const mine = new Set(c.picks || []), again = (((patch || {}).reference || {}).effects || {}).use;
  // the list of what to use from their reels, sent again with something of theirs left off it (in Loop 4c: the word clusters of the first reel). Two reels
  // can have an effect of the same id, so one that names its reel keeps only that reel's
  const off = Array.isArray(again) ? c.use.filter(e => e.status !== 'missing' && !again.some(u => u && u.id === e.id && (u.ref == null || u.ref === e.ref))) : [];
  refuse(s, [...off, ...c.use.filter(e => mine.has(e.studio_effect) && ((patch || {}).clearPicks || ['clear', 'deny'].includes(p[e.studio_effect])))], message ?? (off.length ? ((patch || {}).reference || {}).message : undefined));
}
