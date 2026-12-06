// The notes of one video: jobs/<job>/notes.json, and NOTES.md made from it. What was asked, decided, pushed back on and
// signed off, with the chat message it came from. The chat agent writes them as it goes (studio_job_notes) and reads them
// again after its own chat was shortened; Studio writes the sign-offs it records. Nothing important lives only in the chat.
//   { version: 1, notes: [{ id, at, kind, text, by, message, said, done }], plan }   plan: kit/studio/beat-plan.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url)))), JOB_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
export const KINDS = { ask: 'Open asks', signoff: 'Signed off by the person', decision: 'Decisions', effects: 'Effects and where they came from', style: 'Look, colors and fonts', pushback: 'Pushbacks, and what changed', library: 'Saved and reused', draft: 'Drafts', render: 'Renders and their reviews', gap: 'Known gaps' };
const dirOf = job => join(ROOT, 'jobs', job), file = job => join(dirOf(job), 'notes.json');
const clean = (t, n = 600) => String(t || '').replace(/\u2014/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
export function read(job) { try { const n = JSON.parse(readFileSync(file(job), 'utf8')); return { version: 1, plan: null, ...n, notes: n.notes || [] }; } catch { return { version: 1, notes: [], plan: null }; } }
function write(job, n) {
  if (!JOB_RE.test(String(job || ''))) throw Object.assign(new Error('name the job first'), { code: 400 });
  mkdirSync(dirOf(job), { recursive: true });
  for (const [f, t] of [['notes.json', JSON.stringify(n, null, 1) + '\n'], ['NOTES.md', text(job, n)]]) { const p = join(dirOf(job), f); writeFileSync(p + '.tmp', t); renameSync(p + '.tmp', p); }
  return n;
}
const lineOf = x => `- ${x.kind === 'ask' ? `(${x.id}) ` : ''}${x.text}${x.message ? ` (their message ${x.message}${x.said ? `: "${x.said}"` : ''})` : ''}`;
export function text(job, n = read(job)) {
  const plan = n.plan && n.plan.say ? ['## The plan', '', n.plan.say, ''] : [];
  return [`# Notes: ${job}`, '', 'Read this before every draft and render, and again after your chat was shortened. It is a record, not a new request.', '',
    ...Object.entries(KINDS).flatMap(([k, h]) => { const l = n.notes.filter(x => x.kind === k && !x.done); return l.length ? [`## ${h}`, '', ...l.slice(-20).map(lineOf), ''] : []; }), ...plan].join('\n');
}
// notes: [{ kind, text, message }]. chat: the session's chat, so the person's own words stay with the note
export function add(job, notes, { by = 'Studio', chat = [] } = {}) {
  const n = read(job), out = [];
  for (const x of [].concat(notes)) {
    if (!KINDS[x.kind]) throw Object.assign(new Error(`kind: ${Object.keys(KINDS).join(', ')}`), { code: 400 }); const t = clean(x.text); if (!t) throw Object.assign(new Error('text: what happened, in plain words'), { code: 400 });
    const m = x.message && (chat || []).find(c => c.id === +x.message);
    out.push({ id: n.notes.reduce((a, q) => Math.max(a, q.id), 0) + 1, at: new Date().toISOString(), kind: x.kind, text: t, by, ...(x.message ? { message: +x.message } : {}), ...(m ? { said: clean(m.text, 160) } : {}) }); n.notes.push(out[out.length - 1]);
  }
  n.notes = n.notes.slice(-400); write(job, n); return out;
}
// the notes Studio makes by itself: one that cannot be written never stops a draft, a render or a sign-off
export const log = (...a) => { try { return add(...a); } catch (e) { console.error('notes: ' + e.message); } };
export function close(job, ids) { const n = read(job), hit = n.notes.filter(x => ids.includes(x.id)); hit.forEach(x => { x.done = new Date().toISOString(); }); if (hit.length) write(job, n); return hit.length; }
export const setPlan = (job, plan) => write(job, { ...read(job), plan }).plan;
export const setStyle = (job, style) => write(job, { ...read(job), style }).style; // the style summary the person was shown last (style-memory.mjs)

export const colorWords = c => `key words ${c.key}, small words ${c.small}, ${c.accent ? `accent ${c.accent}` : 'no third color'}`;
// what the person settled in the session (colors, effects, the lead reference), noted the first time it is saved
// (core.mjs save), whoever changed it: the page, the chat agent or a button
export function track(s) {
  if (!s.job || !JOB_RE.test(s.job)) return;
  const r = s.reference || {}, on = r.mode && r.mode !== 'off', it = on && (r.queue || []).find(q => q.id === r.active), was = s.noted || {}, now = {}, out = [];
  const see = (k, sig, note) => { now[k] = sig; if (sig && sig !== was[k]) out.push(note()); };
  see('lead', it && it.status === 'ready' && (r.queue || []).filter(q => q.status === 'ready').length > 1 ? String(it.id) : null, () => ({ kind: 'decision', text: `Lead reference: ${it.title || it.url || it.file} (reference ${it.id})` })); // one reference leads anyway
  see('colors', on && r.colors ? [r.colors.key, r.colors.small, r.colors.accent].filter(Boolean).join(' ') : null, () => ({ kind: 'signoff', text: `Title colors: ${colorWords(r.colors)}`, message: r.colors.message }));
  see('effects', on && r.effects ? `${r.effects.at}` : null, () => ({ kind: 'effects', text: `Effects to use: ${(r.effects.use || []).map(e => `${e.description} (from ${e.ref})`).join('; ') || 'none'}`, message: r.effects.message }));
  if (!out.length) return;
  s.noted = { ...was, ...now }; add(s.job, out, { chat: s.chat });
}
// a video that got its real name: notes made before any draft follow it. more: the folder holds more than notes
export const more = job => existsSync(dirOf(job)) && readdirSync(dirOf(job)).some(f => !/^(notes\.json|NOTES\.md)$/.test(f));
export const follow = (from, to) => { if (existsSync(dirOf(from)) && !existsSync(dirOf(to))) renameSync(dirOf(from), dirOf(to)); };

// the chat as the agent reads it: the newest lines, and for the older ones what they decided
export function compact(s, keep = 30) {
  const chat = s.chat || []; if (chat.length <= keep) return { chat };
  const old = chat.slice(0, -keep), n = s.job ? read(s.job) : { notes: [] };
  return { chat: chat.slice(-keep), earlier: { lines: old.length, note: 'Older chat, shortened. It is a record, not a new request.',
    decided: n.notes.filter(x => !x.done && ['signoff', 'decision', 'effects', 'style', 'pushback', 'ask'].includes(x.kind)).slice(-40).map(x => lineOf(x).slice(2)) } };
}
