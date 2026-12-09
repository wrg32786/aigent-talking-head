// The storyboard stop (kit/studio/sb-ready.mjs) and the low-memory notice (kit/studio/render-notes.mjs), chat-first Studio.
// Unit tests need no server; the last tests start a throwaway Studio (STUDIO_TX_SIGNOFF=1) and use its real routes.
// Run: node --test test/storyboard-stop.test.mjs
process.env.STUDIO_MODE = 'gated'; // Regression coverage for the original sign-off workflow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import * as SBR from '../kit/studio/sb-ready.mjs';
import { tools as memoryTools } from '../kit/studio/memory-tools.mjs';
import { mount } from '../kit/studio/memory-api.mjs';
import * as C from '../kit/studio/core.mjs';
import * as RN from '../kit/studio/render-notes.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const card = (n, over = {}) => ({ n, start: n, end: n + 1, said: `line ${n}`, cutIn: null, titles: [], graphics: [], broll: [], effects: [], extras: [], ...over });
const mk = () => { const r = mkdtempSync(join(tmpdir(), 'sbr-')); mkdirSync(join(r, 'jobs', 'j'), { recursive: true }); return r; };

test('nothing is ready until the person checks it', () => {
  const r = mk(), cards = [card(1), card(2)];
  const s = SBR.summary(r, 'j', cards);
  assert.equal(s.allReady, false); assert.equal(s.readyCount, 0); assert.deepEqual(s.open.map(x => x.n), [1, 2]);
  assert.match(SBR.gateMessage(s), /0 of 2 cards are checked.*card 1.*card 2/);
});

test('checking every card makes the storyboard ready; unchecking one opens it again', () => {
  const r = mk(), cards = [card(1), card(2)];
  SBR.setReady(r, 'j', cards[0], true); SBR.setReady(r, 'j', cards[1], true);
  assert.equal(SBR.summary(r, 'j', cards).allReady, true); assert.equal(SBR.gateMessage(SBR.summary(r, 'j', cards)), null);
  SBR.setReady(r, 'j', cards[1], false);
  const s = SBR.summary(r, 'j', cards); assert.equal(s.allReady, false); assert.deepEqual(s.open.map(x => x.n), [2]);
});

test('a card that changes unchecks itself, the others stay checked', () => {
  const r = mk(), cards = [card(1), card(2), card(3)];
  cards.forEach(c => SBR.setReady(r, 'j', c, true));
  const changed = [cards[0], card(2, { effects: [{ id: 'halo-ring', at: 2.1, seconds: 1 }] }), cards[2]];   // an effect was added to card 2
  const s = SBR.summary(r, 'j', changed);
  assert.deepEqual(s.open.map(x => x.n), [2]); assert.equal(s.open[0].why, 'changed since you checked it');
  // the line, a title, B-roll, the intro or the call to action changing counts too
  for (const over of [{ said: 'other words' }, { titles: [{ text: 'T', at: 2 }] }, { broll: [{ name: 'a.mp4', place: 'full', at: 2, seconds: 1 }] }, { extras: [{ kind: 'intro title', text: 'x', at: 0, seconds: 2 }] }, { end: 3.5 }])
    assert.notEqual(SBR.cardFp(card(2)), SBR.cardFp(card(2, over)), JSON.stringify(over));
  // a thumbnail or words per second is not something the person checks
  assert.equal(SBR.cardFp(card(2)), SBR.cardFp({ ...card(2), thumb: 'x.jpg', wps: 3 }));
});

test('writing under a checked card opens it until the person checks it again', () => {
  const r = mk(), cards = [card(1), card(2)];
  cards.forEach(c => SBR.setReady(r, 'j', c, true));
  SBR.addNote(r, 'j', cards[1], 'can the title come in later?', Date.now() + 5);
  const s = SBR.summary(r, 'j', cards);
  assert.deepEqual(s.open.map(x => x.n), [2]); assert.match(s.open[0].why, /wrote under it/);
  assert.equal(SBR.openNotes(r, 'j').length, 1);
  SBR.setReady(r, 'j', cards[1], true, Date.now() + 10);
  assert.equal(SBR.summary(r, 'j', cards).allReady, true); assert.equal(SBR.openNotes(r, 'j').length, 0);
});

