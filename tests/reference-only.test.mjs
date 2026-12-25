// A draft that copies a reference takes its look from the reference alone, and every word said is on screen as it is said.
// Run: node tests/reference-only.test.mjs   (parts need ffmpeg, Chrome and Python with OpenCV; each says so and skips without them)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'refonly-')); process.env.STUDIO_DIR = join(work, 'studio'); process.env.LOOKS_DIR = join(work, 'looks');
const RL = require('../kit/ref-look.cjs'), LK = require('../kit/look.cjs'), WC = require('../kit/word-cover.cjs'), CP = require('../kit/cutpoints.cjs'), S = require('../kit/spoken.cjs'), R = require('../kit/rules.cjs'), XFX = require('../kit/xfx.cjs'), SL = require('../kit/stylelook.cjs'), CE = require('../kit/card-edits.cjs');
const FX = await import('../kit/studio/ref-effects.mjs'), C = await import('../kit/studio/core.mjs'), { findChrome } = await import('../kit/chrome.mjs');
const PY = [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const skip = why => { console.log('skip: ' + why); return 'skip'; };
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), json = f => JSON.parse(readFileSync(f, 'utf8')), put = (f, x) => writeFileSync(f, typeof x === 'string' ? x : JSON.stringify(x));
const capsOf = b => R.readCaptions(join(b, 'captions.js')), setCaps = (b, c) => put(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(c) + ';\n');

// ---------- a take of two clips, its words heard as short tones, and a reference ----------
const SAY = 'I spent two weeks in the dunes with my radio and our business kept growing the whole time now comment success'.split(' ');
const takeWords = (list, from = 0.3) => list.map((w, i) => [+(from + i * 0.4).toFixed(2), +(from + i * 0.4 + 0.3).toFixed(2), w]);
const TAKE = [takeWords(SAY.slice(0, 11)), takeWords(SAY.slice(11))];
function makeTake(dir) {
  mkdirSync(dir, { recursive: true });
  const clips = TAKE.map((words, i) => {
    const dur = +(words[words.length - 1][1] + 0.4).toFixed(2), file = join(dir, `clip-00${i + 1}.mp4`), on = words.map(([a, b]) => `between(t\\,${a}\\,${b})`).join('+');
    ff('-f', 'lavfi', '-i', `testsrc2=s=270x480:r=24:d=${dur}`, '-f', 'lavfi', '-i', `aevalsrc=exprs='0.4*sin(2*PI*220*t)*(${on})':s=48000:d=${dur}`, '-shortest', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file);
    return { id: `clip-00${i + 1}`, file, take: `${i}.mp4`, src_in: 0, src_out: dur, dur, status: 'keep', text: words.map(w => w[2]).join(' '), words };
  });
  put(join(dir, 'clips.json'), { src: clips.map(c => c.file), clips }); return dir;
}
// what a breakdown leaves. tx: the transition of each shot after the first; our own baked-in extras are there on purpose
function makeRef(name, { tx = [], titles = '', style = [], effects = null } = {}) {
  const dir = join(work, name), shots = [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5]; mkdirSync(dir, { recursive: true });
  put(join(dir, 'Reel.md'), ['---', 'videomd: 1', `name: ${name}`, 'description: "x"', 'source:', '  file: ref.mp4', '  duration: 12', 'shots: 8', 'lang: en', 'generator:', '  name: aigent-talking-head teardown', '  version: 1.0.0', 'x-reel: 1', '---', '', '# x', '',
    '## Brand kit', '- preset: auto', '- theme: magazine', '- colors: #ffcc00, #ed3d0d, #101010', '- fonts: anton', '- logo: none', '', '## Music', '- bed: none', '- beat-sync: off', '', '## Style', '- look: kinetic', '- captions: kinetic', '- font: condensed bold', '- font-face: Anton', '- font-match: matched', '- titles: on', '- title-key-color: #ffcc00', '- title-partner-color: #ffffff', '- finish: none', '- transition: none', '- glitch: off', '- punch: on', ...style, '',
    '## Shots', '', '```videomd-timeline', ...shots.map((a, i) => `#0${i + 1} ${a}-${a + 1.5} | story beat | framing medium shot${i === 1 || i === 7 ? ' | punch big' : ''}${tx[i - 1] ? ` | transition ${tx[i - 1]}` : ''}`), '```', '', '## Titles', '', '```reel-titles', ...(titles || '#01 0.3-2 | layer front | role hook | lines 2 | key TWO | build word | band top | text TWO / weeks').split('\n'), '```', ''].join('\n'));
  if (effects) put(join(dir, 'effects.json'), { ref: name, effects });
  return dir;
}
const draft = (name, look, flags = [], kit = KIT) => {
  const r = spawnSync(process.execPath, [join(kit, 'reel.cjs'), '--clips', join(work, 'take'), '--jobs', join(work, 'jobs'), '--name', name, '--style-look', look, '--draft', '--force', '--no-reframe', '--no-grade-match', ...flags], { encoding: 'utf8', env: { ...process.env, PYTHON: PY }, maxBuffer: 1 << 26 });
  assert.strictEqual(r.status, 0, (r.stdout + r.stderr).slice(-1500)); const b = join(work, 'jobs', name, 'build');
  return { b, log: r.stdout + r.stderr, cut: json(join(b, 'cut.json')), caps: capsOf(b), plan: json(join(b, 'plan.json')), look: json(join(b, 'look.json')), theme: readFileSync(join(b, 'theme.js'), 'utf8') };
};
const names = cut => cut.segs.slice(1).map(s => s.transition);
const stills = (name, caps, times, env = {}) => { const d = join(work, name); mkdirSync(d, { recursive: true }); put(join(d, 'cut.json'), { segs: [] }); setCaps(d, caps); execFileSync(process.execPath, [join(KIT, 'render.mjs'), '8', times], { cwd: d, stdio: 'ignore', env: { ...process.env, THEME: 'neutral', ...env } }); return d; };
const WORDS = SAY.map((word, i) => ({ start: +(0.3 + i * 0.4).toFixed(2), end: +(0.6 + i * 0.4).toFixed(2), word }));

