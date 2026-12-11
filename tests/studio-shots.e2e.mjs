// The B-roll step's shot list in a real Chrome, with the B-roll plan on, no keys and no network:
// - the step opens on "We added N shots", one row per shot with Swap and Remove, and nothing says "Use it"
// - Remove is one click (or Enter), the row greys out with Put back; Swap is two clicks; Something else opens the tabs
// - Change opens the kind of video and the energy in place; "lines stay on you" folds the lines with no shot
// - More has the free-library switch, the Generate switch (no key: it opens the keys), the Pixabay hint and the credits
// - no terminal text anywhere on the step
// Needs Chrome and ffmpeg. Run: node tests/studio-shots.e2e.mjs   (npm run smoke runs it)
import assert from 'assert';
import { spawn, execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';
import { findChrome } from '../kit/chrome.mjs';
import { patient } from './fixtures/patient.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-shots-e2e-')), JOB = 'shots-e2e-' + process.pid, build = join(ROOT, 'jobs', JOB, 'build'); mkdirSync(build, { recursive: true });
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const pic = (name, src) => { const f = join(STATE, name); execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `${src}=size=360x640:rate=1:duration=1`, '-frames:v', '1', f]); return f; };
const A = pic('a.jpg', 'testsrc'), B = pic('b.jpg', 'testsrc2'), C3 = pic('c.jpg', 'smptebars');
const LINES = ['Editing ate my weekends.', 'I tried every app.', 'Then I found one prompt.', 'It plans the whole edit.', 'Leads went up 40 percent.', 'In three months.'];
const flips = LINES.map((l, k) => ({ start: +(k * 2 + 0.1).toFixed(2), end: +(k * 2 + 1.8).toFixed(2), text: l }));
const slot = (n, start, end, file, extra = {}) => ({ n, kind: 'full', layout: 'cutaway', type: 'still', cls: 'number', start, end, why: 'It shows what you say here.', fill: { card: { kind: 'still', file, seconds: 2 }, clip: null, query: null, kind: null, offline: null }, alt: [], ...extra });
writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 12 }] }));
writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS = ' + JSON.stringify({ flips }) + ';\n');
writeFileSync(join(build, 'plan.json'), JSON.stringify({ version: 1, mode: 'brain', brain: { type: 'educational', energy: 'standard' },
  broll: [slot(1, 2.2, 3.8, A, { alt: [{ type: 'still', card: { kind: 'still', file: B, move: 'pull', seconds: 2 } }] }), slot(2, 8.2, 9.8, C3, { takeover: true, layout: 'takeover' })] }));

