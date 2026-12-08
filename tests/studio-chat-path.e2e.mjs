// The whole chat path, end to end: Studio on a free port, the agent's real tools (kit/mcp.mjs over stdio), and a scripted agent in place of Claude, on a take of
// the kit's sample presenter. Gaps 5 and 8 of Loop 4d passed their own tests and still happened in the live path: titles in Instagram's top bar, and 21 drafts with
// no storyboard although the person asked twice. Through the brief, the transcript sign-off, the plan, a real draft and its storyboard, this fails when a title on
// the storyboard is inside the app's top strip, when the person asked to see the storyboard and it is not shown at the end of the next draft, or when the agent
// can draft more than three times with no word to them (kit/studio/draft-loop.mjs).
// Run: node tests/studio-chat-path.e2e.mjs   (needs ffmpeg, Chrome and the kit's Python; says so and skips without them; part of npm run check)
process.env.STUDIO_MODE = 'gated'; // Regression coverage for the original sign-off workflow.
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'chat-path-')), JOB = `chat-path-${process.pid}`;
const { findChrome } = await import('../kit/chrome.mjs'), PY = [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const has = { ff: !process.env.CI && spawnSync('ffmpeg', ['-version']).status === 0, py: !process.env.CI && spawnSync(PY, ['-c', 'import cv2, numpy']).status === 0 }; try { findChrome(); has.chrome = true; } catch { has.chrome = false; }
if (!has.ff || !has.chrome || !has.py) { console.log(`skip the chat path: it needs ${[!has.ff && 'ffmpeg', !has.chrome && 'Chrome', !has.py && 'the kit\'s Python (npm run setup:all)'].filter(Boolean).join(', ')}`); process.exit(0); }
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (fn, ms = 300000, what = 'it') => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await wait(500); } };

