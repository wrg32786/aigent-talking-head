// Loop 4e, the chat path end to end (Studio on a free port, the agent's real tools over stdio, a scripted agent): the person's message must never be lost.
// What happened: a state read of 57 KB carried their new message at its end, cut off; the agent's next reply had no replyTo and marked that unread message
// answered, so the next wait said nothing was new; then it drafted twice against "please hold off on changes". Now (kit/studio/state-read.mjs,
// kit/studio/channel.mjs, kit/studio/draft-loop.mjs held):
// - the state read stays under its budget, newest chat first, with their unread words on top, word for word, and those count as read only then
// - every tool result and every refusal carries their unread words on top; a reply with no replyTo only answers what the agent was shown
// - "hold off" / "don't change anything yet" refuses the agent's drafts and edits until they say go; a question or a thank-you keeps the hold
// Run: node tests/chat-not-lost.e2e.mjs   (part of npm run check; needs nothing but Node)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'chat-lost-')), JOB = `chat-lost-${process.pid}`;
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const wait = ms => new Promise(r => setTimeout(r, ms));

// a session as big as Loop 4e's: a reference with a long breakdown, and 34 chat lines of long answers (57 KB in all)
const long = k => 'The plan keeps the second reel\'s clean look, big gold words above your head with a red brush word over them. '.repeat(k);
process.env.STUDIO_DIR = join(work, 'studio'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs'), base = C.defaultState(), at = i => new Date(Date.UTC(2026, 11, 5, 17, 0, i * 20)).toISOString();
const chat = Array.from({ length: 34 }, (_, i) => (i % 2 ? { id: i + 1, role: 'assistant', kind: 'reply', at: at(i), text: long(12) } : { id: i + 1, role: 'user', to: 'agent', status: 'answered', at: at(i), text: `line ${i + 1}, about the titles` }));
writeFileSync(join(process.env.STUDIO_DIR, 'state.json'), JSON.stringify({ ...base, job: JOB, chat, chatSeq: chat.length, reference: { ...(base.reference || {}), mode: 'influence', queue: [], effectAsk: long(120), extracted: { breakdown: long(120) } } }));
assert.ok(readFileSync(join(process.env.STUDIO_DIR, 'state.json'), 'utf8').length > 50000, 'the session is as big as Loop 4e\'s');

const env = { ...process.env, CI: '1', STUDIO_DIR: process.env.STUDIO_DIR, STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_VLM: 'off', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_BROLL_AUTO: '' };
const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open', '--signoff'], { cwd: ROOT, env }); let out = '';
const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out.slice(-800)}`))); });
const client = new Client({ name: 'scripted-agent', version: '1' }); await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(KIT, 'mcp.mjs')], cwd: ROOT, env: { ...env, STUDIO_PORT: url.split(':').pop() }, stderr: 'ignore' }));
// a call as the agent sees it: the text it reads (and the structured result), or the refusal it reads
const call = async (name, a = {}) => { const r = await client.callTool({ name, arguments: a }); return { error: !!r.isError, text: r.content[0].text, out: r.structuredContent }; };
const ok = async (name, a) => { const r = await call(name, a); if (r.error) throw new Error(`${name}: ${r.text.slice(0, 400)}`); return r; };
const no = async (name, a, re) => { const r = await call(name, a); assert.ok(r.error, `${name} went through: ${r.text.slice(0, 300)}`); assert.match(r.text, re); return r; };
const api = async (p, b) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => null) }; };
const lines = async () => (await api('/api/state')).j.state.chat || [], line = async id => (await lines()).find(m => m.id === id);
const say = async text => { assert.strictEqual((await api('/api/chat', { text })).status, 200); const m = (await lines()).filter(x => x.role === 'user').at(-1); assert.strictEqual(m.text, text); return m.id; };
const SKOOL = 'few things before you render. my skool page is tiny on a black screen, I wanted it like a split screen filling the top with me below and my head in front';
const HOLD = 'hey did you see my last message? please hold off on changes. why is my skool page tiny on black instead of a split screen with my head in front, why are the brush words thin';

try {
  await t('the agent listens, as in Studio', async () => { assert.strictEqual((await api('/api/settings', { chat: { backend: 'agent' } })).status, 200); const w = await ok('studio_wait_for_message', { timeout_s: 1 }); assert.deepStrictEqual(w.out.messages, []); });
  await t('a state read of a 57 KB session stays under its budget, newest chat first, with their new message on top word for word; only then is it read', async () => {
    const a = await say(SKOOL); assert.strictEqual((await line(a)).status, 'queued');
    const r = await ok('studio_get_state');
    assert.ok(r.text.length < 14000, `the state read is ${r.text.length} characters`); assert.strictEqual(Object.keys(r.out)[0], 'fromPerson', 'their words come first');
    assert.deepStrictEqual(r.out.fromPerson.messages.map(m => [m.id, m.text]), [[a, SKOOL]]); assert.match(r.out.fromPerson.note, new RegExp(`replyTo ${a}`));
    assert.strictEqual(r.out.state.chatOrder, 'newest first'); assert.strictEqual(r.out.state.chat[0].id, a, 'the newest line is the first one');
    assert.ok(r.out.earlierChat && r.out.earlierChat.lines > 0, 'older lines are counted, not lost'); assert.strictEqual(r.out.state.reference.more, 'studio_get_reference_teardown', 'the reference is its summary');
    assert.strictEqual((await line(a)).status, 'seen', 'shown, so read');
    await ok('studio_reply', { replyTo: a, text: 'Got it, the page goes on a split screen with you below.' });
  });
  let b;
  await t('Loop 4e: a message sent while the agent works is on top of its next result, and a reply with no replyTo does not answer it', async () => {
    b = await say(HOLD);
    const r = await ok('studio_reply', { text: 'That\'s the first draft on the Storyboard. Next I\'m filling the quiet stretches with a few more clean gold titles.' });
    assert.deepStrictEqual(r.out.fromPerson.messages.map(m => [m.id, m.text]), [[b, HOLD]], 'their message on top of the result of the reply');
    assert.ok(!r.out.answered.includes(b), `the reply answered ${r.out.answered}: a message the agent was not shown`);
    assert.strictEqual((await line(b)).status, 'seen', 'shown now, still open');
    assert.match(r.out.holding, new RegExp(`They asked you to hold off \\(message ${b}`), 'and that they asked to hold off');
  });
  await t('"hold off on changes": no draft, preview, render or edit of the agent\'s, each refusal says why', async () => {
    const before = C.load().finish;
    await no('studio_run', { action: 'draft', from: 'pieces' }, new RegExp(`waiting for an answer to message ${b}`));
    assert.deepEqual(C.load().finish, before, 'a refused draft cannot change its source');
    await ok('studio_reply', { replyTo: b, text: 'Sorry, I missed your earlier message. I\'m holding off now. Here is why each of those happened.' });
    for (const action of ['draft', 'quick', 'render']) await no('studio_run', { action }, new RegExp(`They asked you to hold off \\(message ${b}`));
    for (const name of ['render', 'render_cuts', 'render_bites']) await no(name, {}, /hold off/);
    await no('set_word_edits', { job: JOB, edits: { titles: [{ say: 'skool page', effect: ['titleBuild:word'] }] } }, /hold off/);
    await no('studio_reply', { text: 'Done.', patch: { pace: { energy: 'punchy' } } }, /hold off/);
    await ok('studio_reply', { text: 'Nothing changes until you say so.' });
  });
  await t('a question or a thank-you keeps the hold; a message read by the wait is word for word', async () => {
    const c = await say('why did those happen? don\'t change anything yet'), w = await ok('studio_wait_for_message', { timeout_s: 5 });
    assert.deepStrictEqual(w.out.messages.map(m => [m.id, m.text]), [[c, 'why did those happen? don\'t change anything yet']]);
    await ok('studio_reply', { replyTo: c, text: 'The page was set to fill the screen, so a tall page showed as a strip.' });
    await no('studio_run', { action: 'draft' }, new RegExp(`hold off \\(message ${c}`));
    const d = await say('thanks, hold for now, ill come back to it'); await ok('studio_reply', { replyTo: d, text: 'Holding.' }); await no('studio_run', { action: 'draft' }, /hold off/);
  });
  await t('their go lifts it, and the refusal before the agent read it carries it on top', async () => {
    const e = await say('ok, fix all three');
    const r = await no('studio_run', { action: 'draft' }, new RegExp(`waiting for an answer to message ${e}`));
    assert.ok(r.text.startsWith('{') && JSON.parse(r.text.slice(0, r.text.indexOf('\n\n'))).fromPerson.messages[0].text === 'ok, fix all three', 'their words on top of the refusal');
    await ok('studio_reply', { replyTo: e, text: 'Fixing all three now.' });
    const g = await call('studio_run', { action: 'draft' }); assert.ok(!/hold off/.test(g.text), 'the hold is gone: ' + g.text.slice(0, 200));
  });
  console.log(`\nthe chat is never lost: ${n} tests passed`);
} finally {
  try { await client.close(); } catch {} srv.kill(); await wait(300);
  for (const d of [join(ROOT, 'jobs', JOB), join(ROOT, 'inbox', 'studio', JOB)]) rmSync(d, { recursive: true, force: true, maxRetries: 5 });
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
