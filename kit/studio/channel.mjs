// The Studio chat channel for a terminal agent (Claude Code, Codex, Cursor or any MCP client). The Studio page chat is
// its own conversation: lines typed in the page, the agent's answers to them, and short action notes. The agent's
// terminal conversation is a separate channel and is never copied here.
//   page line   -> { role: user, to: agent, status: queued }   (POST /api/chat while the backend is agent)
//   agent reads -> status seen      (studio_wait_for_message long-polls; studio_get_pending checks without waiting)
//   agent reply -> status answered  (studio_reply with replyTo)
// Presence lives in agent.json next to the session: who is connected, when it was last seen, whether it is waiting, and which
// connectors of its own it said it has (studio_my_connectors): only while it is connected, until another agent takes over or it starts again.
import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import * as C from './core.mjs';
import * as NOTES from './notes.mjs';
import * as CN from './chat-notes.mjs';
import { get as clipOf } from './broll.mjs';
import * as SZ from './sizes.mjs';

export const presencePath = () => join(C.stateDir(), 'agent.json');
export const CONNECTED_MS = 120e3, LISTENING_MS = 20e3;
const NAMES = { 'claude-code': 'Claude Code', 'claude-ai': 'Claude', codex: 'Codex', 'codex-mcp-client': 'Codex', cursor: 'Cursor', 'cursor-vscode': 'Cursor', 'cursor-agent': 'Cursor CLI', 'gemini-cli': 'Gemini CLI', windsurf: 'Windsurf', vscode: 'VS Code', 'visual-studio-code': 'VS Code' };
export const prettyName = n => !n ? 'Your agent' : NAMES[n] || NAMES[String(n).toLowerCase()] || String(n).replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).slice(0, 40);

export function readPresence() { try { return JSON.parse(readFileSync(presencePath(), 'utf8')); } catch { return {}; } }
export function presence(now = Date.now()) {
  const p = readPresence(), seen = p.lastSeen ? now - p.lastSeen : Infinity;
  return { name: p.name ? prettyName(p.name) : null, client: p.name || null, connected: seen < CONNECTED_MS, listening: !!p.waiting && seen < LISTENING_MS, lastSeen: p.lastSeen || null,
    connectors: seen < CONNECTED_MS && p.connectors && p.connectors.by === (p.name || null) ? { higgsfield: p.connectors.higgsfield } : {} };
}
let started = false; // this session of the agent has been seen: what an earlier one under the same name said of its connectors is not its word
export const arrived = () => { started = false; }; // over HTTP one program serves every session: each says when it begins (kit/mcp.mjs named)
export function touch(info = {}) {
  const p = { ...readPresence(), ...(started ? {} : { connectors: null }), ...info, lastSeen: Date.now() }; started = true;
  mkdirSync(C.stateDir(), { recursive: true });
  const tmp = presencePath() + '.tmp'; writeFileSync(tmp, JSON.stringify(p)); renameSync(tmp, presencePath());
  return p;
}

export const pending = s => (s.chat || []).filter(m => m.role === 'user' && m.to === 'agent' && m.status === 'queued');
export const unanswered = s => (s.chat || []).filter(m => m.role === 'user' && m.to === 'agent' && m.status !== 'answered');
const brief = m => ({ id: m.id, text: m.text, at: m.at, ...(m.attach ? { attach: m.attach } : {}) });