test('a note needs text and a real card', () => {
  const r = mk();
  assert.throws(() => SBR.addNote(r, 'j', card(1), '   '), e => e.code === 400);
  assert.throws(() => SBR.addNote(r, 'j', null, 'x'), e => e.code === 404);
  assert.throws(() => SBR.setReady(r, 'j', null, true), e => e.code === 404);
});

test('the agent has no tool that checks a box', () => {
  const mcp = readFileSync(join(ROOT, 'kit', 'mcp.mjs'), 'utf8');
  assert.ok(!/storyboard\/ready/.test(mcp), 'no MCP tool reaches the checkbox route');
  assert.ok(!/storyboard\/note/.test(mcp), 'and none writes the person\'s card notes');
  const approve = memoryTools({}).find(t => t.name === 'approve_storyboard');
  assert.ok(approve.inputSchema.required.includes('message'));
  assert.match(mcp, /storyboard \(\{ allReady, readyCount, total, open/);   // get_task_log says which cards are open
});

test('chat approval requires the person’s own message about the presented board', async t => {
  const job = 'approval-' + randomUUID();
  const stateDir = mk(), jobDir = join(ROOT, 'jobs', job);
  const oldDir = process.env.STUDIO_DIR, oldMode = process.env.STUDIO_MODE;
  process.env.STUDIO_DIR = stateDir;
  delete process.env.STUDIO_MODE;
  t.after(() => {
    if (oldDir === undefined) delete process.env.STUDIO_DIR; else process.env.STUDIO_DIR = oldDir;
    process.env.STUDIO_MODE = oldMode;
    rmSync(stateDir, { recursive: true, force: true });
    rmSync(jobDir, { recursive: true, force: true });
  });
  const at = Date.now(), cards = [card(1, { revision: 'current' })];
  const message = (id, role, from, time) => ({ id, role, from, at: new Date(time).toISOString(), text: 'Looks good' });
  C.save({ ...C.defaultState(), job, chat: [
    message(1, 'user', 'ui', at - 1),
    message(2, 'assistant', 'agent', at + 1),
    message(3, 'user', 'ui', at + 1),
    message(4, 'user', 'assistant', at + 1),
    { id: 5, role: 'user', from: 'ui', text: 'Looks good' },
  ] });
  const board = { ready: true, changedAt: at - 2, presentedAt: at, cards };
  const route = mount({ boardNow: () => board, readBody: req => req.body, update() {}, json: (_res, status) => status });
  const approve = memoryTools({
    seen() {},
    studioPost: (_args, path, body) => route({ method: 'POST', body }, {}, new URL(path, 'http://localhost')),
  }).find(tool => tool.name === 'approve_storyboard').direct;

  for (const [body, status] of [[{}, 400], [{ message: 99 }, 400], [{ message: 2 }, 400],
    [{ message: 4 }, 400], [{ message: 1 }, 409], [{ message: 5 }, 409]]) {
    await assert.rejects(approve(body), err => err.code === status);
    assert.equal(SBR.summary(ROOT, job, cards).allReady, false);
  }
  delete board.presentedAt;
  await assert.rejects(approve({ message: 3 }), err => err.code === 409);
  board.presentedAt = at;
  assert.equal(await approve({ message: 3 }), 200);
  assert.equal(SBR.read(ROOT, job).ready[1].message, 3);
});

test('the page: a box and a Send button under each card, and typing alone sends nothing', () => {
  const html = readFileSync(join(ROOT, 'kit', 'studio', 'public', 'chat.html'), 'utf8');
  assert.match(html, /data-ready="\$\{c\.n\}"/); assert.match(html, /data-note="\$\{c\.n\}"/); assert.match(html, /data-sendnote="\$\{c\.n\}"/);
  assert.ok(!/addEventListener\('input'[^)]*storyboard\/note/.test(html) && !/oninput="[^"]*storyboard\/note/.test(html), 'no sending on input');
  assert.match(html, /e\.key==='Enter'/);   // Enter inside the card's box clicks its Send button
});

// ---- the low-memory notice ----
test('low memory: the note names the numbers and says the cutout will be rough', () => {
  const mem = { needGB: 8.8, freeGB: 3.4 };
  const n = RN.maskNotes({ mem, choice: 'front', hasMaskTitles: true, cutoutFx: ['Halo ring', 'Clone line'] });
  assert.equal(n.length, 2);
  assert.match(n[0], /low on memory.*8\.8 GB.*3\.4 GB.*in front of you/);
  assert.match(n[1], /Halo ring, Clone line.*rough.*8\.8 GB free and 3\.4 GB is free/);
  assert.match(RN.maskNotes({ mem, choice: 'light', hasMaskTitles: true })[0], /lighter cutout.*rough/);
  assert.match(RN.maskNotes({ mem, choice: 'anyway', hasMaskTitles: true })[0], /may stop partway/);
});
test('plenty of memory and no cutout effects: nothing to say; a missing model is said', () => {
  assert.deepEqual(RN.maskNotes({ mem: { needGB: 8.8, freeGB: 20 }, hasMaskTitles: false, cutoutFx: [] }), []);
  const n = RN.maskNotes({ mem: { needGB: 8.8, freeGB: 20 }, cutoutFx: ['Halo ring'], installed: false });
  assert.match(n[0], /not installed/);
});

// ---- through a real Studio ----
test('server: render is 409 until every card is checked, get_task_log names the open ones, a memory fallback is told first', async () => {
  const STATE = mkdtempSync(join(tmpdir(), 'sb-srv-')), JOB = 'sb-stop-test-' + process.pid, JD = join(ROOT, 'jobs', JOB);
  mkdirSync(join(JD, 'build'), { recursive: true });
  writeFileSync(join(JD, 'build', 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 6 }], titles: 'ovlt/%04d.png', mask: 'mask.mkv' }));
  writeFileSync(join(JD, 'spoken-fx.json'), JSON.stringify({ effects: [{ id: 'halo-ring', start: 1, end: 2 }], intro: { start: 0, end: 1, text: 'Hello' } }));
  writeFileSync(join(JD, 'build', 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ mode: 7, text: 'Save time', start: 2, end: 4.5 }] }) + ';');
  writeFileSync(join(JD, 'build', 'words.json'), JSON.stringify({ 'x.mp4': [[0,.3,'Why'],[.4,.7,'three'],[.8,1,'cameras?'],[3,3.4,'Save'],[3.5,4,'time.']] }));
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_CLOUD: 'off', MASK_MODEL: 'fast', MEMCHECK_FREE_GB: '3', STUDIO_TX_SIGNOFF: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', CHROME_PATH: join(STATE, 'no-chrome') };
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  try {
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server stopped: ' + out.slice(-400)))); setTimeout(() => bad(new Error('no server')), 30000).unref(); });
    const req = async (p, body) => { const r = await fetch(url + p, { method: body !== undefined ? 'POST' : 'GET', headers: body !== undefined ? { 'content-type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, j }; };
    await req('/api/state', { job: JOB });
    const planned = await req('/api/beat-plan', {});
    assert.equal(planned.status, 200, JSON.stringify(planned.j));
    assert.deepEqual(planned.j.bookFindings, []);
    // the board once its pictures are through (here they cannot be made): until then the text on them is not checked, and nothing is ready
    const board = async () => { for (let i = 0; ; i++) { const b = (await req('/api/storyboard')).j; if (!b.previews || b.previews.status !== 'building' || i > 200) return b; await new Promise(ok => setTimeout(ok, 150)); } };
    const b0 = await board();
    assert.equal(b0.ready, true); assert.ok(b0.cards.length >= 1); assert.equal(b0.signoff.allReady, false); assert.ok(b0.cards.every(c => c.ready === false));
    assert.ok(b0.cards[0].extras.some(x => x.kind === 'intro title'), 'the intro rides on the card it starts in');
    // render: 409, and it says which cards are open
    let r = await req('/api/render', {}); assert.equal(r.status, 409, JSON.stringify(r.j)); assert.match(r.j.error, /Waiting for the storyboard: 0 of \d+ cards are checked.*card 1/);
    // get_task_log carries the same list
    const lg = (await req('/api/task/log')).j; assert.equal(lg.storyboard.allReady, false); assert.equal(lg.storyboard.open[0].n, 1);
    // a note under card 1 goes to the chat tagged with the card
    const nt = await req('/api/storyboard/note', { n: 1, text: 'does this need a title?' }); assert.equal(nt.status, 200, JSON.stringify(nt.j));
    const chat = (await req('/api/state')).j; const st = chat.state || chat;
    assert.ok((st.chat || []).some(m => m.role === 'user' && /^\[Card 1, .*\] does this need a title\?/.test(m.text)), 'the note is in the chat, tagged with card 1');
    assert.equal((await req('/api/storyboard/note', { n: 1, text: '  ' })).status, 400);
    assert.equal((await req('/api/storyboard/ready', { n: 99, ready: true })).status, 404);
    // the person checks every card: the storyboard no longer blocks (the render may fail later, here on the fake clip)
    for (const c of b0.cards) assert.equal((await req('/api/storyboard/ready', { n: c.n, ready: true })).status, 200);
    // ... but card 1 had a note, written before the check: the check is newer, so it is ready
    const b1 = await board(); assert.equal(b1.signoff.allReady, true, JSON.stringify(b1.signoff));
    // a change on a card (an effect moves) unchecks it
    writeFileSync(join(JD, 'spoken-fx.json'), JSON.stringify({ effects: [{ id: 'halo-ring', start: 2, end: 3 }], intro: { start: 0, end: 1, text: 'Hello' } }));
    const moved = await req('/api/beat-plan', {});
    assert.equal(moved.status, 200, JSON.stringify(moved.j));
    assert.deepEqual(moved.j.bookFindings, []);
    const b2 = await board(); assert.equal(b2.signoff.allReady, false); assert.ok(b2.cards.some(c => !c.ready && /changed/.test(c.readyWhy)));
    r = await req('/api/render', {}); assert.equal(r.status, 409); assert.match(r.j.error, /Waiting for the storyboard/);
    for (const c of b2.cards) await req('/api/storyboard/ready', { n: c.n, ready: true });
    // low memory (3 GB free, the fast cutout needs about 7.9): still refused with the numbers, and with "front" it goes ahead only after Studio tells the person
    r = await req('/api/render', {}); assert.equal(r.status, 409); assert.match(r.j.error, /Not enough free memory/);
    r = await req('/api/render', { memory: 'front' });
    assert.equal(r.status, 202, JSON.stringify(r.j)); assert.ok(r.j.notes.length >= 2); assert.match(r.j.notes.join(' '), /low on memory[^.]*7\.9 GB[^.]*3 GB/);
    const lg2 = (await req('/api/task/log')).j; assert.ok(lg2.notes.some(x => /low on memory/.test(x)), 'recorded in get_task_log');
    const st2 = (await req('/api/state')).j; const chat2 = (st2.state || st2).chat || [];
    assert.ok(chat2.some(m => m.role === 'assistant' && /low on memory/.test(m.text) && /rough/.test(m.text)), 'and said to the person in the chat');
  } finally { try { srv.kill('SIGKILL'); } catch {} rmSync(STATE, { recursive: true, force: true }); rmSync(JD, { recursive: true, force: true }); }
});
