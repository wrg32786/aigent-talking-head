// The person sees their storyboard when they ask, and hears what is being fixed (kit/studio/draft-loop.mjs). In Loop 4d the agent made 21 drafts in about
// 35 minutes without showing the board, also after "show me the storyboard when you can" and "just show me the storyboard how it is right now". The chat
// of that session, step by step. The whole chat path with the server and the agent's tools is tests/studio-chat-path.e2e.mjs.
// Run: node tests/draft-loop.test.mjs   (part of npm run check)
import assert from 'assert';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), DL = await import('../kit/studio/draft-loop.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const at = m => new Date(Date.UTC(2026, 11, 5, 12, m)).toISOString(), T = m => Date.UTC(2026, 11, 5, 12, m);
const s = { job: 'video-2026-12-05', chat: [] }, say = (id, m, text) => s.chat.push({ id, role: 'user', at: at(m), text }), reply = (id, m, text) => s.chat.push({ id, role: 'assistant', kind: 'reply', at: at(m), text }), note = (id, m) => s.chat.push({ id, role: 'assistant', kind: 'action', from: 'studio', at: at(m), text: 'B-roll picked itself' });

await t('Loop 4d: "make it and show me the storyboard" lets the first draft run and shows its storyboard when it ends; the next draft waits for their word', () => {
  say(31, 53, 'sounds good, make it and show me the storyboard'); reply(32, 53, 'Making the draft now.'); assert.strictEqual(DL.wait(s), null, 'the draft they asked for');
  assert.match(DL.ended(s, T(54)), /^Your storyboard is ready on the right, as it is now/); assert.match(DL.wait(s), /^Studio showed them the storyboard at the end of the last draft, as they asked \(message 31\)/);
  say(35, 57, 'trim the pauses'); assert.strictEqual(DL.wait(s), null, 'they answered: a draft for what they asked');
});
await t('lap2: one draft for each go, and every draft shown: the agent drafts again only after it showed the last one and they wrote; Studio\'s own notes are no word of the agent\'s', () => {
  reply(37, 58, 'Trimming the two pauses now.'); DL.ended(s, T(59)); assert.match(DL.wait(s), /^You have not shown them the draft you just made\. Show it first/, 'a redraft without showing it');
  note(36, 60); assert.match(DL.wait(s), /^You have not shown them the draft/, 'a note of Studio\'s is no showing');
  reply(38, 61, 'Here it is: the pauses are out, and the list on card 2 is still small, I can make it bigger.'); assert.match(DL.wait(s), /^They have not answered the draft you showed them yet/, 'shown, but no go since');
  say(39, 62, 'yes make the list bigger'); assert.strictEqual(DL.wait(s), null, 'their go: one draft');
  DL.ended(s, T(63)); reply(40, 64, 'The list is bigger now, have a look.'); assert.match(DL.wait(s), /^They have not answered/, 'one draft for that go');
});
await t('asked while a draft runs: it is shown when that draft ends; asked while none runs: the agent shows it first, as it is', () => {
  say(41, 83, 'hows it coming? show me the storyboard when you can'); assert.strictEqual(DL.ended(s, T(84)) !== null, true); assert.match(DL.wait(s), /message 41/);
  reply(42, 85, 'Here it is.'); say(43, 89, 'ok, make SUCCESS bigger'); assert.strictEqual(DL.wait(s), null); DL.ended(s, T(90));
  say(44, 92, 'just show me the storyboard how it is right now, I will look it over'); assert.match(DL.wait(s), /^They asked to see the storyboard as it is now \(message 44\)\. Show it to them first, as it is/);
  reply(45, 92.5, 'It is on the right, card by card.'); assert.match(DL.wait(s), /message 44/, 'a reply is no look at it: the draft waits for their word'); say(46, 95, 'ok, take the elk out'); assert.strictEqual(DL.wait(s), null, 'they answered');
  assert.deepStrictEqual(['trim the pauses', 'make SUCCESS bigger', 'the colors are off'].map(x => DL.asked({ job: 'j', chat: [{ id: 1, role: 'user', at: at(1), text: x }] })), [null, null, null], 'an ordinary message asks for nothing');
});
await t('an edit that names "it" is no ask to see the board, and "make it bigger and show me the storyboard" after a draft is for that draft', () => {
  // read as asks, these held the agent's draft until the person wrote again
  const after = text => { const x = { job: 'j', chat: [{ id: 1, role: 'user', at: at(1), text: 'make my reel' }] }; DL.ended(x, T(2)); x.chat.push({ id: 2, role: 'user', at: at(3), text }); return x; };
  for (const x of ['give it more energy', 'I want to see it in gold', 'show the logo bigger on it', 'send it to me when the render is done', 'leave it as it is now', 'can you see if the draft can be shorter']) { const v = after(x); assert.deepStrictEqual([DL.asked(v), DL.wait(v)], [null, null], x); }
  for (const x of ['can I see the storyboard?', 'let me see it', 'show me what you have so far', 'send me the draft']) assert.match(DL.wait(after(x)) || '', /^They asked to see the storyboard as it is now \(message 2\)/, x);
  const both = after('ok, make the title bigger and show me the storyboard'); assert.strictEqual(DL.wait(both), null, 'the draft they asked for goes');
  { const first = structuredClone(both); assert.equal(DL.ended(first, T(4), 'look it over first'), null, 'a draft the agent has not looked over is not shown'); assert.equal(DL.asked(first).id, 2, 'and they are still owed it'); assert.equal(first.boardLoop.ends.length, (both.boardLoop ? both.boardLoop.ends.length : 0) + 1); }
  assert.match(DL.ended(both, T(4)), /^Your storyboard is ready on the right/); assert.match(DL.wait(both), /^Studio showed them the storyboard at the end of the last draft, as they asked \(message 2\)/);
});
await t('a bare "stop" holds like "hold off" until a go; "stop" inside an edit or a remark does not', () => {
  const one = (...texts) => DL.held({ job: 'j', chat: texts.map((text, i) => ({ id: i + 1, role: 'user', at: at(i), text })) });
  for (const x of ['stop', 'STOP!', 'please stop', 'ok stop, why is my page tiny?', 'that looks wrong. stop.', 'stop for now']) assert.match(one(x) || '', /^They asked you to hold off \(message 1/, x);
  for (const x of ['stop the music at 0:12', 'the brush words stop too early', 'make it stop on the last word', 'non-stop energy please']) assert.strictEqual(one(x), null, x);
  assert.strictEqual(one('stop', 'why did it do that?'), one('stop'), 'a question keeps it'); assert.strictEqual(one('stop', 'ok go ahead'), null, 'their go lifts it');
});
await t('"hold on" and "hold it" said on their own hold; asked of a title or a logo, how long it stays up, they are edits', () => {
  const one = text => DL.held({ job: 'j', chat: [{ id: 1, role: 'user', at: at(0), text }] });
  for (const x of ['hold on', 'Hold on, let me check', 'hold up!', 'Hold it! I need to look', 'hold on a sec', 'hold it right there', 'please hold off on changes']) assert.match(one(x) || '', /^They asked you to hold off \(message 1/, x);
  for (const x of ['hold it a bit longer on screen', 'can you hold on the logo for two seconds', 'make the title hold on screen longer', 'hold up the logo higher']) assert.strictEqual(one(x), null, x);
});
await t('it is wired in: the agent\'s draft passes the gate, and a draft that ends tells it', () => {
  const src = readFileSync(join(ROOT, 'kit/studio/server.mjs'), 'utf8'); assert.ok(src.includes('(PF.wait(s) || DL.wait(s))') && src.includes('const sb = DL.ended(x, Date.now(), LOOK.left(x))'));
  assert.ok(src.includes("if (w === 'agent' && DL.held(C.load())) return;") && src.includes("b && b.by === 'agent' ? 'agent' : true"), 'the agent\'s draft that waits for the words does not start by itself during a hold');
});
console.log(`\ndraft loop: ${n} tests passed`);
