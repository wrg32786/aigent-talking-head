// The kind of video on Start, in a real Chrome, no keys, no network:
// - nine chips under the point, our guess picked, the repo chip off until "A GitHub repo" is chosen
// - a click picks a kind and saves it; "Guess for me" goes back to the guess
// - "A GitHub repo" forces the repo kind and locks the row; "Me talking" gives your pick back
// - the B-roll step names the kind, and Change lands on the chips
// Needs Chrome. Run: node tests/studio-type.e2e.mjs
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';
import { findChrome } from '../kit/chrome.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-type-e2e-')), JOB = 'type-e2e-' + process.pid, INBOX = join(ROOT, 'inbox', 'studio', JOB);
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
process.env.STUDIO_DIR = STATE;
const C = await import('../kit/studio/core.mjs');
mkdirSync(INBOX, { recursive: true }); writeFileSync(join(INBOX, 'take.mp4'), 'x');
// no transcript yet: the guess comes from the point alone
writeFileSync(join(STATE, 'state.json'), JSON.stringify({ ...C.defaultState(), job: JOB, footage: [`inbox/studio/${JOB}/take.mp4`], point: 'How to set up a budget, step one to three' }));
const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_BROLL_AUTO: '', STUDIO_BRAIN: '' };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
const api = async (p, b) => (await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
const state = async () => (await api('/api/state')).state;

const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox'] });
const errs = [];
try {
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on('pageerror', e => errs.push(e.message));
  const checked = () => pg.$$eval('#type-chips [role="radio"][aria-checked="true"]', els => els.map(e => e.id));
  const kind = (id, by) => pg.waitForFunction(([id, by]) => { const el = document.getElementById('type-chips'); return el && el.dataset.type === id && el.dataset.by === by; }, [id, by]);
  await pg.goto(url + '/classic#step=start', { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('#type-chips');

  await t('nine chips under the point, the guess picked, the repo chip off', async () => {
    await kind('howto', 'guess');
    assert.strictEqual((await pg.$$('#type-chips [role="radio"]')).length, 9);
    assert.deepStrictEqual(await checked(), ['type-howto']);
    assert.match(await pg.textContent('#type-chips-says'), /We guessed from what you said\. Change it any time\./);
    assert.ok(await pg.isDisabled('#type-repo'));
    assert.strictEqual(await pg.textContent('#type-chips-h'), 'What kind of video is this?');
    // below the point field
    assert.ok(await pg.evaluate(() => document.getElementById('point-start').getBoundingClientRect().bottom <= document.getElementById('type-chips').getBoundingClientRect().top));
    const said = await pg.textContent('#type-chips');
    assert.ok(!said.includes(String.fromCharCode(0x2014)) && !/npm |node /.test(said), 'plain words, no terminal text');
    assert.strictEqual((await state()).contentType, null, 'a guess is not saved as your pick');
  });

  await t('a click picks a kind, by mouse or keyboard, and the next draft gets it', async () => {
    await pg.click('#type-story'); await kind('story', 'you');
    assert.deepStrictEqual(await checked(), ['type-story']);
    assert.strictEqual((await state()).contentType, 'story');
    const args = (await api('/api/state')).compose.args; assert.strictEqual(args[args.indexOf('--content-type') + 1], 'story');
    await pg.focus('#type-news'); await pg.keyboard.press('Enter'); await kind('news', 'you');
    assert.match(await pg.textContent('#type-chips-says'), /You picked this\./);
  });

  await t('"Guess for me" goes back to the guess', async () => {
    await pg.click('#type-guess'); await kind('howto', 'guess');
    assert.strictEqual((await state()).contentType, null);
    assert.ok(!(await pg.$('#type-guess')));
  });

  await t('"A GitHub repo" forces the repo kind and locks the row; "Me talking" gives your pick back', async () => {
    await pg.click('#type-opinion'); await kind('opinion', 'you');
    await pg.click('#about-repo'); await kind('repo', 'repo');
    assert.deepStrictEqual(await checked(), ['type-repo']);
    assert.strictEqual(await pg.$$eval('#type-chips [role="radio"]:disabled', els => els.length), 9);
    assert.match(await pg.textContent('#type-chips-says'), /Set by "A GitHub repo" above\./);
    await pg.click('#about-talk'); await kind('opinion', 'you');
    assert.ok(!(await pg.isDisabled('#type-story')));
  });

  await t('a kind we do not know is refused', async () => {
    const r = await fetch(url + '/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contentType: 'repo' }) });
    assert.strictEqual(r.status, 400); assert.strictEqual((await state()).contentType, 'opinion');
  });

  await t('the B-roll step names the kind, and Change lands on the chips', async () => {
    await pg.goto(url + '/classic#step=broll'); await pg.waitForSelector('#broll-type');
    assert.match(await pg.textContent('#broll-type'), /Kind of video: Opinion\./);
    await pg.click('#broll-type-change');
    await pg.waitForFunction(() => /step=start/.test(location.hash) && document.activeElement && document.activeElement.id === 'type-opinion');
    await api('/api/state', { contentType: null });
    await pg.goto(url + '/classic#step=broll'); await pg.waitForFunction(() => /How-to \(our guess\)/.test((document.getElementById('broll-type') || {}).textContent || ''));
  });

  await t('the row fits a phone', async () => {
    await pg.setViewportSize({ width: 390, height: 844 }); await pg.goto(url + '/classic#step=start'); await pg.waitForSelector('#type-chips');
    assert.ok(await pg.evaluate(() => document.getElementById('type-chips').getBoundingClientRect().right <= window.innerWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1));
  });

  assert.deepStrictEqual(errs, [], 'no page errors');
  console.log(`\n${n} checks passed`);
} finally { await browser.close(); srv.kill(); rmSync(STATE, { recursive: true, force: true, maxRetries: 5 }); rmSync(INBOX, { recursive: true, force: true, maxRetries: 5 }); }