// the take: the sample presenter for eight seconds, with the words of the brief at the times the stand-in transcriber gives them
const TAKE = join(work, 'take.mp4'), LINE = 'I spent two weeks in the dunes. With just my radio, our business kept growing. Comment SUCCESS.'.split(' ');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', '24', '-t', '8', '-i', join(ROOT, 'showcase', 'source', 'presenter.jpg'), '-f', 'lavfi', '-i', 'sine=f=220:d=8', '-shortest', '-vf', 'scale=540:960', '-pix_fmt', 'yuv420p', '-c:a', 'aac', TAKE]);
const WORDS = join(work, 'words.json'); writeFileSync(WORDS, JSON.stringify({ 'chat-path-take': { duration: 8, words: LINE.map((w, i) => [+(0.3 + i * 0.44).toFixed(2), +(0.3 + i * 0.44 + 0.36).toFixed(2), w]) } }));
// a session with its video named, no music bed and no sounds, as the read-on-land tests start one
process.env.STUDIO_DIR = join(work, 'studio'); const C = await import('../kit/studio/core.mjs'), base = C.defaultState(); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
writeFileSync(join(process.env.STUDIO_DIR, 'state.json'), JSON.stringify({ ...base, job: JOB, sound: { ...base.sound, sfx: 'off' }, music: { ...base.music, bed: 'none' } }));
const env = { ...process.env, CI: '1', STUDIO_DIR: join(work, 'studio'), STUDIO_TX_SIGNOFF: '1', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_VLM: 'off', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_BROLL_AUTO: '', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', FAKE_TX_WORDS: WORDS, PYTHON: PY };
const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open', '--signoff'], { cwd: ROOT, env }); let out = '';
const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out.slice(-800)}`))); });
const client = new Client({ name: 'scripted-agent', version: '1' }); await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(KIT, 'mcp.mjs')], cwd: ROOT, env: { ...env, STUDIO_PORT: url.split(':').pop() }, stderr: 'ignore' }));
const call = async (name, a = {}) => { const r = await client.callTool({ name, arguments: a }); if (r.isError) throw new Error(r.content[0].text); return r.structuredContent; };
const api = async (p, b) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => null) }; };
const state = async () => (await api('/api/state')).j, chat = async () => (await state()).state.chat || [];
const say = async text => { assert.strictEqual((await api('/api/chat', { text })).status, 200); return (await chat()).filter(m => m.role === 'user').at(-1).id; };
const drafted = async () => until(async () => { const s = await state(); return s.task && s.task.kind === 'draft' && s.task.status !== 'running' ? s.task : null; }, 600000, 'the draft');
const draft = async () => { await call('studio_run', { action: 'draft' }); const k = await drafted(); assert.strictEqual(k.status, 'done', JSON.stringify(k).slice(0, 600)); };

try {
  await t('the brief, the take and the transcript sign-off go through the agent\'s own tools', async () => {
    const r = await fetch(`${url}/api/upload?kind=footage&name=chat-path-take.mp4`, { method: 'POST', body: readFileSync(TAKE) }); assert.strictEqual(r.status, 200);
    await say('make my reel for instagram reels, big gold words over my head, end on Comment SUCCESS');
    const w = await call('studio_wait_for_message', { timeout_s: 20 }); assert.ok(w.messages.some(m => /instagram reels/.test(m.text)), JSON.stringify(w).slice(0, 300));
    const take = (await state()).state.footage[0], tx = await until(async () => { const x = await call('get_transcript', { path: take }); return x.words && x.words.length ? x : null; }, 120000, 'the transcript');
    await call('studio_reply', { replyTo: w.messages.map(m => m.id), text: `Here are your words: ${tx.text}. Is this what you said?` });
    const ok = await say('ok'); await call('approve_transcript', { message: ok, path: take });
  });
  await t('the plan, their yes, and a real draft: Studio shows the storyboard they asked for at its end, and the next draft waits for their word', async () => {
    // the plan has the titles of Loop 4d's opening: a phrase of three lines over the head, and the word of the ask
    const P = await call('studio_plan_video', {}), beat = say => P.plan.beats.find(b => b.said.includes(say)) || P.plan.beats[0];
    if (process.env.DEBUG_PLAN) console.log(JSON.stringify(P.plan.beats.map(b => [b.n, b.said, b.moments])));
    await call('studio_plan_video', { beats: [{ n: beat('two weeks').n, fires: [{ id: 'titleStyle:italic-over', say: 'two weeks in the dunes', why: 'the hook, a gold word with a brush word over the head' }] }, { n: beat('SUCCESS').n, fires: [{ id: 'titleStyle:hero-word', say: 'Comment SUCCESS', why: 'the ask, the biggest word' }] }] });
    await call('studio_reply', { text: 'The plan: your words in gold over your head, SUCCESS big at the end. Shall I make it?' });
    const yes = await say('sounds good, make it and show me the storyboard'); await call('studio_plan_video', { message: yes }); await call('studio_reply', { replyTo: yes, text: 'Making the draft now.' });
    await draft(); assert.ok((await chat()).some(m => m.role === 'assistant' && /^Your storyboard is ready on the right, as it is now/.test(m.text || '')), 'Studio says the storyboard is there');
    await assert.rejects(call('studio_run', { action: 'draft' }), /Studio showed them the storyboard at the end of the last draft/);
  });
  await t('on the storyboard no title stands in the app\'s top bar', async () => {
    const b = await until(async () => { const x = (await api('/api/storyboard')).j; return x && x.previews && x.previews.status !== 'building' && x.previews.status !== 'waiting' ? x : null; }, 600000, 'the storyboard pictures');
    assert.strictEqual(b.previews.status, 'ready', JSON.stringify(b.previews).slice(0, 300));
    const L = JSON.parse(readFileSync(join(ROOT, 'jobs', (await state()).state.job, 'build', 'storyboard', 'layout.json'), 'utf8')), titles = (L.elements || []).filter(e => e.kind === 'title');
    assert.ok(L.safe && L.safe.y0 >= 250 && titles.length >= 1, JSON.stringify([L.safe, titles.length]));
    for (const e of titles) { const f = e.final || e.box; assert.ok(f.y0 >= L.safe.y0 - 1, `"${e.text}" starts at ${Math.round(f.y0)}, inside the app's top bar that ends at ${L.safe.y0}`);
      // and it was set there, not set in the bar and pushed out of it, which made the titles of Loop 4d smaller and put them on the head
      assert.ok(!(/safe-area/.test(e.action || '') && e.move && e.move.dy > 0 && (e.box || {}).y0 < L.safe.y0 - 4), `"${e.text}" was set in the bar at ${Math.round((e.box || {}).y0)} and pushed down ${e.move && e.move.dy} px`); } // the box has a margin of a few px
  });
  await t('lap2: one draft for each go and every draft shown, and asked again, the storyboard comes first', async () => {
    const fix = await say('make the gold words bigger'); await call('studio_reply', { replyTo: fix, text: 'Making them bigger.' });
    await draft();
    await assert.rejects(call('studio_run', { action: 'draft' }), /You have not shown them the draft you just made/);
    await call('studio_reply', { text: 'The words are bigger now, have a look at card 2.' });
    await assert.rejects(call('studio_run', { action: 'draft' }), /They have not answered the draft you showed them yet/);
    const ask = await say('just show me the storyboard how it is right now, I will look it over'); await call('studio_reply', { replyTo: ask, text: 'It is on the right, card by card.' });
    await assert.rejects(call('studio_run', { action: 'draft' }), /They asked to see the storyboard as it is now/);
  });
  console.log(`\nthe chat path: ${n} tests passed`);
} finally {
  try { await client.close(); } catch {} srv.kill(); await wait(300);
  if (!process.env.KEEP_JOB) for (const j of [JOB]) for (const d of [join(ROOT, 'jobs', j), join(ROOT, 'inbox', 'studio', j)]) rmSync(d, { recursive: true, force: true });
  rmSync(work, { recursive: true, force: true });
}