// what the agent needs to act on a Studio message, without the whole menu
export function context(s) {
  let comp = {}; try { comp = C.compose(s); } catch (e) { comp = { errs: [e.message] }; }
  // whose look the next draft uses: with Recreate or Copy the look the style comes from the reference, and the picks
  // listed are the reference's or the ones the user made after it. Nothing here is from an earlier video.
  const copies = C.copiesStyle(s.reference) && !!(s.reference && s.reference.extracted), sl = (() => { try { return C.savedLookOf(s); } catch { return null; } })();
  const lookFrom = copies ? { from: 'reference', mode: s.reference.mode, yours: sl ? sl.yours : [], note: 'The style comes from the reference. Do not bring back picks, fonts, music or search words from an earlier video; change a pick only when the user asks for it now.' } : sl && sl.inUse ? { from: 'saved', name: sl.name, note: sl.text + '. Offer studio_set_selections with useReferenceLook: true to switch.' } : { from: 'yours' };
  return { job: s.job, footage: s.footage, point: s.point || null, lookFrom, pack: s.pack, picks: s.picks, music: s.music, sound: s.sound, pace: s.pace, export: s.export,
    reference: C.refContext(s), takes: (s.takes || []).map(t => ({ id: t.id, file: t.file, seconds: t.seconds, status: t.status, kept: t.kept })), task: s.task, outputs: C.outputsOf(s), reelArgs: comp.args, problems: comp.errs,
    ...(s.job ? { notes: { file: `jobs/${s.job}/NOTES.md`, openAsks: NOTES.read(s.job).notes.filter(x => x.kind === 'ask' && !x.done).map(x => `(${x.id}) ${x.text}`), read: 'studio_job_notes' } } : {}),
    recentStudioChat: (s.chat || []).slice(-10).map(m => ({ id: m.id, role: m.role, text: m.text, status: m.status, kind: m.kind })) };
}
// mark the queued page lines seen and return them; nothing queued returns []
export function take(limit = 20) {
  const s = C.load(), q = pending(s).slice(0, limit);
  if (!q.length) return { messages: [], state: s };
  const at = new Date().toISOString();
  for (const m of q) { m.status = 'seen'; m.seenAt = at; }
  C.save(s);
  return { messages: q.map(brief), state: s };
}
// answer in the Studio channel; replyTo marks those page lines answered. A patch (same fields as studio_set_selections)
// is applied first; names the engine does not have are refused and nothing is changed.
// suggest: a change the user applies with one click (Apply on the answer), never made now: { patch, combo: { ids,
// reasons }, step, label }. The patch is checked on a copy first, so a bad one is refused before the user sees it.
// changes: what is different since the last answer (kit/studio/versions.mjs since), read from the edit and shown under it
// picture: one a tool made, as the page asks for it (a path in the kit)
// a picture a tool made, by its path in the kit (teardown/... or jobs/...): one the chat shows, or the library keeps (memory-tools.mjs)
export const kitPicture = p => /^(teardown|jobs)\/[^\\]+\.(jpe?g|png|webp)$/i.test(p) && !p.includes('..') && existsSync(join(C.ROOT, p));
export function reply({ text, replyTo, patch, suggest, picture, agent, changes } = {}) {
  const s = C.load();
  if (picture && !kitPicture(picture)) return { errs: ['picture: the path of a picture a tool gave you (teardown/... or jobs/...)'] };
  { const j = CN.jargon(text, CN.theirs(s)); if (j.length) return { errs: [`The person does not know what "${j[0]}" is. Say it in plain words: what they see or hear, never the name of a setting, a tool or a file. A name of their own goes in quotes, letter for letter.`] }; }
  { const e = SZ.plainNamed(text, C.outputsOf(s), CN.theirs(s)); if (e) return { errs: [e] }; } // the person gets one file: the reel, never its plain copy beside it (lap5f)
  // a patch that changes nothing says so (noChange), so an agent never tells the user it did something it did not
  let log = [], noChange = false, told = null;
  if (patch && Object.keys(patch).length) { const r = C.applyPatch(s, { ...patch, from: prettyName(agent) }); if (r.errs.length) return { errs: r.errs }; log = r.log; noChange = !!r.noop; }
  const ids = [].concat(replyTo || []).map(Number).filter(Boolean);
  const target = ids.length ? ids : unanswered(s).filter(m => m.status === 'seen').map(m => m.id); // never one they sent while you worked: it was not shown to you yet (Loop 4e)
  let sg = null;
  if (suggest && typeof suggest === 'object') {
    if (suggest.patch) { const copy = JSON.parse(JSON.stringify(s)), r = C.applyPatch(copy, { ...suggest.patch, from: 'ui' }); if (r.errs.length) return { errs: r.errs.map(e => 'suggest: ' + e) }; }
    sg = { ...(suggest.patch ? { patch: suggest.patch } : {}), ...(suggest.combo && Array.isArray(suggest.combo.ids) ? { combo: { ids: suggest.combo.ids.map(String).slice(0, 60), reasons: suggest.combo.reasons || {} } } : {}),
      ...(suggest.step ? { step: String(suggest.step) } : {}), label: String(suggest.label || 'Apply').replace(/\u2014/g, ', ').slice(0, 40) };
    if (!sg.patch && !sg.combo) sg = null;
  }
  if (text) { const spots = CN.broll(s, id => (clipOf(id) || {}).name); if (spots) C.applyPatch(s, { reply: spots, from: 'assistant', kind: 'action' }); C.applyPatch(s, { reply: String(text), from: prettyName(agent), replyTo: target[target.length - 1] || undefined, answers: target, kind: 'reply' }); if (sg) s.chat[s.chat.length - 1].suggest = sg; if (picture) s.chat[s.chat.length - 1].picture = picture; const ch = changes && s.job ? changes(s) : null; if (ch) s.chat[s.chat.length - 1].changes = ch; told = ch; }
  // the page shows it too, so the user is never told about a change that did not happen
  if (noChange) C.applyPatch(s, { reply: 'Studio: that change did nothing (it was already set that way).', from: 'Studio', kind: 'action' });
  const at = new Date().toISOString();
  for (const m of s.chat) if (target.includes(m.id) && m.role === 'user' && m.to === 'agent') { m.status = 'answered'; m.answeredAt = at; }
  C.save(s);
  return { errs: [], changed: log, answered: target, ...(told ? { told } : {}), ...(noChange ? { noChange: true, note: 'The patch changed nothing: those settings were already set, or the field does nothing. Do not tell the user it changed.' } : {}) };
}
// a one-line action note for an edit made from another channel (the terminal). Never conversation text, and never the name of the program the agent runs in
export function actionNote(s, changes) {
  if (!changes || !changes.length) return null;
  const KINDS = { captionStyle: 'caption style', captionEntrance: 'caption entrance', entrance: 'title entrance', titleLayer: 'title layer', beatSync: 'beat sync', bed: 'music bed' };
  const words = changes.map(c => c.replace(/\b(captionStyle|captionEntrance|entrance|titleLayer|beatSync|bed)\b/g, k => KINDS[k]));
  const text = `Changed: ${words.slice(0, 6).join(', ')}${words.length > 6 ? ` and ${words.length - 6} more` : ''} (from your agent).`;
  C.applyPatch(s, { reply: text, from: 'assistant', kind: 'action' });
  return text;
}
// a draft or render that failed, queued for the agent so it tells the user without being asked. The page shows the plain text; the agent also gets the last lines.
// null for anything else (another kind, a draft nobody asked for, a chat that is not the agent's)
export function failNotice(task, backend) {
  if (backend !== 'agent' || task.status !== 'failed' || task.auto || !['draft', 'render'].includes(task.kind)) return null;
  return { say: `My ${task.kind} stopped with an error. What happened, and what will you do next?`, from: 'studio', toAgent: true, attach: { kind: 'task-failed', task: task.kind, lines: (task.lines || []).slice(-8) } };
}
// for the Claude Code hook and studio_get_pending: a peek that does not mark anything seen
export function peek(s = C.load()) {
  const q = pending(s);
  return { count: q.length, messages: q.map(brief), presence: presence() };
}
export function notice(q) {
  if (!q.count) return '';
  const last = q.messages[q.messages.length - 1];
  return `Studio: ${q.count} message${q.count > 1 ? 's' : ''} waiting in the Studio page chat (a separate channel from this terminal conversation). Latest: "${String(last.text).slice(0, 200)}". Call studio_get_pending (or studio_wait_for_message) to read ${q.count > 1 ? 'them' : 'it'}, act, and answer with studio_reply so the reply shows in Studio, not here.`;
}
