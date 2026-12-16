import { gated } from './editor-mode.mjs';
import * as BookGates from '../book-gates/studio.mjs';
// The memory page's routes (kit/studio/web/src/Memory.jsx, /memory), the effect pick, the plan before a draft and the storyboard sign-off
// given in the chat. The server passes its helpers in. Changing or deleting what is remembered is the person's, on the page:
// those calls carry the page header and no agent tool makes them.
import { createReadStream, createWriteStream, existsSync, rmSync } from 'fs';
import { pipeline } from 'stream/promises';
import { basename, dirname, join } from 'path';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import * as BEATS from './beat-plan.mjs';
import * as RFX from './ref-effects.mjs';
import * as FMT from './font-match.mjs';
import * as PAL from './palettes.mjs';
import * as SBR from './sb-ready.mjs';
import * as IA from './inbox-approve.mjs';
import * as LOOK from './draft-look.mjs';
import { PY } from '../logo-fetch.mjs';
const bad = (m, code = 400) => Object.assign(new Error(m), { code });

export function mount({ json, readBody, update, boardNow, publishBoard, beatsNow, waitsFor = () => null }) {
  const page = req => { if (req.headers['x-studio-page'] !== '1') throw bad('Only the person changes or deletes what Studio remembers, on the Memory page.', 403); };
  const view = () => ({ dir: MEM.dir(), bytes: MEM.total(), caps: MEM.CAPS, moments: BEATS.MOMENTS, entries: MEM.list().map(e => { const files = MEM.get(e.kind, e.name).files.map(f => basename(f)); return { ...e, pictures: files.filter(f => /\.jpg$/i.test(f)).map(f => `/api/memory/file/${e.kind}/${e.name}/${f}`) }; }) });
  return async function route(req, res, u) {
    const p = u.pathname, M = req.method;
    // which effects of their references they want: Studio posts the list in the chat, the agent brings the answer with the id of their message
    if (p === '/api/effect-pick' && M === 'POST') {
      const b = await readBody(req); let out = null; if (!C.copiesStyle(C.load().reference)) throw bad('no reference is being copied, so there is nothing to pick');
      // more of a long list, when they ask for it in other words than "more" (that one Studio answers itself: kit/studio/ref-effects.mjs saidMore)
      if (b.more) { update(x => { const t = RFX.more(x); if (t) C.applyPatch(x, { reply: t, from: 'assistant' }); out = { posted: !!t, next: t ? 'More of the list is in the chat, with the same numbers. Wait for their answer.' : 'The whole list is in the chat already. Wait for their answer.' }; }); return json(res, 200, out); }
      if (b.use === undefined) { update(x => { const L = RFX.asked(x); C.applyPatch(x, { reply: L.text, from: 'assistant' }); out = { posted: true, items: L.items, next: `The list is in the chat${L.more.length ? ': what the reels do most. Studio shows more of it by itself each time they say "more" (asked in other words: call this with more: true), and the numbers stay the same' : ''}. Wait for their answer, then call this again with use ("all", "none", or the numbers) and message.` }; }); return json(res, 200, out); }
      update(x => { const r = RFX.answer(x, { use: b.use, message: b.message }); NOTES.add(x.job, { kind: 'signoff', text: `Effects picked from the references: ${r.picked.all ? 'all you can do' : `${r.picked.use.length} of them`}`, message: r.picked.message }, { chat: x.chat }); out = { picked: r.picked.use, all: r.picked.all, message: r.picked.message, warnings: RFX.warnings(x), next: 'studio_plan_video: only these, and what you know fits.' }; }); return json(res, 200, out);
    }
    // which fonts and colors for the titles: Studio posts the pair of fonts as a picture and the palettes as swatches. A click is the answer, or the
    // agent brings what they said
    if (p === '/api/color-pick' && M === 'POST') {
      const b = await readBody(req), ui = req.headers['x-studio-page'] === '1', beats = () => beatsNow(C.load()), card = s => { const L = beats(); return FMT.card(s, { said: L.map(x => x.said).join(' '), title: L.length ? BEATS.phrase(L[0].said).split(' ') : [] }); }; let out = null;
      if (b.fonts !== undefined) {
        const s = C.load(), q = [...s.chat].reverse().find(m => m.fonts), r = FMT.choose(s, b.fonts, 'you'); if (r.errs.length) throw bad(r.errs.join('; ')); if (gated() && !ui) C.personSaid(s, b.message, q ? Date.parse(q.at) : 0, 'these fonts'); const now = await card(s);
        update(x => { C.applyPatch(x, { fontPair: b.fonts, from: 'ui' }); const m = q && x.chat.find(y => y.id === q.id); if (m) m.fonts = now; if (ui) C.applyPatch(x, { say: `${now.fonts} for the titles.`, from: 'ui', toAgent: true }); }); return json(res, 200, { fonts: now, next: 'Saved. The next draft has them.' });
      }
      if (b.pick === undefined) {
        const s = C.load(), copies = C.copiesStyle(s.reference); if (!copies && beats().length) update(x => { FMT.fit(x, beats().map(y => y.said).join(' ')); }); // no reel: the pair that fits what is said
        const fonts = await card(C.load()); if (!fonts && !copies) throw bad('There are no words yet to choose title fonts for: add a take and wait until it is transcribed.', 409); const a = PAL.ask(C.load(), { fonts, noFonts: b.noFonts });
        update(x => { if (a.palettes.length) x.reference.palettes = { at: Date.now(), for: C.colorSig(x.reference), list: a.palettes }; C.applyPatch(x, { reply: a.text, from: 'assistant' }); Object.assign(x.chat[x.chat.length - 1], a.palettes.length ? { palettes: a.palettes } : {}, fonts ? { fonts } : {}); });
        return json(res, 200, { posted: true, palettes: a.palettes, ...(fonts ? { fonts } : {}), next: 'It is in the chat. Wait for their answer, then call this again with pick (the number of the colors, or their own) or fonts (the id of another pair, or the name the question gives it), and message. When they click, it is saved by itself.' });
      }
      update(x => { out = PAL.answer(x, { pick: b.pick, message: b.message, from: ui ? 'ui' : 'agent' }); if (ui) C.applyPatch(x, { say: `${out.name} for the titles.`, from: 'ui', toAgent: true }); }); return json(res, 200, { colors: out, next: 'Saved. Draft, or go on with the next question.' });
    }
    if (p === '/api/beat-plan' && M === 'POST') {
      const body = await readBody(req), s = C.load(), why = waitsFor(s); if (why) throw bad(why, 409);
      if (gated()) await BEATS.prepareLogos(s, beatsNow(s), body);
      const current = C.load(); if (current.job !== s.job) throw bad('The open video changed while looking for logos.', 409);
      const wait = waitsFor(current); if (wait) throw bad(wait, 409);
      const r = BEATS.plan(current, beatsNow(current), body); const review = BookGates.reviewJob(s.job); Object.assign(r, gated() ? { bookFindings: review.flags.filter(f => !f.waived), scorecard: review.card, bookReview: review.report } : BookGates.brief(review.flags)); update(() => {}); if (!gated()) publishBoard(C.load()); return json(res, 200, r);
    }
    // "looks good" said in the chat: the cards the person means, with the id of their message (the page's checkboxes do the same)
    if (p === '/api/storyboard/approve' && M === 'POST') {
      const b = await readBody(req), s = C.load(), board = boardNow(s); if (!board.ready) throw bad('there is no storyboard yet: draft first', 409);
      if (!gated() && !board.presentedAt) throw bad('Show the current storyboard with its stills before approval.',409);
      const all = b.cards === undefined || b.cards === 'all', want = all ? board.cards : [].concat(b.cards).map(n => board.cards.find(c => c.n === +n) || (() => { throw bad(`no card ${n}`, 404); })());
      const m = C.personSaid(s, b.message, Math.max(board.changedAt,board.presentedAt || 0), 'the last change to the storyboard'), before = SBR.summary(C.ROOT, s.job, want);
      if (gated()) BookGates.requireBooks(s.job);
      // text nobody can read is fixed first, unless the person saw it and wants it like that; what the reference asks for and they decline, their sign-off answers
      if (before.text.length) { if (SBR.hard(before.text).length && b.textOk !== true) throw bad(SBR.textMessage(before), 409); SBR.textOk(C.ROOT, s.job, want, { by: 'chat', message: m.id }); }
      for (const c of want) SBR.setReady(C.ROOT, s.job, c, true, Date.now(), { by: 'chat', message: m.id });
      const say = all ? 'every storyboard card' : `storyboard card${want.length === 1 ? '' : 's'} ${want.map(c => c.n).join(', ')}`;
      NOTES.log(s.job, { kind: 'signoff', text: `Looks good: ${say}`, message: m.id }, { chat: s.chat });
      update(x => { C.applyPatch(x, { reply: `Signed off ${say} (you said so in the chat).`, from: 'assistant', kind: 'action' }); });
      return json(res, 200, { ok: true, signed: want.map(c => c.n), signoff: LOOK.signed(s, SBR.summary(C.ROOT, s.job, boardNow(C.load()).cards)) });
    }
    // a sign-off the person gave in the AIgent Inbox: only a Yes signed with their pinned key, for this board (kit/studio/inbox-approve.mjs)
    // the Inbox card that asks for that sign-off, in Studio's words (id, q, yes) for the board as it is now: ?cards=5,6 or none for all
    if (p === '/api/storyboard/inbox-card' && M === 'GET') {
      const s = C.load(), board = boardNow(s); if (!board.ready) throw bad('there is no storyboard yet: draft first', 409);
      const q = u.searchParams.get('cards'), cards = !q || q === 'all' ? 'all' : q.split(',').map(n => board.cards.find(c => c.n === +n) ? +n : (() => { throw bad(`no card ${n}`, 404); })());
      const sum = SBR.summary(C.ROOT, s.job, cards === 'all' ? board.cards : board.cards.filter(c => cards.includes(c.n))); if (sum.text.length) throw bad(SBR.textMessage(sum), 409); const look = LOOK.left(s); if (look) throw bad(look, 409); // nobody is asked to sign words they cannot read, or a draft the agent did not look over
      return json(res, 200, IA.card(s.job, board, cards));
    }
    if (p === '/api/storyboard/approve-signed' && M === 'POST') {
      const b = await readBody(req), s = C.load(), board = boardNow(s); if (!board.ready) throw bad('there is no storyboard yet: draft first', 409);
      if (!gated() && !board.presentedAt) throw bad('Show the current storyboard with its stills before approval.', 409);
      const r = IA.approve({ root: C.ROOT, slug: b.slug, answer: b.answer, job: s.job, board }), say = r.all ? 'every storyboard card' : `storyboard card${r.cards.length === 1 ? '' : 's'} ${r.cards.map(c => c.n).join(', ')}`;
      NOTES.log(s.job, { kind: 'signoff', text: `Looks good: ${say} (signed in the AIgent Inbox, ${b.answer.decision})` }, { chat: s.chat });
      update(x => { C.applyPatch(x, { reply: `Signed off ${say} (your signed answer in the AIgent Inbox).`, from: 'assistant', kind: 'action' }); });
      return json(res, 200, { ok: true, signed: r.cards.map(c => c.n), signoff: LOOK.signed(s, SBR.summary(C.ROOT, s.job, boardNow(C.load()).cards)) });
    }
    // a drift from the plan the person chose on purpose: that one flag is waived with their message and why (kit/studio/sb-ready.mjs waive)
    if (p === '/api/storyboard/waive' && M === 'POST') {
      const b = await readBody(req), s = C.load(), board = boardNow(s); if (!board.ready) throw bad('there is no storyboard yet: draft first', 409);
      BookGates.onBoard(s.job,board);
      const card = board.cards.find(c => c.n === +b.card); if (!card) throw bad(`no card ${b.card}`, 404);
      const m = C.personSaid(s, b.message, card.problems?.some(p => p.check === 'book' && p.drift === b.drift) ? NOTES.read(s.job).plan?.at : 0), w = SBR.waive(C.ROOT, s.job, card, { drift: b.drift, why: b.why, message: m.id, said: m.text, by: 'chat' });
      NOTES.log(s.job, { kind: 'decision', text: `Kept as they chose, card ${card.n}: ${w.what} (${w.why})`, message: m.id }, { chat: s.chat });
      return json(res, 200, { ok: true, waived: w, signoff: SBR.summary(C.ROOT, s.job, boardNow(C.load()).cards) });
    }
    if (p === '/api/memory' && M === 'GET') return json(res, 200, view());
    if (p === '/api/memory/item' && M === 'POST') {
      page(req); const b = await readBody(req); if (b.action === 'delete') { if (!MEM.remove(b.kind, b.name)) throw bad('it is gone already', 404); } else MEM.edit(b.kind, b.name, b);
      return json(res, 200, view());
    }
    if (p === '/api/memory/export' && M === 'GET') {
      // a plain GET, so any website could start one with an <img>: a cross-site one is refused, as on the folder routes
      if (req.headers['sec-fetch-site'] === 'cross-site') throw bad('An export starts only from the Memory page.', 403);
      const f = await MEM.exportZip(PY); res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="studio-memory-${new Date().toISOString().slice(0, 10)}.zip"` });
      return pipeline(createReadStream(f), res).finally(() => rmSync(dirname(f), { recursive: true, force: true }));
    }
    if (p === '/api/memory/import' && M === 'POST') {
      page(req); const f = join(MEM.dir(), `.import-${process.pid}.zip`); MEM.index(); let n = 0; req.on('data', d => { n += d.length; if (n > MEM.CAPS.total) req.destroy(); });
      try { await pipeline(req, createWriteStream(f)); const r = MEM.importZip(PY, f, { replace: u.searchParams.get('replace') === '1' }); return json(res, 200, { ...r, ...view() }); } finally { rmSync(f, { force: true }); }
    }
    const m = p.match(/^\/api\/memory\/file\/([a-z]+)\/([a-z0-9-]+)\/([a-z0-9._-]+\.jpg)$/i);
    if (m && M === 'GET') { const e = MEM.get(m[1], m[2]), f = e && e.files.find(x => basename(x) === m[3]); if (!f || !existsSync(f)) throw bad('not found', 404); res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-cache' }); return createReadStream(f).pipe(res); }
    return false;
  };
}
