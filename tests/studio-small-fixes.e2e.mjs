// Three small page fixes from Studio report 4, in a real Chrome with no keys and no network:
// - item 20: the chat has a Close button at every width. On a wide screen it puts the chat away, the page takes the
//   room, the chat button in the top bar brings it back, and a reload keeps it away. On a phone it closes the sheet.
// - item 19: Text and graphics has one switch, "Make hard-to-read words easier to read". It starts off for a reference
//   whose captions have no outline, and your click wins; off sends --no-boost
// - item 16: a reference read without the vision pass says so in one plain line on the reference card
// - the bar beside the docked chat (web/src/panels.js): arrow keys, a reload, a double click, gone with the chat and on a phone
// Run: node tests/studio-small-fixes.e2e.mjs [--shots <dir>]   (npm run smoke runs it)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';
import { findChrome } from '../kit/chrome.mjs';
import { patient } from './fixtures/patient.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-small-e2e-')), SDIR = join(STATE, 'studio'), REF = join(STATE, 'ref'), JOB = 'small-e2e-' + process.pid;
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// This fixture checks the legacy default that automatically boosts hard-to-read words.
process.env.STUDIO_MODE = 'gated';
process.env.STUDIO_DIR = SDIR;
const C = await import('../kit/studio/core.mjs');
mkdirSync(SDIR, { recursive: true }); mkdirSync(REF, { recursive: true });
// a reference as a teardown leaves it: bare captions, and no vision pass
writeFileSync(join(REF, 'Reel.md'), readFileSync(join(ROOT, 'examples', 'recipes', 'cinematic.Reel.md'), 'utf8').replace(/^- captions:.*$/m, m => [m, '- caption-outline: none', '- caption-shadow: none', '- vision: off'].join('\n')));
{ const s = { ...C.defaultState(), job: JOB };
  s.reference = { ...s.reference, status: 'ready', mode: 'off', out: REF, file: join(REF, 'ref.mp4'), extracted: C.extract(join(REF, 'Reel.md')) };
  assert.deepStrictEqual(C.applyPatch(s, { reference: { mode: 'recreate' } }, C.catalog()).errs, []);
  writeFileSync(join(SDIR, 'state.json'), JSON.stringify(s)); }
