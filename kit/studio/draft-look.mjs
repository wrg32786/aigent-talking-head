// The agent looks its own draft over before it asks for a sign-off. On an ad draft the checks had found six words on others and one line in the wrong
// order, the agent had every picture, and the person was asked to sign it. Not every Studio has somebody who checks the agent, so Studio does:
// - every still of the draft is laid out on sheets, and the agent says what each sheet shows. A still it has looked at is not shown again, so after a small
//   change only what changed is looked at
// - every finding of the checks is answered: fixed in another draft, or kept, with why. Words on words, words in the wrong order and a word in front of the
//   head cannot be kept by the agent (kit/studio/sb-ready.mjs UNREADABLE): they are fixed
// - until then its replies wait (kit/mcp.mjs, as they wait on the frames of a new render) and there is no Inbox card to sign (memory-api.mjs). An answer to a
//   message the person wrote after the draft goes, with a line that says the draft is not looked over yet
// - a fault it could not fix in SELF drafts in a row does not keep the person waiting: the reply goes, and the line names what is still wrong. The sign-off
//   stays shut (sb-ready.mjs)
// - once the person signed every card off, nothing waits any more (signed)
// In:  the stills (board-preview.mjs), the storyboard as Studio gives it (cards with their problems, signoff.fixFirst), the findings of render-review.mjs
//      reviewDraft, and the agent's answers: { look, saw: [one line a sheet], keep: [{ n: [numbers] or check: 'blob', why }] }
// Out: look() what is still to look at and to answer, or { done: true }; gate() null, { line } to put under a reply, or a throw; left() why there is no sign-off
//      card yet, or null. Kept in jobs/<job>/review/draft-look.json
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import * as C from './core.mjs';
import * as BP from './board-preview.mjs';
import * as NOTES from './notes.mjs';
import * as SBR from './sb-ready.mjs';
import * as CH from './channel.mjs';
import * as DL from './draft-loop.mjs';
import { gated } from './editor-mode.mjs';
import { PY } from '../logo-fetch.mjs';

