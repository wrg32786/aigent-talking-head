// A transcript change the person approves in the message that asks for it is signed off with it (lap5e item 7: "ok do 2, transcript change approved",
// then Studio still asked for a second ok: every change set the transcript back to pending, and the agent's approve_transcript on that message was refused
// as "from before the last change"). On a gardener's take:
//   1. correct_transcript with the person's message signs the change off with it, in one chat line; no second ok
//   2. a message that says to wait, one from before the last change, or one that is not theirs is refused, and the transcript is left as it was
//   3. with no message a change waits for their ok, as before
// Run: node tests/tx-ahead.test.mjs
import assert from 'assert';
import { execFileSync, spawn } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'tx-ahead-'));
Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), STUDIO_TX_SIGNOFF: '1' }); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs'), MEDIA = await import('../kit/studio/media.mjs'), TXR = await import('../kit/studio/tx-review.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

const take = join(work, 'garden.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x557744:s=180x320:d=3', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', take]);
const WORDS = [[0.1, 0.4, 'we'], [0.4, 0.8, 'plant'], [0.8, 1.2, 'fourty'], [1.2, 1.7, 'tomatoes'], [1.8, 2.2, 'each'], [2.2, 2.7, 'spring']];
writeFileSync(MEDIA.txFile(take), JSON.stringify({ total: 1, done: [0], vad: 3, aligned: { shift: 0, n: 0 }, words: WORDS, duration: 3 }));
const at = s => new Date(Date.now() + s * 1000).toISOString();
C.save({ ...C.defaultState(), job: 'tx-ahead-' + process.pid, footage: [take], chat: [
  { id: 1, role: 'assistant', from: 'assistant', at: at(-60), text: 'I would change "fourty" to "forty" in your transcript. Go?' },
  { id: 2, role: 'user', from: 'ui', at: at(-50), text: 'ok do it, transcript change approved' },
  { id: 4, role: 'assistant', from: 'assistant', at: at(-30), text: 'ok' }] });
const fix = text => [{ start: 0.8, end: 1.2, text, why: 'the number they said, from the message' }];

const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_MODE: 'gated', STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_BRAIN: '0', CHROME_PATH: join(work, 'no-chrome') } });
try {
  let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
  const post = async (p, b) => { const r = await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json() }; };
  const view = async () => (await (await fetch(url + '/api/transcript?path=' + encodeURIComponent(take))).json());
  const notes = () => C.load().chat.filter(m => m.kind === 'action' && /transcript/i.test(m.text)).map(m => m.text);
  await t('a change they approved in the message that asked for it is signed off with it, in one chat line', async () => {
    assert.strictEqual((await view()).status, 'pending');
    const r = await post('/api/transcript/correct', { path: take, changes: fix('forty'), message: 2, by: 'Claude Code', align: false });
    assert.strictEqual(r.status, 200, JSON.stringify(r.j)); const v = await view();
    assert.deepStrictEqual([v.status, v.text], ['approved', 'we plant forty tomatoes each spring']);
    assert.deepStrictEqual(notes(), ['I corrected the transcript (1 fix). It is signed off: you approved the change in your message. Draft, captions and effects can use it now.'], 'one line, no "needs your sign-off"');
  });
  await t('a message that says to wait, one from before the last change, or one that is not theirs is refused, and nothing changes', async () => {
    const before = await view(), s = C.load(); s.chat.push({ id: 5, role: 'user', from: 'ui', at: at(1), text: 'wait, don\'t change it yet' }); C.save(s);
    for (const [m, why] of [[5, /does not say yes to the change/], [2, /from before the last change to the transcript/], [4, /the id of the person's chat message/], [99, /the id of the person's chat message/]]) {
      const r = await post('/api/transcript/correct', { path: take, changes: fix('four'), message: m, by: 'Claude Code', align: false });
      assert.ok(r.status >= 400 && why.test(r.j.error), `message ${m}: ${JSON.stringify(r)}`);
    }
    assert.deepStrictEqual([(await view()).status, (await view()).text], [before.status, before.text], 'left as it was');
  });
  await t('with no message a change waits for their ok, as before', async () => {
    const r = await post('/api/transcript/correct', { path: take, changes: fix('fourteen'), by: 'Claude Code', align: false });
    assert.strictEqual(r.status, 200); assert.strictEqual((await view()).status, 'pending');
    assert.match(notes().pop(), /It needs your sign-off before captions, effects or a draft use it\.$/);
    const mcp = readFileSync(join(KIT, 'mcp.mjs'), 'utf8'); assert.ok(/'\/api\/transcript\/correct', \{ path: a\.path, changes: a\.changes, message: a\.message, by: agentName\(\) \}/.test(mcp), 'the agent\'s tool sends their message');
    assert.ok(typeof TXR.ahead === 'function');
  });
  await t('set_transcript that moves only word times keeps the sign-off and says so; another word needs it again', async () => {
    assert.strictEqual((await post('/api/transcript/approve', { path: take })).status, 200); assert.strictEqual((await view()).status, 'approved');
    const words = (await view()).words, moved = words.map((w, i) => i >= words.length - 3 ? [w[0], +(w[1] - 0.05).toFixed(2), w[2]] : w);
    let r = await post('/api/transcript/replace', { path: take, words: moved, why: 'three end words retimed from the speech', by: 'Claude Code' });
    assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.strictEqual((await view()).status, 'approved');
    assert.strictEqual(notes().pop(), 'I moved word times in the transcript only (the same words in the same order), so your sign-off stands.');
    r = await post('/api/transcript/replace', { path: take, words: moved.map((w, i) => i === 0 ? [w[0], w[1], 'they'] : w), why: 'retyped', by: 'Claude Code' });
    assert.strictEqual((await view()).status, 'pending');
    assert.match(notes().pop(), /^I rewrote the transcript\. It needs your sign-off/);
  });
  await t('approve, draft, then a fix that only moves times: the sign-off stands but a render waits for a new draft', async () => {
    assert.strictEqual((await post('/api/transcript/approve', { path: take })).status, 200);
    const s = C.load(), build = join(ROOT, 'jobs', s.job, 'build'); mkdirSync(build, { recursive: true }); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [] }));
    s.drafted = { key: 'tx-ahead', from: 'test', at: Date.now() }; C.save(s); await new Promise(ok => setTimeout(ok, 20));
    const words = (await view()).words, moved = words.map((w, i) => i === words.length - 1 ? [w[0], +(w[1] - 0.04).toFixed(2), w[2]] : w);
    assert.strictEqual((await post('/api/transcript/replace', { path: take, words: moved, why: 'the last word retimed', by: 'Claude Code' })).status, 200);
    assert.strictEqual((await view()).status, 'approved');
    const r = await post('/api/quick', {});
    assert.strictEqual(r.status, 409, JSON.stringify(r.j)); assert.match(r.j.error, /changed after the draft \(word times moved\), so draft again first/);
  });
  console.log(`\ntranscript approved ahead: ${n} tests passed`);
} finally { srv.kill(); rmSync(work, { recursive: true, force: true }); rmSync(join(ROOT, 'jobs', 'tx-ahead-' + process.pid), { recursive: true, force: true }); }
