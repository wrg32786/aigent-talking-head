import {authorFixtureBoard} from './fixtures/approve-board.mjs';
import {asCurrentDraft} from './fixtures/current-draft.mjs';
// Card playback and protected hand tweaks on the Storyboard, in a real Chrome against a throwaway Studio:
//  - hovering a card plays just that line of the draft (looping, silent); Play plays it with sound until clicked again
//  - a click on the picture itself is pointing: a box that says what is there, for what should change
//  - a clip that plays is not wiped by a board redraw (the PR #148 guard), and neither is a card being edited by hand
//  - the Board view: frames wrap, a remembered size slider, enlarge with previous and next (button or double-click), and a
//    click on the enlarged frame still points
//  - the animatic: the Board's stills in time with the take's own sound, before any render; pause and close stop it
//  - a draft older than the edits says so once, in the banner, and no card plays it
//  - a note sent from a playing card carries the card, its times and the moment being watched
//  - lock a card: it shows, the agent's state says so; tweak a title: it shows as yours and a fresh draft puts it back
//  - the bar between the chat and the storyboard (web/src/panels.js): arrow keys, a reload, a double click, none when narrow
// Needs ffmpeg and Chrome. Run: node tests/studio-card-preview.e2e.mjs [--shots <dir>]
import assert from 'assert';
import { spawn, execFileSync } from 'child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, utimesSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { chromium } from 'playwright-core';
import { findChrome } from '../kit/chrome.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), require = createRequire(import.meta.url);
const STATE = mkdtempSync(join(tmpdir(), 'card-preview-e2e-')), JOB = 'card-preview-e2e-' + process.pid, JD = join(ROOT, 'jobs', JOB), BUILD = join(JD, 'build');
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
mkdirSync(join(JD, 'clips'), { recursive: true }); mkdirSync(BUILD, { recursive: true });
// the take and the draft picture are the same moving test picture: its timecode shows which moment the card is playing
const mk = f => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=270x480:rate=25:duration=9', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=9', '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-g', '5', f]);
mk(join(JD, 'clips', 'full.mp4')); mk(join(JD, 'reel-v1.mp4'));
const words = [[0.2, 0.5, 'Every'], [0.55, 0.9, 'effect'], [1.0, 1.3, 'in'], [1.35, 1.7, 'this.'], [3.0, 3.3, 'Spotlight'], [3.35, 3.7, 'and'], [3.75, 4.2, 'backdrop.'], [6.0, 6.3, 'Go'], [6.35, 6.9, 'make'], [6.95, 7.5, 'videos.']];
writeFileSync(join(JD, 'clips', 'clips.json'), JSON.stringify({ clips: [{ file: 'full.mp4', words }] }));
writeFileSync(join(BUILD, 'cut.json'), JSON.stringify({ segs: [{ file: '../clips/full.mp4', in: 0, out: 8 }], titles: 'ovlt/%04d.png' }));
const flips = () => [{ start: 0.2, end: 1.7, text: 'Every effect in this', mode: 0 }, { start: 3, end: 4.2, text: 'Spotlight and backdrop', mode: 7, entrance: 'slam' }, { start: 6, end: 7.5, text: 'Go make videos', mode: 0 }];
const writeCaps = () => writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', flips: flips() }) + ';\n');
writeCaps();
writeFileSync(join(JD, 'choices.json'), JSON.stringify({ titles: [{ text: 'Spotlight and backdrop', start: 3, end: 4.2, entrance: 'slam' }] }));
// the draft picture is newer than every edit the steps make, however slow the runner: a 60 s margin ran out on CI, where the lock and hand-tweak
// steps wrote their edits after it and the Board, rightly, stopped playing an older draft (no .thumbbox after the reload in the panel-bar step)
const later = new Date(Date.now() + 24 * 3600e3); utimesSync(join(JD, 'reel-v1.mp4'), later, later);