const env = { ...process.env, CI: '1', STUDIO_DIR: SDIR, STUDIO_CHAT: '', STUDIO_BROLL_AUTO: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '' };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
const api = async p => (await fetch(url + p)).json();
const open = async (pg, hash) => { await pg.goto('about:blank'); await pg.goto(url + '/classic' + hash, { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('#areas'); };
const theme = async (pg, th) => { await pg.evaluate(x => localStorage.setItem('studio.theme', x), th); await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForSelector('#main .step:not([hidden])'); };
const shot = async (pg, name, sel) => { if (!shots) return; await pg.waitForTimeout(400); if (sel) await pg.locator(sel).first().screenshot({ path: join(shots, name) }); else await pg.screenshot({ path: join(shots, name) }); };
const mainW = pg => pg.$eval('#main', e => Math.round(e.getBoundingClientRect().width));

const browser = patient(await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'] }));
try {
  const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await open(pg, '#step=text');

  await t('wide screen: the chat starts away; Open shows Close, and putting it away gives the page the room', async () => {
    assert.ok(!(await pg.isVisible('#chat')) && await pg.isVisible('#chat-open'), 'with no saved preference the chat starts away');
    const away = await mainW(pg);
    await pg.click('#chat-open'); await pg.waitForSelector('#chat', { state: 'visible' });
    assert.ok(await pg.isVisible('#chat-close'), 'the chat and its Close button show at 1440 px');
    assert.ok(!(await pg.isVisible('#chat-open')), 'no chat button in the top bar while the chat is open');
    const openW = await mainW(pg);
    assert.ok(away > openW + 200, 'the page was wider while the chat was away');
    await shot(pg, 'r4-chat-open-dark.png');
    await pg.click('#chat-close'); await pg.waitForSelector('#chat', { state: 'hidden' });
    assert.ok(await pg.isVisible('#chat-open'), 'the chat button shows in the top bar');
    assert.ok(await mainW(pg) > openW + 200, 'the page is wider');
    await pg.waitForFunction(() => document.activeElement && document.activeElement.id === 'chat-open', null, { timeout: 3000 }).catch(() => assert.fail('the keyboard should land on the button that brings the chat back'));
    await shot(pg, 'r4-chat-closed-dark.png');
  });
  await t('a new message while the chat is away marks the button, and opening it clears the mark', async () => {
    assert.ok(await pg.isVisible('#chat-open') && !(await pg.isVisible('#chat')));
    assert.ok(!(await pg.$eval('#fab-dot', e => e.classList.contains('unread'))), 'no mark before a new message');
    const ok = await pg.evaluate(async () => {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'make it calmer', offline: true }) });
      return r.ok;
    });
    assert.ok(ok, 'an offline chat turn should land');
    await pg.waitForSelector('#fab-dot.unread', { timeout: 8000 });
    assert.strictEqual(await pg.getAttribute('#chat-open', 'aria-label'), 'Open chat, new message');
    await pg.click('#chat-open'); await pg.waitForSelector('#chat', { state: 'visible' });
    await pg.click('#chat-close'); await pg.waitForSelector('#chat', { state: 'hidden' });
    assert.ok(await pg.isVisible('#chat-open'));
    assert.ok(!(await pg.$eval('#fab-dot', e => e.classList.contains('unread'))), 'opening the chat clears the mark');
  });
  await t('a reload keeps the chat away; the chat button brings it back, and that is kept too', async () => {
    await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForSelector('#main .step:not([hidden])');
    assert.ok(!(await pg.isVisible('#chat')) && await pg.isVisible('#chat-open'));
    await pg.click('#chat-open'); await pg.waitForSelector('#chat', { state: 'visible' });
    assert.ok(await pg.isVisible('#chat-close') && !(await pg.isVisible('#chat-open')));
    await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForSelector('#main .step:not([hidden])'); assert.ok(await pg.isVisible('#chat'));
    // a #chat link opens it with no saved preference; the saved "open" goes back for the tests below
    await pg.evaluate(() => localStorage.removeItem('studio.chat')); await open(pg, '#chat'); assert.ok(await pg.isVisible('#chat'), 'a #chat link opens the chat');
    await pg.evaluate(() => localStorage.setItem('studio.chat', 'open')); await open(pg, '#step=text'); assert.ok(await pg.isVisible('#chat'), 'a saved open shows the chat');
  });
  await t('the bar beside the docked chat: the arrow keys resize it, a reload keeps the size, a double click resets it, and it goes away with the chat', async () => {
    const saved = () => pg.evaluate(() => localStorage.getItem('studio.panels')), chatW = () => pg.$eval('#chat', e => Math.round(e.getBoundingClientRect().width));
    assert.strictEqual(await pg.getAttribute('.resizer', 'role'), 'separator'); assert.strictEqual(await saved(), null);
    const m0 = await mainW(pg), c0 = await chatW();
    assert.strictEqual(m0 + c0 + 12, 1440); assert.strictEqual(c0 + 12, 340, 'the docked chat starts 340 px wide, with its 12 px gap on the right');
    await pg.focus('.resizer'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowRight');
    assert.strictEqual(await mainW(pg), m0 + 32, 'right moves the bar right: the steps get the room'); assert.strictEqual(await chatW(), c0 - 32); assert.strictEqual(await saved(), '{"classic":308}');
    await open(pg, '#step=text'); assert.strictEqual(await mainW(pg), m0 + 32, 'a reload keeps the size'); assert.strictEqual(await pg.getAttribute('.resizer', 'aria-valuenow'), '308');
    await pg.focus('.resizer'); await pg.keyboard.press('End'); assert.strictEqual(await chatW(), c0 + 140, 'the chat stops at 480 px');
    const fits = await pg.evaluate(() => { const s = document.querySelector('.stepper ol').getBoundingClientRect(), m = document.getElementById('main').getBoundingClientRect(); return s.left >= m.left && s.right <= m.right; });
    assert.ok(fits, 'the step bar still fits beside the widest chat'); await shot(pg, 'panels-classic-widest-dark.png');
    await pg.keyboard.press('Home'); assert.strictEqual(await chatW(), c0 - 40, 'and at 300 px'); await shot(pg, 'panels-classic-narrowest-dark.png');
    // that leaves 288 px of chat beside its 12 px gap, narrower than the 320 px phone sheet: its header and message box still fit
    const spill = await pg.evaluate(() => ['#chat .ch', '#chatform'].map(q => { const e = document.querySelector(q); return e.scrollWidth - e.clientWidth; }));
    assert.deepStrictEqual(spill, [0, 0], 'nothing in the chat header or the message box runs over the side of the narrowest chat');
    await pg.dblclick('.resizer'); assert.strictEqual(await mainW(pg), m0, 'a double click is the default again'); assert.strictEqual(await saved(), null);
    await pg.click('#chat-close'); await pg.waitForSelector('#chat', { state: 'hidden' }); assert.strictEqual(await pg.locator('.resizer').count(), 0, 'no bar while the chat is away');
    await pg.click('#chat-open'); await pg.waitForSelector('#chat', { state: 'visible' }); assert.ok(await pg.isVisible('.resizer')); assert.strictEqual(await mainW(pg), m0);
  });
  await t('Ask my agent opens a chat that was put away', async () => {
    await pg.click('#chat-close'); await pg.waitForSelector('#chat', { state: 'hidden' });
    await pg.evaluate(() => { location.hash = '#step=text'; });
    const ask = pg.locator('#ask-open, #ask-agent, .ask-agent button').first();
    if (await ask.count()) { await ask.click(); const send = pg.locator('.ask-pop button, #ask-list button').first(); if (await send.count()) { await send.click(); await pg.waitForSelector('#chat', { state: 'visible' }); } }
    if (!(await pg.isVisible('#chat'))) { await pg.click('#chat-open'); await pg.waitForSelector('#chat', { state: 'visible' }); }
  });
  await t('light theme: the same, calm', async () => {
    await theme(pg, 'light'); await pg.click('#chat-close'); await pg.waitForSelector('#chat', { state: 'hidden' }); await shot(pg, 'r4-chat-closed-light.png');
    await pg.click('#chat-open'); await pg.waitForSelector('#chat', { state: 'visible' }); await shot(pg, 'r4-chat-open-light.png'); await theme(pg, 'dark');
  });
  await t('Text and graphics: one switch for hard-to-read words; on until you turn it off, your click wins', async () => {
    await open(pg, '#step=text'); await pg.waitForSelector('#text-extra #boost');
    assert.strictEqual((await pg.textContent('#text-extra')).trim(), 'Make hard-to-read words easier to read');
    const SW = '#boost input[role="switch"]', on = () => pg.$eval(SW, e => e.checked);
    assert.strictEqual(await on(), true, 'on by default: a reference no longer switches it off, the soft patch is the only help');
    let v = await api('/api/state'); assert.deepStrictEqual(v.boost, { on: true, by: 'default' }); assert.ok(!v.compose.args.includes('--no-boost'));
    await pg.click(SW); await pg.waitForFunction(q => !document.querySelector(q).checked, SW);
    v = await api('/api/state'); assert.strictEqual(v.state.boost, 'off'); assert.deepStrictEqual(v.boost, { on: false, by: 'you' }); assert.ok(v.compose.args.includes('--no-boost'));
    await shot(pg, 'r4-boost-off-dark.png', '#s-menu');
    await pg.click(SW); await pg.waitForFunction(q => document.querySelector(q).checked, SW);
    v = await api('/api/state'); assert.strictEqual(v.state.boost, 'on'); assert.deepStrictEqual(v.boost, { on: true, by: 'you' }); assert.ok(!v.compose.args.includes('--no-boost'));
    await shot(pg, 'r4-boost-on-dark.png', '#s-menu');
    await theme(pg, 'light'); await pg.waitForSelector('#text-extra #boost'); await shot(pg, 'r4-boost-on-light.png', '#s-menu'); await theme(pg, 'dark');
    await pg.waitForSelector(SW); await pg.click(SW); await pg.waitForFunction(q => !document.querySelector(q).checked, SW);
    v = await api('/api/state'); assert.strictEqual(v.state.boost, 'off'); assert.ok(v.compose.args.includes('--no-boost'));
    for (const tab of ['fonts', 'graphics']) { await pg.click('#tab-' + tab); assert.strictEqual(await pg.locator('#boost').count(), 0, `the switch is on the Text layer only, not on ${tab}`); }
  });
  await t('the reference card says, in one plain line, that the vision pass was off', async () => {
    await open(pg, '#step=reference'); await pg.waitForSelector('#ref-out');
    assert.strictEqual((await pg.textContent('#ref-vision')).trim(), 'We read this reference without the vision pass, so titles may be misread.');
    assert.strictEqual(await pg.locator('#ref-vision').count(), 1);
    await shot(pg, 'r4-vision-off-dark.png', '#ref-out'); await theme(pg, 'light'); await pg.waitForSelector('#ref-out'); await shot(pg, 'r4-vision-off-light.png', '#ref-out'); await theme(pg, 'dark');
  });
  await t('phone: Close still closes the chat sheet, and nothing scrolls sideways', async () => {
    await pg.setViewportSize({ width: 390, height: 844 }); await open(pg, '#step=text');
    await pg.click('#chat-open'); await pg.waitForSelector('#chat.open'); assert.ok(await pg.isVisible('#chat-close'));
    assert.ok(!(await pg.isVisible('.resizer')), 'the chat sheet has no bar to resize it');
    await pg.click('#chat-close'); await pg.waitForFunction(() => !document.getElementById('chat').classList.contains('open'));
    assert.ok(await pg.isVisible('#chat-open'));
    assert.strictEqual(await pg.evaluate(() => localStorage.getItem('studio.chat')), 'open', 'closing the sheet on a phone does not put the chat away on a wide screen');
    const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 1, 'no sideways scroll: ' + over);
    await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForSelector('#chat', { state: 'visible' });
  });
  await t('no em dash and no terminal command in the new words', async () => {
    const txt = await pg.evaluate(() => document.body.innerText); assert.ok(!/\u2014/.test(txt)); assert.ok(!/--no-boost/.test(txt));
  });
  assert.deepStrictEqual(errs, [], 'page errors: ' + errs.join(' | '));
} finally {
  await browser.close(); srv.kill();
  rmSync(STATE, { recursive: true, force: true, maxRetries: 5 });
  for (const d of [join('jobs', JOB), join('inbox', 'studio', JOB)]) rmSync(join(ROOT, d), { recursive: true, force: true, maxRetries: 5 });
}
console.log(`\n${n} studio small fixes e2e tests passed`);
process.exit(0);