// The shot list fixture uses the legacy B-roll brain and its automatic suggestions.
const env = { ...process.env, STUDIO_MODE: 'gated', CI: '1', STUDIO_DIR: STATE, STUDIO_BROLL_LIBRARY: join(STATE, 'lib'), STUDIO_BRAIN: '1', STUDIO_BROLL_AUTO: '', STUDIO_CHAT: '', STUDIO_OFFLINE: '1', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', PEXELS_API_KEY: '', PIXABAY_API_KEY: '' };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('server exited ' + c + ': ' + out))); });
const api = async (p, b) => (await fetch(url + p, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
const shotsNow = async () => (await api('/api/broll')).shots.sort((a, b) => a.start - b.start);

const browser = patient(await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'] }));
try {
  await api('/api/settings', { chat: { backend: 'keywords' } });
  await api('/api/state', { job: JOB });
  await api('/api/broll/suggest', { all: true, fill: true }); // what Studio does by itself after a draft
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url + '/classic#step=broll', { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('#broll-shots [data-shot]');
  const rows = () => pg.$$eval('#broll-shots [data-shot]', els => els.map(e => ({ n: +e.dataset.shot, text: e.textContent, btns: [...e.querySelectorAll('button')].map(b => b.getAttribute('aria-label') || b.textContent) })));
  const first = (await shotsNow())[0];

  await t('the step opens on what was added: every shot placed, Swap and Remove on each, no "Use it", no terminal text', async () => {
    assert.match(await pg.textContent('#broll-shots-head'), /We added 2 shots to your video\. Remove or swap any you do not like\./);
    assert.match(await pg.textContent('#broll-shots-sub'), /Explainer, standard energy\. \d+% of the video has B-roll\./);
    const r = await rows(); assert.strictEqual(r.length, 2);
    for (const x of r) { assert.ok(x.btns.some(b => /^Swap the shot at /.test(b)) && x.btns.some(b => /^Remove the shot at /.test(b)), JSON.stringify(x.btns)); assert.match(x.text, /Picture/); assert.match(x.text, /It shows what you say here\./); }
    assert.match(r[0].text, /I tried every app\./); assert.match(r[1].text, /Full screen/); assert.ok(!/Full screen/.test(r[0].text));
    assert.strictEqual(await pg.$$eval('#broll-shots [data-shot] img', els => els.length), 2, 'a thumbnail on each');
    const said = await pg.innerText('#s-broll');
    assert.ok(!/Use it/.test(said), 'nothing to approve on the default path'); assert.ok(!/\bnpm |\bnode |\$ /.test(said), 'no terminal text'); assert.ok(!said.includes(String.fromCharCode(0x2014)));
    assert.ok(!(await pg.$('#broll-needs')), 'no slot waits for a clip');
  });

  await t('Remove with the keyboard: one press, the row greys out with Put back and stays removed; Put back restores it', async () => {
    await pg.focus(`[data-shot="${first.n}"] button[aria-label^="Remove the shot"]`); await pg.keyboard.press('Enter');
    await pg.waitForSelector(`[data-shot="${first.n}"] button[aria-label^="Put back"]`);
    assert.match(await pg.textContent('#broll-shots-head'), /We added 1 shot to your video\./);
    assert.ok(!(await pg.$(`[data-shot="${first.n}"] button[aria-label^="Swap"]`)));
    assert.strictEqual((await shotsNow())[0].removed, true);
    await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForSelector(`[data-shot="${first.n}"] button[aria-label^="Put back"]`);
    await pg.click(`[data-shot="${first.n}"] button[aria-label^="Put back"]`); await pg.waitForSelector(`[data-shot="${first.n}"] button[aria-label^="Remove the shot"]`);
    const a = (await shotsNow())[0]; assert.strictEqual(a.removed, false); assert.strictEqual(a.clip.id, first.clip.id);
  });

  await t('Swap in two clicks; the clip that was on is then the first choice', async () => {
    await pg.click(`[data-shot="${first.n}"] button[aria-label^="Swap the shot"]`);
    await pg.waitForSelector(`[data-shot="${first.n}"] ul[aria-label="Swap choices"]`);
    await pg.click(`[data-shot="${first.n}"] ul[aria-label="Swap choices"] li:first-child button`);
    await pg.waitForFunction(async ([id, n]) => { const j = await (await fetch('/api/broll')).json(); const s = j.shots.find(x => x.n === n); return s.clip && s.clip.id !== id; }, [first.clip.id, first.n]);
    assert.strictEqual((await shotsNow())[0].alt[0].clip, first.clip.id);
  });

  await t('Something else opens the usual source tabs for that spot', async () => {
    await pg.click(`[data-shot="${first.n}"] button[aria-label^="Swap the shot"]`);
    await pg.click(`[data-shot="${first.n}"] ul[aria-label="Swap choices"] li:last-child button`);
    await pg.waitForSelector('#btab-library'); assert.match(await pg.textContent('#beat-panel .bp-h'), new RegExp(`Spot ${first.n} `));
  });

  await t('Change opens the kind of video and the energy in place', async () => {
    assert.ok(!(await pg.$('#broll-change-box')));
    await pg.click('#broll-change'); await pg.waitForSelector('#broll-change-box #type-chips'); await pg.waitForSelector('#broll-change-box #energy');
    assert.strictEqual(await pg.getAttribute('#broll-change', 'aria-expanded'), 'true'); assert.match(pg.url(), /step=broll/);
    await pg.click('#broll-change'); await pg.waitForSelector('#broll-change-box', { state: 'detached' });
  });

  await t('the lines with no shot sit in a closed fold, and Add a shot opens the tabs on that line', async () => {
    assert.match(await pg.textContent('#broll-free > summary'), /^4 lines stay on you$/);
    assert.strictEqual(await pg.evaluate(() => document.getElementById('broll-free').open), false);
    await pg.click('#broll-free > summary'); await pg.click('#broll-free li:first-child button');
    await pg.waitForFunction(() => /Editing ate my weekends/.test((document.querySelector('#beat-panel .bp-h') || {}).textContent || '')); await pg.waitForSelector('#btab-library');
  });

  await t('More: the free-library switch saves, Generate with no key opens the keys and stays off, the Pixabay hint, the credits', async () => {
    await pg.click('#broll-more-fold > summary'); await pg.waitForSelector('#broll-brain-more');
    assert.strictEqual((await api('/api/settings')).settings.brain.autoSearch, true);
    await pg.click('#broll-free-search input[role=switch]', { force: true }); await pg.waitForFunction(async () => (await (await fetch('/api/settings')).json()).settings.brain.autoSearch === false);
    await pg.click('#broll-free-search input[role=switch]', { force: true }); await pg.waitForFunction(async () => (await (await fetch('/api/settings')).json()).settings.brain.autoSearch === true);
    assert.match(await pg.textContent('#broll-pixabay-hint'), /A free Pixabay key gets you more real footage\./);
    assert.match(await pg.textContent('#broll-credits'), /B-roll in /);
    await pg.click('#broll-generate input[role=switch]', { force: true }); await pg.waitForSelector('#keys .key-row[data-id="pexels"]');
    assert.strictEqual((await api('/api/settings')).settings.broll.generate, false);
    const said = await pg.innerText('#s-broll'); assert.ok(!/\bnpm |\bnode |\$ /.test(said), 'no terminal text');
  });

  assert.deepStrictEqual(errs, [], 'no page errors');
  console.log(`\n${n} checks passed`);
} finally { await browser.close(); srv.kill(); rmSync(STATE, { recursive: true, force: true, maxRetries: 5 }); rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true, maxRetries: 5 }); }
