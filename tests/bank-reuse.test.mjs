// A link the teardown bank read before joins a new video at once: copied in, never downloaded or read again
// (take 3A 12-13: six banked links were downloaded and torn down again, 15 minutes and more).
// - TB.reusable finds a bank entry by the link, and only while its teardown (Reel.md) and video are on disk
// - POST /api/reference/url with a banked link: ready in seconds, no download stage, the teardown never runs (it fails here
//   if it does), the job gets its own copy of the folder (.read-from names the bank's) and of the video
// - removing it from the video deletes the copy, never the bank's video
// Run: node tests/bank-reuse.test.mjs   (no network, no Python: the stand-in teardown is set to fail)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-bank-reuse-test-'));
process.env.STUDIO_DIR = STATE;
const TB = await import('../kit/studio/td-bank.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const wait = ms => new Promise(r => setTimeout(r, ms));

// a reading the bank kept: its teardown folder and the downloaded video, both outside the kit
const URL1 = 'https://www.youtube.com/watch?v=bankreuse01', SLUG = TB.slugOf(URL1), SRC = join(STATE, 'td-src'), VIDEO = join(STATE, 'src.mp4');
mkdirSync(SRC, { recursive: true });
copyFileSync(join(ROOT, 'examples', 'recipes', 'cinematic.Reel.md'), join(SRC, 'Reel.md'));
writeFileSync(join(SRC, 'frames-read.json'), JSON.stringify({ read: 'before' }));
writeFileSync(VIDEO, Buffer.alloc(2048, 1));
mkdirSync(join(TB.bankDir(), SLUG), { recursive: true });
writeFileSync(join(TB.bankDir(), SLUG, 'meta.json'), JSON.stringify({ slug: SLUG, url: URL1, site: 'youtube', title: 'Banked reel', seconds: 12, teardown: SRC, video: VIDEO }));
const HOLD = join(STATE, 'hold'); mkdirSync(HOLD); writeFileSync(join(HOLD, 'fail'), ''); // the stand-in teardown fails at once if it ever runs

const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, LOOKS_DIR: join(STATE, 'looks'), STUDIO_TEARDOWN: 'tests/fixtures/fake-teardown.mjs', FAKE_TEARDOWN_HOLD: HOLD, STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_VLM: 'off', STUDIO_BROLL_AUTO: '', STUDIO_CLOUD: '', CHROME_PATH: join(STATE, 'no-chrome') };
const made = [];
let srv;
try {
  await t('TB.reusable: found by the link while its teardown and video are on disk, null when either is gone', async () => {
    const hit = TB.reusable(ROOT, URL1);
    assert.ok(hit, 'the banked link is reusable');
    assert.strictEqual(hit.slug, SLUG); assert.strictEqual(hit.dir, resolve(SRC)); assert.strictEqual(hit.video, resolve(VIDEO)); assert.strictEqual(hit.title, 'Banked reel');
    assert.strictEqual(TB.reusable(ROOT, 'https://www.youtube.com/watch?v=notbanked01'), null, 'a link the bank never read');
    assert.strictEqual(TB.reusable(ROOT, null), null);
  });
  await t('TB.reusable: a bank entry whose video was deleted is not reusable', async () => {
    const s2 = 'yt-gonevideo1', d = join(TB.bankDir(), s2); mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'meta.json'), JSON.stringify({ slug: s2, url: 'https://www.youtube.com/watch?v=gonevideo1', teardown: SRC, video: join(STATE, 'deleted.mp4') }));
    assert.strictEqual(TB.reusable(ROOT, 'https://www.youtube.com/watch?v=gonevideo1'), null);
  });

  srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  let out = '';
  const url = await new Promise((ok, bad) => { srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + '\n' + out))); });
  const api = async (p, b) => { const r = await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); j.status = r.status; return j; };
  const item = async id => ((await api('/api/state')).state.reference.queue || []).find(x => x.id === id);

  let it;
  await t('a banked link is ready in seconds: no download, no teardown, its own copy of the folder and the video', async () => {
    const j = await api('/api/reference/url', { urls: [URL1] }); assert.strictEqual(j.status, 202, JSON.stringify(j).slice(0, 300));
    const id = j.added[0].id; assert.notStrictEqual(j.added[0].status, 'failed', 'a banked link needs no downloader: ' + JSON.stringify(j.added[0]));
    const end = Date.now() + 15000;
    for (;;) { it = await item(id); if (it && ['ready', 'failed'].includes(it.status)) break; assert.ok(Date.now() < end, 'not ready in 15 s: ' + JSON.stringify(it)); await wait(100); }
    made.push(join(ROOT, it.out), it.file);
    assert.strictEqual(it.status, 'ready', 'copied from the bank, not torn down again (the stand-in teardown fails): ' + JSON.stringify(it));
    assert.strictEqual(it.bank, SLUG); assert.strictEqual(it.title, 'Banked reel');
    assert.ok(it.stages.list.every(x => x.id !== 'download'), 'nothing to download');
    assert.ok(existsSync(join(ROOT, it.out, 'Reel.md')), 'the teardown is in the job\'s own folder');
    assert.notStrictEqual(resolve(ROOT, it.out), resolve(SRC), 'a copy, not the bank\'s folder');
    assert.strictEqual(readFileSync(join(ROOT, it.out, '.read-from'), 'utf8').trim(), resolve(SRC));
    assert.deepStrictEqual(JSON.parse(readFileSync(join(ROOT, it.out, 'frames-read.json'), 'utf8')), { read: 'before' }, 'what was read before comes along');
    assert.ok(it.file && existsSync(it.file) && resolve(it.file) !== resolve(VIDEO), 'its own copy of the video');
    assert.ok(it.extracted, 'the breakdown shows');
    assert.strictEqual((await api('/api/state')).state.reference.active, id, 'the video uses it');
  });

  await t('removing it from the video deletes the copy and leaves the bank\'s video', async () => {
    const r = await api('/api/reference/item', { id: it.id, action: 'remove' }); assert.strictEqual(r.status, 200);
    assert.ok(!existsSync(it.file), 'the copy went'); assert.ok(existsSync(VIDEO), 'the bank\'s video stays');
  });
} finally {
  if (srv) srv.kill();
  for (const p of made) if (p) rmSync(p, { recursive: true, force: true });
  rmSync(STATE, { recursive: true, force: true });
}
console.log(`\n${n} bank reuse tests passed`);
