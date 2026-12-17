// What the agent reads of the Studio session, and the person's new words on top of whatever it reads. Loop 4e: a state read was 52 KB, the
// person's new message ("please hold off on changes ... don't change anything yet") sat at its end and was cut off, then a reply sent with no
// replyTo marked that unread message answered, so the next wait said nothing was new, and the agent drafted twice against it. Now:
// - a state read stays under BUDGET characters: the person's unread messages first and word for word, the chat newest first (a long line is
//   shortened, theirs never), the reference as its summary (studio_get_reference_teardown has all of it), older lines as a count
// - every tool result carries the person's unread messages at its top (deliver), and they count as read only then
// - while they asked to hold off (kit/studio/draft-loop.mjs held), every result says so first, and a tool that changes the edit is refused
// - a connection (kit/mcp.mjs) loads this code once, when it starts; after an update of Studio it keeps the old code, so a fault that was just
//   fixed is still there for that agent: the top of its next result says so (ageNote)
// In: the session (core.mjs load), the parts a state read adds (compose, outputs, savedLook, notes), a tool's result or error text
// Out: stateRead(s, extra) the state read; deliver(out, tool) the result with { fromPerson, holding } first; deliverText(text) the same for an error;
//      holdErr(name, args, edits) why a tool that changes the edit waits, or null;
//      codeUpdatedAt(dir, since) when a code file of kit or kit/studio changed after since (ms), or 0; ageNote(result) the result, with that said when due
import * as C from './core.mjs';
import * as NOTES from './notes.mjs';
import { take as takeQueued } from './channel.mjs';
import { answerFirst } from './chat-notes.mjs';
import { held } from './draft-loop.mjs';
import { readdirSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

export const BUDGET = 12000, LINE = 400;
const size = o => JSON.stringify(o).length;
const verbatim = m => ({ id: m.id, text: m.text, at: m.at, ...(m.attach ? { attach: m.attach } : {}) });
const short = m => ({ id: m.id, role: m.role, ...(m.status ? { status: m.status } : {}), ...(m.kind ? { kind: m.kind } : {}), text: m.role === 'user' || String(m.text || '').length <= LINE ? m.text : String(m.text).slice(0, LINE) + ' ...' });

// the queued lines of theirs, now shown: marked seen in the saved session (the page shows "seen by your agent"), as the wait does (kit/studio/channel.mjs take)
const take = () => { const { messages: q, state: s } = takeQueued(Infinity); return { s, q }; };
function top(s, q) {
  const h = held(s), out = {};
  if (q.length) out.fromPerson = { messages: q.map(verbatim), note: `They wrote ${q.length === 1 ? 'this' : 'these'} in the Studio chat while you worked. Read it before anything else and answer it with studio_reply (replyTo ${q.map(m => m.id).join(', ')}).` };
  if (h) out.holding = h;
  return out;
}
// a tool that changes the edit while they asked to hold off: the reason it is refused, or null. edits: the tools that change it (kit/mcp.mjs EDITS);
// a reply with a patch changes it too. What the person asks in the terminal (origin terminal) is their own go
export function holdErr(name, a = {}, edits = /(?!)/) {
  const run = ['studio_run', 'draft', 'render', 'render_cuts', 'render_bites'].includes(name);
  if (!run && (a.origin === 'terminal' || !(edits.test(name) || (name === 'studio_reply' && a.patch && Object.keys(a.patch).length)))) return null;
  const s = C.load();
  return (run && answerFirst(s)) || held(s);
}
export function deliver(out, name) { if (name === 'studio_start') return out; /* starting Studio reads no chat: the wait after it does */ try { const { s, q } = take(), t = top(s, q); return Object.keys(t).length ? { ...t, ...(out && typeof out === 'object' && !Array.isArray(out) ? out : { result: out }) } : out; } catch { return out; } }
export function deliverText(text) { try { const { s, q } = take(), t = top(s, q); return Object.keys(t).length ? `${JSON.stringify(t, null, 1)}\n\n${text}` : text; } catch { return text; } }

// the session as the agent reads it: under BUDGET, newest first. extra: what the read adds (compose, outputs, savedLook, notes)
export function stateRead(extra = {}) {
  const { s, q } = take(), { reference: r = {}, chat, ...rest } = s, ref = { ...C.refContext({ reference: r }), ...(r.copyMode ? { copyMode: r.copyMode } : {}), ...(r.colors ? { colors: r.colors } : {}), more: 'studio_get_reference_teardown' };
  const ch = NOTES.compact(s), lines = [...ch.chat].reverse().map(short), out = { ...top(s, q), state: { ...rest, reference: ref, chatOrder: 'newest first', chat: lines }, ...(ch.earlier ? { earlierChat: ch.earlier } : {}), ...extra };
  // still over: the oldest lines go, and are counted with the earlier ones
  while (size(out) > BUDGET && lines.length > 6) { lines.pop(); out.earlierChat = { ...(out.earlierChat || { note: 'Older chat, shortened. It is a record, not a new request.' }), lines: (((out.earlierChat || {}).lines) || 0) + 1 }; }
  // and still over: the biggest other part of the session is said in one line (its own tool reads it whole)
  for (let k = 0; k < 8 && size(out) > BUDGET; k++) { const [key, v] = Object.entries(out.state).filter(([x]) => x !== 'chat' && x !== 'chatOrder').sort((a, b) => size(b[1]) - size(a[1]))[0] || []; if (!key || size(v) < 400) break; out.state[key] = { shortened: `${size(v)} characters, left out to keep this read short` }; }
  return out;
}

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..'), STARTED = Date.now() - process.uptime() * 1000, LOOK = 60e3, AGAIN = 15 * 60e3;

export function codeUpdatedAt(dir = KIT, since = STARTED) {
  let last = 0;
  for (const d of [dir, join(dir, 'studio')]) {
    let names = []; try { names = readdirSync(d); } catch { continue; }
    for (const f of names) if (/\.[mc]?js$/.test(f)) last = Math.max(last, (statSync(join(d, f), { throwIfNoEntry: false }) || {}).mtimeMs || 0);
  }
  return last > since ? last : 0;
}

let looked = 0, told = 0, updated = 0;
export function ageNote(result, { now = Date.now(), at = codeUpdatedAt } = {}) {
  if (!updated && now - looked > LOOK) { looked = now; updated = at(); }
  if (!updated || now - told < AGAIN) return result;
  told = now;
  const msg = `Studio was updated at ${new Date(updated).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}, and this connection still runs the code from before that. Reconnect the Studio MCP server (in Claude Code: /mcp, then reconnect), or restart the agent. Until then a tool can still have a fault that is fixed.`;
  return { ...result, content: [{ type: 'text', text: msg }, ...(result.content || [])], ...(result.structuredContent ? { structuredContent: { studioUpdated: msg, ...result.structuredContent } } : {}) };
}