export const PER = 15, SHEETS = 4, SELF = 3; // stills on a sheet, sheets a call, drafts in a row to fix a fault in
const bad = (m, code = 409) => Object.assign(new Error(m), { code }), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, hash = x => createHash('sha1').update(x).digest('hex').slice(0, 12);
const buildOf = s => join(C.ROOT, 'jobs', s.job, 'build'), fileOf = s => join(C.ROOT, 'jobs', s.job, 'review', 'draft-look.json');
const load = s => ({ seen: {}, kept: {}, ...(read(fileOf(s)) || {}) }), save = (s, d) => { mkdirSync(dirname(fileOf(s)), { recursive: true }); writeFileSync(fileOf(s), JSON.stringify(d, null, 1)); };
const ms = v => (typeof v === 'number' ? v : Date.parse(v) || 0);
// the board the agent looks at: what it drew, also while some of it has no skill, source and why yet (credits). The person sees that board when they are there. Held back
// from the agent too, it drafted three times for twelve missing reasons and never saw a still. b: the board the person gets; raw(): as drawn; previews(raw): its stills
export function own(s, b, raw, previews) {
  const r = !gated() && b && (b.credits || []).length ? raw() : null; if (!r || !r.ready) return b;
  return { ...r, previews: previews(r), signoff: { text: SBR.summary(C.ROOT, s.job, r.cards).text }, credits: b.credits };
}
// the agent's drafts since the person last wrote
const alone = s => { const said = Math.max(0, ...(s.chat || []).filter(m => m.role === 'user').map(m => ms(m.at))); return ((s.boardLoop || {}).job === s.job ? s.boardLoop.ends : []).filter(t => ms(t) > said).length; };
// what the checks found: on the cards, and what reviewDraft adds; the same thing said twice counts once. A book's score is advice with a card of its own (kit/book-gates), no finding to answer
export function findingsOf(board, more = []) {
  const out = new Map(), stops = new Set(((board.signoff || {}).text || []).map(p => hash([p.check, p.what].join('|'))));
  for (const p of [...(board.cards || []).flatMap(c => (c.problems || []).filter(p => !p.waived && p.check !== 'book').map(p => ({ ...p, card: c.n }))), ...more]) { const id = hash([p.check, p.what].join('|')); if (!out.has(id)) out.set(id, { id, check: p.check, card: p.card, at: p.at, what: p.what, ...(p.fix ? { fix: p.fix } : {}), ...(stops.has(id) ? { mustFix: true } : {}) }); }
  if ((board.credits || []).length) out.set('credits', { id: 'credits', check: 'credits', at: 0, mustFix: true, what: `${board.credits.length} things you drew have no reason in the plan: ${board.credits.map(x => x.replace(/^On beat (\d+), add a placement for /, 'beat $1, ').replace(/ with skill, source and why\.$/, '')).join('; ')}`, fix: 'studio_plan_video with placements on those beats (kind, id, at, skill, source, why). That alone needs no new draft.' });
  return [...out.values()].sort((a, b) => !!b.mustFix - !!a.mustFix || a.at - b.at).map((f, i) => ({ n: i + 1, ...f }));
}
function sheetsFor(s, shots, sig) {
  const dir = join(dirname(fileOf(s)), 'look'), tmp = (mkdirSync(dir, { recursive: true }), mkdtempSync(join(dir, 'tmp-'))), plan = { outDir: dir, sheets: [] }, out = [];
  for (let i = 0; i < shots.length && out.length < SHEETS; i += PER) {
    const l = shots.slice(i, i + PER), id = `${sig}-${hash(l.map(p => p.id).join())}`;
    plan.sheets.push({ id, title: `Cards ${l[0].n} to ${l[l.length - 1].n}`, cols: Math.min(5, l.length), tile_w: 300, items: l.map(p => ({ src: p.file, caption: `card ${p.n}  ${clock(p.t)}` })) }); out.push({ file: join(dir, id + '.jpg'), cards: [...new Set(l.map(p => p.n))], stills: l.map(p => p.id) });
  }
  try { writeFileSync(join(tmp, 'plan.json'), JSON.stringify(plan)); execFileSync(PY, [join(C.ROOT, 'kit', 'sheets.py'), join(tmp, 'plan.json')], { stdio: 'pipe' }); } finally { rmSync(tmp, { recursive: true, force: true }); }
  const gone = out.find(x => !existsSync(x.file)); if (gone) throw new Error('the sheets did not come out');
  return out;
}
const WHAT = 'Read every sheet, still by still. Three questions: is what they asked for there; what did the last change do to the rest (a word now behind the head, a title pushed onto another, a cut that moved); is what had to stay still the same. Then call studio_review_draft again with look (this number) and saw: one entry for each sheet, what it shows and anything wrong, with card numbers';

