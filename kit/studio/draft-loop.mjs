// The person sees their storyboard when they ask, and is told what is being fixed while the agent drafts. In Loop 4d the agent made 21 drafts in about 35
// minutes, fixing one flag at a time, and the person asked twice ("show me the storyboard when you can", "just show me the storyboard how it is right now")
// while each new draft took the storyboard away again. Now:
// - asked to see it: Studio shows it at the end of the next draft (a line in the chat says it is there), and the agent's next draft waits for what they say.
//   Asked while no draft runs: the agent shows it first, the draft waits.
// - every draft is shown, one draft for each go (owner, 13:49; lap2: seven drafts in eight minutes after one go, none shown): the agent's next draft waits until
//   it has shown the last one (a word to the person since it ended) and the person has written since (kit/plan-fidelity silent). What Studio puts right by
//   itself after a draft (kit/plan-fidelity fix) is no draft of the agent's.
// A message that asks for the draft and the storyboard at once ("make it and show me the storyboard") is for the draft it asks for: it shows that one.
// - they ask to hold off ("please hold off on changes", "don't change anything yet", "stop", Loop 4e): no draft, quick preview or render of the agent's until they
//   say go ("go ahead", "fix all three", "yes, do the split"). A question, a thank-you or "I'll come back to it" after it keeps the hold. The agent's tools
//   that change the edit are refused meanwhile too (kit/studio/state-read.mjs holdErr), and a draft of the agent's that waits for the take's words does not
//   start by itself when the words come in (server.mjs draftIfWaiting).
// In: the session (its chat, and the drafts that ended, kept in boardLoop)
// Out: asked(s) the message that asks to see it, or null; ended(s) when a draft is done: the line for the chat when it is shown, or null; wait(s) why the
//      agent's next draft waits, or null; held(s) why nothing may change now (they asked to hold off), or null
import { createRequire } from 'module';
const PFI = createRequire(import.meta.url)('../plan-fidelity/index.cjs');
export const MOST = 1; // drafts of the agent's in a row with no word from the person (kit/plan-fidelity silent)
// "hold on", "hold up" and "hold it" hold only said on their own ("hold on, let me check", "hold it!"): "hold it a bit longer" and "hold on the logo for two seconds" are edits
const HOLD = /\b(?:hold (?:off|for now)|hold (?:on|up|it)(?:\s+(?:a (?:sec|second|minute|moment)|right there|for now|please))?(?=\s*(?:[-.,!?;:]|$|(?:let me|i|wait|don'?t|do not)\b))|(?:don'?t|do not) (?:change|touch|redo|draft) (?:any ?thing|any more|it)|no more changes|stop (?:changing|drafting|editing|making changes)|leave it (?:as it is|for now)|wait (?:for me|a (?:sec|second|minute|moment))|i'?ll (?:come|be|get) back|i will (?:come|be|get) back)\b/i;
// a bare stop as a sentence of its own ("stop", "stop!", "please stop", "ok stop, why is it tiny"); "stop the music at 0:12" is an edit, not a hold
const STOP = /(?:^|[.!?]\s+)(?:(?:ok|okay|wait|no|please)[,!]?\s+)?stop(?:\s+(?:it|that|now|please|there|for now|everything|right there))?\s*(?:[.!,;:-]|$)/i;
const holds = t => HOLD.test(t) || STOP.test(t);
const GO = /\b(?:go ahead|go for it|carry on|you can (?:go|start|change|draft|make|fix|do)|do it|fix (?:it|them|that|those|these|all|the|this)|make (?:it|the|them|that)|change (?:it|the|them|that)|try (?:it|again|that)|redo (?:it|the|that)|start over)\b/i;
const START = /^\s*(?:go|yes|yep|yeah|sure|ok(?:ay)?|alright|all right|please do|sounds good|perfect|great)\b/i;
// a go: not a hold itself, and a go word, or (with no question in it) a yes or a change they ask for
const goes = t => !holds(t) && (GO.test(t) || (!t.includes('?') && (START.test(t) || CHANGE.test(t))));
export function held(s) {
  const mine = theirs(s), i = mine.map(m => holds(String(m.text || ''))).lastIndexOf(true); if (i < 0 || mine.slice(i + 1).some(m => goes(String(m.text || '')))) return null;
  return `They asked you to hold off (message ${mine[i].id}: "${String(mine[i].text).slice(0, 160)}"). Do not draft, preview, render or change the edit until they say go: answer what they asked with studio_reply and wait for their word.`;
}
// they ask to see it: "show me the storyboard", "can I see what you have", "send me the draft", "let me see it". An edit that only names "it" asks for a change,
// not a look ("give it more energy", "I want to see it in gold", "show the logo bigger on it"): read as an ask, it held the agent's draft until they wrote again
const BOARD = String.raw`(?:story ?board|board|cards|drafts?|preview|what you(?:'ve| have)? (?:got|have|made|done)|where (?:it|you) (?:is|are)|how it (?:looks|is))`;
const NOW = String.raw`(?=\s*(?:[.?!,;]|$|now\b|first\b|please\b|when\b|before\b|again\b|so far\b|as it is\b|how it is\b|right now\b))`, SEE = String.raw`(?:let me|lemme|can i|could i|may i|can we|i want to|i'd like to|i wanna) (?:see|look at|view|check)`;
const ASK = new RegExp(String.raw`\b(?:show|send|give) (?:me|us)\b[^.?!\n]{0,40}?\b${BOARD}\b|\b${SEE}\b[^.?!\n]{0,30}?\b${BOARD}\b|\b(?:show|send) (?:me|us) (?:it|this|that)\b${NOW}|\b${SEE} (?:it|this|that)\b${NOW}`, 'i');
// a message that also asks for a change ("make SUCCESS bigger and show me the storyboard") is for the draft it asks for: that draft goes, and shows the board
const CHANGE = /\b(?:make|change|fix|add|take(?! a look)|remove|move|put|swap|trim|cut|use|try|redo|turn|set|drop|replace|bigger|smaller|louder|quieter|shorter|longer|faster|slower)\b/i;
const ms = v => (typeof v === 'number' ? v : Date.parse(v) || 0);
const loop = s => { const b = (s || {}).boardLoop; return b && b.job === s.job ? b : { job: s.job, ends: [], shown: null }; };
const theirs = s => (s.chat || []).filter(m => m.role === 'user');
// the last message of theirs that asks to see the storyboard, after it was last shown
export function asked(s) {
  const b = loop(s), since = b.shown ? b.shown.at : 0;
  return [...theirs(s)].reverse().find(m => ms(m.at) > since && ASK.test(String(m.text || ''))) || null;
}
// a draft is done: count it, and show the storyboard when they asked for it. waits: why nobody is shown it yet (kit/studio/draft-look.mjs left): the agent
// looks it over first, and show() says it when that is done
export function ended(s, now = Date.now(), waits = null) {
  const b = loop(s); b.ends = [...b.ends, now].slice(-40); s.boardLoop = b; return waits ? null : show(s, now);
}
export function show(s, now = Date.now()) {
  const b = loop(s), m = asked(s); s.boardLoop = b; if (!m) return null;
  b.shown = { at: now, message: m.id }; return `Your storyboard is ready on the right, as it is now, as you asked. Tell me what you want changed on any card.`;
}
export function wait(s) {
  const b = loop(s), m = asked(s), drafted = b.ends.length > 0, last = b.ends.length ? b.ends[b.ends.length - 1] : 0;
  // they asked while the storyboard was there: it is shown before anything else, as it is
  if (m && drafted && last < ms(m.at) && !CHANGE.test(String(m.text || '')) && !theirs(s).some(x => ms(x.at) > ms(m.at))) return `They asked to see the storyboard as it is now (message ${m.id}). Show it to them first, as it is: tell them in one line it is on the right and walk them through the cards. Draft again after they answer.`;
  if (b.shown && !theirs(s).some(x => ms(x.at) > b.shown.at)) return `Studio showed them the storyboard at the end of the last draft, as they asked (message ${b.shown.message}). Wait for what they say about it before you draft again.`;
  // every draft shown, one draft for each go
  const q = PFI.silent(s.chat, b.ends, b.shown ? b.shown.at : 0); return q ? q.why : null;
}
