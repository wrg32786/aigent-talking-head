// What the chat agent uses to match a reference: curved titles, titles behind the person, fonts, transitions, words, previews.
// Run: node tests/ref-match-tools.test.mjs   (parts need ffmpeg, Chrome and Python with OpenCV; each says so and skips without them)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'refmatch-')); process.env.STUDIO_DIR = join(work, 'studio'); process.env.LOOKS_DIR = join(work, 'looks');
const C = await import('../kit/studio/core.mjs'), FX = await import('../kit/studio/ref-effects.mjs'), BP = await import('../kit/studio/board-preview.mjs'), PL = require('../kit/placing.cjs'), WE = require('../kit/word-edits.cjs'), CE = require('../kit/card-edits.cjs'), R = require('../kit/rules.cjs'), XFX = require('../kit/xfx.cjs'), TM = require('../kit/title-mix.cjs');
const { findChrome } = await import('../kit/chrome.mjs');
const PY = [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const skip = why => { console.log('skip: ' + why); return 'skip'; };
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), py = (...a) => execFileSync(PY, a, { encoding: 'utf8', cwd: KIT });
const words = 'I spent two weeks in the dunes and the business kept growing with the plan'.split(' ').map((word, i) => ({ start: +(0.2 + i * 0.36).toFixed(2), end: +(0.5 + i * 0.36).toFixed(2), word }));
const at = w => words.find(x => x.word === w).start;
const stills = (name, caps, times, env = {}) => {
  const d = join(work, name); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6', times], { cwd: d, stdio: 'ignore', env: { ...process.env, STILLS_LAYERS: '1', THEME: 'neutral', ...env } }); return d;
};
const alpha = f => JSON.parse(py('-c', `import sys,json
from PIL import Image
a=Image.open(sys.argv[1]).convert('RGBA').getchannel('A').point(lambda v:255 if v>200 else 0);print(json.dumps([a.getbbox(),sum(map(bool,a.resize((270,480)).tobytes()))]))`, f));
try {
  await t('words: titles, shadows and cuts land on the word, and applying twice changes nothing', () => {
    const edits = WE.validate({ titles: [{ say: 'two weeks', effect: ['titleStyle:italic-over', 'titleLayer:behind'], shadow: 'soft', contrast: 0.4 }, { say: 'business', effect: 'titleStyle:slash' }, { say: 'not said' }],
      graphics: [{ say: 'growing', graphic: 'highlight' }], cuts: [{ say: 'dunes', transition: 'whip-pan' }, { say: 'plan', transition: 'torn-paper', on: 'broll' }, { say: 'business', edge: 'end', transition: 'glitch' }], shade: [{ say: 'and the', shadow: 'strong' }] });
    assert.deepStrictEqual(edits.errs, []);
    const caps = { flips: [{ mode: 0, start: at('two'), end: at('two') + 0.6, text: 'two weeks' }, { mode: 7, start: at('weeks'), end: 2.2, text: 'WEEKS' }] }, cut = { segs: [{ file: 'a.mp4', in: 1, out: 4 }, { file: 'a.mp4', in: 4, out: 7.5 }], hits: [[3, 24]], inserts: [{ file: 'b.mp4', at: at('plan') + 0.2, dur: 1 }] }, sig = JSON.stringify(CE.joined(cut.segs)), log = [];
    const go = () => { WE.applyCaptions(caps, edits.edits, words, log); WE.applyCut(cut, edits.edits, words, log); return JSON.stringify([caps, cut]); };
    const one = go(), f = caps.flips.find(x => x.stack === 'italic-over');
    // the brush line is one word (kit/brush-title.cjs), so the words said just before it come along and do not flash by as a caption: it stays TWO over WEEKS
    assert.deepStrictEqual([f.start, f.text, f.layer, f.shadow, f.contrast, f.words.length], [at('I'), 'I spent two weeks', 'behind', 'soft', 0.4, 4]);
    assert.ok(!caps.flips.some(x => x.text === 'WEEKS' || (x.mode === 0 && x.text === 'two weeks')), 'what was there gives way');
    assert.ok(caps.flips.some(x => x.stack === 'slash' && x.start === at('business')) && caps.flips.some(x => x.mode === 24 || x.graphic || (x.wordEdit && x.mode !== 7)));
    assert.deepStrictEqual(caps.shade, [{ start: at('and'), end: +(at('and') + 3).toFixed(3), shadow: 'strong' }]);
    assert.ok(log.some(l => /^WARNING: the title on "not said"/.test(l)));
    const TL = R.timeline(cut).segs, whip = TL.find(x => x.s.transition === 'whip-pan'), gl = TL.find(x => x.s.transition === 'glitch');
    assert.ok(Math.abs(whip.start - at('dunes')) < 0.03, `the shot is cut on the word: ${whip.start}`); assert.ok(gl && cut.hits.some(h => Math.abs(h[0] - gl.start) < 0.03));
    assert.ok(Math.abs(cut.inserts[0].at - at('plan')) < 0.03 && cut.inserts[0].cutIn.transition === 'torn-paper');
    assert.strictEqual(go(), one); assert.strictEqual(JSON.stringify(CE.joined(cut.segs)), sig, 'the footage is the same');
    WE.applyCut(cut, WE.EMPTY(), words); assert.deepStrictEqual([cut.segs.length, cut.inserts[0].cutIn, cut.hits], [2, undefined, [[3, 24]]], 'taken back');
    for (const bad of [{ titles: [{ say: 'a', effect: 'titleStyle:nope' }] }, { titles: [{ say: 'plan', effect: 'titleStyle:italic-over' }] }, { cuts: [{ say: 'a', transition: 'nope' }] }, { shade: [{ say: 'a', shadow: 'huge' }] }, { nope: [] }]) assert.ok(WE.validate(bad).errs.length, JSON.stringify(bad));
  });

  await t('layers: every title can go behind, and comes in front with no mask', () => {
    const flips = ['cluster', 'arc', 'word'].map((build, i) => ({ mode: 7, start: i, end: i + 1, text: 'two weeks', build })), caps = { flips };
    TM.apply(caps, 'behind,shadow-soft', { words }); assert.ok(flips.every(f => f.layer === 'behind' && f.shadow === 'soft') && flips[0].build === 'cluster', 'the builds stay');
    assert.ok(R.resolveTitles(caps, {}).every(x => x.layer === 'behind')); assert.ok(R.resolveTitles({ ...caps, personMask: false }, {}).every(x => x.layer === 'front'));
    const ids = new Set(FX.effectCatalog().map(x => x.id)); for (const id of ['titleBuild:arc', 'titleLayer:behind', 'titleStyle:slash', 'titleShadow:soft', 'fontFace:caveat-brush', ...Object.values(FX.TX_TYPES).filter(Boolean).map(x => 'transition:' + x)]) assert.ok(ids.has(id), id);
  });

  await t('arc: the words bend over the head, clear of the outline, on the layer asked for; a title has its own shadow and font', () => {
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the overlay test');
    const arc = Array.from({ length: 53 }, (_, i) => { const x = 20 + i * 20; return [x, Math.round(420 + Math.pow((x - 540) / 520, 2) * 620)]; });
    const T = (start, o) => ({ start, end: start + 1.5, mode: 7, phrase: true, text: 'every effect lands right here', key: 'lands', ...o }), L = { start: 0, end: 1.5 };
    const d = stills('arc', { fontRoles: { accent: 'caveat-brush' }, flips: [T(0, { ...L, text: 'it lands here', build: 'arc', layer: 'behind', arc }), T(1.5, { text: 'GOOD thing', key: 'GOOD', stack: 'italic-over' }), T(3, { text: 'GOOD', key: 'GOOD', shadow: 'none' }), T(4.5, { text: 'GOOD', key: 'GOOD', shadow: 'strong' })] }, '1.3,2.8,4.3,5.8');
    const [b, px] = alpha(join(d, 'stills-titles', 't1.30.png')); assert.ok(b && px > 300, 'drawn behind'); assert.strictEqual(alpha(join(d, 'stills-front', 't1.30.png'))[0], null, 'and nothing of it in front');
    assert.ok(b[2] - b[0] > 450 && b[3] - b[1] > 150 && Math.abs((b[0] + b[2]) / 2 - 540) < 40, `it bends, over the middle of the head: ${b}`);
    const under = JSON.parse(py('-c', `import sys,json
from PIL import Image
a=Image.open(sys.argv[1]).convert('RGBA').getchannel('A');p=json.loads(sys.argv[2]);print(max(a.getpixel((x,min(1919,y+70))) for x,y in p))`, join(d, 'stills-titles', 't1.30.png'), JSON.stringify(arc)));
    assert.ok(under < 60, 'nothing on the person');
    const sum = f => +py('-c', `import sys
from PIL import Image,ImageStat
print(ImageStat.Stat(Image.open(sys.argv[1]).convert('RGBA').getchannel('A')).sum[0])`, join(d, 'stills-front', f)); assert.ok(sum('t5.80.png') > sum('t4.30.png') * 1.15, 'one title has a shadow, the other none');
    assert.ok(/Caveat Brush/.test(readFileSync(join(d, 'fonts.js'), 'utf8')));
  });

  await t('outline: a line over the head and shoulders that is never too steep', () => {
    if (!CV) return skip('no Python with OpenCV for the outline test');
    const p = JSON.parse(py('-c', `import json,numpy as np,outline as O
f=np.zeros((480,270),bool);f[120:,100:170]=True;f[260:,30:240]=True;print(json.dumps([O.line_of(f),O.line_of(f&False)]))`));
    assert.strictEqual(p[1], null); const top = p[0].reduce((a, q) => (q[1] < a[1] ? q : a)); assert.ok(Math.abs(top[0] - 540) < 120 && top[1] < 480 && top[1] > 330, String(top));
    for (let i = 1; i < p[0].length; i++) assert.ok(Math.abs(p[0][i][1] - p[0][i - 1][1]) <= 1.6 * (p[0][i][0] - p[0][i - 1][0]));
  });

  await t('fonts: the face of each role is found, and reaches the draft', () => {
    const s = C.defaultState(); assert.ok(C.applyPatch(s, { fontRoles: { hero: 'nope' } }).errs.length); assert.deepStrictEqual(C.applyPatch(s, { fontRoles: { hero: 'anton', accent: 'kaushan-script' } }).errs, []);
    s.job = 'x'; const a = C.compose(s).args; assert.strictEqual(a[a.indexOf('--font-roles') + 1], 'hero=anton,accent=kaushan-script');
    for (const f of Object.values(R.fontFaces())) assert.ok(existsSync(join(KIT, 'fonts', f.file)), f.file);
    if (!CV) return skip('no Python with OpenCV for the font match');
    const items = [['Anton-Regular.ttf', 'GOOD', 'hero', 'condensed'], ['KaushanScript-Regular.ttf', 'affordable', 'accent', 'brush'], ['Fredoka-VF.ttf', 'business', 'small', 'rounded']].map(([f, text, role], i) => { const image = join(work, `w${i}.png`); py('fontmatch.py', 'crop', '--file', join(KIT, 'fonts', f), '--weight', '700', '--text', text, '--out', image); return { image, text, role }; });
    writeFileSync(join(work, 'items.json'), JSON.stringify(items)); const r = JSON.parse(py('title_fonts.py', '--json', join(work, 'items.json')));
    assert.deepStrictEqual(r.map(x => [x.role, x.best.font, x.match]), [['hero', 'anton', 'matched'], ['accent', 'kaushan-script', 'matched'], ['small', 'fredoka', 'matched']]);
  });

  await t('transitions: each type is made, and found again in a reference with the word it lands on', async () => {
    const TX = { cut: 'hard cut', flash: 'flash', blur: 'blur', 'whip-pan': 'whip', 'zoom-punch': 'zoom punch', 'torn-paper': 'torn paper', 'film-burn': 'film burn' };
    for (const n of Object.values(FX.TX_TYPES).filter(Boolean)) assert.notStrictEqual(R.xfadeMode(n), undefined, n);
    if (!FF || !CV) return skip('no ffmpeg or no Python with OpenCV for the transitions test');
    // two still pictures with detail, so only the cut moves
    const blobs = (seed, f) => py('-c', `import sys,cv2,numpy as np
r=np.random.default_rng(int(sys.argv[1]));im=np.full((480,270,3),int(sys.argv[1])*40+50,np.uint8)
for _ in range(60):
  x,y,w,h=r.integers(0,250),r.integers(0,460),r.integers(8,60),r.integers(8,60);cv2.rectangle(im,(int(x),int(y)),(int(x+w),int(y+h)),[int(v) for v in r.integers(20,200,3)],-1)
cv2.imwrite(sys.argv[2],im)`, String(seed), f);
    blobs(1, join(work, 'a.png')); blobs(2, join(work, 'b.png')); const still = f => ['-loop', '1', '-framerate', '24', '-t', '1.4', '-i', join(work, f)], got = {}; mkdirSync(join(work, 'ref'));
    writeFileSync(join(work, 'ref', 'speech.json'), JSON.stringify({ words: [[0.2, 0.8, 'two'], [1.15, 1.6, 'weeks']] }));
    for (const name of Object.keys(TX)) {
      const m = R.xfadeMode(name), v = join(work, 'ref.mp4'); ff(...still('a.png'), ...still('b.png'), '-filter_complex', m ? `[0]settb=AVTB[a];[1]settb=AVTB[b];[a][b]xfade=${XFX.xfadeOpts(m)}:duration=0.3:offset=1.1` : '[0]trim=end=1.1[a];[a][1]concat=n=2:v=1', '-r', '24', '-pix_fmt', 'yuv420p', v);
      const r = await FX.transitions({ key: 'r', dir: join(work, 'ref'), video: v }); assert.strictEqual(r.cuts.length, 1, name + JSON.stringify(r.cuts)); got[name] = r.cuts[0].likely; if (name === 'cut') assert.strictEqual(r.cuts[0].on, 'start of "weeks"');
    }
    for (const [name, want] of Object.entries(TX)) assert.ok(got[name].includes(want), `${name}: ${got[name]}`);
  });

  process.env.STUDIO_MODE = 'gated'; // The legacy effect picker carries the chosen reference effects to a new lead.
  await t('the lead reference can change, and the chosen effects stay on', () => {
    const ref = (id, name) => { const out = join(work, name); mkdirSync(out); writeFileSync(join(out, 'Reel.md'), '# x\n'); return { id, out, file: join(work, name + '.mp4'), status: 'ready', title: name }; };
    const s = C.defaultState(), q = [ref(1, 'one'), ref(2, 'two')], lead = x => Object.assign(s.reference, { active: x.id, out: x.out, file: x.file });
    Object.assign(s, { job: 'x' }); Object.assign(s.reference, { mode: 'look', status: 'ready', queue: q, extracted: { colors: [] } }); lead(q[0]);
    const e = (id, kind, studio_effect, o = {}) => ({ id, kind, studio_effect, status: 'has', description: id, times: [{ start: 1, end: 2, ...(o.on ? { on: o.on } : {}) }], ...(o.type ? { type: o.type } : {}) });
    assert.throws(() => FX.save(FX.target(s, 1), [e('whip', 'transition', 'transition:whip-pan')]), /type.*lands on/s);
    FX.save(FX.target(s, 1), [e('curve', 'text', 'titleBuild:arc'), e('brush', 'text', 'fontFace:caveat-brush')]); FX.save(FX.target(s, 2), [e('whip', 'transition', 'transition:whip-pan', { type: 'whip', on: 'the beat' })]);
    assert.deepStrictEqual(C.applyPatch(s, { reference: { effects: { use: [{ ref: 1, id: 'curve' }, { ref: 1, id: 'brush' }, { ref: 2, id: 'whip' }] } }, from: 'ui' }).errs, []);
    assert.deepStrictEqual(s.fontRoles, { accent: 'caveat-brush' }); lead(q[1]); assert.strictEqual(FX.waiting(s), null, 'they answered for both references'); FX.carry(s); assert.deepStrictEqual(FX.chosen(s).use.map(x => x.id), ['curve', 'brush', 'whip']);
    const a = C.compose(s).args; assert.strictEqual(a[a.indexOf('--title-mix') + 1], 'arc'); assert.deepStrictEqual(s.picks.transition.allow, ['whip-pan']); assert.deepStrictEqual(s.fontRoles, { accent: 'caveat-brush' });
  });

  delete process.env.STUDIO_MODE;
  await t('previews: a card is drawn with its title, its B-roll and the name of its cut', () => {
    const card = { start: 0, end: 2 }; assert.deepStrictEqual(BP.momentsOf(card, [], []), [1]);
    assert.strictEqual(BP.momentsOf(card, [{ mode: 7, start: 0, end: 0.9 }], [{ at: 1, dur: 1 }]).length, 2, 'apart in time, so two pictures');
    if (!FF || !CHROME || !CV) return skip('no ffmpeg, Chrome or Python with OpenCV for the previews test');
    const build = join(work, 'jobs', 'p', 'build'); mkdirSync(join(build, 'storyboard'), { recursive: true });
    for (const [f, c] of [['a', 'gray'], ['b', 'blue']]) ff('-f', 'lavfi', '-i', `color=c=${c}:s=270x480:r=24:d=3`, '-pix_fmt', 'yuv420p', join(build, f + '.mp4'));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ mode: 7, start: 0, end: 0.45, text: 'GOOD', phrase: true, key: 'GOOD', color: '#ffcc00' }] }) + ';\n');
    const cut = { segs: [{ file: 'a.mp4', in: 0, out: 1 }, { file: 'a.mp4', in: 1, out: 2, transition: 'whip-pan' }], inserts: [{ file: 'b.mp4', at: 1.2, dur: 0.8, cutIn: { transition: 'torn-paper' } }], vignette: false }; writeFileSync(join(build, 'cut.json'), JSON.stringify(cut));
    const cuts = BP.cutsOf(cut, words); assert.deepStrictEqual(cuts.map(c => [c.kind, c.transition]).slice(0, 2), [['scene', 'whip-pan'], ['broll in', 'torn-paper']]);
    writeFileSync(join(build, 'storyboard', 'cards.json'), JSON.stringify([{ n: 1, ...card, cuts }])); execFileSync(process.execPath, [join(KIT, 'studio', 'board-preview.mjs'), build], { stdio: 'pipe' });
    const p = BP.saved(build); assert.deepStrictEqual(p.shots.map(x => x.transition || null), [null, null, 'whip-pan', 'torn-paper'], 'two moments, and one picture in the middle of each drawn cut'); const px = (f, x, y) => JSON.parse(py('-c', `import sys,json
from PIL import Image
print(json.dumps(Image.open(sys.argv[1]).convert('RGB').getpixel((int(sys.argv[2]),int(sys.argv[3])))))`, f, String(x), String(y)));
    const count = +py('-c', `import sys
from PIL import Image
print(sum(1 for r,g,b in zip(*[iter(Image.open(sys.argv[1]).convert('RGB').tobytes())]*3) if r>230 and 170<g<230 and b<70))`, p.shots[0].file); assert.ok(count > 2000, `the yellow title: ${count}`);
    const [r, , b] = px(p.shots[1].file, 270, 800); assert.ok(b > 150 && r < 80, 'the B-roll'); assert.ok(px(p.shots[0].file, 60, 16)[0] < 60, 'the cut has its mark');
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ ...cut, segs: cut.segs.slice(0, 1) })); assert.strictEqual(BP.saved(build), null, 'an edit makes them old');
  });
  await t('previews: a picture shows a title once it is all there and before it leaves, and skips one that is up for a moment', () => {
    const card = { start: 0, end: 3 }, f = { mode: 7, start: 0, end: 2.5, words: [[0.2, 0.4, 'a'], [1, 1.3, 'b']] };
    assert.deepStrictEqual(BP.momentsOf(card, [f], []), [2.2]); assert.deepStrictEqual(BP.momentsOf(card, [{ ...f, end: 1.5 }], []), [1.25]); assert.deepStrictEqual(BP.momentsOf(card, [{ mode: 7, start: 1, end: 1.2 }], []), [1.5]);
    assert.deepStrictEqual(BP.momentsOf(card, [{ mode: 7, start: 0, end: 2 }, { ...f, words: [[1.5, 1.7, 'c']] }], []), [1.7], 'one picture shows both');
  });

  await t('previews: a failed run gives the real reason, not the line of code Node prints above an error', () => {
    const run = (cmd, said) => `node:internal/errors:986\n  const err = new Error(message);\n              ^\n\nError: Command failed: ${cmd}\n${said}\n\n    at genericNodeError (node:internal/errors:986:15) {\n  status: 1\n}\n\nNode.js v24.22.1\n`, gone = 'No such file or directory';
    const say = (cmd, said, want) => assert.strictEqual(BP.whyOf(run(cmd, said)), want);
    say('python outline.py compose', `WARNING: Logging before InitGoogle()\nE0000 engine.h:258] Failed to register engine\nTraceback (most recent call last):\n  File "outline.py", line 111, in compose\n    im = Image.open(s["picture"])\n         ^^^^^^^^^^\nFileNotFoundError: [Errno 2] ${gone}: 'a12/p011.png'\nException ignored in: <function ImageSegmenter.__del__>\nTraceback (most recent call last):\nAttributeError: 'NoneType' object has no attribute 'SHUTTING_DOWN'`, `FileNotFoundError: [Errno 2] ${gone}: 'a12/p011.png'`);
    say('node assemble.cjs o.mp4', `clip-004.mp4: ${gone}\n[in#0 @ 0x55d] Error opening input: ${gone}\n${run('ffmpeg -i clip-004.mp4', '')}`, `clip-004.mp4: ${gone}`);
    say('node render.mjs 6', 'file:///kit/chrome.mjs:22\n  throw new Error(`nothing is at ${env}`);\n        ^\n\nError: nothing is at /no/chrome\n    at findChrome (chrome.mjs:22:53)', 'nothing is at /no/chrome');
    say('ffmpeg -i take.mp4','[png @ 0x123] ff_frame_thread_encoder_init failed','[png @ 0x123] ff_frame_thread_encoder_init failed');
    say('python outline.py compose', "  signal: 'SIGKILL',", 'outline.py stopped with SIGKILL.');
    say('ffmpeg -i take.mp4','','ffmpeg failed while drawing the storyboard.');
    say('node assemble.cjs o.mp4', 'unknown transition "swoosh" on seg 3', 'unknown transition "swoosh" on seg 3'); assert.strictEqual(BP.whyOf(''), 'the pictures could not be drawn');
  });

  await t('previews: every card has its own picture, up to the last one, with its B-roll, scenes and screen cards', () => {
    if (!FF || !CHROME || !CV) return skip('no ffmpeg, Chrome or Python with OpenCV for the every card test');
    const build = join(work, 'jobs', 'q', 'build'), one = (f, c, ...o) => ff('-f', 'lavfi', '-i', `color=c=${c}:s=270x480:r=24:d=8${c === 'gray' ? ',drawbox=y=288:h=12:c=white:t=fill' : ''}`, ...o, join(build, f)); mkdirSync(join(build, 'storyboard'), { recursive: true });
    for (const [f, c] of [['take', 'gray'], ['blue', 'blue'], ['red', 'red']]) one(f + '.mp4', c, '-pix_fmt', 'yuv420p'); one('card.png', 'cyan', '-frames:v', '1');
    // the picture of card 1 sits just before a cut and the last one at the very end of the reel; card 2 talks between two B-roll shots; card 3's fades in and out;
    // card 6 is split screen, with you where your face is then (a stripe on the take shows where that is)
    const zone = (y, h) => [400, y, 680, y + 360, h]; const track = { fps: 8, zones: Array.from({ length: 64 }, (_, i) => (i < 44 ? zone(300, 180) : zone(900, 780))) };
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 1 }, { file: 'take.mp4', in: 1, out: 6.6 }], vignette: false, inserts: [{ file: 'blue.mp4', at: 0.285, dur: 1 }, { file: 'red.mp4', at: 2.6, dur: 0.8, fx: { in: 'fade', out: 'slide-left' } }, { file: 'blue.mp4', at: 5.6, dur: 0.8, place: 'top' }] }));
    writeFileSync(join(build, 'placing.json'), JSON.stringify({ sig: PL.pictureSig(JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')), build), face: track })); // read off this picture before, so it is not read again
    const scene = { mode: 39, scene: 'ref-x', layer: 'front', html: '<div></div>', css: 'div{height:100vh;background:#ffdc00}', seconds: 1, x: 0, y: 0, w: 1, h: 1 };
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [{ ...scene, start: 3.6, end: 4.4 }, { mode: 11, start: 4.6, end: 5.4, src: 'card.png', text: 'App' }] }) + ';\n');
    writeFileSync(join(build, 'storyboard', 'cards.json'), JSON.stringify([[0, 1.5], [1.5, 2.5], [2.5, 3.5], [3.5, 4.5], [4.5, 5.5], [5.5, 6.5], [6.5, 6.6]].map(([start, end], i) => ({ n: i + 1, start, end, cuts: [] }))));
    execFileSync(process.execPath, [join(KIT, 'studio', 'board-preview.mjs'), build], { stdio: 'pipe' }); const shots = BP.saved(build).shots; assert.deepStrictEqual(shots.map(s => s.n), [1, 2, 3, 4, 5, 6, 7]);
    const seen = JSON.parse(py('-c', `import sys,json
from PIL import Image
o=[]
for f in sys.argv[1:]:
    im=Image.open(f).convert('RGB'); o.append([im.getpixel((270,300)),sum(1 for r,g,b in zip(*[iter(im.tobytes())]*3) if r<60 and g>200 and b>200),next((y for y in range(490,960) if min(im.getpixel((60,y)))>225),0)])
print(json.dumps(o))`, ...shots.map(s => s.file)));
    const is = (i, want) => seen[i][0].forEach((v, k) => assert.ok(Math.abs(v - want[k]) < 30, `card ${i + 1} is ${seen[i][0]}, want ${want}`));
    is(0, [0, 0, 255]); is(1, [128, 128, 128]); is(2, [255, 0, 0]); is(3, [255, 220, 0]); is(5, [0, 0, 255]); is(6, [128, 128, 128]); assert.ok(seen[4][1] > 5000, 'the screen card on card 5: ' + seen[4][1]);
    const want = PL.ready() ? 630 : 721; assert.ok(Math.abs(seen[5][2] - want) < 12, `you on the split screen, where the render puts you: the stripe is at ${seen[5][2]}, want ${want}`); // with the cutout your head comes over the panel, so you sit higher
  });
  console.log(`\n${n} reference match tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
