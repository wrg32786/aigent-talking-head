// Loop 4e, end to end through the chat path (Studio on a free port, the agent's real tools over stdio, a scripted agent): a page they captured goes on a
// talking take as the split screen, whatever place the agent asks for. In Loop 4e the agent set the Skool page to fill the screen, and a tall phone page
// showed as a small strip on black. Now the slot, the storyboard's lane and the render's insert all say split: the page fills the top half, the person is
// below with the head in front of its edge (kit/studio/lane.mjs placeFor, kit/page-card.mjs fills the top half), and the agent is told why.
// Run: node tests/page-split.e2e.mjs   (part of npm run check; needs ffmpeg for the page picture, says so and skips without it)
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as LANE from '../kit/studio/lane.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'page-split-')), JOB = `page-split-${process.pid}`;
if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.log('skip: the page split test needs ffmpeg'); process.exit(0); }
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const wait = ms => new Promise(r => setTimeout(r, ms));

// a drafted talking take of 12 s, and a tall phone capture of a page in the Vault, as capture_page leaves one
const STATE = join(work, 'studio'), LIB = join(work, 'vault'), build = join(ROOT, 'jobs', JOB, 'build'); mkdirSync(build, { recursive: true }); mkdirSync(join(LIB, 'items', 'page-skool'), { recursive: true }); mkdirSync(STATE, { recursive: true });
writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 12 }] }));
const LINES = ['I spent two weeks in the dunes.', 'With just my radio, our business kept growing.', 'Start in the AIgent Academy today.', 'Comment SUCCESS.'];
writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS = ' + JSON.stringify({ flips: LINES.map((l, k) => ({ start: k * 3 + 0.1, end: k * 3 + 2.8, text: l })) }) + ';\n');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xf4f4f4:s=1080x2600', '-frames:v', '1', join(LIB, 'items', 'page-skool', 'page.png')]);
const PAGE = { id: 'page-skool', kind: 'image', file: 'items/page-skool/page.png', name: 'The AIgent Academy', source: 'capture', rights: 'public-page', from: { what: 'page', url: 'https://www.skool.com/the-aigent-academy' }, sourceUrl: 'https://www.skool.com/the-aigent-academy', width: 1080, height: 2600, tags: ['page', 'portrait'] };
writeFileSync(join(LIB, 'vault.json'), JSON.stringify({ version: 1, items: [PAGE], trash: [] }));

// "whatever place is asked" is the opt-in gated workflow (STUDIO_MODE=gated), here and in the Studio below; AI-first Studio, the default since 12-08,
// keeps the place the agent asks for (lane.mjs placeFor), checked on its own at the end
process.env.STUDIO_MODE = 'gated';
const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_BROLL_LIBRARY: LIB, STUDIO_BROLL_AUTO: '', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_VLM: 'off', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', PEXELS_API_KEY: '', PIXABAY_API_KEY: '' };
const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env }); let out = '';
const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out.slice(-800)}`))); });
const client = new Client({ name: 'scripted-agent', version: '1' }); await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(KIT, 'mcp.mjs')], cwd: ROOT, env: { ...env, STUDIO_PORT: url.split(':').pop() }, stderr: 'ignore' }));
const call = async (name, a = {}) => { const r = await client.callTool({ name, arguments: a }); if (r.isError) throw new Error(`${name}: ${r.content[0].text.slice(0, 400)}`); return r.structuredContent; };
const api = async (p, b) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => null) }; };

try {
  await t('the person asks for the split in the chat, the agent puts the page on full, and it is the split with the reason told to the agent', async () => {
    assert.strictEqual((await api('/api/settings', { chat: { backend: 'agent' } })).status, 200); assert.strictEqual((await api('/api/state', { job: JOB })).status, 200);
    await api('/api/chat', { text: 'my skool page is tiny on a black screen, I wanted it like a split screen filling the top with me below and my head in front' });
    const w = await call('studio_wait_for_message', { timeout_s: 5 }); assert.strictEqual(w.messages.length, 1);
    const r = await call('fill_slot', { beat: 1, clip: PAGE.id, place: 'full' });
    assert.strictEqual(r.slot.place, 'top', 'the page is the split, not full'); assert.strictEqual(r.note, LANE.PAGE_SPLIT);
    await call('studio_reply', { replyTo: w.messages[0].id, text: 'Your page now fills the top half and you stay below, your head in front of it.' });
  });
  await t('the lane says split for every place asked, and a picture or a video keeps the place asked', async () => {
    for (const place of ['pip', 'frame', 'card', 'top']) assert.strictEqual((await call('fill_slot', { beat: 1, clip: PAGE.id, place })).slot.place, 'top', place);
    const lane = await call('list_broll', {}), spot = (lane.beats || lane.spots || []).find(b => b.n === 1);
    assert.strictEqual(((spot || {}).slot || {}).place, 'top', JSON.stringify(spot).slice(0, 300));
    assert.strictEqual(LANE.placeFor({ kind: 'image', sourceUrl: 'https://example.com/photo.jpg', from: { what: 'page' } }, 'full'), 'full', 'a picture by its own address is no page');
    assert.strictEqual(LANE.placeFor({ kind: 'video' }, 'full'), 'full');
  });
  await t('the render\'s insert of a page saved on full by an older session is the split too', async () => {
    const bt = [{ n: 1, start: 0, end: 12, seconds: 12, text: LINES.join(' ') }], x = LANE.inserts({ 1: { clip: PAGE.id, place: 'full' } }, bt, () => PAGE, c => c.file)[0];
    assert.deepStrictEqual([x.place, !!x.page], ['top', true]);
  });
  await t('AI-first Studio (the default) keeps the place the agent asks for on a page; with none asked a page is the split', async () => {
    delete process.env.STUDIO_MODE;
    try { assert.deepStrictEqual([LANE.placeFor(PAGE, 'full'), LANE.placeFor(PAGE, undefined)], ['full', 'top']); } finally { process.env.STUDIO_MODE = 'gated'; }
  });
  console.log(`\na page is a split screen: ${n} tests passed`);
} finally {
  try { await client.close(); } catch {} srv.kill(); await wait(300);
  for (const d of [join(ROOT, 'jobs', JOB), join(ROOT, 'inbox', 'studio', JOB)]) rmSync(d, { recursive: true, force: true, maxRetries: 5 });
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
