// The fonts and colors of a reference's titles: the matcher (kit/title_fonts.py), the tool round it (kit/studio/font-match.mjs) and how a title
// is drawn in them (kit/overlay.html).
// Run: node tests/title-fonts.test.mjs   (parts need ffmpeg, Chrome and Python with OpenCV; each says so and skips without them)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'titlefonts-')); process.env.STUDIO_DIR = join(work, 'studio'); process.env.LOOKS_DIR = join(work, 'looks');
const C = await import('../kit/studio/core.mjs'), FX = await import('../kit/studio/ref-effects.mjs'), FM = await import('../kit/studio/font-match.mjs'), CH = await import('../kit/studio/channel.mjs'), { findChrome } = await import('../kit/chrome.mjs');
const PY = [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const skip = why => { console.log('skip: ' + why); return 'skip'; };
const py = (code, ...a) => JSON.parse(execFileSync(PY, ['-c', 'import sys,json\nimport cv2,numpy as np\nimport title_fonts as T,fontmatch as F\n' + code, ...a], { encoding: 'utf8', cwd: KIT, maxBuffer: 1 << 26, env: { ...process.env, PYTHONUTF8: '1' } }).trim().split('\n').pop());

// What the letters of two reels measure (numbers only): a heavy condensed bold with a dry red brush over it, and very wide black capitals with a thin
// brush word of their own. reel, role, word, how high its letters are there, [stroke, width, slant, raggedness, ink], which way the edges run, where
// down the word the ink sits
const REELS = [
[2,"hero","CONTENT",130,[0.226,4.23,0.0,0.541,0.65],[0.485,0.019,0.017,0.02,0.018,0.048,0.158,0.019,0.019,0.021,0.055,0.121],[0.047,0.076,0.078,0.065,0.062,0.063,0.066,0.063,0.062,0.063,0.063,0.062,0.062,0.065,0.062,0.04]],
[2,"hero","GOOD",192,[0.228,2.576,0.0,0.0,0.723],[0.498,0.033,0.033,0.031,0.036,0.038,0.084,0.038,0.037,0.034,0.043,0.095],[0.036,0.064,0.07,0.066,0.066,0.064,0.058,0.066,0.068,0.067,0.066,0.066,0.067,0.071,0.066,0.039]],
[2,"accent","CREATION",116,[0.141,4.776,0.34,1.0,0.452],[0.117,0.199,0.133,0.08,0.06,0.116,0.082,0.039,0.04,0.038,0.048,0.047],[0.013,0.049,0.078,0.074,0.066,0.07,0.077,0.078,0.074,0.076,0.078,0.08,0.072,0.067,0.043,0.006]],
[2,"accent","AFFORDABLE",80,[0.162,6.773,0.22,1.0,0.499],[0.132,0.108,0.078,0.085,0.091,0.146,0.116,0.053,0.053,0.049,0.036,0.054],[0.024,0.076,0.082,0.059,0.066,0.081,0.089,0.08,0.073,0.071,0.07,0.079,0.073,0.053,0.023,0.002]],
[1,"hero","YOU",69,[0.341,4.115,0.0,0.0,0.573],[0.189,0.042,0.119,0.039,0.059,0.066,0.162,0.061,0.038,0.122,0.033,0.071],[0.045,0.068,0.072,0.075,0.075,0.066,0.061,0.058,0.055,0.054,0.061,0.075,0.072,0.067,0.058,0.038]],
[1,"hero","BE",105,[0.452,2.531,0.0,0.0,0.826],[0.141,0.024,0.024,0.019,0.018,0.132,0.483,0.023,0.022,0.022,0.028,0.065],[0.068,0.071,0.072,0.068,0.034,0.042,0.071,0.07,0.073,0.062,0.034,0.043,0.075,0.074,0.073,0.07]],
[1,"accent","CREATIVITY",146,[0.08,4.356,0.3,1.0,0.297],[0.181,0.227,0.186,0.088,0.083,0.06,0.029,0.016,0.021,0.033,0.027,0.049],[0.048,0.097,0.094,0.072,0.062,0.06,0.068,0.076,0.072,0.06,0.059,0.068,0.071,0.061,0.026,0.006]]
];

// a frame with a gold word, a red brush word over it with a wide soft shadow, and a small line under them, as a phone video keeps it
const FRAME = `
def frame(path, seed=1):
    f, rng = T.faces(), np.random.default_rng(seed); W, H = 720, 1280
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); im = np.stack([70 + 50 * np.sin(x / 90) + 20 * y / H, 40 + 14 * np.cos(y / 70), 26 + 8 * np.sin(y / 50)], 2) + rng.normal(0, 4, (H, W, 1))
    box = {}
    def put(face, text, size, top, col, shade=0):
        nonlocal im
        m = F.render_mask(f[face], text, size); h, w = m.shape; x0 = (W - w) // 2; a = np.zeros((H, W), np.float32); a[top:top + h, x0:x0 + w] = m
        if shade: im = im * (1 - shade * np.clip(cv2.GaussianBlur(a, (0, 0), 26) * 1.7, 0, 1)[..., None])
        a = cv2.GaussianBlur(a, (0, 0), .8)[..., None]; im = im * (1 - a) + np.array(F.bgr(col), np.float32) * a; box[text] = [x0 / W, top / H, w / W, h / H]
    put('alumni-sans', 'GOOD', 330, 150, '#fbc03e'); put('protest-revolution', 'AFFORDABLE', 118, 246, '#ed4729', .6); put('alumni-sans', 'MICROPHONE', 70, 330, '#e6efdc')
    cv2.imwrite(path, im.clip(0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88]); return box
`;
const WORDS = box => [['GOOD', '#f7bb40', 'hero'], ['AFFORDABLE', '#e8462a', 'accent'], ['MICROPHONE', '#e6efdc', 'sub']].map(([text, color, role]) => ({ t: 0.5, box: box[text].map(v => +v.toFixed(4)), text, color, role }));
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), off = (a, b) => Math.max(...rgb(a).map((v, i) => Math.abs(v - rgb(b)[i]))), light = h => rgb(h).reduce((a, v) => a + v, 0);

