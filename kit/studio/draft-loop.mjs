// The person sees their storyboard when they ask, and is told what is being fixed while the agent drafts. In Loop 4d the agent made 21 drafts in about 35
// minutes, fixing one flag at a time, and the person asked twice ("show me the storyboard when you can", "just show me the storyboard how it is right now")
// while each new draft took the storyboard away again. Now:
// - asked to see it: Studio shows it at the end of the next draft (a line in the chat says it is there), and the agent's next draft waits for what they say.
//   Asked while no draft runs: the agent shows it first, the draft waits.
// - three drafts with no word to the person: the fourth waits until the agent says in one line what it is fixing, and it fixes all it can in one draft.
// A message that asks for the draft and the storyboard at once ("make it and show me the storyboard") is for the draft it asks for: it shows that one.
// In: the session (its chat, and the drafts that ended, kept in boardLoop)
// Out: asked(s) the message that asks to see it, or null; ended(s) when a draft is done: the line for the chat when it is shown, or null; wait(s) why the
//      agent's next draft waits, or null
export const MOST = 3;
const ASK = /\b(show|see|send|give|let me (see|look))\b[^.?!\n]{0,40}\b(storyboard|board|draft|cards?|it|what you (have|got)|where (it|you) (is|are))\b|\b(how|as) it is (right )?now\b/i;
const ms = v => (typeof v === 'number' ? v : Date.parse(v) || 0);
const loop = s => { const b = (s || {}).boardLoop; return b && b.job === s.job ? b : { job: s.job, ends: [], shown: null }; };
const theirs = s => (s.chat || []).filter(m => m.role === 'user');
// the last message of theirs that asks to see the storyboard, after it was last shown
export function asked(s) {
  const b = loop(s), since = b.shown ? b.shown.at : 0;
  return [...theirs(s)].reverse().find(m => ms(m.at) > since && ASK.test(String(m.text || ''))) || null;
}
// a draft is done: count it, and show the storyboard when they asked for it
export function ended(s, now = Date.now()) {
  const b = loop(s), m = asked(s); b.ends = [...b.ends, now].slice(-40); s.boardLoop = b;
  if (!m) return null;
  b.shown = { at: now, message: m.id }; return `Your storyboard is ready on the right, as it is now, as you asked. Tell me what you want changed on any card.`;
}
export function wait(s) {
  const b = loop(s), m = asked(s), drafted = b.ends.length > 0, last = b.ends.length ? b.ends[b.ends.length - 1] : 0;
  // they asked while the storyboard was there: it is shown before anything else, as it is
  if (m && drafted && last < ms(m.at) && !theirs(s).some(x => ms(x.at) > ms(m.at))) return `They asked to see the storyboard as it is now (message ${m.id}). Show it to them first, as it is: tell them in one line it is on the right and walk them through the cards. Draft again after they answer.`;
  if (b.shown && !theirs(s).some(x => ms(x.at) > b.shown.at)) return `Studio showed them the storyboard at the end of the last draft, as they asked (message ${b.shown.message}). Wait for what they say about it before you draft again.`;
  // drafts since the agent last told them anything
  const told = Math.max(0, ...(s.chat || []).filter(x => x.role === 'assistant' && x.kind !== 'action' && x.from !== 'studio').map(x => ms(x.at))), n = b.ends.filter(t => t > told).length;
  if (n >= MOST) return `${n} drafts since you last told them anything. Tell them in one line what you are fixing now (studio_reply), and fix everything you can in one draft, then draft.`;
  return null;
}