const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_TX_SIGNOFF: '1' };
const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
let browser;
try {
  const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no start\n' + out)), 20000); });
  await fetch(url + '/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ job: JOB }) });
  const api = async p => (await fetch(url + p)).json();
  await authorFixtureBoard(url, env);
  await asCurrentDraft(api, ROOT, STATE, JOB);
  await t('a revision publishes every current still without a storyboard request', async () => {
    const {read} = await import('../kit/studio/notes.mjs');
    const plan = read(JOB).plan;
    const manifest = join(JD,'storyboard','plan.json');
    for (const look of ['first export','revised export']) {
      // Change the actual pictures as well as the written plan.
      const theme = look === 'first export' ? 'neutral.js' : 'magazine.js';
      writeFileSync(join(BUILD,'theme.js'),readFileSync(join(ROOT,'kit','themes',theme)));
      const response = await fetch(url+'/api/beat-plan',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({beats:plan.beats,skills:plan.skills,whole:look})});
      assert.equal(response.status,200);
      const deadline=Date.now()+90000;
      let current;
      do {
        try { current=JSON.parse(readFileSync(manifest)); } catch(e) { if(e.code!=='ENOENT') throw e; }
        if (current?.look===look) break;
        if (look==='revised export') assert.equal(current?.look,'first export');
        await new Promise(resolve=>setTimeout(resolve,200));
      } while (Date.now()<deadline);
      assert.equal(current?.look,look);
      assert.ok(current.cards.every(c=>c.stills.length && c.stills.every(p=>readFileSync(join(JD,'storyboard',p.file)).length>0)));
    }
  });
  browser = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url + '/chat', { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('.thumbbox', { timeout: 20000 });
  const shot = async (name, sel) => { if (!shots) return; await pg.waitForTimeout(300); if (sel) await pg.locator(sel).first().screenshot({ path: join(shots, name) }); else await pg.screenshot({ path: join(shots, name) }); };
  const card2 = '.card[data-cardn="2"]';
  const cur = () => pg.evaluate(() => { const v = document.querySelector('.card[data-cardn="2"] video.cardvid'); return v ? { t: v.currentTime, paused: v.paused, muted: v.muted } : null; });
  const b0 = await api('/api/storyboard');

  await t('the board has a card per line and says which draft the clips come from', async () => {
    assert.strictEqual(b0.cards.length, 3, JSON.stringify(b0.cards.map(c => [c.start, c.end])));
    assert.strictEqual(b0.preview.current, true);
    assert.strictEqual(await pg.locator('.pvold').count(), 0, 'a current draft says nothing about age');
  });
  const c2 = b0.cards[1];
  await t('hover plays only that card\'s time range, looping and silent', async () => {
    await pg.hover(`${card2} .thumbbox`);
    await pg.waitForFunction(() => { const v = document.querySelector('.card[data-cardn="2"] video.cardvid'); return v && !v.paused && v.currentTime > 0; }, null, { timeout: 8000 });
    const seen = [];
    for (let i = 0; i < 14; i++) { const c = await cur(); seen.push(c.t); assert.ok(c.muted, 'hover is silent'); await pg.waitForTimeout(350); }
    assert.ok(seen.every(x => x >= c2.start - 0.25 && x <= c2.end + 0.1), `every moment is inside ${c2.start}-${c2.end}: ${seen.map(x => x.toFixed(2))}`);
    assert.ok(seen.some((x, i) => i && x < seen[i - 1] - 0.3), `it looped back to the start of the card: ${seen.map(x => x.toFixed(2))}`);
    await shot('card-preview-hover.png', '#pane');
  });
  await t('a board redraw does not replace a playing clip (the #148 guard)', async () => {
    await pg.evaluate(() => { window.__v = document.querySelector('.card[data-cardn="2"] video.cardvid'); });
    await pg.evaluate(() => { loadBoard(); draw(); });
    await pg.waitForTimeout(1500);
    assert.ok(await pg.evaluate(() => window.__v === document.querySelector('.card[data-cardn="2"] video.cardvid') && !window.__v.paused), 'same playing element');
  });
  await t('Play plays it with sound until clicked again; moving away stops a hover but not that', async () => {
    await pg.click(`${card2} .thumbbox .pl`);
    assert.strictEqual((await cur()).muted, false);
    await pg.mouse.move(5, 5); await pg.waitForTimeout(500);
    assert.strictEqual((await cur()).paused, false, 'pinned: keeps playing');
    await pg.click(`${card2} .thumbbox .pl`);
    await pg.waitForTimeout(300);
    const c = await cur(); assert.ok(!c || c.paused, 'second click stops it');
  });
  await t('a click on the picture asks what should change there, and Escape closes it', async () => {
    await pg.hover(`${card2} .thumbbox`); await pg.waitForTimeout(600); await pg.click(`${card2} .thumbbox`);
    // the answer comes from /api/point on the server; a slow CI runner needs longer than 8 s, and a wrong answer is shown instead of a bare timeout
    await pg.waitForFunction(() => /card 2: /.test((document.querySelector('#pt .what') || {}).textContent || ''), null, { timeout: 30000 }).catch(async e => { throw new Error('the point answer was "' + (await pg.locator('#pt .what').textContent().catch(() => 'no box')) + '": ' + e.message); });
    await pg.keyboard.press('Escape'); assert.strictEqual(await pg.locator('#pt').count(), 0); await pg.mouse.move(5, 5); await pg.waitForTimeout(400);
  });
  await t('a note from a playing card sends the card, its times and the moment being watched', async () => {
    await pg.hover(`${card2} .thumbbox`); await pg.waitForTimeout(900);
    await pg.fill(`${card2} input[data-note]`, 'make this caption bigger');
    await pg.click(`${card2} button[data-sendnote]`);
    await pg.waitForFunction(() => !document.querySelector('.card[data-cardn="2"] input[data-note]').value, null, { timeout: 8000 });
    const st = await api('/api/state'), chat = (st.state || st).chat || [], m = chat.find(x => x.role === 'user' && /make this caption bigger/.test(x.text));
    assert.ok(m, JSON.stringify(chat.map(x => x.text)));
    const at = m.text.match(/^\[Card 2, 0:0?(\d)\.(\d) to 0:0?(\d)\.(\d), "[^"]*"\] \(watching at 0:0(\d\.\d) of the draft\) make this caption bigger$/);
    assert.ok(at, m.text);
    const w = +at[5]; assert.ok(w >= c2.start - 0.3 && w <= c2.end, `the moment is inside the card: ${m.text}`);
  });
  await t('the Board view: frames wrap with no sideways scroll, the size slider is remembered, a frame enlarges with previous and next and still points', async () => {
    const rows = await pg.$$eval('.brow .frames', fs => fs.map(f => ({ over: f.scrollWidth - f.clientWidth, wrap: getComputedStyle(f).flexWrap })));
    assert.ok(rows.length && rows.every(r => r.over <= 1 && r.wrap === 'wrap'), JSON.stringify(rows));
    const w0 = await pg.$eval('.brow .fr', f => f.getBoundingClientRect().width); assert.ok(Math.abs(w0 - 120) < 1, 'default frame width ' + w0);
    for (const w of ['72', '120', '240']) { // Enlarge never covers Play, whatever the size
      await pg.$eval('#sbsize', (i, w) => { i.value = w; i.dispatchEvent(new Event('input', { bubbles: true })); }, w);
      assert.strictEqual(await pg.$eval('.brow .thumbbox', t => { const a = t.querySelector('.pl').getBoundingClientRect(), b = t.parentElement.querySelector('.big').getBoundingClientRect(); return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); }), 0, 'Enlarge clear of Play at ' + w + ' px');
    }
    await pg.$eval('#sbsize', i => { i.value = '200'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.ok(Math.abs(await pg.$eval('.brow .fr', f => f.getBoundingClientRect().width) - 200) < 1, 'the slider sets the frame size');
    await pg.reload(); await pg.waitForSelector('.brow .fr');
    assert.ok(Math.abs(await pg.$eval('.brow .fr', f => f.getBoundingClientRect().width) - 200) < 1, 'the size is kept after a reload');
    assert.strictEqual(await pg.$eval('#sbsize', i => i.value), '200');
    // a mouse drag leaves the focus on the slider: the Board must still redraw after it, and give the slider its focus back
    await pg.locator('#sbsize').scrollIntoViewIfNeeded(); const sb = await pg.$eval('#sbsize', i => { const r = i.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await pg.mouse.move(sb[0], sb[1]); await pg.mouse.down(); await pg.mouse.move(sb[0] + 12, sb[1]); await pg.mouse.up();
    assert.strictEqual(await pg.evaluate(() => document.activeElement.id), 'sbsize', 'a mouse drag leaves the slider focused');
    assert.deepStrictEqual(await pg.evaluate(async () => { document.querySelector('.brow').dataset.mark = '1'; drawnPane.h = ''; await draw(); return [!!document.querySelector('.brow[data-mark]'), document.activeElement.id]; }), [false, 'sbsize'], 'redrawn, the slider focused');
    const n = await pg.$$eval('.brow .fr img', x => x.length); assert.ok(n >= 2, 'frames on the board: ' + n);
    // a frame that has a time and one after it: where moving previews are drawn, frame 2 can be one, and a moving frame has no time to point at
    const k = await pg.$$eval('.brow .fr', fs => fs.findIndex((f, i) => i < fs.length - 1 && f.querySelector('img[data-pt]'))); assert.ok(k >= 0, 'a frame with a time and one after it');
    await pg.hover(`.brow .fr >> nth=${k}`); await pg.click(`.brow .fr >> nth=${k} >> .big`);
    await pg.waitForSelector('#bigf img'); assert.match(await pg.textContent('#bigf .bh'), new RegExp(`Frame ${k + 1} of ${n}`));
    assert.ok(await pg.$eval('#bigf .bx', b => b === document.activeElement), 'Close has the focus');
    for (let k = 0; k < 6; k++) { await pg.keyboard.press('Tab'); assert.ok(await pg.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#bigf')), 'Tab stays in the viewer'); }
    await pg.keyboard.press('ArrowRight'); assert.match(await pg.textContent('#bigf .bh'), new RegExp(`Frame ${k + 2} of ${n}`));
    await pg.click('#bigf .bp'); assert.match(await pg.textContent('#bigf .bh'), new RegExp(`Frame ${k + 1} of ${n}`));
    const pt = await pg.$eval('#bigf img', i => i.dataset.pt); assert.ok(pt && pt === await pg.$$eval('.brow .fr img', (x, k) => x[k].dataset.pt, k), 'the enlarged frame keeps its time');
    await pg.click('#bigf img'); await pg.waitForSelector('#pt input'); assert.match(await pg.textContent('#pt .what'), /0:/);
    await pg.keyboard.press('Escape'); assert.strictEqual(await pg.locator('#pt').count(), 0); assert.strictEqual(await pg.locator('#bigf').count(), 1, 'Escape closes the point box first');
    await pg.keyboard.press('Escape'); assert.strictEqual(await pg.locator('#bigf').count(), 0);
    // where a person double-clicks: the hover has the frame's clip playing over its still
    await pg.dblclick('.brow .fr >> nth=0'); await pg.waitForSelector('#bigf'); assert.match(await pg.textContent('#bigf .bh'), new RegExp(`Frame 1 of ${n}`));
    assert.strictEqual(await pg.$eval('#bigf .bp', b => b.disabled), true, 'no previous on the first frame');
    await pg.focus('#bigf .bn'); for (let k = 1; k < n; k++) await pg.keyboard.press('Enter');
    assert.strictEqual(await pg.evaluate(() => document.activeElement.className), 'bp', 'next turned off on the last frame: the focus is on previous');
    await pg.click('#bigf .bx'); assert.strictEqual(await pg.locator('#bigf').count(), 0); assert.strictEqual(await pg.locator('#pt').count(), 0);
    assert.match(await pg.evaluate(() => document.activeElement.getAttribute('aria-label') || ''), /^Enlarge card \d+ at \d+:/, 'Close puts the focus on an Enlarge button, named by card and time');
    await shot('board-round-2.png', '#pane');
    await pg.$eval('#sbsize', i => { i.value = '120'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  });
  await t('the animatic: the Board\'s stills in time with the take\'s own sound, before any render', async () => {
    const take = await pg.evaluate(() => board.take); assert.ok(take.length === 1 && take[0].file === 'jobs/' + JOB + '/clips/full.mp4' && take[0].at === 0 && take[0].end === 8, JSON.stringify(take));
    for (const w of [390, 320]) { // one line on a phone, never a lone arrow over the word
      await pg.setViewportSize({ width: w, height: 800 });
      const lines = await pg.$eval('[data-anim]', b => { const r = document.createRange(); r.selectNodeContents(b); return new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size; });
      assert.strictEqual(lines, 1, `the Animatic button on one line at ${w} px`);
    }
    await pg.setViewportSize({ width: 1360, height: 900 });
    assert.ok(await pg.evaluate(() => document.querySelector('[data-anim]').getBoundingClientRect().left - document.querySelector('[data-sbview="detail"]').getBoundingClientRect().right) >= 8, 'apart from the Board and Detail switch');
    await pg.addStyleTag({ content: '#bigf .ba{font-size:22px}' }); // wider text, as other systems' fonts give
    await pg.click('[data-anim]'); await pg.waitForSelector('#bigf'); assert.strictEqual(await pg.textContent('#bigf .ba .bg'), '\u275a\u275a', 'only the glyph changes');
    const state = () => pg.$eval('#bigf .ba', b => [b.getBoundingClientRect().width, b.getAttribute('aria-pressed'), b.querySelector('.bg').getAttribute('aria-hidden')]);
    const playing = await state(); assert.deepStrictEqual(playing.slice(1), ['true', 'true']); assert.strictEqual(await pg.locator('#bigf').getByRole('button', { name: 'Animatic', exact: true }).count(), 1, 'named by the word it shows');
    await pg.waitForFunction(() => anim && !anim.a.paused && anim.a.currentTime > 0.3, null, { timeout: 8000 });
    assert.ok(/clips\/full\.mp4$/.test(await pg.evaluate(() => anim.a.src)), 'the take\'s own file plays');
    await pg.waitForFunction(() => bigI > 0, null, { timeout: 8000 });
    const [at, clock] = await pg.evaluate(() => [bigList[bigI].at, anim.t0 + (performance.now() - anim.w0) / 1000]); assert.ok(at <= clock + 0.05, 'the frame shown is at or before the reel clock: ' + at + ' ' + clock); // a moving frame has no pt: its time is at
    await pg.click('#bigf .ba'); assert.deepStrictEqual(await pg.evaluate(() => [anim, document.querySelector('#bigf .ba').textContent]), [null, '\u25b6 Animatic'], 'pause stops the sound');
    const paused = await state(); assert.deepStrictEqual(paused.slice(1), ['false', 'true']);
    assert.ok(Math.abs(playing[0] - paused[0]) < 0.5, 'the same width playing and paused: ' + playing[0] + ' ' + paused[0]);
    await pg.click('#bigf .bx'); assert.strictEqual(await pg.locator('#bigf').count(), 0);
    // a moving frame (where moving previews are drawn) has no time to point at, but its own time in the animatic: stepping onto it does not send the sound back to 0
    // the previews first finish drawing: a runner still drawing them writes previews.json over the one written here (the CI red at 9b63d0ec)
    for (let i = 0; i < 240 && (await api('/api/storyboard')).previews.status === 'building'; i++) await new Promise(r => setTimeout(r, 500));
    assert.notStrictEqual((await api('/api/storyboard')).previews.status, 'building', 'the previews are drawn');
    const pvf = join(BUILD, 'storyboard', 'previews.json'), pv0 = readFileSync(pvf, 'utf8'), pvj = JSON.parse(pv0), still = pvj.shots.find(x => x.n === 1);
    writeFileSync(pvf, JSON.stringify({ ...pvj, motion: [{ n: 1, at: 1.2, file: still.file, label: 'zoom' }] }));
    await pg.evaluate(() => loadBoard()); await pg.waitForSelector('.brow .fr img[data-at="1.2"]'); assert.strictEqual(await pg.locator('.brow .fr img[data-at="1.2"]').first().getAttribute('data-pt'), null, 'a moving frame takes no point'); // this frame, not one the runner drew
    await pg.click('[data-anim]'); await pg.waitForFunction(() => anim && !anim.a.paused, null, { timeout: 8000 });
    const j = await pg.evaluate(() => bigList.findIndex(x => !x.pt && Math.abs(x.at - 1.2) < 0.01)); assert.ok(j > 0, 'the moving frame is in the viewer'); // by its time: the runner draws moving frames of its own
    for (let i = 0; i < 12 && await pg.evaluate(j => bigI !== j, j); i++) await pg.keyboard.press(await pg.evaluate(j => bigI < j, j) ? 'ArrowRight' : 'ArrowLeft');
    assert.deepStrictEqual(await pg.evaluate(() => [bigI, Math.round(anim.t0 * 100) / 100]), [j, 1.2], 'on the moving frame the clock is at its own time');
    await pg.click('#bigf .bx'); writeFileSync(pvf, pv0); await pg.evaluate(() => loadBoard());
  });
  await t('a draft older than the edits says so once, in the banner, with what changed, and no card plays it', async () => {
    const past = new Date(Date.now() - 3600000); utimesSync(join(JD, 'reel-v1.mp4'), past, past);
    await pg.evaluate(() => loadBoard()); await pg.waitForSelector('.pvold', { timeout: 8000 });
    const txt = await pg.locator('.pvold').innerText();
    assert.match(txt, /from an older draft \(.* changed since\)/);
    assert.strictEqual(await pg.locator('.pvold').count(), 1, 'said once');
    assert.strictEqual(await pg.locator('.thumbbox').count(), 0, 'no card has a play box for the older draft');
    await shot('card-preview-older-draft.png', '#pane');
    utimesSync(join(JD, 'reel-v1.mp4'), later, later);
  });
  await t('locking a card shows on the card and in the state the agent reads', async () => {
    await pg.evaluate(() => loadBoard()); await pg.waitForSelector('input[data-lock="3"]');
    await pg.check('input[data-lock="3"]');
    await pg.waitForSelector('.card.locked[data-cardn="3"] .tag.lock', { timeout: 8000 });
    assert.ok(await pg.locator('.card.locked[data-cardn="3"] .lockmsg').innerText().then(x => /agent can't change this card until you unlock/.test(x)));
    const b = await api('/api/storyboard'); assert.strictEqual(b.cards[2].pin.locked, true); assert.strictEqual(b.cards[0].pin.locked, false);
    await shot('card-locked.png', '#pane');
  });
  await t('a hand tweak is saved as yours, kept while you edit, and a fresh draft puts it back', async () => {
    await pg.evaluate(() => loadBoard()); await pg.waitForSelector('.card[data-cardn="2"] details.cardedit');
    await pg.click(`${card2} details.cardedit summary`);
    await pg.fill(`${card2} input[data-pin][data-k="title"]`, 'Spotlight, backdrop');
    await pg.evaluate(() => { loadBoard(); draw(); }); await pg.waitForTimeout(1500);
    assert.strictEqual(await pg.inputValue(`${card2} input[data-pin][data-k="title"]`), 'Spotlight, backdrop', 'typing is not wiped by a redraw');
    await shot('card-hand-edit.png', card2);
    await pg.click(`${card2} button[data-pinsave]`);
    await pg.waitForSelector('.card[data-cardn="2"] .tag.mine', { timeout: 8000 });
    assert.match(await pg.locator(`${card2} .tag.mine`).first().innerText(), /your title: Spotlight, backdrop/);
    const saved = JSON.parse(readFileSync(join(JD, 'card-pins.json'), 'utf8')); assert.strictEqual(saved.overrides.titles[0].text, 'Spotlight, backdrop');
    // a fresh draft: the picker starts over, the agent's own card edit tries to replace it, the person's version is still there
    writeCaps();
    const CE = require('../kit/card-edits.cjs'), CP = require('../kit/card-pins.cjs');
    CE.write(JD, { titles: { add: [{ start: 3, end: 4.2, text: 'Agent wording' }], remove: [] } });
    CE.applyToBuild(BUILD); CP.applyToBuild(BUILD);
    // The fixture just rebuilt from these edits, as startDraft records after a real rebuild.
    const stateFile = join(STATE,'state.json'), state = JSON.parse(readFileSync(stateFile));
    state.drafted.at = Date.now();
    writeFileSync(stateFile,JSON.stringify(state));
    const caps = JSON.parse(readFileSync(join(BUILD, 'captions.js'), 'utf8').replace(/^window\.CAPTIONS=|;\s*$/g, ''));
    assert.deepStrictEqual(caps.flips.filter(f => f.mode === 7).map(f => f.text), ['Spotlight, backdrop']);
    await pg.evaluate(() => loadBoard()); await pg.waitForTimeout(900);
    await shot('card-hand-tweak-kept.png', '#pane');
    await pg.click(`${card2} details.cardedit summary`).catch(() => {});
    await pg.click(`${card2} button[data-pinclear]`);
    await pg.waitForFunction(() => !document.querySelector('.card[data-cardn="2"] .tag.mine'), null, { timeout: 8000 });
  });
  await t('the bar between the chat and the storyboard: the arrow keys resize, a reload keeps the size, a double click resets it, a narrow window has none', async () => {
    const w = () => pg.evaluate(() => [Math.round(document.getElementById('chatcol').getBoundingClientRect().width), Math.round(document.getElementById('side').getBoundingClientRect().width), localStorage.getItem('studio.panels')]);
    assert.deepStrictEqual(await w(), [380, 980, null], 'the chat starts 380 px wide and the storyboard side has the rest');
    assert.ok(await pg.evaluate(() => document.getElementById('resizer').getBoundingClientRect().left >= document.getElementById('chatcol').getBoundingClientRect().right), 'the bar lies over the storyboard side, clear of the chat scrollbar');
    await pg.focus('#resizer'); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('ArrowLeft');
    assert.deepStrictEqual(await w(), [348, 1012, '{"chat":348}']);
    await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForSelector('.thumbbox', { timeout: 20000 });
    assert.deepStrictEqual(await w(), [348, 1012, '{"chat":348}'], 'a reload keeps the size'); await shot('panels-chat-348.png');
    await pg.focus('#resizer'); await pg.keyboard.press('End'); assert.deepStrictEqual((await w()).slice(0, 2), [940, 420], 'the storyboard side keeps 420 px');
    assert.ok(await pg.evaluate(() => [...document.querySelectorAll('#tabs button')].every(b => b.getBoundingClientRect().right <= innerWidth)), 'every tab is still on the page');
    await pg.dblclick('#resizer'); assert.deepStrictEqual(await w(), [380, 980, null], 'a double click is the default again');
    await pg.setViewportSize({ width: 800, height: 900 }); assert.ok(!(await pg.isVisible('#resizer')), 'no bar in a narrow window');
    assert.strictEqual((await pg.evaluate(() => getComputedStyle(document.querySelector('main')).gridTemplateColumns)).split(' ').length, 2, 'the two columns it had');
    await pg.setViewportSize({ width: 1360, height: 900 });
  });
  assert.deepStrictEqual(errs, [], 'no page errors: ' + errs.join('; '));
  console.log(`${n} passed`);
} finally { try { if (browser) await browser.close(); } catch {} try { srv.kill('SIGKILL'); } catch {} rmSync(STATE, { recursive: true, force: true, maxRetries: 5 }); rmSync(JD, { recursive: true, force: true, maxRetries: 5 }); }