// board: GET /api/storyboard. more: the findings of reviewDraft, asked for only when this draft is new here
export async function look(s, board, { look: id, saw, keep } = {}, more = async () => ({})) {
  const build = buildOf(s), P = BP.saved(build), sig = BP.sigOf(build), d = load(s);
  // still being drawn, however long the tool waited for them: nothing is written down, so the next call finds the draft as new as it is
  if (!P && (board.previews || {}).status === 'building') return { wait: 'the stills of this draft are still being drawn', next: 'A long video takes several minutes. Nothing is wrong and nothing waits on you: call this again in a minute.' };
  if (!P && (board.previews || {}).status === 'waiting' && process.env.STUDIO_PREVIEWS !== 'off') return { wait: board.previews.why, next: 'The stills are drawn when that is done. Nothing waits on you until then: call this again after it.' };
  if (!P) { const why = (board.previews || {}).why || 'the pictures of this draft could not be made'; save(s, { ...d, sig, done: false, cannot: why }); NOTES.log(s.job, { kind: 'draft', text: `The agent could not look this draft over: ${why}` }); return { cannot: why, next: 'You cannot look this draft over. Tell the person that, in plain words, with why.' }; }
  if (d.sig !== sig || d.cannot) { const r = await more(); Object.assign(d, { sig, done: false, open: null, stuck: null, cannot: null, compare: (r.sheets || []).filter(x => x.reference && x.file), more: r.flags || [] }); }
  const shots = P.shots.map(p => ({ n: p.n, t: p.t, file: p.file, id: hash(readFileSync(p.file)) })), F = findingsOf(board, d.more), by = new Map(F.map(f => [f.id, f]));
  let refused = null;
  if (saw != null) {
    const list = [].concat(saw).map(x => String(x || '').trim());
    if (!d.open || Number(id) !== d.open.look) refused = `saw named ${id == null ? 'no look' : `look ${id}`}, and ${d.open ? `look ${d.open.look} is open` : 'none is open'}: nothing was marked as looked at.`;
    else { if (list.length !== d.open.sheets.length) throw bad(`saw: one entry for each sheet you were given (${d.open.sheets.length}), what that sheet shows.`, 400); const short = list.findIndex(x => x.length < 15); if (short >= 0) throw bad(`saw for cards ${d.open.sheets[short].cards.join(', ')}: say what that sheet shows: the words and where they sit, the person, the pictures, and anything wrong.`, 400);
      d.open.sheets.forEach((x, i) => x.stills.forEach(h => { d.seen[h] = list[i].slice(0, 600); })); d.open = null; }
  }
  for (const k of [].concat(keep || [])) {
    const why = String((k || {}).why || '').trim(), hit = F.filter(f => [].concat(k.n ?? []).map(Number).includes(f.n) || (k.check && f.check === k.check)); if (why.length < 15) throw bad('keep: say in a sentence why it is right as it is (why).', 400);
    if (!hit.length) throw bad(`keep: there is no finding ${k.check || [].concat(k.n ?? []).join(', ')} on this draft.`, 400);
    const must = hit.filter(f => f.mustFix); if (must.length) throw bad(`Finding ${must.map(f => f.n).join(', ')} cannot be kept: ${must[0].what}. Fix it and draft again; only the person can say they want it like that.`, 400);
    for (const f of hit) d.kept[f.id] = why.slice(0, 300);
  }
  const unseen = shots.filter((p, i) => !d.seen[p.id] && shots.findIndex(q => q.id === p.id) === i), must = F.filter(f => f.mustFix), open = F.filter(f => !f.mustFix && !d.kept[f.id]), strip = f => ({ n: f.n, check: f.check, ...(f.card ? { card: f.card } : {}), at: clock(f.at || 0), what: f.what, ...(f.fix ? { fix: f.fix } : {}), ...(f.mustFix ? { mustFix: true } : {}) });
  d.kept = Object.fromEntries(Object.entries(d.kept).filter(([k]) => by.has(k)));
  if (unseen.length) {
    if (!d.open) try { d.open = { look: (d.looks = (d.looks || 0) + 1), sheets: sheetsFor(s, unseen, sig) }; } catch (e) { const why = 'the sheets need Python with Pillow'; save(s, { ...d, cannot: why }); NOTES.log(s.job, { kind: 'draft', text: `The agent could not look this draft over: ${why} (${String(e.stderr || e.message).trim().split('\n').pop().slice(0, 160)})` }); return { cannot: why, next: 'You cannot look this draft over. Tell the person that, in plain words, with why.' }; }
    save(s, d); const shown = d.open.sheets.reduce((n, x) => n + x.stills.length, 0);
    return { look: d.open.look, stills: shots.length, toLookAt: unseen.length, sheets: d.open.sheets.map(({ file, cards }) => ({ file, cards })), ...(d.compare && d.compare.length ? { besideTheReference: d.compare.map(x => ({ reference: x.reference, file: x.file })) } : {}), findings: [...must, ...open].map(strip), ...(refused ? { refused } : {}), next: `${refused ? refused + ' ' : ''}${WHAT}.${unseen.length > shown ? ` ${unseen.length - shown} more stills come after these.` : ''}` };
  }
  const stuck = must.length && alone(s) > SELF ? must.filter(f => f.check !== 'credits').map(f => f.what).slice(0, 4).join('; ') || null : null;
  Object.assign(d, { done: !open.length && (!must.length || !!stuck), stuck, at: Date.now() }); save(s, d);
  if (d.done) return { done: true, stills: shots.length, kept: F.filter(f => d.kept[f.id]).map(f => ({ what: f.what, why: d.kept[f.id] })), next: stuck ? `You tried ${alone(s)} drafts. Tell the person what is still wrong and ask how they want it: ${stuck}.` : 'This draft is looked over. Show them the storyboard, and say in plain words what you kept and why.' };
  return { stills: shots.length, findings: [...must, ...open].map(strip), ...(refused ? { refused } : {}), next: `${must.length ? `Fix every finding with mustFix, draft again, and call this again: Studio shows you only the stills that changed.` : ''}${open.length ? ` Answer the others: fix them in the next draft, or call this with keep: [{ n: [numbers] or check: "${open[0].check}", why }] for what is right as it is.` : ''}`.trim() };
}

