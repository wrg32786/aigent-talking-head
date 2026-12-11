// Repo link and "never fail silently" (v1.32.1, real-user retest scenario E) in a real Chrome, no keys, no network:
// - "A GitHub repo" on Start switches to the Repo feature starter, "Me talking" drops it; the link typed there is saved
// - applying the starter again keeps the link; when the saved links change, the boxes show what is saved
// - Draft refused with a 400 shows its message on Review, and it stays there; B-roll shows it too
// Needs Chrome. Run: node tests/studio-repo-link.e2e.mjs
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';
import { findChrome } from '../kit/chrome.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-repo-link-e2e-')), JOB = 'repo-link-e2e-' + process.pid, INBOX = join(ROOT, 'inbox', 'studio', JOB);
const REPO = 'https://github.com/wrg32786/governed-agent-organizations';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// The legacy repo starter plans the B-roll and requires a repo link before drafting.
process.env.STUDIO_MODE = 'gated';
process.env.STUDIO_DIR = STATE;
const C = await import('../kit/studio/core.mjs');
// a take on disk so Draft is on (never read: the draft is refused before anything runs)
mkdirSync(INBOX, { recursive: true }); writeFileSync(join(INBOX, 'take.mp4'), 'x');
writeFileSync(join(STATE, 'state.json'), JSON.stringify({ ...C.defaultState(), job: JOB, footage: [`inbox/studio/${JOB}/take.mp4`] }));
const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_BROLL_AUTO: '' };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
const api = async (p, b) => (await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
const repos = async () => ((await api('/api/state')).state.videoPlan || { content: {} }).content.repos;

const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox'] });
const errs = [];
try {
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url + '/classic#step=start', { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('#about-repo');

  await t('"A GitHub repo" switches to the Repo feature starter and shows the link boxes', async () => {
    await pg.click('#about-repo'); await pg.waitForSelector('#build-repo-0');
    await pg.waitForFunction(() => /Repo feature/.test((document.getElementById('start-chosen') || {}).textContent || ''));
    assert.strictEqual((await api('/api/state')).state.startTemplate.name, 'repo-feature-breakout');
  });

  await t('"Me talking" drops the repo starter; "A GitHub repo" brings it back', async () => {
    await pg.click('#about-talk'); await pg.waitForFunction(() => !document.getElementById('build-repo-0'));
    const s = (await api('/api/state')).state;
    assert.strictEqual(s.startTemplate, undefined); assert.ok(!s.videoPlan.content.repoFeature);
    await pg.click('#about-repo'); await pg.waitForSelector('#build-repo-0');
    assert.strictEqual((await api('/api/state')).state.startTemplate.name, 'repo-feature-breakout');
  });

  await t('Draft with no repo link says what to do, on Review, and the line stays', async () => {
    await pg.goto(url + '/classic#step=review'); await pg.waitForSelector('#draft:not([disabled])');
    await pg.click('#draft'); await pg.waitForSelector('#draft-error');
    const said = await pg.textContent('#draft-error');
    assert.match(said, /Add a repo link on Start, under "A GitHub repo"/); assert.ok(!/Content step/.test(said));
    assert.ok(!(await pg.isVisible('#toast')), 'one line, no second copy in a toast');
    await pg.waitForTimeout(5000); // longer than a plain toast
    assert.ok(await pg.isVisible('#draft-error'), 'still on screen');
    await pg.goto(url + '/classic#step=broll'); await pg.waitForSelector('#broll-draft-error');
    assert.match(await pg.textContent('#broll-draft-error'), /Add a repo link on Start/);
  });

  await t('the link is saved on leaving the box, and the starter applied after keeps it', async () => {
    await pg.goto(url + '/classic#step=start'); await pg.waitForSelector('#build-repo-0');
    await pg.fill('#build-repo-0', REPO); await pg.press('#build-repo-0', 'Tab');
    await pg.waitForFunction(() => !document.getElementById('build-repo-need'));
    for (let i = 0; i < 40 && !(await repos()).length; i++) await pg.waitForTimeout(100);
    assert.deepStrictEqual(await repos(), [REPO]);
    await pg.goto(url + '/classic#step=review'); await pg.waitForSelector('#draft');
    assert.ok(!(await pg.$('#draft-error')), 'the refusal line goes once the link is in');
    await pg.goto(url + '/classic#step=start'); await pg.waitForSelector('#build-repo-0');
    await api('/api/templates/use', { name: 'repo-feature-breakout' });
    assert.deepStrictEqual(await repos(), [REPO]);
    assert.strictEqual(await pg.inputValue('#build-repo-0'), REPO);
  });

  await t('the boxes follow the saved links: none saved, none shown', async () => {
    await api('/api/video-plan', { content: { repoFeature: true, repos: [] } });
    await pg.waitForFunction(() => document.getElementById('build-repo-0').value === '');
    assert.ok(await pg.$('#build-repo-need'));
  });

  assert.deepStrictEqual(errs, [], 'no page errors');
  console.log(`\n${n} checks passed`);
} finally { await browser.close(); srv.kill(); rmSync(STATE, { recursive: true, force: true, maxRetries: 5 }); rmSync(INBOX, { recursive: true, force: true, maxRetries: 5 }); }
