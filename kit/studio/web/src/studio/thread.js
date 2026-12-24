// The chat thread of the new Studio page as data: the rules of drawThread, richText and send in static/chat.html, with
// no React and no DOM, so the Node tests read them (test/studio-shell-thread.test.mjs). ChatRail.jsx draws what these return.
// In: state.chat from the server's view (GET /api/state, SSE /api/events), the page's own notes, the text typed.
// Out: EMPTY, LAST, keyOf, kindOf, whoOf, textOf, parts, teardownLinks, newer, merge, changesOf, endScroll, agentLine, queuedSaid,
//      working.
import { shortNote } from './place.js';

export const EMPTY = 'Start by saying what the video is. For example: \u201cA 30 second reel about my repo github.com/me/tool, here is my take\u201d, and drop the take in. Paste an Instagram reel you like and the agent copies its style.';
export const LAST = 200; // the chat page draws the last 200 messages too

// changes when the chat does: a new message, or the last one growing while it streams
export const keyOf = chat => { const l = chat && chat.length ? chat[chat.length - 1] : null; return (chat ? chat.length : 0) + ':' + (l ? l.id + ':' + String(l.text || '').length : ''); };
// me: what the person typed. note: Studio's own action lines. them: the agent's or the helper's answers
export const kindOf = m => (m.role === 'user' ? 'me' : m.kind === 'action' || m.from === 'studio' ? 'note' : 'them');
const cap = x => x[0].toUpperCase() + x.slice(1);
export const whoOf = m => (m.role === 'user' ? ((m.toAgent || m.to === 'agent') ? 'You, to your agent' : 'You') : m.from === 'agent' || m.channel === 'agent' ? 'Agent' : cap(String(m.from || 'studio')));
// a message that offers fonts or palettes shows its first line; what there is to choose is drawn under it (Picks.jsx)
// and an effect asked for on a card shows as that, not as the whole note the agent got (place.js)
export const textOf = m => { const t = String(m.text == null ? '' : m.text); return m.palettes || m.fonts ? t.split('\n')[0] : m.role === 'user' ? shortNote(t) : t; };

