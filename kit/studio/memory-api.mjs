// The memory page's routes (kit/studio/web/src/Memory.jsx, /memory), the effect pick, the plan before a draft and the storyboard sign-off
// given in the chat. The server passes its helpers in. Changing or deleting what is remembered is the person's, on the page:
// those calls carry the page header and no agent tool makes them.
import { createReadStream, createWriteStream, existsSync, rmSync } from 'fs';
import { pipeline } from 'stream/promises';
import { basename, join } from 'path';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import * as BEATS from './beat-plan.mjs';
import * as RFX from './ref-effects.mjs';
import * as PAL from './palettes.mjs';
import * as SBR from './sb-ready.mjs';
import { PY } from '../logo-fetch.mjs';
const bad = (m, code = 400) => Object.assign(new Error(m), { code });

export function mount({ json, readBody, update, boardNow, beatsNow, waitsFor = () => null }) {
  const page = req => { if (req.headers['x-studio-page'] !== '1') throw bad('Only the person changes or deletes what Studio remembers, on the Memory page.', 403); };
  const view = () => ({ dir: MEM.dir(), bytes: MEM.total(), caps: MEM.CAPS, moments: BEATS.MOMENTS, entries: MEM.list().map(e => { const files = MEM.get(e.kind, e.name).files.map(f => basename(f)); return { ...e, pictures: files.filter(f => /\.jpg$/i.test(f)).map(f => `/api/memory/file/${e.kind}/${e.name}/${f}`) }; }) });
  return async function route(req, res, u) {
    const p = u.pathname, M = req.method;
    // which effects of their references they want: Studio posts the list in the chat, the agent brings the answer with the id of their message
    if (p === '/api/effect-pick' && M === 'POST') {
      const b = await readBody(req); let out = null; if (!C.copiesStyle(C.load().reference)) throw bad('no reference is being copied, so there is nothing to pick');
      if (b.use === undefined) { update(x => { const L = RFX.asked(x); C.applyPatch(x, { reply: L.text, from: 'assistant' }); out = { posted: true, items: L.items, next: 'The list is in the chat. Wait for their answer, then call this again with use ("all", "none", or the numbers) and message.' }; }); return json(res, 200, out); }
      update(x => { const r = RFX.answer(x, { use: b.use, message: b.message }); NOTES.add(x.job, { kind: 'signoff', text: `Effects picked from the references: ${r.picked.all ? 'all you can do' : `${r.picked.use.length} of them`}`, message: r.picked.message }, { chat: x.chat }); out = { picked: r.picked.use, all: r.picked.all, message: r.picked.message, warnings: RFX.warnings(x), next: 'studio_plan_video: only these, and what you know fits.' }; }); return json(res, 200, out);
    }
    // which colors and fonts for the titles: Studio posts the palettes as swatches in the chat, with the picture of the fonts. A click on one is the answer, or the agent brings what they said
    if (p === '/api/color-pick' && M === 'POST') {
      const b = await readBody(req); let out = null; if (!C.copiesStyle(C.load().reference)) throw bad('no reference is being copied, so there are no colors to pick from');
      if (b.pick === undefined) { const a = PAL.ask(C.load(), b); update(x => { x.reference.palettes = { at: Date.now(), for: C.colorSig(x.reference), list: a.palettes }; C.applyPatch(x, { reply: a.text, from: 'assistant' }); Object.assign(x.chat[x.chat.length - 1], { palettes: a.palettes, picture: a.picture }); out = { posted: true, palettes: a.palettes, next: 'The swatches are in the chat. Wait for their answer, then call this again with pick (the number, or their own colors) and message. When they click one it is saved by itself.' }; }); return json(res, 200, out); }
      const ui = req.headers['x-studio-page'] === '1'; update(x => { out = PAL.answer(x, { pick: b.pick, message: b.message, from: ui ? 'ui' : 'agent' }); if (ui) C.applyPatch(x, { say: `${out.name} for the titles.`, from: 'ui', toAgent: true }); }); return json(res, 200, { colors: out, next: 'Saved. Draft, or go on with the next question.' });
    }
    if (p === '/api/beat-plan' && M === 'POST') { const why = waitsFor(C.load()); if (why) throw bad(why, 409); const s = C.load(), r = BEATS.plan(s, beatsNow(s), await readBody(req)); update(() => {}); return json(res, 200, r); }
    // "looks good" said in the chat: the cards the person means, with the id of their message (the page's checkboxes do the same)
    if (p === '/api/storyboard/approve' && M === 'POST') {
      const b = await readBody(req), s = C.load(), board = boardNow(s); if (!board.ready) throw bad('there is no storyboard yet: draft first', 409);
      const all = b.cards === undefined || b.cards === 'all', want = all ? board.cards : [].concat(b.cards).map(n => board.cards.find(c => c.n === +n) || (() => { throw bad(`no card ${n}`, 404); })());
      const m = C.personSaid(s, b.message, board.changedAt, 'the last change to the storyboard'), before = SBR.summary(C.ROOT, s.job, want);
      // text nobody can read is fixed first, unless the person saw it and wants it like that
      if (before.text.length) { if (b.textOk !== true) throw bad(SBR.textMessage(before), 409); SBR.textOk(C.ROOT, s.job, want, { by: 'chat', message: m.id }); }
      for (const c of want) SBR.setReady(C.ROOT, s.job, c, true, Date.now(), { by: 'chat', message: m.id });
      const say = all ? 'every storyboard card' : `storyboard card${want.length === 1 ? '' : 's'} ${want.map(c => c.n).join(', ')}`;
      NOTES.log(s.job, { kind: 'signoff', text: `Looks good: ${say}`, message: m.id }, { chat: s.chat });
      update(x => { C.applyPatch(x, { reply: `Signed off ${say} (you said so in the chat).`, from: 'assistant', kind: 'action' }); });
      return json(res, 200, { ok: true, signed: want.map(c => c.n), signoff: SBR.summary(C.ROOT, s.job, boardNow(C.load()).cards) });
    }
    if (p === '/api/memory' && M === 'GET') return json(res, 200, view());
    if (p === '/api/memory/item' && M === 'POST') {
      page(req); const b = await readBody(req); if (b.action === 'delete') { if (!MEM.remove(b.kind, b.name)) throw bad('it is gone already', 404); } else MEM.edit(b.kind, b.name, b);
      return json(res, 200, view());
    }
    if (p === '/api/memory/export' && M === 'GET') {
      const f = join(MEM.dir(), `.export-${process.pid}.zip`); MEM.exportZip(PY, f); res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="studio-memory-${new Date().toISOString().slice(0, 10)}.zip"` });
      return pipeline(createReadStream(f), res).finally(() => rmSync(f, { force: true }));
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
