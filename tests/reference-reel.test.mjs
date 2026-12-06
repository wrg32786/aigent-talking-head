// A reel from a reference: titles you can read over B-roll, a closing title that stays up, cuts at the reference's pace,
// and B-roll that shows the thing said, in the right place.
// Run: node tests/reference-reel.test.mjs   (parts need Chrome, ffmpeg and Python; each says so and skips without them)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'refreel-')); process.env.STUDIO_DIR = join(work, 'studio');
const R = require('../kit/rules.cjs'), LK = require('../kit/lookplan.cjs'), RC = require('../kit/recreate.cjs'), BF = require('../kit/broll-fit.cjs'), PT = require('../kit/phrase-titles.cjs'), PH = require('../kit/teardown/phrases.cjs');
const FL = await import('../kit/studio/freelib.mjs'), FILL = await import('../kit/studio/brain-fill.mjs'), LANE = await import('../kit/studio/lane.mjs');
const { findChrome } = await import('../kit/chrome.mjs');
const PY = [join(ROOT, 'effects/.venv/bin/python'), join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
const HAS_FF = spawnSync('ffmpeg', ['-version']).status === 0, HAS_PY = spawnSync(PY, ['-c', 'import numpy, PIL']).status === 0;
let HAS_CHROME = false; try { HAS_CHROME = !!findChrome(); } catch { /* no Chrome here */ }
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const skip = why => { console.log('skip: ' + why); return 'skip'; };
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const py = (code, ...a) => execFileSync(PY, ['-c', code, ...a], { encoding: 'utf8', env: { ...process.env, PYTHONPATH: KIT } });
const stills = (dir, caps, times) => {
  mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); writeFileSync(join(dir, 'cut.json'), '{"segs":[]}');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '10', times.join(',')], { cwd: dir, stdio: 'ignore', env: { ...process.env, STILLS_LAYERS: '1', THEME: 'neutral', FONTS: 'anton' } });
};
try {
  await t('a title behind the head reads over a bright fog cutaway', () => {
    if (!HAS_CHROME || !HAS_PY) return skip('no Chrome or no Python with numpy and Pillow for the fog test');
    const d = join(work, 'fog'), words = ['I', 'spent', 'two', 'weeks', 'woods'].map((w, i) => [i * 0.1, i * 0.1 + 0.1, w]);
    stills(d, { captionStyle: 'kinetic', captionOutline: 'none', cover: [[1, 3]], boost: [[0, 6]], lockup: { heroColor: '#d1fb00', partnerColor: '#ffffff' },
      flips: [{ start: 0, end: 5, mode: 7, phrase: true, text: 'I spent two weeks|woods', key: 'woods', words, build: 'word', place: 'above', layer: 'behind' }] }, [2, 4]);
    const read = f => +py(`import sys,numpy as np,legibility as L
from PIL import Image
o=np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(np.float32);a=o[...,3:]/255
fog=np.full(o[...,:3].shape,(252,247,242),np.float32)
print(L.check(a[...,0],(o[...,:3]*a+fog*(1-a)).astype(np.uint8)))`, join(d, f));
    const lime = f => +py(`import sys,numpy as np
from PIL import Image
o=np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(int);print(int(((abs(o[...,:3]-(209,251,0)).sum(2)<6)&(o[...,3]>250)).sum()))`, join(d, f));
    assert.ok(lime('stills-front/t2.00.png') > 2000, 'the key word is drawn over the cutaway'); assert.strictEqual(lime('stills-titles/t2.00.png'), 0);
    assert.ok(read('stills-front/t2.00.png') >= 3, `contrast ${read('stills-front/t2.00.png')}`);
    assert.ok(lime('stills-titles/t4.00.png') > 2000 && lime('stills-front/t4.00.png') < 50, 'back behind the head after it');
  });
  await t('the contrast check reads the words on the layer under the person too', () => {
    if (!HAS_FF || !HAS_PY) return skip('no ffmpeg or no Python with numpy and Pillow for the contrast check');
    const b = join(work, 'legib'); for (const x of ['ovl', 'ovlt']) mkdirSync(join(b, x), { recursive: true });
    ff('-f', 'lavfi', '-i', 'color=c=0xfcf7f2:s=1080x1920:r=24:d=0.5', '-vf', 'drawbox=300:300:400:80:white:fill', join(b, 'reel.mp4'));
    py(`import sys
from PIL import Image
for i in range(12):
  for d in ('ovl','ovlt'):
    im=Image.new('RGBA',(1080,1920))
    if d=='ovlt': im.paste((255,255,255,255),(300,300,700,380))
    im.save(f'{sys.argv[1]}/{d}/{i:04d}.png')`, b);
    const r = spawnSync(PY, [join(KIT, 'legibility.py'), b, join(b, 'reel.mp4')], { encoding: 'utf8' });
    assert.strictEqual(r.status, 1, r.stdout + r.stderr); assert.ok(/worst 1\./.test(r.stdout), r.stdout);
  });

  await t('the closing title stays up 2 s after its last word; the voice is not cut', () => {
    const cut = { segs: [{ in: 0, out: 31.2 }], tail: 0.3 }, caps = { flips: [{ mode: 7, start: 5, end: 5.6, text: 'a' }, { mode: 7, start: 30.14, end: 31.2, text: 'Comment|FREEDOM', words: [[30.14, 30.6, 'Comment'], [30.7, 31.1, 'FREEDOM']] }] };
    const held = R.holdCta(caps, cut);
    assert.deepStrictEqual(held.map(f => f.text), ['Comment|FREEDOM']); assert.strictEqual(caps.flips[0].end, 5.6, 'other titles keep their time');
    assert.ok(31.2 + cut.tail - 30.7 >= 2 - 1e-6, `tail ${cut.tail}`); assert.strictEqual(caps.flips[1].end, 99, 'to the last frame'); assert.strictEqual(cut.segs[0].out, 31.2);
    const tail = cut.tail; R.holdCta(caps, cut); assert.strictEqual(cut.tail, tail, 'a rebuild adds nothing');
    const mid = { flips: [{ mode: 7, start: 5, end: 5.6, text: 'x', cta: true }, { mode: 7, start: 6.5, end: 20, text: 'y' }] }, c2 = { segs: [{ in: 0, out: 30 }], tail: 0.3 };
    R.holdCta(mid, c2); assert.deepStrictEqual([mid.flips[0].end, c2.tail], [6.5, 0.3], 'one marked cta holds up to the next title');
  });
  await t('the closing title makes room for an end card or a caption, also one added after a render', () => {
    const cut = () => ({ segs: [{ in: 0, out: 30 }], tail: 0.3 }), title = { mode: 7, start: 28, end: 28.8, text: 'Comment|FREEDOM', words: [[28, 28.3, 'Comment'], [28.4, 28.8, 'FREEDOM']] };
    for (const mode of [26, 0]) { const c = cut(), caps = { flips: [{ ...title }, { mode, start: 29.4, end: 30, text: 'x' }] }; R.holdCta(caps, c); assert.deepStrictEqual([caps.flips[0].end, c.tail], [29.4, 0.3], `mode ${mode}`); }
    const c = cut(), caps = { flips: [{ ...title }] }; R.holdCta(caps, c); assert.strictEqual(caps.flips[0].end, 99); // up to the last frame
    caps.flips.push({ mode: 26, start: 29.4, end: 99 }); assert.strictEqual(R.holdCta(caps, c).length, 1); assert.strictEqual(caps.flips[0].end, 29.4);
  });
  await t('a title beat-sync moves is held before the length is read, so it stays up to the last frame', () => {
    if (process.platform === 'win32') return skip('the stand-in for the beat finder is a shell script');
    const build = join(work, 'jobs', 'cta', 'build'), py = join(work, 'beats'); mkdirSync(build, { recursive: true });
    // the beat just before the title (beat-sync never moves a title past its first word: fx26 run 2b item 7)
    writeFileSync(py, `#!${process.execPath}\nconst a = process.argv, i = a.indexOf('--out'); if (i > 0) require('fs').writeFileSync(a[i + 1], '{"tempo_bpm":120,"beats":[28.9],"onsets":[]}');\n`, { mode: 0o755 });
    writeFileSync(join(build, 'bed.wav'), ''); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 30 }], tail: 0.3, bed: 'bed.wav', hits: [] }));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ mode: 7, start: 29, end: 30, text: 'FREEDOM' }] }));
    // it stops at the render, which has no Chrome here: the length it asked for is what counts
    const r = spawnSync(process.execPath, [join(KIT, 'reel.cjs'), '--rebuild', '--name', 'cta', '--jobs', join(work, 'jobs'), '--no-face-zone', '--no-mask'], { encoding: 'utf8', env: { ...process.env, PYTHON: py, CHROME_PATH: join(work, 'none') } });
    const len = +(/render\.mjs ([\d.]+)/.exec(r.stdout) || [])[1], cut = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8'));
    assert.ok(/beat-sync/.test(r.stdout), r.stdout + r.stderr); assert.strictEqual(len, 30.9, r.stdout); assert.strictEqual(+(30 + cut.tail).toFixed(2), len);
  });

  await t('a 1.4 s reference cuts a 30 s take about every 1.4 s, between words, and every cut shows', () => {
    const look = { name: 'x', pace: { shotMean: 1.44, shotSpread: 0.82, shotMedian: 1.4, shotMin: 0.23, shotMax: 2.93, hook: 2.43, quantiles: [0.23, 0.8, 1.4, 2.2, 2.93] }, framing: { mix: { MS: 1 }, classes: { MS: { faceH: 0.1, eyeY: 0.48 } } } };
    const words = Array.from({ length: 100 }, (_, i) => [+(i * 0.3).toFixed(2), +((i + 1) * 0.3).toFixed(2), 'word']), segs = [{ file: 'a.mp4', in: 0, out: 30 }]; // not one pause
    const { rc } = LK.cut({ look, segs, words: () => words, quiet: () => null, seed: 'job' });
    assert.ok(segs.length >= 16 && segs.length <= 25, `${segs.length} shots`);
    segs.slice(1).forEach((s, i) => { assert.strictEqual(s.in, segs[i].out, 'the voice runs on'); assert.ok(!words.some(w => s.in > w[0] + 0.001 && s.in < w[1] - 0.001), `inside a word at ${s.in}`); });
    // the take is closer than the reference, so the reframe left every shot at the same zoom
    segs.forEach(s => Object.assign(s, { zoom: 1, punchY: 0.5, head: [0.169, 0.591] })); RC.showCuts(segs, rc);
    segs.slice(1).forEach((s, i) => { assert.ok(Math.abs(s.zoom - segs[i].zoom) >= 0.04, 'a visible cut'); });
    for (const s of segs) assert.ok(s.head[0] * s.zoom - (s.zoom - 1) * s.punchY > 0, 'the head stays in the frame');
  });

  await t('captions run on over a cut the voice runs on over', () => {
    const d = join(work, 'caps'), words = 'we spent two weeks in the woods and the business kept running fine'.split(' ').map((w, i) => [+(i * 0.3).toFixed(2), +(i * 0.3 + 0.3).toFixed(2), w]); mkdirSync(d); writeFileSync(join(d, 'words.json'), JSON.stringify({ 'take.mp4': words }));
    const lines = cuts => { writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [0, ...cuts].map((a, i) => ({ file: 'take.mp4', in: a, out: cuts[i] ?? 3.9 })) })); execFileSync(process.execPath, [join(KIT, 'autocaption.mjs')], { cwd: d, stdio: 'pipe' }); return R.readCaptions(join(d, 'captions.draft.js')).flips.map(f => f.text); };
    assert.deepStrictEqual(lines([0.9, 1.5, 2.7]), lines([]));
    assert.deepStrictEqual(lines([0.75, 1.65]), lines([]), 'a cut inside a word neither drops nor doubles it');
  });

  // what a search for an elk clip returns
  const hit = (id, title, tags) => ({ id, title, tags: tags.map(name => ({ name })), url: 'https://upload.wikimedia.org/' + id + '.jpg', license: 'cc0', creator: 'x' });
  const found = list => async (q, o = {}) => FL.search('openverse', q, { kind: 'photo', ...o }, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ results: list }) }), cacheDir: join(work, 'c' + Math.random()) });
  await t('"bowhunting elk" finds the bull bugling, not a cow grazing or a herd from above', async () => {
    const q = FILL.footageFor({ cls: 'story', fill: { query: 'was out' } }, 'I was out bowhunting elk with only a Starlink', LANE.nounQuery).query; assert.strictEqual(q, 'bull elk bugling');
    assert.strictEqual(BF.subjectOf('a cow elk was grazing'), 'cow elk grazing', 'what the line says wins');
    for (const l of ['What does elk meat cost', 'Turkey while house hunting', 'I paid ten bucks for deer jerky', 'We were eating turkey']) assert.strictEqual(BF.subjectOf(l), null, l);
    assert.strictEqual(BF.subjectOf('That turkey was huge', 'my first turkey hunt'), 'tom turkey strutting');
    const search = found([hit('1', 'Cow elk grazing in a meadow', ['elk', 'grass']), hit('2', 'Elk herd aerial', ['elk', 'drone']), hit('3', 'Elk', ['wildlife']), hit('4', 'Bull elk bugling', ['antlers', 'rut'])]);
    const rs = await search('elk', { subject: q }); assert.deepStrictEqual(rs.map(r => r.extId), ['4', '3', '2', '1']); assert.ok(/not bull elk/.test(rs[3].clash));
    const no = await FL.useFound({ provider: 'openverse', extId: '1', subject: q }); assert.ok(no.refused && /cow/.test(no.why), JSON.stringify(no));
  });
  await t('a forest take gets a forest camp, not a tent on a snowy mountain', async () => {
    const setting = BF.sceneOf('I spent two weeks in the woods, deep in the forest camp.mp4', 2); assert.strictEqual(setting, 'forest');
    const search = found([hit('5', 'Camping on Flattop. Chugach State Park, Alaska', ['tent', 'camping', 'tentinmountains', 'wintercamping']), hit('6', 'Desert camping tent', ['dune']), hit('7', 'Camping tent in the woods', ['night'])]);
    const rs = await search('camping tent', { setting: 'Pacific Northwest forest at night' }); assert.strictEqual(rs[0].extId, '7'); assert.ok(rs[1].clash && rs[2].clash && !rs[0].clash);
    const seen = [], r = await FILL.studioSearch({ kind: 'photo', query: 'camping tent', brief: { setting } }, { search: async (p, q, o) => { seen.push(q); return p === 'openverse' ? search(q, o) : []; }, verify: async x => ({ ok: true, result: x }), fetchAsset: async x => ({ id: x.extId }), deps: { env: {} } });
    assert.strictEqual(r.item.id, '7'); assert.ok(seen.includes('camping tent forest'), seen.join());
    assert.strictEqual(BF.fit({ title: 'New York street', tags: [] }, { subject: 'city street', setting }).clash, null, 'a line that names its own place keeps it');
  });

  await t('one stray word is not a place, and a bridge is not a ridge', () => {
    for (const l of ['we hit peak revenue', 'put it on ice', 'the peaks, then one more peak']) assert.strictEqual(BF.sceneOf(l, 2), null, l);
    assert.strictEqual(BF.fit({ title: 'Office revenue chart', tags: ['city'] }, { subject: 'the peak and the revenue' }).clash, null);
    for (const x of ['Bridge at dawn', 'Open fridge']) assert.strictEqual(BF.fit({ title: x, tags: [] }, { subject: 'x', setting: 'forest' }).clash, null, x);
  });

  await t('B-roll sound is never in the mix, and 20 picture-only cuts off the frame grid leave the voice whole and in sync', () => {
    if (!HAS_FF) return skip('no ffmpeg for the sound test');
    const d = join(work, 'mix'); mkdirSync(d);
    ff('-f', 'lavfi', '-i', 'color=gray:s=270x480:r=24:d=8', '-f', 'lavfi', '-i', 'sine=300:d=6.5,apad=whole_dur=8', '-ar', '44100', '-pix_fmt', 'yuv420p', join(d, 'take.mp4'));
    ff('-f', 'lavfi', '-i', 'color=green:s=270x480:r=24:d=2', '-f', 'lavfi', '-i', 'sine=4000:d=2', '-pix_fmt', 'yuv420p', join(d, 'elk.mp4'));
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: Array.from({ length: 20 }, (_, i) => ({ file: 'take.mp4', in: +(i * 0.36).toFixed(3), out: +((i + 1) * 0.36).toFixed(3), fadeIn: 0 })), tail: 0, hits: [], inserts: [{ file: 'elk.mp4', at: 0.3, dur: 1, in: 0, place: 'full' }] }));
    execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: d, stdio: 'pipe' });
    const run = (...a) => spawnSync('ffmpeg', ['-i', join(d, 'out.mp4'), ...a, '-f', 'null', '-'], { encoding: 'utf8' }).stderr, level = af => +/mean_volume: (-?[\d.]+)/.exec(run('-af', af + ',volumedetect'))[1];
    assert.ok(level('highpass=3000:p=2,highpass=3000:p=2') < level('anull') - 30, 'the clip is silent');
    // the tone stops at 6.5 s in the take: that is the one silence, and it has not moved
    const quiet = [...run('-af', 'silencedetect=n=-35dB:d=0.004').matchAll(/silence_start: ([\d.]+)/g)].map(m => +m[1]).filter(x => x > 0.05);
    assert.ok(quiet.length === 1 && Math.abs(quiet[0] - 6.5) < 0.015, 'silences at ' + quiet.join(', '));
    const frames = +/frame=\s*(\d+)(?![\s\S]*frame=)/.exec(run('-map', '0:v'))[1]; assert.strictEqual(frames, Math.round(7.2 * 24), 'the length of the cut');
  });
  await t('a reference whose words build round the speaker is read as clusters, and every phrase you say becomes one', () => {
    const cue = (t0, x, y) => ({ t0, t1: t0 + 1.5, text: 'w', bbox: [x, y, 0.2, 0.05] }), title = (start, key) => ({ start, end: start + 2, lines: ['i used to', key, 'was born'], key, build: 'word' });
    const round = t0 => [cue(t0, 0.02, 0.45), cue(t0 + 0.3, 0.7, 0.45), cue(t0 + 0.6, 0.3, 0.2), cue(t0 + 1, 0.1, 0.8)], block = t0 => [cue(t0, 0.3, 0.2), cue(t0 + 0.3, 0.5, 0.26), cue(t0 + 0.6, 0.4, 0.32)];
    const a = [title(0, 'A'), title(3, 'B')], b = [title(0, 'A'), title(3, 'B')];
    assert.strictEqual(PH.clusters(a, [...round(0), ...round(3)]), 2); assert.deepStrictEqual(a.map(x => x.build), ['cluster', 'cluster']);
    assert.strictEqual(PH.clusters(b, [...block(0), ...block(3)]), 0); assert.strictEqual(b[0].build, 'word', 'a block of lines is not one');
    assert.ok(PH.lineFields(a[0]).includes('build cluster'), 'the recipe carries it');
    const said = 'I spent two weeks in the woods and our business kept running the whole time with only a phone'.split(' ').map((word, i) => ({ start: i * 0.3, end: i * 0.3 + 0.3, word }));
    const { flips } = PT.mapPhrases(a, said, { len: 6 });
    assert.strictEqual(flips.reduce((n, f) => n + f.words.length, 0), said.length, 'every word is shown');
    // a word alone between two pauses, and one as the voice ends
    const gaps = [...said, { start: 7, end: 7.4, word: 'Alone.' }, { start: 8.5, end: 8.9, word: 'Then' }, { start: 8.9, end: 9.2, word: 'back.' }, { start: 9.8, end: 10, word: 'Go' }], g = PT.mapPhrases(a, gaps, { len: 10 }).flips;
    assert.deepStrictEqual(g.flatMap(f => f.words.map(w => w[2])).length, gaps.length, JSON.stringify(g.map(f => f.text))); assert.ok(g.some(f => f.text === 'Alone')); g.slice(1).forEach((f, i) => assert.ok(f.start >= g[i].end, 'one at a time'));
    assert.ok(flips.every(f => f.build === 'cluster' && f.words.length >= 2 && f.words.length <= 5), JSON.stringify(flips.map(f => f.text)));
  });
  for (const [what, face] of [['an upright take with room above the head', [330, 800, 750, 1250, 700]], ['a close take cut from a wide one', [224, 540, 853, 1222, 413]]]) await t(`a cluster builds word by word in free spots round the face: ${what}`, () => {
    if (!HAS_CHROME || !HAS_PY) return skip('no Chrome or no Python with numpy and Pillow for the cluster test');
    const d = join(work, 'clu' + face[0]), words = [['two', 0], ['weeks', 1], ['AWAY', 2], ['and', 3], ['back', 4]].map(([w, a]) => [a, a + 0.5, w]);
    stills(d, { captionStyle: 'kinetic', captionOutline: 'none', captionShadow: 'none', runningCaptions: false, faceTrack: { fps: 8, zones: Array(60).fill(face) }, lockup: { heroColor: '#d1fb00', partnerColor: '#ffffff' },
      flips: [{ start: 0, end: 6, mode: 7, phrase: true, text: 'two weeks|AWAY|and back', key: 'AWAY', words, build: 'cluster', layer: 'behind' }] }, [0.3, 1.6, 5.5, 6.5]);
    // where the letters are: groups of solid pixels, as boxes, and how many sit on the face
    const ink = (layer, t) => JSON.parse(py(`import sys,json,numpy as np
from PIL import Image
f=json.loads(sys.argv[2]);a=np.asarray(Image.open(sys.argv[1]).convert('RGBA'))[...,3]>250
on=int(a[int(f[1]):int(f[3]),int(f[0]):int(f[2])].sum());g=a.reshape(96,20,54,20).any((1,3));out=[]
g=g|np.roll(g,1,1)
for y,x in zip(*np.where(g)):
  if not g[y,x]: continue
  st=[(y,x)];g[y,x]=False;c=[]
  while st:
    p=st.pop();c.append(p)
    for dy in(-1,0,1):
      for dx in(-1,0,1):
        q=(p[0]+dy,p[1]+dx)
        if 0<=q[0]<96 and 0<=q[1]<54 and g[q]: g[q]=False;st.append(q)
  out.append([int(min(p[1] for p in c)*20),int(min(p[0] for p in c)*20),int((max(p[1] for p in c)+1)*20),int((max(p[0] for p in c)+1)*20)])
print(json.dumps({'on':on,'spots':out}))`, join(d, `stills-${layer}`, `t${t.toFixed(2)}.png`), JSON.stringify(face)));
    const early = ink('front', 1.6), full = ink('front', 5.5), key = ink('titles', 5.5);
    assert.strictEqual(ink('front', 0.3).spots.length, 0, 'the small first word waits until the second can join it');
    // the words said before the key word stand together, one line, and the words after it stack together: never a small word alone in a spot of its own (lap5e)
    assert.strictEqual(early.spots.length, 1, 'two words said, one group: ' + JSON.stringify(early)); assert.ok(full.spots.length < 4, 'four small words, fewer groups: ' + JSON.stringify(full));
    const all = [...full.spots, ...key.spots]; assert.ok(full.spots.every(p => all.some(q => q !== p && Math.max(q[0] - p[2], p[0] - q[2]) <= 200 && Math.max(q[1] - p[3], p[1] - q[3]) <= 100)), 'each stands with another or on the key word, a line away at most: ' + JSON.stringify({ full, key }));
    assert.strictEqual(early.on + full.on, 0, 'none on the face'); assert.ok(key.spots.length === 1 && key.spots[0][1] < face[1], 'the key word is behind, above the head: ' + JSON.stringify(key));
    assert.strictEqual(ink('titles', 1.6).spots.length, 0, 'not before it is said'); assert.strictEqual(ink('front', 6.5).spots.length, 0, 'the cluster clears');
  });
  await t('a cluster keeps inside the safe area, and a sticker may stand between its words', () => {
    if (!HAS_CHROME) return skip('no Chrome for the cluster layout test');
    const base = { captionStyle: 'kinetic', captionOutline: 'none', captionShadow: 'none', runningCaptions: false }, flip = text => ({ start: 0, end: 6, mode: 7, phrase: true, text, key: 'AWAY', words: text.split(/[ |]/).map((w, i) => [i * 0.5, i * 0.5 + 0.4, w]), build: 'cluster' });
    const layout = (d, caps) => { stills(join(work, d), { ...base, ...caps }, [5]); return JSON.parse(readFileSync(join(work, d, 'layout.json'), 'utf8')).elements; };
    // no room above the head, and the platform's buttons start at 1500
    const [low] = layout('low', { exportFrame: require('../kit/exports.cjs').frameOf('reels'), faceTrack: { fps: 8, zones: Array(60).fill([250, 170, 830, 1400, 120]) }, flips: [flip('two weeks|AWAY|and back')] });
    assert.ok(low.final.y1 <= 1540, 'the letters end by 1500, the rest is their soft shadow: ' + low.final.y1);
    const els = layout('between', { captionY: 1080, faceTrack: { fps: 8, zones: Array(60).fill([440, 700, 640, 950, 640]) }, flips: [flip('two weeks|AWAY|and back at work'), { start: 4, end: 6, mode: 1, text: 'GO' }] });
    assert.deepStrictEqual(els.map(e => e.action), ['none', 'none']);
  });
  console.log(`\n${n} reference reel tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