// the draft this gate is about: the current one of the last 12 h, with no render made from it yet (a new render has a gate of its own: render-review.mjs frameGate)
function subject(s) {
  const at = s && s.job && s.drafted && ms(s.drafted.at); if (gated() || !at || process.env.STUDIO_PREVIEWS === 'off' || !C.draftIsCurrent(s) || Date.now() - at > 12 * 3600e3 || !existsSync(join(buildOf(s), 'cut.json'))) return null;
  if (C.outputsOf(s).some(f => { try { return /reel(-fx)?-v\d+\.mp4$/.test(basename(f)) && statSync(join(C.ROOT, f)).mtimeMs > at; } catch { return false; } })) return null;
  // edits newer than the draft: the agent is past it and on its way to the next one. It may say so; there is no board to sign until then (storyboard-export.mjs)
  if (['word-edits.json', 'card-edits.json'].some(f => (statSync(join(C.ROOT, 'jobs', s.job, f), { throwIfNoEntry: false }) || {}).mtimeMs > at + 1)) return null;
  const d = load(s); return d.signed === at ? null : { at, d, sig: BP.sigOf(buildOf(s)) }; // signed: this draft, whatever the render that follows writes into its build
}
const TOLD = 'Look your draft over first: studio_review_draft, until it answers done. Say what each sheet shows, fix what must be fixed, and answer the other findings.';
// why there is no card to sign yet, or null. With no agent here nobody will look, so nothing waits for one
export function left(s) { const x = CH.presence().connected && subject(s); return !x || (x.d.sig === x.sig && ((x.d.done && !x.d.stuck) || x.d.cannot)) ? null : x.d.sig === x.sig && x.d.stuck ? `This draft still has: ${x.d.stuck}. Nobody is asked to sign that.` : TOLD; }
// they asked to see the storyboard and it waited for the look (draft-loop.mjs ended): Studio says it is there once the look is over. r: what look() answered. Returns r
export function owed(r) {
  const s = C.load(), said = r.done || r.cannot ? DL.show(s) : null; if (!said) return r;
  C.applyPatch(s, { reply: said, from: 'studio', kind: 'action' }); C.save(s); return { ...r, next: `Studio told them the storyboard is there. ${r.next}` };
}
// the person signed the whole board off: they have seen this draft, so nothing waits on the agent's look any more. sum: sb-ready.mjs summary. Returns sum
export function signed(s, sum) { if (sum && sum.allReady && !gated() && s.job && existsSync(join(buildOf(s), 'cut.json'))) save(s, { ...load(s), sig: BP.sigOf(buildOf(s)), done: true, stuck: null, open: null, signed: ms((s.drafted || {}).at) }); return sum; }
// every reply of the agent (kit/mcp.mjs, through core.mjs checkWords)
export function gate(s, { replyTo } = {}) {
  const x = subject(s); if (!x) return null;
  if (x.d.sig === x.sig && x.d.cannot) return { line: `Studio: nobody looked this draft over, because its pictures could not be made. What stopped it: ${x.d.cannot}.` };
  if (x.d.sig === x.sig && x.d.done) return x.d.stuck ? { line: `Studio: still wrong on this draft: ${x.d.stuck}.` } : null;
  const ids = [].concat(replyTo ?? []).map(Number); if ((s.chat || []).some(m => m.role === 'user' && ids.includes(m.id) && ms(m.at) > x.at)) return { line: 'Studio: this draft is not looked over yet.' };
  throw bad(`${TOLD} Your reply waits until then, except an answer to a message the person wrote after this draft (studio_reply with replyTo).`);
}
