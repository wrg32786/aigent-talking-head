// The short notes in the chat that nobody typed: what the agent did, and what Studio has to say. One for each thing that really changed, in plain words, and only when
// something changed. The chat of Loop 4 had 47 of them in a row: every clip the agent tried, the same paragraph about effects at every draft, names of settings.
// In: the session, and a note that is about to go into its chat
// Out: that note as it should read, put together with the ones before it, or null for none. And what keeps the agent from talking like a program
//   note(s, text)        kit/studio/core.mjs asks for every note
//   jargon(text, own)    names of settings, tools and files in a text: an answer with one is refused (kit/studio/channel.mjs). own: what they wrote themselves (theirs(s))
//   broll(s, nameOf)     what the agent changed on the B-roll spots since it was last said, when it answers
//   picked(b, n)         B-roll that picked itself after a draft: said the first time, and again only when something new is there
//   effects(...)         what is not in a draft of the effects they picked
//   checked(...)         the judge's numbers on a finished video, in words
//   answerFirst(s)       why the agent's draft has to wait: somebody wrote something and has no answer yet

import CB from '../caption-breaks.cjs';
const ID = /\b(?:title|caption)(?:Style|Build|Effect|Exit|Layer|Shadow|Density|Entrance)\b(?::[\w-]+)?|\b(?:transition|graphic|effect|finish|learned|cutaway|fontFace|editing|beatSync|entrance|bed):[a-z][\w-]*/, TOOL = /\b(?:studio|set|get|search|fetch|capture|add|fill|build|preview|render|motion|make|pick|suggest|list|correct|approve|find|save|remove|clear|use|compare|match|web)_[a-z]+(?:_[a-z]+)*\b/, FILE = /\b[\w-]+\.(?:json|cjs|mjs|js|py|css)\b/;
// a web address, a name in quotes and a word they use themselves are the person's own: "Next.js" is a name when they say it, and a file when we do
const ALL = [ID, TOOL, FILE].map(re => new RegExp(re.source, 'g'));
export const theirs = s => [...((s || {}).chat || []).filter(m => m.role === 'user').map(m => m.text), ...((s || {}).glossary || []).map(e => e && e.say)].join('\n');
export const jargon = (text, own = '') => { const t = String(text || '').replace(/https?:\/\/\S+|"[^"\n]*"|\u201c[^\u201d\n]*\u201d/g, ''), o = String(own).toLowerCase(); return ALL.map(re => (t.match(re) || []).find(x => !o.includes(x.toLowerCase()))).filter(Boolean); };

// ---------- notes that belong together ----------
const same = (text, re) => re.exec(text), TOPICS = [
  { re: /^(.+?) corrected the transcript \((\d+) fix(?:es)?\)\. (.*)$/s, join: (a, b) => `${b[1]} corrected the transcript (${+a[2] + +b[2]} fixes). ${b[3]}` },
  { re: /^Transcript signed off/ }, { re: /^The transcript is back/ }, { re: /^(.+?) rewrote the transcript/ }, { re: /^Started a fresh edit/ }, { re: /^Not in this draft/ }, { re: /^Back to version/ }, { re: /^I checked / },
];
// the note as it goes in, or null when it says nothing new. A note it takes the place of leaves the chat
export function note(s, text) {
  const chat = s.chat || [], own = theirs(s), clean = String(text).split(/(?<=[.!?])\s+/).filter(x => !jargon(x, own).length).join(' ').trim(); if (!clean) return null;
  let i = chat.length - 1; for (let k = 0; i >= 0 && k < 8 && chat[i].role !== 'user'; i--, k++) if (chat[i].kind === 'action' && chat[i].text === clean) return null; // said since they last wrote. After that it happened again
  const topic = TOPICS.find(t => same(clean, t.re)); if (!topic) return clean;
  for (i = chat.length - 1; i >= 0 && chat[i].kind === 'action'; i--) { const a = same(chat[i].text, topic.re); if (!a) continue; chat.splice(i, 1); return topic.join ? topic.join(a, same(clean, topic.re)) : clean; }
  return clean;
}

// ---------- B-roll ----------
const tidy = n => String(n || 'a clip').replace(/\s*[([].*?[)\]]/g, '').replace(/\.(mp4|mov|webm|jpe?g|png)$/i, '').trim().slice(0, 48), list = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
const spots = b => Object.fromEntries(Object.entries((b || {}).slots || {}).map(([n, x]) => [n, x && x.clip ? x.clip : null]));
// somebody changed a spot: the agent's change is said later, when it answers; the person's own needs no note
export function touched(b, n, by) { b.told = b.told || spots(b); if (!by || by === 'you') b.told[n] = undefined; }
// what is different from what was said last: one line for all of it, or null when the spots are as they were
export function broll(s, nameOf) {
  const b = ((s || {}).broll || {})[s.job]; if (!b || !b.told) return null; const was = b.told, now = spots(b); delete b.told;
  const put = new Map(), off = []; for (const n of new Set([...Object.keys(was), ...Object.keys(now)])) { if (n in was && was[n] === undefined) continue; if ((was[n] || null) === (now[n] || null)) continue; if (now[n]) { const k = tidy(nameOf(now[n])); put.set(k, [...(put.get(k) || []), n]); } else off.push(n); }
  const at = l => `spot${l.length > 1 ? 's' : ''} ${list(l)}`, out = [...[...put].map(([k, l]) => `${k} on ${at(l)}`), ...(off.length ? [`${at(off)} cleared`] : [])]; return out.length ? `B-roll: ${out.join('; ')}.` : null;
}

// B-roll picks itself after every draft. In Loop 4c that was said five times, three of them with nothing new. b: the B-roll of the video (kit/studio/broll-api.mjs),
// where what was said last is kept. n: { placed: shots it put on a spot in this run, waits: ideas that wait for a yes, needs: slots that need a clip }
export function picked(b, { placed = 0, waits = 0, needs = 0 }) {
  const was = b.pickTold, news = placed > 0 || (waits + needs > 0 && (!was || waits > was.waits || needs > was.needs)); b.pickTold = { waits, needs }; if (!news) return null;
  const parts = [placed ? `${placed} placed from what you said` : null, waits ? `${waits} idea${waits === 1 ? ' waits' : 's wait'} for you` : null, needs ? `${needs} slot${needs === 1 ? '' : 's'} need${needs === 1 ? 's' : ''} a clip` : null].filter(Boolean);
  return `B-roll picked itself: ${parts.join(', ')}. See the B-roll step.`;
}

// ---------- the effects they picked ----------
// missing: [{ ref, id, description }] of what a draft does not have. items: the numbered list they picked from. Said once, and again only when it is something else
const brief = w => { if (w.length <= 8) return w; let k = 5; while (k > 2 && CB.leans(w, k - 1) >= 2) k--; return w.slice(0, k); };
export function effects(s, missing, items = []) {
  const l = missing.map(e => ({ n: (items.find(x => x.ref === e.ref && x.id === e.id) || {}).n, what: brief(String(e.description).split(/[,(]/)[0].trim().split(' ')).join(' ').toLowerCase() })).filter(x => !jargon(x.what).length), sig = l.map(x => x.n || x.what).join(); if (sig === (s.effectsTold || '')) return null; s.effectsTold = sig;
  return l.length ? `Not in this draft from what you picked: ${list(l.slice(0, 3).map(x => (x.n ? `${x.n} (${x.what})` : x.what)))}${l.length > 3 ? `, and ${l.length - 3} more` : ''}.` : null;
}

// ---------- the judge ----------
const OFF = { 'missing words': 'a few words are not on screen', 'word timing': 'some words come up off their time', 'key words': 'a big word goes too soon', 'text density': 'the amount of text', 'title size': 'the size of the titles', 'no text': 'a stretch with no words', 'text you can read': 'a spot that is hard to read', 'clean letters': 'letters that run together', names: 'a name that is spelled another way', colors: 'a color', pace: 'the pace of the cuts', transitions: 'the kind of cuts', 'cuts look right': 'a cut that flickers', 'cuts like the reference': 'where it cuts', 'caption place': 'where the captions are', 'text motion': 'how the words move' };
OFF.sounds = 'a sound you did not ask for'; // kit/sound-rule.cjs: a cue the sound ask does not allow, in the mix of the video (lap5f)
// label: { open, flags } of a finished video. A quick one is the agent's own check, and nobody needs to hear about it
// the words the judge found off their time, each late or early (lap3: "some words come late" named none, and on the second render the word came early)
const timing = l => { const t = (l.timing || []).filter(x => x && x.word && +x.off).map((x, i) => `"${String(x.word).replace(/[^\p{L}\p{N}'’$%-]+$/u, '')}" ${i ? '' : 'comes up '}${Math.abs(+x.off)} s ${+x.off > 0 ? 'after' : 'before'}${i ? '' : ' you say it'}`); return t.length ? list(t) : null; };
export const checked = (file, label) => (!label || /quick\.mp4$/.test(file) ? null : label.open ? `I checked the finished video. Not like your reel yet: ${list([...new Set(label.flags.map(f => (f === 'word timing' && timing(label)) || OFF[f] || 'a detail'))].slice(0, 4))}.` : 'I checked the finished video: everything is in order.');

// ---------- answer first ----------
// the agent may not draft over somebody's head: what they wrote last has an answer before the work starts. Studio's own notice (a draft that stopped) is not somebody
export function answerFirst(s) {
  const open = (s.chat || []).filter(m => m.role === 'user' && m.from !== 'studio' && m.to === 'agent' && m.status !== 'answered'); if (!open.length) return null; const m = open[open.length - 1];
  return `They are waiting for an answer to message ${open.map(x => x.id).join(', ')}: "${String(m.text).slice(0, 160)}". Answer first with studio_reply (one or two lines: what you are going to change), then start this again.`;
}