// a fenced block (```script ...``` or ```cues ...```) shows as a box with a Copy button
const BLOCK = { script: ['Script to film', 'only the words you say, in order'], cues: ['Delivery cues', 'optional: how to match the reference'] };
const FENCE = /```([A-Za-z]*)[^\n]*\n([\s\S]*?)```/g, HEX = /(^|[^&\w])(#[0-9a-f]{6})\b/gi;
// plain text with a swatch beside each hex colour, as the chat page shows it
function swatches(t, out) {
  let i = 0;
  for (const m of t.matchAll(HEX)) { const at = m.index + m[1].length; if (at > i) out.push({ t: 'text', v: t.slice(i, at) }); out.push({ t: 'swatch', hex: m[2] }); i = at + m[2].length; }
  if (i < t.length) out.push({ t: 'text', v: t.slice(i) });
}
// a video of this Studio named in a message (a review copy, a render) is a link to it
const FILE = /(?<![\w/.-])jobs\/(?:[\w-][\w.-]*\/)+[\w-][\w.-]*\.mp4\b/g;
function plain(t, out) {
  let i = 0;
  for (const m of t.matchAll(FILE)) { swatches(t.slice(i, m.index), out); out.push({ t: 'file', v: m[0] }); i = m.index + m[0].length; }
  swatches(t.slice(i), out);
}
// a message's text in parts: { t: 'text', v }, { t: 'swatch', hex }, { t: 'file', v } and { t: 'block', kind, title, sub, body }
export function parts(text) {
  const t = String(text == null ? '' : text), out = []; let i = 0;
  for (const m of t.matchAll(FENCE)) {
    plain(t.slice(i, m.index).replace(/\n+$/, '\n'), out);
    const k = m[1].toLowerCase(), L = BLOCK[k] || [k ? k[0].toUpperCase() + k.slice(1) : 'Text', ''];
    out.push({ t: 'block', kind: k, title: L[0], sub: L[1], body: m[2].replace(/\n+$/, '') });
    i = m.index + m[0].length; if (t[i] === '\n') i++;
  }
  plain(t.slice(i), out);
  return out.filter(p => p.t !== 'text' || p.v);
}

// Instagram, TikTok and YouTube links in a message also start a teardown (POST /api/reference/url)
export const teardownLinks = text => String(text || '').match(/https?:\/\/(www\.)?(instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\/\S+/gi) || [];

// Every view carries a rising seq and the server run's boot id. A view older than one already shown (a POST answer that
// lands after the SSE state) is dropped; a new boot always wins.
export const newer = (cur, next) => !!next && (!cur || next.boot !== cur.boot || !(+next.seq < +cur.seq));

// The page's own lines ("Could not send: ...") sit in the thread by time, between the messages around them, and stay
// for as long as the page is open. On the chat page they went at the next redraw, often before they could be read.
export function merge(chat, notes) {
  const out = [], ns = [...(notes || [])].sort((a, b) => a.at - b.at); let j = 0;
  for (const m of chat || []) { const t = Date.parse(m.at); if (Number.isFinite(t)) while (j < ns.length && ns[j].at < t) out.push(ns[j++]); out.push(m); }
  return out.concat(ns.slice(j));
}

// what an edit changed since the last answer, and what it left alone (kit/studio/versions.mjs); Undo comes with the storyboard
export const changesOf = c => (c && Array.isArray(c.changed) ? { changed: c.changed.join('; ') + (c.more ? ` and ${c.more} more` : ''), same: (c.same || []).join(', ') || 'nothing' } : null);

// who the chat talks to, in its header: the agent's presence. Connected and not waiting for a message, it is at work; so is one
// that has not used Studio for a while, as long as the line over the message box (w: working()) says so
export function agentLine(v, w) {
  const a = (v && v.env && v.env.agent) || {};
  return a.listening ? ['on', `Agent listening: ${a.name || 'agent'}`] : a.connected || (w && !w.quiet) ? ['busy', `${a.name || 'Your agent'} is working`] : ['', 'No agent connected'];
}
// what the page says about a message that only waits (r: POST /api/chat, or a note's answer): nothing while an agent is there, since working() shows what it does
export const queuedSaid = r => (r && r.via === 'agent' && !(r.agent && r.agent.connected) ? 'Queued for the agent. It is not listening right now; it reads this when it next checks.' : '');

// The line over the message box while the agent has something of theirs, or null: { text, since (ms the message was read; null when
// it is busy with something before it), quiet }. It read a message and is at it; others may wait behind that one. Gone from Studio
// for a while with a message read and not answered (quiet), it may have stopped listening: the line says what to type to get it
// back, and where. The time stays out of the text, which a screen reader hears each time it changes.
export const QUIET = 3 * 60e3;
export function working(chat, agent, now) {
  const a = agent || {}, open = (chat || []).filter(m => m.role === 'user' && m.to === 'agent' && m.status !== 'answered'), read = open.filter(m => m.status === 'seen'), wait = open.length - read.length;
  if (!open.length || a.listening) return null;
  const more = `${wait === 1 ? '1 more message is' : wait + ' more messages are'} waiting.`, busy = 'Your agent is working. ' + more;
  if (!read.length) return a.connected ? { text: busy, since: null } : null;
  const since = Date.parse(read[read.length - 1].seenAt || read[read.length - 1].at) || now, where = !a.name ? 'to your agent' : /^claude/i.test(a.name) ? 'in the Claude app' : 'in ' + a.name;
  if (!a.connected && now - since >= QUIET) return { text: `Your agent read your ${wait ? '' : 'last '}message and hasn\u2019t answered yet${wait ? ', and ' + more : '.'} If it stays quiet, type this ${where}: Keep listening to Studio until I say stop.`, since, quiet: true };
  return { text: wait ? busy : 'Your agent is working on your last message', since };
}

// Where the thread rests when it follows what is new: its very end, unless the cards after the last message would push that
// message out of view above; then the message sits at the top and the cards come after it. All in px of the scrolled content.
export function endScroll({ scrollHeight, clientHeight, lastTop }) {
  const end = Math.max(0, scrollHeight - clientHeight);
  return lastTop == null ? end : Math.min(end, Math.max(0, lastTop - 8));
}
