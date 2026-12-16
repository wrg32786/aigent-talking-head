// The page's server and the agent's tools are two programs on one session. Saving in the same moment, one wrote its older copy over the other: 8 of 160 chat messages were gone.
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { tmpdir } from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const dir = mkdtempSync(join(tmpdir(), 'two-saves-')); process.env.STUDIO_DIR = dir; const CORE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'core.mjs'), C = await import(pathToFileURL(CORE).href); test.after(() => rmSync(dir, { recursive: true, force: true }));
const say = (s, text) => { const m = { id: s.chatSeq = (s.chatSeq || 0) + 1, role: 'user', text }; s.chat.push(m); return m; }, fresh = () => { const s = C.defaultState(); s.job = 'my-video'; say(s, 'first'); C.save(s); };

test('what each of two savers changed is kept, also a pick inside a list of picks; the last one stands where both changed the same', () => {
  fresh(); const a = C.load(), b = C.load(); a.point = 'ours'; a.picks = { ...a.picks, finish: { allow: ['warm'], deny: [] } }; b.contentType = 'ad'; b.picks = { ...b.picks, entrance: { allow: ['slide'], deny: [] } };
  C.save(a); C.save(b); const s = C.load(); assert.deepEqual([s.job, s.point, s.contentType, Object.keys(s.picks).sort()], ['my-video', 'ours', 'ad', ['entrance', 'finish']]); assert.equal(b.point, 'ours', 'the one who saved second has it all in hand too');
  // the page goes on with the session it has just saved
  b.point = 'mine now'; C.save(b); assert.equal(C.load().point, 'mine now');
  const c = C.load(), d = C.load(); c.point = 'one'; d.point = 'two'; C.save(c); C.save(d); assert.equal(C.load().point, 'two', 'both changed it: the last one stands, as before');
});

test('two messages in the same moment are both there, each with a number of its own', () => {
  fresh(); const a = C.load(), b = C.load(), x = say(a, 'from the person'), y = say(b, 'from the agent'); assert.equal(x.id, y.id); C.save(a); C.save(b);
  const s = C.load(); assert.deepEqual(s.chat.map(m => m.text), ['first', 'from the person', 'from the agent']); assert.deepEqual(s.chat.map(m => m.id), [1, 2, 3]); assert.equal(y.id, 3, 'who wrote it knows its number'); assert.equal(say(s, 'next').id, 4);
  // one changed an old message while the other wrote a new one; a chat that was cleared stays cleared
  const c = C.load(), d = C.load(); c.chat[0].read = true; say(d, 'more'); C.save(c); C.save(d); assert.deepEqual([C.load().chat[0].read, C.load().chat.length], [true, 4]);
  const e = C.load(), f = C.load(); e.chat = []; say(f, 'after'); C.save(e); C.save(f); assert.deepEqual(C.load().chat.map(m => m.text), ['after']);
});

test('a switch to another video and a change by the agent in the same moment: the change stays with the video it was made for, never in the other one', () => {
  for (const last of ['switch', 'agent']) {
    fresh(); const a = C.load(); a.job = 'old-' + last; C.save(a); const page = C.load(), early = C.load(), agent = C.load(); early.contentType = 'ad'; C.save(early); // an edit of the page just before the switch
    const sw = last === 'agent' ? C.load() : page; C.switchVideo(sw, { name: 'new-' + last }, { checkBusy: false }); agent.point = 'for the old one'; say(agent, 'for the old one'); agent.glossary = [{ say: 'AIgent', heard: 'agent' }];
    if (last === 'agent') { C.save(sw); C.save(agent); } else { C.save(agent); C.save(sw); }
    const s = C.load(), old = C.savedVideo('old-' + last); assert.equal(s.job, 'new-' + last, last); assert.ok(!s.point, last); assert.ok(!s.chat.some(m => m.text === 'for the old one'), last); assert.deepEqual(s.glossary, [{ say: 'AIgent', heard: 'agent' }], 'your words belong to every video');
    assert.deepEqual([old.point, old.contentType, old.chat.filter(m => m.text === 'for the old one').length], ['for the old one', 'ad', 1], last);
  }
  // both went to another video: the last one stands, and nothing of the other is in it
  fresh(); const x = C.load(), y = C.load(); C.switchVideo(x, { name: 'x-video' }, { checkBusy: false }); x.point = 'of x'; say(x, 'of x'); C.switchVideo(y, { name: 'y-video' }, { checkBusy: false }); C.save(x); C.save(y); assert.deepEqual([C.load().job, C.load().point || '', C.load().chat.some(m => m.text === 'of x')], ['y-video', '', false]);
  // a start from nothing is one too: what was still on its way for the video before does not come back
  fresh(); const b = C.load(), r = C.defaultState(); r.rev = b.rev; C.save(r); say(b, 'late'); b.point = 'late'; C.save(b); assert.deepEqual([C.load().job, C.load().point || '', C.load().chat.length, C.savedVideo('my-video').point], [null, '', 0, 'late']);
});

test('a reset is written as it is, and a lock left behind by a program that stopped holds nobody up', () => {
  fresh(); const s = C.defaultState(); s.rev = C.load().rev; C.save(s); assert.deepEqual([C.load().job, C.load().chat.length], [null, 0]);
  const lock = C.statePath() + '.lock'; writeFileSync(lock, ''); utimesSync(lock, new Date(Date.now() - 10000), new Date(Date.now() - 10000)); const t = Date.now(), a = C.load(); a.point = 'x'; C.save(a); assert.ok(Date.now() - t < 1000); assert.ok(!existsSync(lock));
  writeFileSync(lock, ''); const u = Date.now(); a.point = 'y'; C.save(a); assert.ok(Date.now() - u < 2600, 'never longer than about 2 s'); assert.equal(C.load().point, 'y'); rmSync(lock, { force: true });
});

test('two programs, about a hundred saves each in the same seconds: nothing is lost and every save counts', async () => {
  fresh(); const was = C.load().rev, js = `const C = await import(${JSON.stringify(pathToFileURL(CORE).href)}); const who = process.argv[1]; for (let n = 1; n <= 90; n++) { const s = C.load(); if (who === 'chat') s.chat.push({ id: s.chatSeq = (s.chatSeq || 0) + 1, role: 'agent', text: 'm' + n }); else s.lines = { ...s.lines, ['k' + n]: 1 }; C.save(s); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 + Math.random() * 20); }`;
  const go = who => new Promise((ok, no) => { const p = spawn(process.execPath, ['--input-type=module', '-e', js, who], { env: process.env, stdio: ['ignore', 'ignore', 'inherit'] }); p.on('exit', c => (c ? no(new Error(who + ' ' + c)) : ok())); });
  await Promise.all([go('chat'), go('lines')]); const s = JSON.parse(readFileSync(C.statePath(), 'utf8')); assert.equal(s.chat.length, 91); assert.equal(new Set(s.chat.map(m => m.id)).size, 91); assert.equal(Object.keys(s.lines).length, 90); assert.equal(s.rev - was, 180);
});
