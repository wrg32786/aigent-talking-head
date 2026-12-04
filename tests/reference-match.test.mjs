// A reference's colours and title place reach the reel: measured from the frames, confirmed by the person, drawn.
// Run: node tests/reference-match.test.mjs   (needs Chrome, Python with OpenCV and ffmpeg; npm run check runs it)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'refmatch-'));
process.env.STUDIO_DIR = join(work, 'studio'); // no test touches a real session
const C = await import('../kit/studio/core.mjs');
const V = require('../kit/videomd2reel.cjs'), RM = require('../kit/reelmd.cjs'), R = require('../kit/rules.cjs'), PT = require('../kit/phrase-titles.cjs'), GL = require('../kit/glossary.cjs'), SM = require('../kit/sfx-map.cjs');
const PY = [join(ROOT, 'effects/.venv/bin/python'), join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const KEY = '#cffc00', SMALL = '#ffffff';
try {
  await t('title pixels: key colour, small colour and behind the person are read from frames', () => {
    const r = spawnSync(PY, [join(KIT, 'title_roles.py'), '--selftest'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
  });

  // a breakdown with two phrase titles, and what title_roles.py measured on them
  const cue = (t0, text, y) => ({ t0, t1: t0 + 1.5, text, kind: 'label', conf: 0.95, bbox: [0.1, y, 0.7, 0.1], line_h: 0.1, style: { fill: '#ffffff' } });
  const b = { source: { file: 'ref.mp4', duration: 6 }, shots: [{ index: 1, start: 0, end: 6 }], speech: { ok: true, words: [], lines: [] }, packaging: { text_cues: [cue(0.2, 'two weeks', 0.2), cue(3, 'the plan', 0.5)] } };
  const agentTitles = [{ start: 0.2, end: 2, lines: ['two weeks in the', 'WOODS'], key: 'WOODS' }, { start: 3, end: 5, lines: ['the', 'PLAN'], key: 'PLAN' }];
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
    const words = 'I spent two weeks in the woods.'.split(' ').map((word, i) => ({ start: 0.2 + i * 0.25, end: 0.4 + i * 0.25, word }));
    const { flips } = PT.mapPhrases(parsed.titles, words, { k: 1, len: 6 });
    assert.strictEqual(flips[0].layer, 'behind');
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
    const server = readFileSync(join(KIT, 'studio/server.mjs'), 'utf8');
    assert.ok(/colorGateErr\(s\);\n  const recreate/.test(server), 'a draft waits for the colours');
  });
  await t('keep or switch reaches the draft, and belongs to that reference only', () => {
    assert.deepStrictEqual(C.applyPatch(s, { reference: { colors: 'keep' } }).errs, []);
    const arg = () => { const a = C.compose(s).args; return a[a.indexOf('--title-colors') + 1]; };
    assert.strictEqual(arg(), `${KEY},${SMALL}`); assert.strictEqual(C.needsColorOk(s.reference), false);
    assert.deepStrictEqual(C.applyPatch(s, { reference: { colors: { key: '#FF8800' } } }).errs, []);
    assert.strictEqual(arg(), `#ff8800,${SMALL}`);
    assert.ok(C.applyPatch(s, { reference: { colors: { key: 'lime' } } }).errs.length);
    s.reference.out = 'teardown/other';
    assert.strictEqual(C.needsColorOk(s.reference), true, 'another reference asks again');
  });
  await t('what could not be read is said', () => {
    rmSync(join(dir, 'title-roles.json'));
    assert.ok(C.teardownWarnings(C.extract(recipe)).some(x => /^Title colors: not read/.test(x)));
  });

  await t('reel.cjs: the look, the confirmed colours and the place reach captions.js and theme.js of a real draft', () => {
    const clips = join(work, 'clips'); mkdirSync(clips);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=270x480:r=24:d=6', '-f', 'lavfi', '-i', 'sine=d=6', '-shortest', '-pix_fmt', 'yuv420p', join(clips, 'clip-001.mp4')]);
    const said = 'I spent two weeks in the woods and the business kept running with the plan'.split(' ').map((x, i) => [+(0.2 + i * 0.36).toFixed(2), +(0.5 + i * 0.36).toFixed(2), x]);
    writeFileSync(join(clips, 'clips.json'), JSON.stringify({ clips: [{ id: 'clip-001', file: 'clip-001.mp4', take: 'a.mp4', src_in: 0, src_out: 6, dur: 6, status: 'keep', text: said.map(x => x[2]).join(' '), words: said }] }));
    const draft = (name, ...a) => { execFileSync(process.execPath, [join(KIT, 'reel.cjs'), '--clips', clips, '--jobs', join(work, 'jobs'), '--name', name, '--recipe', recipe, '--draft', '--force', '--keep-ends', ...a], { cwd: work, stdio: 'pipe' });
      const bd = join(work, 'jobs', name, 'build'); return { caps: R.readCaptions(join(bd, 'captions.js')), theme: readFileSync(join(bd, 'theme.js'), 'utf8'), cut: JSON.parse(readFileSync(join(bd, 'cut.json'), 'utf8')) }; };
    const plain = draft('measured');
    assert.deepStrictEqual([plain.caps.lockup.heroColor, plain.caps.lockup.partnerColor], [KEY, SMALL], 'measured colours');
    assert.ok(R.resolveTitles(plain.caps, plain.cut).some(x => x.layer === 'behind' && x.place === 'above'), 'a measured behind title is behind');
    const mine = draft('confirmed', '--title-colors', '#ff8800,#eeeeee', '--title-layer', 'behind', '--sfx', 'cuts');
    assert.deepStrictEqual([mine.caps.lockup.heroColor, mine.caps.lockup.partnerColor], ['#ff8800', '#eeeeee'], 'confirmed colours win');
    assert.ok(mine.theme.includes("accent = '#ff8800'"));
    const ts = R.resolveTitles(mine.caps, mine.cut); assert.ok(ts.length && ts.every(x => x.layer === 'behind' && x.place !== 'chest'), JSON.stringify(ts.map(x => [x.layer, x.place])));
    assert.strictEqual(mine.cut.sfxClicks, false);
  });

  await t('kinetic titles and captions draw the confirmed colours; behind puts the key word on the layer under the person', () => {
    const d = join(work, 'ovl'); mkdirSync(d);
    const w = x => x.map((y, i) => [0, 0.1, y]);
    const caps = { captionStyle: 'kinetic', fonts: 'anton', titleLayer: 'behind', lockup: { heroColor: KEY, partnerColor: '#ff00ff' }, keepCase: GL.keepCase(GL.shipped()),
      flips: [{ start: 0, end: 4, mode: 7, phrase: true, text: 'weeks in|woods', key: 'woods', words: w(['weeks', 'in', 'woods']), build: 'line', place: 'above' },
        { start: 5, end: 9, mode: 0, text: 'just my phone', words: [[5, 5.1, 'just'], [5, 5.1, 'my'], [5, 5.1, 'phone']], hero: [2] }] };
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
    const q = C.defaultState(); assert.deepStrictEqual(C.applyPatch(q, { sound: { sfx: 'cuts' } }).errs, []);
    const a = C.compose(q).args; assert.strictEqual(a[a.indexOf('--sfx') + 1], 'cuts'); assert.ok(!a.includes('--no-sfx'));
  });
  await t('white text half over a campfire is caught', () => {
    const r = spawnSync(PY, ['-c', `import sys;sys.path.insert(0,${JSON.stringify(KIT)});import legibility as L;L.selftest()`], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr); assert.ok(/a fire under/.test(readFileSync(join(KIT, 'legibility.py'), 'utf8')));
  });
  console.log(`\n${n} reference match tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