try {
  if (FF) makeTake(join(work, 'take'));

  // ---------- 1. the reference wins over our own style ----------
  await t('a reference with only hard cuts: no glitch, no opening glitch, no intro, no overlays, no grade or colors of ours', () => {
    if (!FF) return skip('no ffmpeg for the drafts');
    SL.save(SL.fromTeardown(makeRef('plain')), 'plain');
    // asked for with our own pack too: it must change nothing
    const d = draft('plain', 'plain', ['--pack', 'aigent']); assert.match(d.log, /the pack aigent is not used/);
    assert.ok(d.cut.segs.length >= 4, 'it is cut like the reference'); assert.deepStrictEqual([...new Set(names(d.cut))], ['cut']);
    assert.deepStrictEqual([d.cut.hits, d.cut.dropHits, d.cut.glitch, d.cut.grade, d.cut.punch, d.cut.sfx, d.cut.segs[0].fadeIn, d.cut.segs.some(s => s.bigPunch || s.finish)], [[], undefined, false, false, false, {}, 0, false]);
    assert.deepStrictEqual([d.caps.glitchAt, d.caps.bursts, d.caps.titleEntrance, d.caps.titleFlicker], [[], [], 'none', false]);
    assert.deepStrictEqual([...new Set(d.caps.flips.map(f => f.mode))].filter(m => ![0, 7].includes(m)), [], 'captions and titles, nothing else on the picture');
    assert.deepStrictEqual(d.plan.transitions.filter(x => x.name !== 'cut'), []); assert.deepStrictEqual([d.plan.shakes, d.plan.scenes], [[], []]);
    assert.ok(/accent: '#ffcc00'/.test(d.theme) && /name = 'reference'/.test(d.theme) && !/5cf9e2|f4edd4/.test(d.theme), 'its colors, not a theme of ours');
  });

  await t('an authored draft (AI-first) has the type, colors and pace of the look; its sounds, stickers and B-roll are the agent\'s to place, and the cuts of the look need no word from the agent', async () => {
    if (!FF) return skip('no ffmpeg for the drafts');
    const look = { ...SL.fromTeardown(makeRef('busy')) }; look.sfx = { count: 5, per10: 4, types: { pop: 5 }, sounds: { pop: '11-pop-sticker' }, on: { stickers: 1, titles: 3, cuts: 1 } }; look.stickers = { ...look.stickers, ordinal: { per10: 2, seconds: 1 } };
    SL.save(look, 'busy'); const house = draft('busy', 'busy'), own = draft('busy-own', 'busy', ['--authored']);
    assert.ok(house.cut.sfxHits.length > 1 && house.caps.flips.some(f => f.mode === 9), 'this look does bring sounds and stickers');
    assert.deepStrictEqual([own.cut.sfxHits, own.cut.sfx, own.cut.inserts, own.caps.flips.filter(f => ![0, 7].includes(f.mode))], [undefined, {}, undefined, []]); assert.equal(own.cut.styleLook, 'busy'); assert.equal(own.cut.segs.length, house.cut.segs.length, 'the pace of the look');
    const BP = await import('../kit/studio/board-preview.mjs'), SE = await import('../kit/studio/storyboard-export.mjs'), E = cut => SE.eventsOf({ flips: [], cut, cuts: BP.cutsOf(cut, []), effects: [] }).filter(e => e.kind === 'transition');
    const recut = own.cut.segs.slice(1).filter(s => s.recut).length; assert.ok(recut > 1); assert.equal(E(own.cut).filter(e => e.fromLook === 'busy').length, recut);
    const hand = structuredClone(own.cut), i = hand.segs.findIndex((s, k) => k && s.recut); hand.segs[i].wordCut = true; assert.equal(E(hand).filter(e => e.fromLook).length, recut - 1, 'a cut the agent put on a word is its own');
  });

  // ---------- 2. transitions ----------
  await t('the transitions are the ones the reference has, as many among the cuts, the rest plain', () => {
    const e = (id, type, studio_effect, times) => ({ id, kind: 'transition', type, studio_effect, status: 'has', description: id, times });
    const fx = [e('cut', 'hard cut', 'transition:cut', [1.5, 3, 6, 7.5, 9].map(x => ({ start: x, end: x, on: 'the beat' }))), e('paper', 'torn paper', 'transition:torn-paper', [{ start: 4.5, end: 4.8, on: 'start of "now"' }]), e('whip', 'whip', 'transition:whip-pan', [{ start: 10.5, end: 10.8, on: 'the beat' }])];
    const dir = makeRef('paper', { tx: ['flash', 'flash'], effects: fx }), log = RL.txLog(dir, require('../kit/reelmd.cjs').load(join(dir, 'Reel.md')));
    assert.deepStrictEqual(log.filter(x => x.name !== 'cut').map(x => [x.t, x.name, x.seconds]), [[4.5, 'torn-paper', 0.3], [10.5, 'whip-pan', 0.3]], 'what was logged by eye wins over the guess in the recipe');
    const segs = Array.from({ length: 9 }, (_, i) => ({ file: i < 4 ? 'a.mp4' : 'b.mp4', in: i, out: i + 1 })), out = RL.planCuts({ segs, log, refDur: 12 });
    assert.deepStrictEqual(out.map(x => x.name), ['torn-paper', 'whip-pan']); assert.strictEqual(segs[4].transition, 'torn-paper', 'where the place changes'); assert.ok(out[1].t >= 7, 'near the end, as there'); assert.strictEqual(segs[4].transitionDur, 0.3);
    assert.strictEqual(segs.slice(1).filter(s => s.transition === 'cut').length, 6);
    // a Recreate has the reference's shots: each cut takes its own
    const re = Array.from({ length: 4 }, (_, i) => ({ file: 'a.mp4', in: i, out: i + 1 })); RL.planCuts({ segs: re, log, refDur: 12, refAt: i => [0, 1.5, 4.5, 10.5][i] }); assert.deepStrictEqual(re.slice(1).map(s => s.transition), ['cut', 'torn-paper', 'whip-pan']);
    RL.planCuts({ segs: re, log, refDur: 12, refAt: i => [0, 1.5, 4.5, 10.5][i], only: ['whip-pan'] }); assert.deepStrictEqual(re.slice(1).map(s => s.transition), ['cut', 'cut', 'whip-pan'], 'only the one the person picked');
    if (!FF) return skip('no ffmpeg for the draft with transitions');
    SL.save(SL.fromTeardown(dir), 'paper'); const d = draft('paper', 'paper'); assert.deepStrictEqual([...new Set(names(d.cut))].sort(), ['cut', 'torn-paper', 'whip-pan']);
  });

  await t('a transition never changes the colors of the picture', () => {
    if (!FF) return skip('no ffmpeg for the color test');
    const W = 54, H = 96, pic = k => `color=c=0x1fb5c8:s=${W}x${H}:r=24:d=0.8,format=yuv420p,geq=lum='clip(lum(X\\,Y)+40*sin(X/${4 + k})*cos(Y/${5 + k})\\,16\\,235)':cb='cb(X\\,Y)':cr='cr(X\\,Y)'`;
    for (const name of Object.keys(R.TRANSITIONS.names)) {
      const m = R.xfadeMode(name); if (!m || /news|film-burn/.test(name)) continue; // the news ribbon is a red and white graphic of its own, and a film burn is its colors
      const b = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', pic(0), '-f', 'lavfi', '-i', pic(3), '-filter_complex', `[0]settb=AVTB[a];[1]settb=AVTB[b];[a][b]xfade=${XFX.xfadeOpts(m)}:duration=0.4:offset=0.3,fps=24`, '-f', 'rawvideo', '-pix_fmt', 'yuv444p', '-'], { maxBuffer: 1 << 28 }), one = W * H;
      const mean = f => [1, 2].map(p => { let x = 0; for (let i = 0; i < one; i++) x += b[(f * 3 + p) * one + i] - 128; return x / one; }), [u0, v0] = mean(0), L = Math.hypot(u0, v0);
      for (let f = 0; f < b.length / one / 3; f++) { const [u, v] = mean(f), along = (u * u0 + v * v0) / L, off = Math.abs(v * u0 - u * v0) / L; assert.ok(off < 2.5 && along < L + 2.5 && along > -2.5, `${name}: two cyan shots, frame ${f} is off the color by ${off.toFixed(1)}`); }
    }
  });

  await t('a word that blows up into the cut leaves a white flash, not its own color', () => {
    if (!CHROME || !CV) return skip('no Chrome or Python with OpenCV for the flash');
    const d = stills('flash', { glitchAt: [], flips: [{ mode: 7, phrase: true, start: 0, end: 2, text: 'GOOD', key: 'GOOD', color: '#cdfc00', exit: 'blow-up' }] }, '1.97,2.04'), px = f => JSON.parse(execFileSync(PY, ['-c', 'import sys,json,cv2\nim=cv2.imread(sys.argv[1],-1);m=im[im[:,:,3]>40][:,:3];print(json.dumps([float(abs(m[:,0].astype(int)-m[:,2]).mean()),int(len(m))]))', join(d, 'stills', f)], { encoding: 'utf8' }));
    for (const f of ['t1.97.png', 't2.04.png']) { const [tint, count] = px(f); assert.ok(count > 100000 && tint < 12, `${f}: ${tint} over ${count}`); }
  });

  // ---------- 3. font pairs ----------
  await t('a bold and a script in the reference: both are in the draft and on the overlay', () => {
    const titles = ['#01 0-1.9 | layer front | role hook | lines 2 | key CREATION | build word | band top | font script | over on | text CONTENT / CREATION', '#02 3-4.5 | layer front | role line | lines 1 | key PODCAST | build word | band top | font script | text PODCAST', '#03 6-8 | layer front | role line | lines 1 | key GOOD | build word | band top | font sans | text GOOD'].join('\n');
    const dir = makeRef('pair', { titles }), recipe = require('../kit/reelmd.cjs').load(join(dir, 'Reel.md'));
    assert.deepStrictEqual(RL.fontRoles(dir, recipe), { hero: 'anton', accent: 'protest-revolution' }, 'a face for each role');
    put(join(dir, 'fonts.json'), { roles: { hero: { font: 'oswald', match: 'matched' }, accent: { font: 'damion', match: 'close' } } });
    assert.deepStrictEqual(RL.fontRoles(dir, recipe), { hero: 'oswald', accent: 'damion' }, 'what studio_match_font found goes first');
    for (const f of Object.values(R.fontFaces())) assert.ok(existsSync(join(KIT, 'fonts', f.file)), f.file);
    if (!FF) return skip('no ffmpeg for the draft with a font pair');
    SL.save(SL.fromTeardown(dir), 'pair'); const roles = { caps: ['hero', 'accent'], fills: { '#ffc141': ['#ffc141', '#c49332'] }, pair: { key: '#ffc141', over: '#ed4729' } }, d = draft('pair', 'pair', ['--pack', 'magazine', '--title-roles', JSON.stringify(roles)]);
    assert.deepStrictEqual([d.caps.titleRoles, d.look.captions.titleRoles], [roles, roles], 'the reel\'s title colors are in the draft and in the look that is kept, so no later step takes them off');
    assert.deepStrictEqual(d.caps.fontRoles, { hero: 'oswald', accent: 'damion' }, 'our own pairing does not go over it');
    const ts = d.caps.flips.filter(f => f.mode === 7); assert.ok(ts.some(f => f.stack === 'italic-over') && ts.some(f => f.keyFont === 'accent') && ts.some(f => !f.stack && !f.keyFont), JSON.stringify(ts.map(f => [f.text, f.stack, f.keyFont])));
    assert.strictEqual(d.caps.lockup.accentColor, '#ed3d0d');
    if (!CHROME || !CV) return skip('no Chrome or Python with OpenCV for the pair on the overlay');
    const at = ts.find(f => f.keyFont === 'accent'), o = stills('pairs', { ...d.caps, layout: false, flips: [{ ...at, start: 0, end: 4, words: undefined }, { ...at, start: 4, end: 8, words: undefined, keyFont: undefined }] }, '3,7');
    assert.ok(/"Oswald"/.test(readFileSync(join(o, 'fonts.js'), 'utf8')) && /"Damion"/.test(readFileSync(join(o, 'fonts.js'), 'utf8')));
    const ink = (f, hex) => +execFileSync(PY, ['-c', 'import sys,cv2,numpy as np\nim=cv2.imread(sys.argv[1],-1);c=[int(sys.argv[2][i:i+2],16) for i in (5,3,1)];print(int(((abs(im[:,:,:3].astype(int)-c).max(axis=2)<12)&(im[:,:,3]>250)).sum()))', join(o, 'stills', f), hex], { encoding: 'utf8' });
    assert.ok(ink('t3.00.png', '#ed3d0d') > 1500 && ink('t7.00.png', '#ed3d0d') === 0 && ink('t7.00.png', '#ffcc00') > 1500, 'the accent word in its own face and color, the next one in the bold');
  });

  await t('a color of the reference the person left out is nowhere, and the brush word over the bold one has the small words\' color', () => {
    const mine = ['#ffcc00', '#ffffff'], RED = /#ed3d0d|#ff4b1f/i, hand = { mode: 9, color: '#ed3d0d', wordEdit: true };
    assert.deepStrictEqual(RL.dress([{ mode: 9, color: '#ed3d0d', ink: '#ffffff' }, { mode: 39, scene: 'ref-x', css: 'i{color:#ED3D0D;background:#ffcc00}' }, hand], mine), [{ mode: 9, color: '#111111', ink: '#ffffff' }, { mode: 39, scene: 'ref-x', css: 'i{color:#111111;background:#ffcc00}' }, hand], 'its graphics too, still readable. What was put on a word by hand stays');
    assert.deepStrictEqual(RL.recolor({ key: '#f3c45d', caption: '#e8be5a', ink: '#ffffff' }, ['#d1fc00', '#f0f0f0'], ['#f3c45d', '#e8be5a']), { key: '#d1fc00', caption: '#f0f0f0', ink: '#ffffff' }, 'a switched color keeps its job');
    if (!FF) return skip('no ffmpeg for the draft with a color left out');
    // a Recreate, whose own graphics come with it, and a look that was saved
    const dir = makeRef('left', { titles: '#01 0-1.9 | layer front | role hook | lines 2 | key CREATION | build word | band top | font script | over on | text CONTENT / CREATION' }), file = join(dir, 'Reel.md');
    put(file, readFileSync(file, 'utf8') + '\n## Graphics\n\n```reel-graphics\n#01 2-4 | type scene | scene ref-tag\n```\n'); put(join(dir, 'scenes.json'), { scenes: [{ id: 'ref-tag', name: 'Tag', kind: 'graphic', html: '<b>{{text}}</b>', css: 'b{color:#ed3d0d}', seconds: 1, box: { x: 0.1, y: 0.7, w: 0.8, h: 0.1 } }] });
    const made = (name, ...a) => { const r = spawnSync(process.execPath, [join(KIT, 'reel.cjs'), '--clips', join(work, 'take'), '--jobs', join(work, 'jobs'), '--name', name, '--draft', '--force', '--no-reframe', '--no-grade-match', ...a], { encoding: 'utf8', env: { ...process.env, PYTHON: PY }, maxBuffer: 1 << 26 }); assert.strictEqual(r.status, 0, (r.stdout + r.stderr).slice(-1500)); return join(work, 'jobs', name, 'build'); };
    const all = made('asked', '--recipe', file, '--recut'), b = made('left', '--recipe', file, '--recut', '--title-colors', mine.join()), files = ['look.json', 'captions.js', 'cut.json', 'theme.js', 'plan.json'];
    assert.ok(RED.test(readFileSync(join(all, 'captions.js'), 'utf8')) && capsOf(all).lockup.accentColor === '#ed3d0d', 'nobody was asked yet: the reference as it is');
    const caps = capsOf(b), over = caps.flips.find(f => f.stack === 'italic-over'); assert.ok(over && caps.flips.some(f => f.scene === 'ref-tag'), 'the title and the graphic are there');
    for (const f of files) assert.ok(!RED.test(readFileSync(join(b, f), 'utf8')), `${f} has the color that was left out`);
    SL.save(SL.fromTeardown(dir), 'left'); const look = draft('left-look', 'left', ['--title-colors', mine.join()]); for (const f of files) assert.ok(!RED.test(readFileSync(join(look.b, f), 'utf8')), `Copy the look: ${f}`);
    // kept in the draft, left out before the render
    const kept = made('kept', '--recipe', file, '--recut', '--title-colors', mine.join() + ',#ed3d0d'), k = capsOf(kept); assert.strictEqual(k.lockup.accentColor, '#ed3d0d'); delete k.lockup.accentColor; setCaps(kept, k); LK.adopt(kept); assert.deepStrictEqual(json(join(kept, 'look.json')).colors, { key: '#ffcc00', small: '#ffffff' });
    if (!CHROME || !CV) return skip('no Chrome or Python with OpenCV for the brush word');
    const o = stills('brush', { ...caps, layout: false, flips: [{ ...over, start: 0, end: 4, words: undefined }] }, '3'), ink = hex => +execFileSync(PY, ['-c', 'import sys,cv2,numpy as np\nim=cv2.imread(sys.argv[1],-1);c=[int(sys.argv[2][i:i+2],16) for i in (5,3,1)];print(int(((abs(im[:,:,:3].astype(int)-c).max(axis=2)<12)&(im[:,:,3]>250)).sum()))', join(o, 'stills', 't3.00.png'), hex], { encoding: 'utf8' });
    assert.ok(ink('#ffffff') > 1500 && ink('#ffcc00') > 1500 && !ink('#ed3d0d') && !ink('#ff4b1f'), `white over yellow: ${['#ffffff', '#ffcc00', '#ed3d0d', '#ff4b1f'].map(ink)}`);
  });

  // ---------- 4. every frame ----------
  await t('every frame of a reference is read: words, cuts and a two frame flash, each at its frame', async () => {
    if (!FF || !CV) return skip('no ffmpeg or no Python with OpenCV for the frame log');
    const dir = makeRef('frames'), video = join(work, 'frames.mp4'), word = join(work, 'word.png');
    // OpenCV 5 draws the same font lower than 4, so the word is brought to one height
    execFileSync(PY, ['-c', 'import sys,cv2,numpy as np\nim=np.zeros((480,270,4),np.uint8);cv2.putText(im,"CONTENT",(30,120),cv2.FONT_HERSHEY_DUPLEX,1.5,(60,190,250,255),6);r=np.where(im[:,:,3].any(axis=1))[0];w=cv2.resize(im[r[0]:r[-1]+1],(270,48));im[:]=0;im[80:128]=w;cv2.imwrite(sys.argv[1],im)\nfor k in (2,3):\n r=np.random.default_rng(k);b=np.full((480,270,3),30*k,np.uint8)\n for _ in range(40):\n  x,y=r.integers(0,250),r.integers(0,460);cv2.rectangle(b,(int(x),int(y)),(int(x+r.integers(20,90)),int(y+r.integers(20,120))),[int(v) for v in r.integers(15,120,3)],-1)\n cv2.imwrite(sys.argv[k],cv2.GaussianBlur(b,(9,9),0))', word, join(work, 'a.png'), join(work, 'b.png')]);
    // two pictures with a cut at frame 48, the word up on frames 24 to 35, and white on 72 and 73
    const still = f => ['-loop', '1', '-framerate', '24', '-t', '3', '-i', join(work, f)];
    ff(...still('a.png'), ...still('b.png'), '-i', word, '-filter_complex', "[0]trim=end_frame=48,setsar=1[a];[1]trim=end_frame=52,setpts=PTS-STARTPTS,setsar=1[b];[a][b]concat=n=2:v=1[c];[c][2]overlay=enable='between(n,24,35)'[d];[d]drawbox=0:0:270:480:white:fill:enable='between(n,72,73)'", '-r', '24', '-pix_fmt', 'yuv420p', '-crf', '14', video);
    const tg = { key: 'frames', dir, video }, L = await FX.frameLog(tg);
    assert.strictEqual(L.frames, 100, 'all of them'); for (const k of ['diff', 'light', 'zoom', 'dx', 'dy', 'face']) assert.strictEqual(L.per[k].length, 100, k); assert.ok(statSync(join(dir, 'frames.json')).size < 40000, 'small, no pictures');
    const on = L.events.find(e => e.type === 'word on'); assert.ok(on && Math.abs(on.f - 24) <= 1 && Math.abs(on.until * 24 - 36) <= 2 && on.size === 'big' && /^#f/.test(on.color) && on.place === 'no person on screen', JSON.stringify(on));
    assert.ok(L.events.some(e => ['cut', 'transition'].includes(e.type) && Math.abs(e.f - 48) <= 2), JSON.stringify(L.events)); assert.ok(L.events.some(e => /flash|transition/.test(e.type) && Math.abs(e.f - 72) <= 2), 'two white frames are seen');
    const each = (await FX.timeline(tg, { from: 1, to: 1.2, frames: true })).each; assert.deepStrictEqual([each[0].f, each.length], [24, 6]); assert.strictEqual(each[1].text.length, 1);
    // the agent reads them all, and says what it saw, before a draft
    const st = C.defaultState(); Object.assign(st, { job: 'v1' }); Object.assign(st.reference, { mode: 'look', status: 'ready', out: dir, file: video, active: 1, queue: [{ id: 1, out: dir, file: video, status: 'ready', title: 'frames' }], extracted: { colors: [] } });
    assert.match(FX.waiting(st), /0 of 100 frames/);
    const a = await FX.everyFrame(tg, 'v1'); assert.deepStrictEqual([a.sheets.length, a.sheets[0].frames, a.sheets[1].frames], [2, [0, 59], [60, 99]]); assert.ok(a.sheets.every(x => existsSync(x.file)) && a.measured.some(x => /word on/.test(x)));
    assert.match((await FX.everyFrame(tg, 'v1')).next, /not said what/); await assert.rejects(FX.everyFrame(tg, 'v1', { saw: 'ok' }), /Say what/); assert.match(FX.waiting(st), /0 of 100/, 'handed over is not read');
    const b = await FX.everyFrame(tg, 'v1', { saw: 'CONTENT in yellow for half a second, a hard cut, two white frames' }); assert.ok(b.done); assert.match(FX.waiting(st), /frame by frame/, 'now the list of effects');
    st.job = 'v2'; assert.match(FX.waiting(st), /frame by frame/, 'the next video with the same reel reads it no more (lap5c, kit/read-cache.cjs): its frames are read, only the list of effects is left'); assert.deepStrictEqual(FX.coverage(tg, 'v2').left, []);
    const r = await FX.everyFrame(tg, 'v2', { from: 1, to: 2 }); assert.deepStrictEqual(r.sheets[0].frames, [24, 48], 'any stretch, every frame of it');
    const e = { id: 'x', kind: 'text', studio_effect: 'titleBuild:word', status: 'has', description: 'a word', times: [{ start: 1, end: 1.5 }] }; assert.ok(FX.save(tg, [e]).missed.length, 'what the log has and the list has not');
  });

  // ---------- 5. every word on screen when it is said ----------
  await t('one clock: a word starts when it is heard, not on the sound before it and not on a breath', () => {
    const hop = CP.HOP, len = Math.round(3 / hop), env = { v: 2, sr: CP.SR, hop, win: CP.WIN, seconds: 3, e: new Float32Array(len).fill(-70), h: new Float32Array(len).fill(-80) }, loud = (a, b, db) => { for (let i = Math.round(a / hop); i < b / hop; i++) { env.e[i] = db; env.h[i] = db - 20; } };
    loud(0.3, 0.5, -15); loud(0.5, 0.56, -38); loud(0.56, 0.9, -12); loud(1.2, 1.6, -52); loud(1.6, 2.2, -14); // I, the s of spent, spent; a breath, then a word
    const w = CP.onSound([[-0.02, 0.5, 'I'], [0.5, 0.9, 'spent'], [1.55, 2.2, 'weeks']], env).map(x => x[0]);
    assert.ok(Math.abs(w[0] - 0.3) < 0.03, `quiet moves it: ${w[0]}`); assert.strictEqual(w[1], 0.5, 'the sound before it is not its own'); assert.ok(Math.abs(w[2] - 1.6) < 0.06, `a breath is not a word: ${w[2]}`);
  });

  await t('captions and titles have the same times, through cuts in the middle of a line', () => {
    if (!FF) return skip('no ffmpeg for the caption times');
    const b = join(work, 'clock', 'build'); mkdirSync(b, { recursive: true }); const f = '../../take/clip-001.mp4';
    // one picture-only cut, one jump that takes out two words, one cut that ends just inside the last word's written end
    put(join(b, 'cut.json'), { segs: [{ file: f, in: 0, out: 1.85 }, { file: f, in: 1.85, out: 2.65 }, { file: f, in: 3.45, out: 4.55 }], tail: 0.3 });
    execFileSync(process.execPath, [join(KIT, 'autocaption.mjs'), '--out', 'captions.js', '--force'], { cwd: b, stdio: 'ignore' });
    const said = S.timeline(json(join(b, 'cut.json')).segs, b), shown = capsOf(b).flips.filter(x => x.mode === 0).flatMap(x => x.words);
    assert.deepStrictEqual(said.map(w => w.word), ['I', 'spent', 'two', 'weeks', 'in', 'the', 'my', 'radio', 'and']); assert.deepStrictEqual(shown.map(w => w[2]), said.map(w => w.word), 'none twice, none lost');
    shown.forEach((w, i) => assert.ok(Math.abs(w[0] - said[i].start) < 0.02, `${w[2]}: ${w[0]} and ${said[i].start}`)); const heard = 2.65 + 4.3 - 3.45; assert.ok(said[8].start <= heard + 0.001 && heard - said[8].start < 0.09, `shown one or two frames before it is heard (kit/word-onset): ${said[8].start} for ${heard}`);
  });

  await t('a word nothing shows gets a caption, unless the person or the reference hides it', () => {
    const title = { mode: 7, phrase: true, start: 0.3, end: 1.8, text: 'I spent two weeks', words: WORDS.slice(0, 4).map(w => [w.start, w.end, w.word]) }, base = () => ({ runningCaptions: false, flips: [{ ...title }, { mode: 0, start: 1.9, end: 9, text: 'x', words: WORDS.slice(4).map(w => [w.start, w.end, w.word]) }] });
    const c = base(); assert.strictEqual(WC.missing(c, WORDS).length, SAY.length - 4, 'running captions are off, so those words had nowhere to be');
    WC.fill(c, WORDS, []); assert.strictEqual(WC.missing(c, WORDS).length, 0); const f = c.flips.filter(x => x.fill); assert.ok(f.length > 2 && f.every(x => x.words.length <= 4 && x.words.every(w => WORDS.some(q => Math.abs(q.start - w[0]) < 0.02))), 'at their own times'); assert.ok(f.every((x, i) => !i || f[i - 1].end <= x.start + 0.001));
    assert.ok(!WC.missing(base(), WORDS, [{ start: 2, end: 3.1 }]).some(w => w.start > 2 && w.end < 3.1), 'the person took the captions off there');
    assert.deepStrictEqual(WC.missing({ ...base(), everyWord: false }, WORDS), [], 'a reference that shows only some of its words');
    const g = base(); g.flips.push({ mode: 39, start: 1.8, end: 9, html: `<b>${SAY.slice(4).join('</b> <i>')}</i>` }); assert.deepStrictEqual(WC.missing(g, WORDS), [], 'a graphic that says them shows them');
  });

  await t('titles, a full-frame graphic, drifting lines, a face in the way: every word is still drawn when it is said', () => {
    if (!FF || !CHROME) return skip('no ffmpeg or Chrome for the drawn words');
    const b = join(work, 'drawn', 'build'); mkdirSync(b, { recursive: true }); const a = json(join(work, 'take', 'clips.json')).clips.map((c, i) => ({ file: `../../take/clip-00${i + 1}.mp4`, in: 0, out: c.dur })); put(join(b, 'cut.json'), { segs: a, tail: 0.3 });
    const said = S.timeline(a, b), len = said[said.length - 1].end + 0.5, part = (x, y) => said.slice(x, y), T = (x, y, o) => ({ mode: 7, phrase: true, start: part(x, y)[0].start, end: (said[y] || { start: len }).start, text: part(x, y).map(w => w.word).join(' '), words: part(x, y).map(w => [w.start, w.end, w.word]), ...o });
    const lines = '<div class="a"></div><div class="b"></div>', css = 'div{position:absolute;left:0;right:0;height:3px;background:#cdfc00}.a{top:3%}.b{bottom:3%}';
    setCaps(b, { captionStyle: 'kinetic', runningCaptions: false, glitchAt: [], faceTrack: { fps: 8, zones: Array.from({ length: 90 }, () => [180, 250, 900, 1350, 180]) },
      flips: [T(0, 4, { build: 'word', place: 'above' }), T(4, 8, { build: 'cluster' }), T(8, 12, { build: 'line', place: 'chest' }), T(12, said.length - 2, { build: 'word', place: 'chest' }), T(said.length - 2, said.length, { build: 'word', place: 'chest', key: said[said.length - 1].word }),
        { mode: 39, scene: 'ref-lines', start: 1, end: len, html: lines, css, seconds: 0.4, x: 0, y: 0, w: 1, h: 1, layer: 'front' }, { mode: 11, start: said[8].start, end: said[11].start, text: 'Docs', x: 0.5, y: 0.5, w: 0.98, h: 0.95, layer: 'front' }] });
    WC.applyToBuild(b); execFileSync(process.execPath, [join(KIT, 'render.mjs'), len.toFixed(2), '1'], { cwd: b, stdio: 'ignore', env: { ...process.env, THEME: 'neutral', WORDCHECK: 'only', TEXTCHECK: '0', FACECHECK: '0' } });
    const w = json(join(b, 'wordcheck.json')); assert.strictEqual(w.words, said.length); assert.deepStrictEqual(w.missing, []);
  });

  // ---------- 6. one look, and nothing else changes it ----------
  // every file our own style comes from, changed: presets, packs, themes, the order of the title entrances, the default cut
  const changed = () => {
    const root = join(work, 'kit2'), kit = join(root, 'kit'); mkdirSync(kit, { recursive: true });
    for (const f of readdirSync(KIT)) { const a = join(KIT, f), b = join(kit, f); if (statSync(a).isDirectory() && !['presets', 'themes'].includes(f)) symlinkSync(a, b); else cpSync(a, b, { recursive: true }); }
    cpSync(join(ROOT, 'packs'), join(root, 'packs'), { recursive: true }); for (const f of ['effects', 'package.json', 'node_modules', '.venv']) if (existsSync(join(ROOT, f))) symlinkSync(join(ROOT, f), join(root, f));
    const edit = (f, fn) => put(f, JSON.stringify(fn(json(f)), null, 1));
    for (const f of readdirSync(join(kit, 'presets')).filter(x => x.endsWith('.json'))) edit(join(kit, 'presets', f), p => ({ ...p, theme: 'magazine', captionStyle: 'hormozi', fonts: 'playfair', finishPool: ['mono'], transition: 'whip', punch: 0.25, titleLayer: 'behind', cards: 'auto', glitch: true, entranceOrder: ['slam'], beatSync: true }));
    for (const f of readdirSync(join(root, 'packs')).filter(x => existsSync(join(root, 'packs', x, 'pack.json')))) edit(join(root, 'packs', f, 'pack.json'), p => ({ ...p, style: { ...p.style, finish: 'bleach' }, locks: { transitions: ['glitch', 'whip'] } }));
    for (const f of readdirSync(join(kit, 'themes'))) if (f !== 'neutral.js') put(join(kit, 'themes', f), readFileSync(join(kit, 'themes', f), 'utf8').replace(/accent:\s*'#[0-9a-f]{6}'/i, "accent: '#ff00ff'"));
    edit(join(kit, 'transitions.json'), x => ({ ...x, default: 'whip' })); edit(join(kit, 'title-effects.json'), x => ({ ...x, rows: x.rows.slice().reverse() }));
    return kit;
  };
  let K2 = null; const kit2 = () => (K2 = K2 || changed());
  await t('each of our old defaults changed: the plan of a reference draft does not move', () => {
    if (!FF) return skip('no ffmpeg for the drafts');
    const all = d => JSON.parse(JSON.stringify([d.cut, d.caps, d.plan, d.theme, { ...d.look, preset: null }]).replaceAll(work, '')), base = all(draft('same', 'pair'));
    const kit = kit2(); assert.deepStrictEqual(all(draft('same', 'pair', [], kit)), base, 'every preset, pack, theme, entrance order and default cut');
    for (const flags of [['--pack', 'aigent'], ['--pack', 'hormozi-bold'], ['--preset', 'cinematic'], ['--preset', 'magazine']]) assert.deepStrictEqual(all(draft('same', 'pair', flags, kit)), base, flags.join(' '));
    // the changes are real: the same take with no reference does come out different
    const own = k => { execFileSync(process.execPath, [join(k, 'reel.cjs'), '--clips', join(work, 'take'), '--jobs', join(work, 'jobs'), '--name', 'own', '--preset', 'aigent', '--draft', '--force', '--no-reframe'], { stdio: 'ignore', env: { ...process.env, PYTHON: PY } }); const b = join(work, 'jobs', 'own', 'build'); return JSON.stringify([json(join(b, 'cut.json')), capsOf(b)]); };
    assert.notStrictEqual(own(kit), own(KIT));
  });

  // the colors with a hue in them, of a card's page
  const hues = h => [...new Set((h.replace(/base64,[\w+/=]+/g, '').match(/#[0-9a-f]{3,8}\b/gi) || []).map(c => (c.length < 6 ? '#' + [...c.slice(1, 4)].map(x => x + x).join('') : c.slice(0, 7)).toLowerCase()).filter(c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v) > 40; }))].sort();
  const CARDS = [{ kind: 'chart', title: 'Views', bars: [{ label: 'May', value: 12 }] }, { kind: 'counter', to: 1500, label: 'a month' }, { kind: 'quote', text: 'It runs itself.', author: 'Ann' }, { kind: 'code', code: 'a = 1' }, { kind: 'terminal', lines: ['$ npm i', 'done'] }, { kind: 'html', html: '<h1>Hi</h1>' }, { kind: 'kinetic', words: ['Stop', 'guessing'] }, { kind: 'list', items: ['One', 'Two'], numbered: true }, { kind: 'icon', icon: 'rocket', label: 'Launch' },
    { kind: 'diagram', nodes: ['A', 'B'] }, { kind: 'versus', left: { label: 'Manual', value: '6 h' }, right: 'Agent', win: 'right' }, ...['browser', 'phone', 'chat', 'search'].map(frame => ({ kind: 'mockup', frame, lines: ['Open it', 'Press go'] })), { kind: 'headline', kicker: 'New', text: 'It ships' }].flatMap(c => [c, { ...c, theme: 'light' }]);
  await t('its B-roll cards are in its colors and fonts, whatever our own style is', async () => {
    if (!FF) return skip('no ffmpeg for the drafts');
    const MAKE = await import('../kit/studio/broll-make.mjs'), kit = kit2(), K = require(join(kit, 'look.cjs')), face = f => readFileSync(join(KIT, 'fonts', f)).toString('base64');
    const pages = (L, b) => CARDS.map(c => MAKE.html(c, L.open(b).look.paint)), ours = pages(LK, draft('cards', 'pair').b), THEIRS = ['#ed3d0d', '#ffcc00'];
    for (const [i, h] of ours.entries()) { assert.ok(hues(h).every(c => THEIRS.includes(c)), `${JSON.stringify(CARDS[i])}: ${hues(h)}`); assert.ok(h.includes(face('Oswald-VF.ttf')), 'set in the face of its key words'); }
    assert.ok(CARDS.every((c, i) => c.theme || ['code', 'html'].includes(c.kind) || hues(ours[i]).includes('#ffcc00')), 'and the key color is on every card');
    assert.ok(!/ffcc33/i.test(ours.join()), 'not in the yellow they had');
    // every preset, pack, theme and default of ours changed, and one of them asked for
    for (const flags of [[], ['--pack', 'hormozi-bold'], ['--preset', 'magazine']]) assert.ok(pages(K, draft('cards', 'pair', flags, kit).b).every((h, i) => h === ours[i]), 'a card moved: ' + flags);
    // the person's yes goes over it, and with no reference a card is plain
    const b = draft('cards', 'pair', ['--title-colors', '#2f62ff,#ffffff']).b; assert.deepStrictEqual([...new Set(pages(LK, b).flatMap(hues))], ['#2f62ff']);
    const own = join(work, 'jobs', 'own', 'build'); assert.deepStrictEqual(pages(LK, own), CARDS.map(c => MAKE.html(c)), 'our own theme is on no card either');
  });

  await t('a card drawn before the reel had a reference is drawn again in its colors, and one on a locked card stays', async () => {
    if (!FF || !CHROME) return skip('no ffmpeg or Chrome for the cards');
    Object.assign(process.env, { STUDIO_VAULT: join(work, 'vault'), STUDIO_BROLL_AUTO: '0' });
    const API = await import('../kit/studio/broll-api.mjs'), BR = await import('../kit/studio/broll.mjs'), root = join(work, 'root'), jd = join(root, 'jobs', 'reel'), b = join(jd, 'build'), s = { ...C.defaultState(), job: 'reel' }, put3 = from => { for (const f of ['cut.json', 'captions.js', 'theme.js']) cpSync(join(work, 'jobs', from, 'build', f), join(b, f)); };
    const api = API.mount({ ROOT: root, C: { load: () => s, draftIsCurrent: () => true, applyPatch() {} }, update: fn => { fn(s); return s; }, json() {}, readBody: r => r.body, chromeOk: () => true, CH: { prettyName: x => x } });
    const make = (beat, word) => api.route('/api/broll/make', 'POST', new URL('http://studio/'), { headers: { 'x-studio-page': '1' }, body: { beat, spec: { kind: 'kinetic', words: [word], seconds: 1 } } }, {}), clip = n => BR.get(s.broll.reel.slots[n].clip);
    // how much of the last frame is in a color: yellow as our plain cards have it, or the gold of the reference
    const has = (c, [r, g, bl]) => { const f = execFileSync('ffmpeg', ['-v', 'error', '-sseof', '-0.2', '-i', BR.pathOf(c), '-frames:v', '1', '-vf', 'scale=270:480', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }); let n = 0; for (let i = 0; i < f.length; i += 3) if (Math.abs(f[i] - r) < 14 && Math.abs(f[i + 1] - g) < 14 && Math.abs(f[i + 2] - bl) < 14) n++; return n; };
    mkdirSync(b, { recursive: true }); put3('own'); await make(1, 'WAIT'); await make(2, 'STOP'); const was = [clip(1).id, clip(2).id]; assert.ok(has(clip(1), [255, 204, 51]) > 10 * has(clip(1), [255, 204, 0]), 'plain, as always');
    await api.autoPick('reel'); assert.deepStrictEqual([clip(1).id, clip(2).id], was, 'a new draft in the same look leaves them');
    put3('same'); const two = api.view(s).beats[1]; require('../kit/card-pins.cjs').setLock(jd, 'card', { start: two.start + 0.1, end: two.end - 0.1 }, true);
    await api.autoPick('reel'); assert.notStrictEqual(clip(1).id, was[0]); assert.strictEqual(clip(2).id, was[1]); assert.ok(has(clip(1), [255, 204, 0]) > 10 * has(clip(1), [255, 204, 51]), 'in the color of the reference');
    assert.strictEqual(s.broll.reel.slots[1].by, 'you', 'still theirs');
  });

  // what effects have on screen in the paint of a reel, drawn with no video (tests/fixtures/fx-colors.py)
  const PIL = CV && spawnSync(PY, ['-c', 'import PIL']).status === 0, EVERY = [...require('../effects/catalog.json').effects.map(e => ({ fx: e.name })), ...[['spotlight', 'sparkle'], ['cover-star', 'editorial'], ['glass-widgets', 'simple'], ['timeline', 'red'], ['comment-box', 'bar'], ['liquid-glass-graph', 'bento']].map(([fx, look]) => ({ fx, look }))];
  const inColors = (paints, effects) => JSON.parse(execFileSync(PY, [join(ROOT, 'tests', 'fixtures', 'fx-colors.py'), join(ROOT, 'effects'), ...paints.map((p, i) => { const f = join(work, `paint-${i}.json`); put(f, LK.effectsIn(p, effects)); return f; })], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  await t('its effects are in its colors and fonts, whatever our own style is', () => {
    if (!FF || process.platform === 'win32') return skip('no ffmpeg for the drafts, or no shell for the stand-in');
    // fx.cjs as it runs, with a stand-in for the program that draws the effects and the picture already there: what is drawn is in its plan
    const kit = kit2(), fxd = join(dirname(kit), 'effects'), PLAN = [{ fx: 'scribble', start: 1, end: 3, text: 'look' }, { fx: 'cover-star', start: 4, end: 6, text: 'VIBE', lines: 'One|two', color: '#123456' }, { fx: 'tap', start: 7, end: 9 }, { fx: 'cover-star', look: 'editorial', start: 10, end: 11, text: 'VIBE', lines: 'One|two' }].map(d => ({ ...d, captions: 'on' }));
    rmSync(fxd); mkdirSync(join(fxd, '.venv', 'bin'), { recursive: true }); for (const f of readdirSync(join(ROOT, 'effects'))) if (f !== '.venv') symlinkSync(join(ROOT, 'effects', f), join(fxd, f)); put(join(fxd, '.venv', 'bin', 'python'), '#!/bin/sh\nexit 0\n'); chmodSync(join(fxd, '.venv', 'bin', 'python'), 0o755);
    put(join(work, 'fx.json'), { effects: PLAN });
    const drawn = b => { mkdirSync(join(b, 'ovl'), { recursive: true }); put(join(b, 'fxzones.js'), 'window.FXZONES=[];\n'); put(join(b, 'base.mp4'), ''); put(join(b, 'base.sig'), require(join(kit, 'placing.cjs')).pictureSig(null, b)); execFileSync(process.execPath, [join(kit, 'fx.cjs'), '--name', b.split('/').at(-2), '--jobs', join(work, 'jobs'), '--plan', join(work, 'fx.json'), '--still', '1'], { stdio: 'pipe' }); const p = json(join(b, 'fx', 'plan.resolved.json')); for (const k in p.faces || {}) p.faces[k] = p.faces[k] && p.faces[k].file.split('/').pop(); return p; };
    for (const flags of [[], ['--pack', 'hormozi-bold']]) { const p = drawn(draft('fx', 'pair', flags, kit).b);
      assert.deepStrictEqual([p.colors, p.faces, p.effects.map(d => [d.color, d.accent])], [['#ffcc00', '#ed3d0d', '#ffffff'], { hero: 'Oswald-VF.ttf', small: 'InterTight-VF.ttf', accent: 'Damion-Regular.ttf' }, [['#ffcc00', undefined], ['#123456', undefined], ['#ed3d0d', undefined], [undefined, '#ed3d0d']]], 'a color on an effect stays, and white words are not on the yellow'); }
    const own = drawn(join(work, 'jobs', 'own', 'build')); assert.deepStrictEqual([own.colors, own.faces, own.effects.map(d => [d.color, d.accent])], [undefined, undefined, [[undefined, undefined], ['#123456', undefined], [undefined, undefined], [undefined, undefined]]], 'with no reference they are as they were');
  });

  await t('every effect there is has only the colors of the reel on it, and its big words are in the reel\'s face', () => {
    if (!PIL) return skip('no Python with OpenCV and Pillow to draw the effects');
    // a blue reel, because most of the colors of their own are yellow, red and green
    const face = { file: join(KIT, 'fonts', 'Oswald-VF.ttf'), weight: 700 }, [fx] = inColors([{ colors: ['#2f62ff', '#ffffff'], faces: { hero: face, accent: face } }], EVERY), which = f => Object.keys(fx).filter(k => f(fx[k])).sort();
    assert.deepStrictEqual(which(x => x.hues.some(h => Math.abs(h - 222) > 24)), ['messages'], 'messages keeps the icon of its app');
    assert.ok(fx.todo.hues.length, 'a tick on a white card is not white');
    assert.deepStrictEqual(which(x => x.big[0] > 36 && x.big[1] !== 'Oswald-VF.ttf'), ['glass-widgets', 'glass-widgets/simple', 'led-sign', 'liquid-glass-graph', 'liquid-glass-graph/bento', 'over-the-shoulder-zoom', 'profile-wall'], 'widgets keep their interface font, and a lamp has none');
    assert.ok(fx['split-headline'].words.every(w => w > 3), 'a word in another face still stands on its box');
  });

  await t('every word of every effect can be read, whatever color the reel has', () => {
    assert.deepStrictEqual(LK.effectsIn({ colors: ['#111111'] }, [{ fx: 'led-sign' }]).effects, [{ fx: 'led-sign', color: '#ffffff' }], 'a lamp is not black');
    if (!PIL) return skip('no Python with OpenCV and Pillow to draw the effects');
    const KEYS = ['#ffffff', '#ffcc00', '#111111'], [own, ...reels] = inColors([[], ...KEYS.map(k => [k, '#ffffff'])].map(colors => ({ colors })), EVERY);
    const lost = KEYS.flatMap((k, i) => Object.keys(own).flatMap(fx => own[fx].words.map((w, n) => [w, reels[i][fx].words[n]]).filter(([w, now]) => w > 1.5 && !(now > Math.min(3, w) - 0.1)).map(([w, now]) => `${fx} in ${k}: ${now} to 1, and ${w} in its own colors`)));
    assert.ok(Object.values(own).flatMap(x => x.words).length > 300); assert.deepStrictEqual([...new Set(lost)], []);
  });

  await t('a step of ours that changes the look is taken back and said; what the person changes stays', () => {
    if (!FF) return skip('no ffmpeg for the drafts');
    const { b } = draft('seal', 'paper'), cutF = join(b, 'cut.json'), cut = json(cutF), caps = capsOf(b); assert.deepStrictEqual(LK.seal(b), [], 'nothing changed, nothing said');
    const i = cut.segs.findIndex(s => s.transition === 'torn-paper'); Object.assign(cut, { hits: [[0.02, 14]], dropHits: [[1, 18]], glitch: true, grade: true }); cut.segs[i].transition = 'whip'; cut.segs[0].fadeIn = 0.25; put(cutF, cut); setCaps(b, { ...caps, glitchAt: [0.02], titleEntrance: 'slam', fonts: 'playfair', lockup: {} });
    const said = LK.seal(b); assert.ok(said.length >= 9 && said.every(l => /^WARNING: the reference sets the look/.test(l)), said.join('\n'));
    const now = json(cutF), c2 = capsOf(b); assert.deepStrictEqual([now.hits, now.dropHits, now.glitch, now.grade, now.segs[i].transition, now.segs[0].fadeIn, c2.glitchAt, c2.titleEntrance, c2.fonts, c2.lockup.heroColor], [[], undefined, false, false, 'torn-paper', 0, [], 'none', caps.fonts, '#ffcc00']);
    // by hand, before a render: part of the look from then on
    setCaps(b, { ...c2, titleEntrance: 'slam' }); now.segs[i].transition = 'iris'; put(cutF, now); LK.adopt(b); assert.deepStrictEqual(LK.seal(b), []); assert.deepStrictEqual([capsOf(b).titleEntrance, json(cutF).segs[i].transition], ['slam', 'iris']);
    // the theme file too: your edit stays, a step of ours is taken back, and one that is gone comes back in the reference's colors
    const th = join(b, 'theme.js'), mine = readFileSync(th, 'utf8') + "window.THEME.colors.plate = '#123456';\n"; put(th, mine); LK.adopt(b); assert.deepStrictEqual(LK.seal(b), []); assert.strictEqual(readFileSync(th, 'utf8'), mine);
    cpSync(join(KIT, 'themes', 'aigent.js'), th); assert.match(LK.seal(b).join(), /theme\.js/); assert.strictEqual(readFileSync(th, 'utf8'), mine); rmSync(th); LK.adopt(b); assert.match(readFileSync(th, 'utf8'), /accent: '#ffcc00'/);
    // and what they said yes to is kept with it
    put(join(dirname(b), 'look-choices.json'), { colors: { key: '#ffcc00', small: '#ffffff', message: 24 } }); LK.adopt(b); assert.strictEqual(json(join(b, 'look.json')).signedOff.colors.message, 24);
  });
  // ---------- 7. together with what the agent built and planned (tests/studio-learns.test.mjs, tests/dense-style.test.mjs) ----------
  await t('a plan for a video that copies a reference: what the reference does and plain big words, no effects or cuts of ours', async () => {
    const BP = await import('../kit/studio/beat-plan.mjs'), dir = makeRef('plan'), s = C.defaultState(), item = { id: 1, out: dir, file: join(work, 'none.mp4'), status: 'ready', title: 'plan' };
    Object.assign(s.reference, { mode: 'look', status: 'ready', active: 1, queue: [item], out: dir, file: item.file, extracted: { colors: [] } });
    FX.save(FX.target(s, 1), [{ id: 'bend', kind: 'text', studio_effect: 'titleBuild:arc', status: 'has', description: 'words on a curve', times: [{ start: 0.5, end: 1.5 }] }]);
    const beats = ['I quit my job to film elk', 'But in three months we hit 10,000 followers', 'Here is the thing nobody tells you', 'Comment COD and I will send you the guide'].map((said, i) => ({ said, start: i * 7, end: i * 7 + 4 })), ids = () => [...new Set(BP.suggest(s, beats).beats.flatMap(b => b.fires.map(f => f.id)))];
    const mine = ids(); assert.ok(mine.includes('titleBuild:arc') && mine.includes('titleStyle:hero-word') && mine.every(id => ['titleBuild:arc', 'titleStyle:hero-word', 'titleBuild:word'].includes(id)), mine.join());
    (await import('../kit/studio/memory.mjs')).put('styles', 'old-style', { title: 'Old style', when: 'before', tags: [], summary: [], on: { effects: ['graphic:drifting-light (2 times)', 'graphic:iris (1 times)'] }, settings: {} }, {}); s.myStyle = 'old-style'; assert.deepStrictEqual(ids(), mine, 'a saved style from before the reference changes nothing'); delete s.myStyle;
    s.reference.mode = 'off'; assert.ok(ids().some(id => /^(effect|graphic|transition):/.test(id)), 'with no reference it chooses from everything');
  });

  await t('glitch only where the reference glitches or the person asks, and a cut put on a word stays', () => {
    const load = d => require('../kit/reelmd.cjs').load(join(d, 'Reel.md')), log = d => RL.txLog(d, load(d)).map(x => x.name).filter(x => x !== 'cut'), absent = d => LK.resolve({ recipe: load(d), reference: { recut: true } }).absent.includes('glitch');
    const guess = makeRef('bands', { tx: ['slice', 'flash'] }), seen = makeRef('bands-seen', { effects: [{ id: 'g', kind: 'transition', type: 'glitch', studio_effect: 'transition:glitch-slice', status: 'has', description: 'bands', times: [{ start: 3, end: 3.3, on: 'the beat' }] }] });
    assert.deepStrictEqual([log(guess), absent(guess)], [['flash'], true], 'bands the breakdown only guessed are a plain cut'); assert.deepStrictEqual([log(seen), absent(seen)], [['glitch-slice'], false], 'seen frame by frame: they stay');
    const segs = Array.from({ length: 5 }, (_, i) => ({ file: 'a.mp4', in: i, out: i + 1, transition: 'cut' })); Object.assign(segs[2], { transition: 'iris', transitionDur: 0.4, wordWas: { transition: 'cut', transitionDur: null } });
    RL.planCuts({ segs, log: [{ t: 2, name: 'whip-pan', seconds: 0.3 }, { t: 4, name: 'cut' }], refDur: 5, only: ['whip-pan'] }); assert.deepStrictEqual([segs[2].transition, segs[2].transitionDur, segs.some(x => x.transition === 'whip-pan')], ['iris', 0.4, true]);
    const asked = Array.from({ length: 5 }, (_, i) => ({ file: 'a.mp4', in: i, out: i + 1 })); RL.planCuts({ segs: asked, log: [{ t: 1, name: 'cut' }, { t: 3, name: 'cut' }], refDur: 5, only: ['glitch'] }); assert.ok(asked.some(x => R.xfadeMode(x.transition)), 'a glitch the person picked is drawn');
    const built = makeRef('built', { effects: [{ id: 'rip', kind: 'transition', type: 'torn paper', studio_effect: 'learned:my-rip', status: 'has', description: 'a rip', times: [{ start: 3, end: 3.3, on: 'the beat' }] }] }); assert.deepStrictEqual(log(built), ['torn-paper'], 'one the agent built goes by its type');
  });

  await t('dense text and the captions that fill in for it do not take each other away', () => {
    const WE = require('../kit/word-edits.cjs'), b = join(work, 'dense', 'build'); mkdirSync(b, { recursive: true }); put(join(b, 'cut.json'), { segs: [{ file: 'a.mp4', in: 0, out: 9 }] }); put(join(b, 'words.json'), { 'a.mp4': WORDS.map(w => [w.start, w.end, w.word]) });
    setCaps(b, { runningCaptions: false, density: 'dense', flips: [{ mode: 7, phrase: true, start: 0.3, end: 1.8, text: 'I spent two weeks', words: WORDS.slice(0, 4).map(w => [w.start, w.end, w.word]) }] });
    const pass = () => { WE.applyToBuild(b); WC.applyToBuild(b); return capsOf(b); }, one = pass(); assert.ok(one.flips.some(f => f.fill && f.build === 'pile'), 'the piles are there'); assert.deepStrictEqual(WC.missing(one, WORDS), [], 'every word is'); assert.deepStrictEqual(pass().flips, one.flips, 'twice is the same');
  });

  await t('a reference that is never without text, a few words at a time: so is the draft, in titles like its own', () => {
    const PT = require('../kit/phrase-titles.cjs'), WE = require('../kit/word-edits.cjs'), shapes = Array.from({ length: 10 }, (_, i) => PT.shapeOf({ start: i * 1.2, end: i * 1.2 + 1.15, text: 'ONE TWO', key: 'ONE', build: 'line' })), len = WORDS[WORDS.length - 1].end + 0.5;
    const { flips } = PT.mapPhrases(shapes, WORDS, { k: len / 12, len }); assert.ok(flips.every(f => f.build === 'line' && f.words.length <= 3), JSON.stringify(flips.map(f => f.text))); assert.deepStrictEqual(flips.flatMap(f => f.words.map(w => w[2])), SAY, 'every word, once, in order');
    assert.deepStrictEqual(WE.fillGaps({ runningCaptions: false, flips }, WORDS), [], 'and no word piles of ours between them');
    assert.deepStrictEqual([PT.densityOf(shapes, 12), PT.densityOf(shapes.map(s => ({ ...s, count: 7 })), 12)], ['filled', 'dense'], 'a saved look knows how full it was');
  });

  await t('the words on a color card are drawn on it, not under it', () => {
    if (!CHROME || !CV) return skip('no Chrome or Python with OpenCV for the card');
    const d = stills('card', { glitchAt: [], flips: [{ mode: 0, start: 0, end: 4, text: 'WATCH THIS', words: [[0, 1, 'WATCH'], [1, 2, 'THIS']] }, { mode: 8, start: 0, end: 4, bg: 'navy' }] }, '3');
    assert.ok(+execFileSync(PY, ['-c', 'import sys,cv2\nim=cv2.imread(sys.argv[1],-1);print(int(((im[:,:,:3].min(axis=2)>190)&(im[:,:,3]>200)).sum()))', join(d, 'stills', 't3.00.png')], { encoding: 'utf8' }) > 5000);
  });
  console.log(`\n${n} reference only tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