try {
  await t('Studio previews the brush across the lowest third and leaves room for the detail line', () => {
    if (!CV) return skip('no Python with OpenCV');
    const [bold, brush, detail] = py(`
roles = {"hero":"alumni-sans", "accent":"protest-revolution", "sub":"alumni-sans"}
words = {"hero":"LATER", "accent":"GO", "sub":"THIS MONTH"}
colors = {"hero":["#ff0000"], "accent":["#00ff00"], "sub":["#0000ff"]}
im = T.lockup(T.faces(), {**roles, "caps":list(roles)}, words, colors, 300, 560)
def box(channel):
    y, x = np.where(im[:,:,channel] > 160)
    return [int(x.max()-x.min()+1), int(y.min()), int(y.max()+1)]
print(json.dumps([box(i) for i in (2,1,0)]))`);
    assert.ok(brush[0] >= bold[0] - 2, 'the brush spans the bold line');
    const overlap = (bold[2] - brush[1]) / (bold[2] - bold[1]);
    assert.ok(overlap > 0 && overlap <= .35, `preview overlap ${overlap}`);
    assert.ok(detail[1] > brush[2], 'the detail clears the brush');
  });
  await t('a word drawn in a face we have comes back as that face first', () => {
    if (!CV) return skip('no Python with OpenCV for the font match');
    const got = py(`
import os
f, out = T.faces(), []
for k in ['alumni-sans', 'anton', 'anybody-wide', 'protest-revolution', 'knewave', 'kristi', 'poppins-italic', 'inter-tight']:
    items = []
    for i, text in enumerate(['GOOD', 'CREATION']):
        m = F.render_mask(f[k], text, 80); h, w = m.shape; p = 26; y, x = np.mgrid[0:h + 2 * p, 0:w + 2 * p].astype(np.float32)
        im = np.stack([70 + 50 * np.sin(x / 58) * np.cos(y / 41) + c * 12 for c in range(3)], 2) + np.random.default_rng(i).normal(0, 9, (h + 2 * p, w + 2 * p, 3)); a = np.zeros(im.shape[:2], np.float32); a[p:p + h, p:p + w] = m; a = cv2.GaussianBlur(a, (0, 0), .8)[..., None]
        q = os.path.join(sys.argv[1], f'{k}{i}.jpg'); cv2.imwrite(q, cv2.GaussianBlur((im * (1 - a) + 255 * a).clip(0, 255).astype(np.uint8), (0, 0), .7), [cv2.IMWRITE_JPEG_QUALITY, 62]); items.append({'image': q, 'text': text, 'fill': '#ffffff'})
    r = T.styles(items)[0]; out.append([k, r['best']['font'], r['match']])
print(json.dumps(out))`, work);
    for (const [k, best, match] of got) assert.ok(best === k && match !== 'guess', `${k} came back as ${best} (${match})`);
  });

  await t('two real reels, from what their letters measure: a heavy condensed bold with a rough brush, never a smooth one; very wide capitals', () => {
    if (!CV) return skip('no Python with OpenCV for the font match');
    const rank = py(`
rows = json.load(open(sys.argv[1])); f, out = T.faces(), {}
for reel, role in {(r[0], r[1]) for r in rows}:
    ws = [r for r in rows if r[0] == reel and r[1] == role]; far = lambda k: float(np.mean([T.apart({**dict(zip(('stroke', 'width', 'slant', 'rough', 'ink'), r[4])), 'way': np.array(r[5]), 'down': np.array(r[6])}, T.shape(T.draw(f[k], r[2], r[3])), .5) for r in ws]))
    out[f'{reel} {role}'] = sorted(([k, f[k]['kind'], round(far(k), 2)] for k in f), key=lambda x: x[2])
print(json.dumps(out))`, (writeFileSync(join(work, 'reels.json'), JSON.stringify(REELS)), join(work, 'reels.json')));
    const first = k => rank[k][0].slice(0, 2), of = (k, f) => rank[k].find(x => x[0] === f)[2];
    assert.deepStrictEqual(first('2 hero'), ['alumni-sans', 'condensed']); assert.strictEqual(first('2 accent')[1], 'rough brush');
    assert.ok(rank['2 accent'].findIndex(x => x[0] === 'knewave') > 5 && of('2 accent', 'knewave') > rank['2 accent'][0][2] + 1, 'Knewave is far from a dry brush');
    assert.strictEqual(first('1 hero')[0], 'anybody-wide'); assert.ok(/brush/.test(first('1 accent')[1]), JSON.stringify(rank['1 accent'].slice(0, 4)));
  });

  let box;
  await t('a frame with a brush word over a gold one: what is hidden does not count, and the gold is read from the top of the letters to their foot', () => {
    if (!CV) return skip('no Python with OpenCV for the font match');
    box = py(FRAME + 'print(json.dumps(frame(sys.argv[1])))', join(work, 'frame.jpg')); mkdirSync(join(work, 'pics'));
    writeFileSync(join(work, 'items.json'), JSON.stringify(WORDS(box).map(w => ({ image: join(work, 'frame.jpg'), box: w.box, text: w.text, fill: w.color, role: w.role }))));
    const r = py('print(json.dumps(T.styles(json.load(open(sys.argv[1])), sys.argv[2])))', join(work, 'items.json'), join(work, 'pics')), [hero, accent, sub] = ['hero', 'accent', 'sub'].map(k => r.find(x => x.role === k));
    assert.deepStrictEqual([hero.best.font, hero.match, hero.over, hero.caps], ['alumni-sans', 'matched', true, true]); assert.ok(accent.best.font.startsWith('protest-revolution') && !accent.over, accent.best.font); assert.strictEqual(sub.best.kind, 'condensed');
    assert.ok(hero.fill.length === 3 && light(hero.fill[0]) > light(hero.fill[1]) + 30 && off(hero.fill[0], '#fbc03e') < 34, `light gold at the top, darker by the brush: ${hero.fill}`); assert.ok(hero.fill.every(c => { const [a, b, d] = rgb(c); return a > b && b > d * 1.8; }), 'gold all the way');
    assert.ok(accent.fill.length === 1 && off(accent.fill[0], '#e8462a') < 28, `the red of the brush: ${accent.fill}`); assert.ok(readFileSync(join(work, 'pics', 'rank.jpg')).length > 5000);
    const close = x => ['stroke', 'slant', 'xheight', 'rough'].every(k => Math.abs(x.shape.reel[k] - x.shape.ours[k]) < 0.5); assert.ok(close(hero) && close(accent) && hero.shape.reel.stroke > accent.shape.reel.stroke && accent.shape.reel.slant > 0.15, JSON.stringify([hero.shape, accent.shape]));
    // two fonts under one role come out as neither, and the answer says which word is the odd one
    const mixed = py('print(json.dumps(T.styles(json.load(open(sys.argv[1])))))', (writeFileSync(join(work, 'mixed.json'), JSON.stringify([['anton0', 'GOOD'], ['kristi1', 'CREATION']].map(([f, text]) => ({ image: join(work, f + '.jpg'), text, fill: '#ffffff', role: 'accent' })))), join(work, 'mixed.json'))); assert.strictEqual((mixed[0].odd || []).length, 1, JSON.stringify(mixed[0]).slice(0, 300));
  });

  await t('on the video: the color runs down the letters, and a brush title has the capitals, colors and fonts of its reel', () => {
    if (!CHROME || !CV) return skip('no Chrome or Python with OpenCV for the title');
    const roles = { caps: ['hero', 'accent', 'sub'], fills: { '#ffc141': ['#ffc141', '#d19d34', '#8a5a10'] }, pair: { key: '#ffc141', over: '#ed4729', sub: '#e1ebda' } }, d = join(work, 'ov'), T = (start, o) => ({ start, end: start + 1.5, mode: 7, phrase: true, ...o }), pair = s => ({ text: s, key: s.split('|')[0], stack: 'italic-over' }); mkdirSync(d);
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ fontRoles: { hero: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: roles, titleEntrance: 'none', titleFlicker: false, flips: [T(0, { text: 'GOOD', key: 'GOOD', color: '#ffc141' }), T(1.5, { text: 'GOOD', key: 'GOOD', color: '#ffc142' }), T(3, pair('Good|affordable|microphone')), T(4.5, pair('GOOD|AFFORDABLE|MICROPHONE'))] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6', '1.2,2.7,4.2,5.7'], { cwd: d, stdio: 'ignore', env: { ...process.env, STILLS_LAYERS: '1', THEME: 'neutral' } });
    const r = py(`
out = []; im = lambda k: cv2.imread(sys.argv[1] + '/stills-front/t%.2f.png' % k, -1)
def near(a, hexa, tol=40): return (a[..., 3] > 250) & (np.abs(a[..., :3].astype(int) - F.bgr(hexa)).max(2) < tol)
def rows(a):
    m = cv2.erode((a[..., 3] > 250).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0; ys = np.where(m.any(1))[0]; y0, y1 = int(ys.min()), int(ys.max()); px = lambda y: ['#%02x%02x%02x' % tuple(int(v) for v in np.median(a[y - 3:y + 3][m[y - 3:y + 3]], axis=0)[:3][::-1])][0]; return [px(y0 + 12), px(y1 - 12)]
p = im(4.2); print(json.dumps({'run': rows(im(1.2)), 'flat': rows(im(2.7)), 'red': int(near(p, '#ed4729').sum()), 'mint': int(near(p, '#e1ebda', 12).sum()), 'same': float(np.abs(p.astype(int) - im(5.7).astype(int)).mean())}))`, d);
    assert.ok(off(r.run[0], '#ffc141') < 34 && off(r.run[1], '#8a5a10') < 40 && light(r.run[0]) > light(r.run[1]) + 150, `from the top to the foot: ${r.run}`); assert.ok(off(r.flat[0], r.flat[1]) < 6, `another color stays flat: ${r.flat}`);
    assert.ok(r.red > 22000 && r.mint > 11000 && r.same < 0.4, `the brush and the line under it are as big, slanted and heavy as faces.json says ("as" in kit/fonts.mjs), in the capitals the reel has: ${JSON.stringify(r)}`); const fonts = readFileSync(join(d, 'fonts.js'), 'utf8'); for (const f of ['Alumni Sans', 'Protest Revolution']) assert.ok(fonts.includes(f), f);
  });

  await t('the tool: it keeps the match with the reel and shows it on the storyboard, and every title of the next draft has its fonts and colors', async () => {
    if (!FF || !CV || !box) return skip('no ffmpeg or Python with OpenCV for the tool');
    const video = join(work, 'reel.mp4'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', '1.5', '-i', join(work, 'frame.jpg'), '-r', '24', '-pix_fmt', 'yuv420p', '-crf', '14', video]);
    const ref = id => { const out = join(work, 'teardown', `reel${id}`); mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'Reel.md'), '# x\n'); return { id, out, file: video, status: 'ready', title: 'reel ' + id }; }, s = C.defaultState(), q = [ref(1), ref(2)];
    const at = k => { const a = C.compose(s).args, i = a.indexOf(k); return i < 0 ? null : a[i + 1]; }, arg = () => JSON.parse(at('--title-roles')), fonts = () => at('--font-roles');
    Object.assign(s, { job: 'x' }); Object.assign(s.reference, { mode: 'look', status: 'ready', queue: q, active: 1, out: q[0].out, file: video, extracted: { colors: [{ hex: '#d1fc00', role: 'key words' }, { hex: '#ffffff', role: 'small words' }] } });
    assert.deepStrictEqual(FM.toDo(s).map(x => x.tool), ['studio_match_font', 'studio_match_font'], 'the agent does both by itself'); assert.deepStrictEqual([arg(), fonts(), FM.pairOf(s), FM.board(s)], [null, null, null, []]);
    await assert.rejects(FM.match(FX.target(s, 2), [{ t: 9, box: [0, 0, 1, 1], text: 'GOOD' }]), /seconds inside/); await assert.rejects(FM.match(FX.target(s, 2), [], { hero: 'nope' }), /no font nope/); await assert.rejects(FM.match(FX.target(s, 2), []), /Give words first/);
    const r = await FM.match(FX.target(s, 2), [...WORDS(box), { ...WORDS(box)[2], role: 'Condensed' }]); assert.deepStrictEqual([r.pair.fonts, r.leftOut.length, r.fix], ['Alumni Sans + Protest Revolution', 1, undefined]); assert.ok(existsSync(r.look) && existsSync(r.picture) && /torn brush/.test(r.pair.why), JSON.stringify(r.pair));
    assert.deepStrictEqual(FM.toDo(s).length, 1); const b = FM.board(s); assert.ok(b.length === 1 && b[0].title === 'reel 2' && b[0].picture === r.picture && b[0].fonts.some(f => f.font === 'Alumni Sans'));
    // one pair for the whole video: the titles of the reel that leads have it too
    assert.strictEqual(fonts(), 'hero=alumni-sans,small=tiktok-sans,accent=protest-revolution,sub=alumni-sans');
    // the agent's eye: another brush, with no words given again
    const p = await FM.match(FX.target(s, 2), [], { accent: 'permanent-marker' }); assert.match(fonts(), /accent=permanent-marker/); assert.notStrictEqual(p.picture, r.picture, 'an answer in the chat keeps its picture'); await FM.match(FX.target(s, 2), WORDS(box).slice(1, 2)); assert.match(fonts(), /accent=protest/, 'new words: measured again');
    // the colors they pick are in every title: the reel's own run down the letters, any other palette goes over them
    assert.deepStrictEqual(C.applyPatch(s, { reference: { colors: 'keep' }, from: 'ui' }).errs, []); let a = arg(); assert.deepStrictEqual([a.pair, a.fills], [{ key: '#d1fc00', sub: '#ffffff' }, undefined]); assert.ok(a.caps.includes('accent'));
    s.reference.colors = { ...s.reference.colors, key: '#f7bb40', accent: '#e8462a' }; a = arg(); assert.ok(off(a.pair.over, '#e8462a') < 28 && a.fills[a.pair.key].length === 3 && a.fills['#f7bb40'].length === 3, JSON.stringify(a));
    s.reference.mode = 'off'; assert.deepStrictEqual([arg(), FM.rolesArg(s, true)], [null, null]); s.reference.mode = 'look'; s.reference.queue = []; s.reference.out = q[0].out; delete s.reference.colors; assert.strictEqual(FM.rolesArg(s, true), 'none', 'a render takes off what is no longer there');
  });

  await t('a picture in the chat is one of this kit', () => {
    for (const picture of ['/etc/hosts.png', 'teardown/../../x.png', 'teardown/none.jpg', 'kit/mcp.mjs']) assert.match(CH.reply({ text: 'hi', picture }).errs[0], /picture/, picture);
    const f = join(ROOT, 'jobs', `pic-${process.pid}.jpg`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, 'x');
    try { assert.deepStrictEqual(CH.reply({ text: 'hi', picture: `jobs/pic-${process.pid}.jpg` }).errs, []); assert.strictEqual(C.load().chat.pop().picture, `jobs/pic-${process.pid}.jpg`); } finally { rmSync(f, { force: true }); }
  });
  console.log(`\n${n} title font tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
