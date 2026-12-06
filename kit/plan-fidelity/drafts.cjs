// The agent shows every draft, and makes one draft for each go (owner, 13:49; lap2: seven drafts in eight minutes after one go, none shown, before a board).
// A draft of the agent's waits until the person writes again after the last one: they answer a draft before the next one is made, and the agent shows it
// first (a word to them since it ended, or Studio showed it as they asked). What Studio puts right by itself after a draft is no new draft.
// In:  chat [{ role: user | assistant, at (ms or a date), kind, from }], ends [ms when each draft ended], shown: when Studio showed the last one itself
// Out: silent(chat, ends) { why, n } or null: why the next draft of the agent waits, in plain words; n: drafts since the person last wrote
'use strict';
const ms = v => (typeof v === 'number' ? v : Date.parse(v) || 0), latest = l => (l.length ? Math.max(...l) : 0);
function silent(chat, ends, shown = 0) {
  const E = (ends || []).map(ms).filter(Boolean), last = latest(E); if (!last) return null;
  const told = Math.max(ms(shown), latest((chat || []).filter(m => m && m.role === 'assistant' && m.kind !== 'action' && m.from !== 'studio').map(m => ms(m.at))));
  const wrote = latest((chat || []).filter(m => m && m.role === 'user').map(m => ms(m.at))), n = E.filter(t => t > wrote).length;
  if (wrote > last) return null; // they wrote after the last draft: one draft for that
  if (told < last) return { n, why: 'You have not shown them the draft you just made. Show it first: tell them in one line what is on the board and anything still off, in plain words, and wait for their word. One draft for each go they give.' };
  return { n, why: 'They have not answered the draft you showed them yet. Wait for their word before you draft again: one draft for each go they give.' };
}
module.exports = { silent };
