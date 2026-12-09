// A reference's colours and title place reach the reel: measured from the frames, confirmed by the person, drawn.
// Run: node tests/reference-match.test.mjs   (needs Chrome, Python with OpenCV and ffmpeg; npm run check runs it)
process.env.STUDIO_MODE = 'gated'; // Regression coverage for the original sign-off workflow.
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'refmatch-'));
process.env.STUDIO_DIR = join(work, 'studio'); process.env.LOOKS_DIR = join(work, 'looks'); // no test touches a real session
const C = await import('../kit/studio/core.mjs'), SLK = await import('../kit/studio/stylelooks.mjs'), STG = await import('../kit/studio/stages.mjs');
const V = require('../kit/videomd2reel.cjs'), RM = require('../kit/reelmd.cjs'), R = require('../kit/rules.cjs'), PT = require('../kit/phrase-titles.cjs'), GL = require('../kit/glossary.cjs'), SM = require('../kit/sfx-map.cjs');
const PY = [join(ROOT, 'effects/.venv/bin/python'), join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// the CI check job has no ffmpeg, Chrome or Python packages (only the smoke job installs them): those tests say so and skip
const { findChrome } = await import('../kit/chrome.mjs');
const HAS_FF = spawnSync('ffmpeg', ['-version']).status === 0;
let HAS_CHROME = false; try { HAS_CHROME = !!findChrome(); } catch { /* no Chrome here */ }
const HAS_PIL = spawnSync(PY, ['-c', 'import PIL'], { encoding: 'utf8' }).status === 0;
const skip = why => { console.log('skip: ' + why); };
const KEY = '#cffc00', SMALL = '#ffffff';
try {
  await t('title pixels: key colour, small colour and layer are read from frames (title_roles.py read_video)', () => {
    // the CI check job has no OpenCV (only the smoke job installs requirements.txt): say so and skip, like the other frame tests
    if (spawnSync(PY, ['-c', 'import cv2, numpy'], { encoding: 'utf8' }).status !== 0) { console.log('skip title_roles.py --selftest: no Python with cv2 and numpy'); return; }
    const r = spawnSync(PY, [join(KIT, 'title_roles.py'), '--selftest'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
  });

  // a breakdown with two phrase titles, and what title_roles.py measured on them
  const cue = (t0, text, y) => ({ t0, t1: t0 + 1.5, text, kind: 'label', conf: 0.95, bbox: [0.1, y, 0.7, 0.1], line_h: 0.1, style: { fill: '#ffffff' } });
  const b = { source: { file: 'ref.mp4', duration: 6 }, shots: [{ index: 1, start: 0, end: 6 }], speech: { ok: true, words: [], lines: [] }, packaging: { text_cues: [cue(0.2, 'two weeks', 0.2), cue(3, 'the plan', 0.5)] } };
  const agentTitles = [{ start: 0.2, end: 2, lines: ['two weeks in the', 'DUNES'], key: 'DUNES' }, { start: 3, end: 5, lines: ['the', 'PLAN'], key: 'PLAN' }];
  const roles = { mask: true, look: { key: KEY, small: SMALL, accent: '#ed3d0d' }, titles: [{ key: KEY, small: SMALL, layer: 'behind' }, { key: KEY, small: SMALL, layer: 'front' }] };
  const dir = join(work, 'td'); mkdirSync(dir);
  const recipe = join(dir, 'Reel.md');
  writeFileSync(recipe, V.convert(b, { title_roles: roles }, { name: 'ref', agentTitles }).md);
  writeFileSync(join(dir, 'title-roles.json'), JSON.stringify(roles));
  const parsed = RM.load(recipe);

  await t('the recipe carries the measured colours and layer, not the defaults', () => {
    assert.deepStrictEqual(RM.validate(parsed).errs, []);
    assert.deepStrictEqual(RM.toPreset(parsed).titleLook.lockup, { heroColor: KEY, partnerColor: SMALL });
    assert.deepStrictEqual(parsed.titles.map(x => x.layer), ['behind', 'front']);
    assert.ok(parsed.brand.colors.startsWith(KEY), parsed.brand.colors);
  });

  await t('a title measured behind the person stays behind on your words, above the head', () => {
    const words = 'I spent two weeks in the dunes.'.split(' ').map((word, i) => ({ start: 0.2 + i * 0.25, end: 0.4 + i * 0.25, word }));
    const { flips } = PT.mapPhrases(parsed.titles, words, { k: 1, len: 6 });
    assert.strictEqual(flips[0].layer, 'behind');
    assert.deepStrictEqual(parsed.titles.map(x => PT.shapeOf(x).layer), ['behind', 'front'], 'a title measured in front is carried too');
    const caps = { flips: [{ ...flips[0], place: 'chest' }] };
    R.placeBehind(caps, {});
    assert.strictEqual(caps.flips[0].place, 'above');
    const job = { titleLayer: 'behind', flips: [{ start: 0, end: 2, mode: 7, text: 'a|b', place: 'chest' }, { start: 3, end: 4, mode: 7, text: 'c', place: 'chest', layer: 'front' }] };
    R.placeBehind(job, {});
    assert.deepStrictEqual(job.flips.map(f => f.place), ['above', 'chest'], 'front titles keep their place');
  });

  const s = C.defaultState();
  Object.assign(s, { job: 'x' }); s.reference = { ...s.reference, mode: 'look', status: 'ready', out: 'teardown/x', extracted: C.extract(recipe) };
  await t('the agent sees the colours by role and must ask before a draft', () => {
    assert.deepStrictEqual(s.reference.extracted.colors, [{ hex: KEY, role: 'key words' }, { hex: SMALL, role: 'small words' }, { hex: '#ed3d0d', role: 'accent' }]);
    assert.strictEqual(C.needsColorOk(s.reference), true);
    assert.ok(!C.compose(s).args.includes('--title-colors'));
  });
  await t('keep or switch reaches the draft, and belongs to that reference only', () => {
    assert.deepStrictEqual(C.applyPatch(s, { reference: { colors: 'keep' }, from: 'ui' }).errs, []);
    const arg = () => { const a = C.compose(s).args; return a[a.indexOf('--title-colors') + 1]; };
    assert.strictEqual(arg(), `${KEY},${SMALL},#ed3d0d`, 'keep is every color shown'); assert.strictEqual(C.needsColorOk(s.reference), false);
    // "lime and white": the red is left out, and the agent can name another third color
    assert.deepStrictEqual(C.applyPatch(s, { reference: { colors: { key: KEY, small: SMALL } }, from: 'ui' }).errs, []); assert.strictEqual(arg(), `${KEY},${SMALL}`);
    assert.deepStrictEqual(C.applyPatch(s, { reference: { colors: { key: KEY, small: SMALL, accent: '#00AAFF' } }, from: 'ui' }).errs, []); assert.strictEqual(arg(), `${KEY},${SMALL},#00aaff`);
    assert.deepStrictEqual(C.applyPatch(s, { reference: { colors: { key: '#FF8800' } }, from: 'ui' }).errs, []);
    assert.strictEqual(arg(), `#ff8800,${SMALL}`);
    assert.ok(C.applyPatch(s, { reference: { colors: { key: 'lime' } }, from: 'ui' }).errs.length);
    const r = s.reference, ask = x => C.needsColorOk({ ...r, ...x });
    assert.strictEqual(ask({ out: 'teardown/other' }), true, 'another reference asks again');
    assert.strictEqual(ask({ extracted: { ...r.extracted, colors: [{ hex: '#00aaff', role: 'key words' }] } }), true, 'other colours in the same folder ask again');
    const html = readFileSync(join(KIT, 'studio/web/static/chat.html'), 'utf8'), banner = new Function('V', 'board', 'esc', 'richText', html.match(/^function colBanner[\s\S]*?^ return.*$/m)[0] + ';return colBanner()');
    const shown = (x, editorMode = 'gated') => !!banner({ state: { reference: { ...r, ...x } } }, {editorMode}, String, String);
    assert.equal(shown({out:'teardown/other'},'ai-first'),false,'AI-first never asks for legacy palette sign-off');
    assert.deepStrictEqual([shown({}), shown({ out: 'teardown/other' })], [false, true], 'the page follows the same rule');
  });
  await t('switched colours are in the saved look', () => {
    const { name } = SLK.saveFrom(dir, 'switched', { colors: C.confirmedColors(s.reference) }), L = JSON.parse(readFileSync(join(work, 'looks', name, 'look.json'), 'utf8'));
    assert.deepStrictEqual([L.style['title-key-color'], L.style['title-partner-color'], L.brand.colors[0], L.captions.accent], ['#ff8800', SMALL, '#ff8800', '#ff8800']);
    assert.ok(!L.brand.colors.includes(KEY), L.brand.colors.join());
    assert.ok(readFileSync(recipe, 'utf8').includes('#ed3d0d') && !JSON.stringify(L).includes('#ed3d0d'), 'a color they left out does not come back with the saved look');
  });
  await t('the agent needs the message where the person answered', () => {
    const q = JSON.parse(JSON.stringify(s)), at = q.reference.colorsSeen, say = (id, role, from, ms) => ({ id, role, from, text: 'keep', at: new Date(ms).toISOString() });
    assert.strictEqual(at, undefined); delete q.reference.colors; C.sawColors(q.reference); const t0 = q.reference.colorsSeen.at;
    q.chat = [say(1, 'user', 'ui', t0 - 5000), say(2, 'assistant', 'Claude', t0 + 5000), say(3, 'user', 'ui', t0 + 5000)];
    const as = message => C.applyPatch(q, { reference: { colors: 'keep', message }, from: 'Claude' }).errs.length;
    assert.deepStrictEqual([as(undefined), as(1), as(2), C.needsColorOk(q.reference)], [1, 1, 1, true]);
    assert.strictEqual(as(3), 0); assert.strictEqual(C.needsColorOk(q.reference), false);
  });
  await t('no titles and no kinetic captions: no colours to ask about', () => {
    const c = (titles, style) => C.colorsOf({ titles, style, brand: { colors: KEY } }).length;
    assert.strictEqual(c([], { captions: 'one-word' }), 0); assert.strictEqual(c([], { captions: 'kinetic', 'running-captions': 'off' }), 0);
    assert.ok(c([], { captions: 'kinetic' }) && c([{}], { captions: 'one-word' }));
  });
  await t('what could not be read is said', () => {
    const said = () => C.ranOf(dir, parsed).find(x => x.id === 'colors');
    assert.strictEqual(said().ok, true);
    writeFileSync(join(dir, 'title-roles.json'), JSON.stringify({ ...roles, look: { key: null } })); assert.strictEqual(said().ok, false, 'it ran and read no colour');
    rmSync(join(dir, 'title-roles.json'));
    assert.ok(C.teardownWarnings(C.extract(recipe)).some(x => /^Title colors: not read/.test(x)));
  });

  await t('reel.cjs: the look, the confirmed colours and the place reach captions.js and theme.js of a real draft', () => {
    if (!HAS_FF) return skip('no ffmpeg for the draft test');
    const clips = join(work, 'clips'); mkdirSync(clips);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=270x480:r=24:d=6', '-f', 'lavfi', '-i', 'sine=d=6', '-shortest', '-pix_fmt', 'yuv420p', join(clips, 'clip-001.mp4')]);
    const said = 'I spent two weeks in the dunes and the business kept growing with the plan'.split(' ').map((x, i) => [+(0.2 + i * 0.36).toFixed(2), +(0.5 + i * 0.36).toFixed(2), x]);
    writeFileSync(join(clips, 'clips.json'), JSON.stringify({ clips: [{ id: 'clip-001', file: 'clip-001.mp4', take: 'a.mp4', src_in: 0, src_out: 6, dur: 6, status: 'keep', text: said.map(x => x[2]).join(' '), words: said }] }));
    const draft = (name, ...a) => { execFileSync(process.execPath, [join(KIT, 'reel.cjs'), '--clips', clips, '--jobs', join(work, 'jobs'), '--name', name, '--recipe', recipe, '--draft', '--force', '--keep-ends', ...a], { cwd: work, stdio: 'pipe' });
      const bd = join(work, 'jobs', name, 'build'); return { caps: R.readCaptions(join(bd, 'captions.js')), theme: readFileSync(join(bd, 'theme.js'), 'utf8'), cut: JSON.parse(readFileSync(join(bd, 'cut.json'), 'utf8')) }; };
    const plain = draft('measured');
    assert.deepStrictEqual([plain.caps.lockup.heroColor, plain.caps.lockup.partnerColor], [KEY, SMALL], 'measured colours');
    const lay = R.resolveTitles(plain.caps, plain.cut); assert.deepStrictEqual(lay.map(x => x.layer), ['behind', 'front'], 'every title keeps its measured layer'); assert.strictEqual(lay[0].place, 'above');
    const mine = draft('confirmed', '--title-colors', '#ff8800,#eeeeee', '--title-layer', 'behind', '--sfx', 'cuts');
    assert.deepStrictEqual([mine.caps.lockup.heroColor, mine.caps.lockup.partnerColor], ['#ff8800', '#eeeeee'], 'confirmed colours win');
    assert.ok(mine.theme.includes("accent = '#ff8800'"));
    const ts = R.resolveTitles(mine.caps, mine.cut); assert.ok(ts.length && ts.every(x => x.layer === 'behind' && x.place !== 'chest'), JSON.stringify(ts.map(x => [x.layer, x.place])));
    assert.strictEqual(mine.cut.sfxClicks, false);
  });

  await t('kinetic titles and captions draw the confirmed colours; behind puts the key word on the layer under the person', () => {
    if (!HAS_CHROME || !HAS_PIL) return skip('no Chrome or no Python with Pillow for the overlay test');
    const d = join(work, 'ovl'); mkdirSync(d);
    const w = x => x.map((y, i) => [0, 0.1, y]);
    const caps = { captionStyle: 'kinetic', fonts: 'anton', titleLayer: 'behind', lockup: { heroColor: KEY, partnerColor: '#ff00ff' }, keepCase: GL.keepCase(GL.shipped()),
      flips: [{ start: 0, end: 4, mode: 7, phrase: true, text: 'weeks in|dunes', key: 'dunes', words: w(['weeks', 'in', 'dunes']), build: 'line', place: 'above' },
        { start: 5, end: 9, mode: 0, text: 'just my radio', words: [[5, 5.1, 'just'], [5, 5.1, 'my'], [5, 5.1, 'radio']], hero: [2] }] };
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '10', '2.5,7.5'], { cwd: d, stdio: 'ignore', env: { ...process.env, STILLS_LAYERS: '1', THEME: 'neutral', FONTS: 'anton' } });
    const count = f => JSON.parse(execFileSync(PY, ['-c', `import sys,json\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGBA')\nc={}\nfor n,p in im.getcolors(1<<22):\n  if p[3]>250: c['#%02x%02x%02x'%p[:3]]=c.get('#%02x%02x%02x'%p[:3],0)+n\nprint(json.dumps(c))`, join(d, f)], { encoding: 'utf8', maxBuffer: 1 << 26 }));
    const under = count('stills-titles/t2.50.png'), over = count('stills-front/t2.50.png'), cap = count('stills-front/t7.50.png');
    assert.ok(under[KEY] > 2000, 'the key word is lime and behind the person'); assert.ok(!(over[KEY] > 50), 'not in front');
    assert.ok(over['#ff00ff'] > 500, 'small words in their colour'); assert.ok(cap[KEY] > 2000 && cap['#ff00ff'] > 500, 'kinetic captions too');
  });
  await t('aigent-os keeps its own case', () => { assert.ok(GL.keepCase(GL.shipped()).includes('aigent-os')); });
  await t('clicks go, whooshes stay', () => {
    const ev = [{ t: 1, kind: SM.kindOf('33-ui-mouse-click') }, { t: 2, kind: SM.kindOf('05-whoosh-fast') }, { t: 3, kind: SM.kindOf('11-pop-sticker') }];
    assert.deepStrictEqual(SM.noClicks(ev, { sfxClicks: false }).map(e => e.t), [2]); assert.strictEqual(SM.noClicks(ev, {}).length, 3);
    assert.deepStrictEqual(SM.noClicks(ev.map(e => ({ ...e, mine: e.t === 3 })), { sfxClicks: false }).map(e => e.t), [2, 3], 'a pop you placed stays');
    assert.deepStrictEqual([{}, { auto: true }, { ref: true }, { look: true }, { fx: 'x' }, { fx: 'x', named: true }].map(SM.isMine), [true, false, false, false, false, true]);
    const q = C.defaultState(); assert.deepStrictEqual(C.applyPatch(q, { sound: { sfx: 'cuts' } }).errs, []);
    const a = C.compose(q).args; assert.strictEqual(a[a.indexOf('--sfx') + 1], 'cuts'); assert.ok(!a.includes('--no-sfx'));
  });
  await t('white text half over a campfire is caught', () => {
    if (spawnSync(PY, ['-c', 'import numpy'], { encoding: 'utf8' }).status !== 0) { console.log('skip legibility self-test: no Python with numpy'); return; }
    const r = spawnSync(PY, ['-c', `import sys;sys.path.insert(0,${JSON.stringify(KIT)});import legibility as L;L.selftest()`], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr); assert.ok(/a fire under/.test(readFileSync(join(KIT, 'legibility.py'), 'utf8')));
  });
  await t('a missing tool is announced, a failed install is said, and PYTHON is kept', () => {
    if (process.platform === 'win32') return; // the stand-in Python is a shell script
    const py = join(work, 'py'); writeFileSync(py, '#!/bin/sh\nexit 1\n', { mode: 0o755 }); writeFileSync(join(work, 'a.mp4'), 'x');
    const o = spawnSync(process.execPath, [join(KIT, 'teardown.mjs'), join(work, 'a.mp4'), '--out', join(work, 'bad'), '--install'], { encoding: 'utf8', env: { ...process.env, PYTHON: py, STUDIO_CLOUD: 'off', REA_VIDEO: '', PATH: process.env.PATH.split(':').filter(d => !existsSync(join(d,'rea-video'))).join(':') } }).stdout;
    assert.ok(/^stage install: .*requirements\.txt.*GitHub.*216 MB/m.test(o), o); assert.ok(/^install failed: The Python packages did not install/m.test(o), o); assert.ok(/^> py .*teardown\.py analyze/m.test(o), 'PYTHON is still the one used: ' + o);
    const run = STG.newRun(); STG.feed(run, 'stage cuts'); STG.feed(run, 'stage install: x'); assert.strictEqual(STG.view(run).label, 'Installing tools');
    STG.feed(run, 'stage cuts'); assert.strictEqual(STG.view(run).label, 'Finding cuts');
  });

  await t('Studio: two uploads in a row are both read, the newest is used, and each one asks about its colors before a draft', async () => {
    // a stand-in teardown: the file holds the key colour its recipe gets
    const job = 'refmatch-' + process.pid, fake = join(work, 'fake.mjs'), SD = process.env.STUDIO_DIR, made = new Set();
    writeFileSync(fake, `import { mkdirSync, readFileSync, writeFileSync } from 'fs'; const a = process.argv.slice(2), out = a[a.indexOf('--out') + 1]; mkdirSync(out, { recursive: true });
      console.log('install failed: The Python packages did not install.');
      writeFileSync(out + '/Reel.md', readFileSync(${JSON.stringify(recipe)}, 'utf8').replaceAll('${KEY}', readFileSync(a[0], 'utf8')));`);
    mkdirSync(SD, { recursive: true });
    const st0 = C.defaultState(); writeFileSync(join(SD, 'state.json'), JSON.stringify({ ...st0, job, clips: 'clips', reference: { ...st0.reference, mode: 'look' } }));
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_TX_SIGNOFF: '1', STUDIO_TEARDOWN: relative(ROOT, fake), STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome') } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
      const req = async (p, body) => { const r = await fetch(url + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
      const up = async (name, hex) => { const r = await fetch(`${url}/api/upload?kind=reference&name=${name}`, { method: 'POST', body: hex }); assert.strictEqual(r.status, 200, await r.text()); };
      const ready = async n => { for (let i = 0; i < 150; i++) { const s = (await req('/api/state')).j.state, q = s.reference.queue; q.forEach(x => x.out && made.add(x.out)); if (q.length === n && q.every(x => x.status === 'ready')) return s; await new Promise(r => setTimeout(r, 100)); } throw new Error('not read: ' + JSON.stringify((await req('/api/state')).j.state.reference.queue).slice(0, 600) + out.slice(-300)); };
      await up('a.mp4', '#cffc00'); await up('b.mp4', '#ff8800');
      let s = await ready(2);
      assert.deepStrictEqual([s.reference.active, s.reference.status, s.reference.extracted.colors[0].hex], [s.reference.queue[1].id, 'ready', '#ff8800']);
      assert.ok(s.chat.some(m => /did not install/.test(m.text)) && existsSync(join(SD, 'teardown-tools-failed')), 'a failed install is in the chat and remembered');
      const gate = async hex => { const d = await req('/api/draft', {}); assert.strictEqual(d.status, 409, JSON.stringify(d.j).slice(0, 300)); assert.ok(d.j.error.startsWith('Waiting for the colors') && d.j.error.includes(hex), d.j.error); };
      await gate('#ff8800');
      assert.strictEqual((await req('/api/state', { reference: { colors: 'keep' }, from: 'assistant' })).status, 400, 'not without the person');
      s = (await req('/api/state', { reference: { colors: 'keep' } })).j.state; assert.strictEqual(C.needsColorOk(s.reference), false);
      await up('c.mp4', '#00aaff'); s = await ready(3);
      assert.strictEqual(s.reference.extracted.colors[0].hex, '#00aaff'); await gate('#00aaff');
    } finally { srv.kill(); for (const d of [...made, join('teardown-in', 'studio', job), join('jobs', job)]) rmSync(join(ROOT, d), { recursive: true, force: true }); }
  });
  console.log(`\n${n} reference match tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
