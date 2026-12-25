// Colors to pick from: two to four named palettes as swatches in the chat, one from each reel with the way its color runs down the letters, and
// the colors the person used before. Their pick sets the color of each title role (kit/studio/palettes.mjs, kit/palette_read.py).
// Run: node tests/palettes.test.mjs   (the gradient needs ffmpeg, Chrome and Python with OpenCV; it says so and skips without them)
process.env.STUDIO_MODE = 'gated'; // Regression coverage for the original sign-off workflow.
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'pal-')), SD = join(work, 'studio'); Object.assign(process.env, { STUDIO_DIR: SD, STUDIO_TX_SIGNOFF: '1' });
const C = await import('../kit/studio/core.mjs'), PAL = await import('../kit/studio/palettes.mjs'), FM = await import('../kit/studio/font-match.mjs'), MEM = await import('../kit/studio/memory.mjs'), TASTE = await import('../kit/studio/color-taste.mjs'), { footageColors } = await import('../kit/studio/footage-colors.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0; let CHROME = false; try { CHROME = existsSync(findChrome()); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = w => { console.log('skip: ' + w); return 'skip'; };

// two reels: gold letters that run to a deeper gold with a red-orange brush, and flat lime
const reel = (id, name, colors, style, texts) => { const out = join(work, name); mkdirSync(out); writeFileSync(join(out, 'Reel.md'), `---\nname: ${name}\n---\n# ${name}\n\n## Brand kit\n\n- colors: ${colors.join(', ')}\n\n## Style\n\n${Object.entries(style).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\n## Titles\n\n\`\`\`reel-titles\n#01 0-2 | layer front | text GOOD\n\`\`\`\n`); writeFileSync(join(out, 'screen-text.json'), JSON.stringify({ texts })); return { id, out, file: join(work, name + '.mp4'), status: 'ready', title: name }; };
const box = [0.1, 0.2, 0.8, 0.2], q = [reel(1, 'gold reel', ['#f0b840', '#201725', '#e8462a'], { 'title-key-color': '#f0b840', 'caption-color': '#e8be5a' }, [{ t0: 0.2, t1: 1.8, color: '#f0b840', box, size: 'huge' }]), reel(2, 'lime reel', ['#d1fc00', '#b50004'], { 'title-key-color': '#d1fc00', 'title-partner-color': '#ffffff' }, [])];
if (FF && CV) execFileSync(PY, ['-c', `import sys, cv2, numpy as np
im = np.full((960, 540, 3), 24, np.uint8)
m = np.zeros((960, 540), np.uint8); cv2.putText(m, 'GOOD', (62, 360), cv2.FONT_HERSHEY_DUPLEX, 4.6, 255, 40)
for y in range(960):
    k = min(1, max(0, (y - 210) / 170)); im[y][m[y] > 0] = [int(60 * (1 - k) + 40 * k), int(214 * (1 - k) + 150 * k), int(255 * (1 - k) + 214 * k)]
v = cv2.VideoWriter(sys.argv[1], cv2.VideoWriter_fourcc(*'mp4v'), 24, (540, 960)); [v.write(im) for _ in range(48)]; v.release()`, q[0].file]);
const state = () => { const s = C.defaultState(); Object.assign(s, { job: 'pal' }); Object.assign(s.reference, { mode: 'look', status: 'ready', active: 1, queue: q, out: q[0].out, file: q[0].file, extracted: { colors: [{ hex: '#f0b840', role: 'key words' }, { hex: '#e8be5a', role: 'small words' }, { hex: '#e8462a', role: 'accent' }] } }); return s; };

try {
  await t('four palettes or more with names: each reel, what the person used before, and some built from the reel', () => {
    MEM.put('styles', 'mint-on-black', { title: 'Mint on black', when: 'before', tags: [], on: { colors: { key: '#a8f0d0', small: '#ffffff' } } }); const L = PAL.list(state()), by = L.map(p => [p.n, p.name, p.from]);
    assert.deepStrictEqual(by, [[1, 'Gold, red-orange brush and white', 'gold reel'], [2, 'Lime, red brush and white', 'lime reel'], [3, 'Mint and white', 'your style "Mint on black"'], [4, 'Red-orange, gold brush and white', 'gold reel, the other way round']]); assert.deepStrictEqual([L[0].key, L[0].accent, L[0].small, L[0].sub], ['#f0b840', '#e8462a', '#ffffff', '#ffffff']);
    for (const [hex, name] of [['#cffc00', 'lime'], ['#ffffff', 'white'], ['#e24830', 'red-orange'], ['#fbc03e', 'gold']]) assert.strictEqual(PAL.nameOf(hex), name, hex);
  });
  await t('the fonts and the colors are one question: the fonts are matched first, and the pair is in it', async () => {
    const s = state(); assert.throws(() => PAL.ask(s), /match the fonts first.*gold reel.*lime reel/); assert.ok(PAL.ask(s, { noFonts: true }).palettes.length, 'a reel whose words cannot be matched does not stop them');
    for (const r of q) writeFileSync(join(r.out, 'fonts.json'), JSON.stringify({ roles: { hero: { font: 'anton', match: 'matched', fill: ['#f0b840'], caps: true } }, words: [{ t: 0.5, box, text: 'GOOD', role: 'hero' }], near: ['marker'] }));
    const fonts = await FM.card(s), a = PAL.ask(s, { fonts }); assert.match(fonts.fonts, /^Anton/); assert.match(a.text, /^These are your title fonts\. Keep them or swap them, then pick your colors\.\n\nTitle fonts: Anton[\s\S]*Which colors for your titles\?/);
  });
  await t('the color runs down the letters of the gold reel, and the swatch and the title have the same run', () => {
    if (!FF || !CV) return skip('no ffmpeg or no Python with OpenCV to read the letters'); const p = PAL.list(state())[0], run = p.fills['#f0b840']; assert.ok(run && run.length === 2, JSON.stringify(p)); const [a, b] = run.map(c => parseInt(c.slice(3, 5), 16)); assert.ok(a > b + 30, `light at the top, deep at the foot: ${run}`); assert.ok(existsSync(join(q[0].out, 'title-fills.json')), 'read once');
    const s = state(); PAL.ask(s); PAL.answer(s, { pick: 1, from: 'ui' }); const args = C.compose(s).args; assert.strictEqual(args[args.indexOf('--title-colors') + 1], '#f0b840,#ffffff,#e8462a'); assert.deepStrictEqual(JSON.parse(args[args.indexOf('--title-roles') + 1]).fills, p.fills);
    if (!CHROME) { left('no Chrome to draw the title'); return; } const d = join(work, 'title'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ in: 0, out: 2 }] })); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, fonts: 'anton', titleEntrance: 'none', titleFlicker: false, lockup: { heroColor: '#f0b840', partnerColor: '#ffffff' }, titleRoles: { fills: p.fills }, flips: [{ mode: 7, phrase: true, start: 0, end: 2, text: 'GOOD', key: 'GOOD' }] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '2', '1'], { cwd: d, stdio: 'pipe', env: { ...process.env, FRAMECHECK: '1' } }); const w = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words[0], px = f => JSON.parse(execFileSync(PY, ['-c', `import sys,json,numpy as np
from PIL import Image
im=np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(int); x,y,w,h=[float(v) for v in sys.argv[2:6]]; H,W=im.shape[:2]; r=im[int((y+h*float(sys.argv[6]))*H), int(x*W):int((x+w)*W)]; r=r[r[:,3]>250]; print(json.dumps([int(v) for v in np.median(r,axis=0)[:3]]))`, join(d, 'stills', 't1.00.png'), ...w.box.map(String), String(f)], { encoding: 'utf8' }));
    const top = px(0.12), foot = px(0.88), want = run.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))); for (const [got, c] of [[top, want[0]], [foot, want[1]]]) assert.ok(got.every((v, i) => Math.abs(v - c[i]) < 24), `${got} is not ${c}`);
    assert.strictEqual(w.color, '#f0b840', 'checks read the one color it is named by');
  });
  await t('a color they are over is remembered, and never offered again, also in the next video, until they ask for it', () => {
    const H = TASTE.hear, outs = { "not sure on colors, I'm kinda over lime, show me some": ['lime'], 'no red please': ['red'], 'I hate purple and pink': ['purple', 'pink'], 'anything but orange': ['orange'], 'the red over gold looks great now': [], 'lay the red word across the gold one': [], 'no red dot in the corner': [], 'use lime': [],
      // a color is only over when it stands for itself: these are things, and one wrong guess would be kept for every video
      'no white outline on the text': [], 'no black bars please': [], 'no blue is fine': [], 'do it without the white background': [], 'drop the black shadow': [], 'I do not want red text': ['red'], 'no lime in the titles': ['lime'], 'no more green': ['green'], "I don't like the gold, too flashy": ['gold'] };
    for (const [text, out] of Object.entries(outs)) assert.deepStrictEqual(H(text).out, out, text); assert.deepStrictEqual([H('use lime').back, H("don't use lime").back], [['lime'], []]);
    const s = state(); C.applyPatch(s, { say: "not sure on colors, I'm kinda over lime, show me some options", from: 'ui', toAgent: true }); assert.deepStrictEqual(TASTE.words(), ['lime']); assert.match(MEM.indexText(), /Never offer lime for titles or graphics: they said "I'm kinda over lime"/, 'every agent reads it first');
    const L = PAL.list(state()), has = c => L.some(p => [p.key, p.accent, p.small].some(x => x && PAL.nameOf(x) === c)); assert.ok(L.length >= 4 && !has('lime'), JSON.stringify(L.map(p => p.name))); assert.ok(L.some(p => p.from === 'lime reel' && PAL.nameOf(p.key) === 'red'), 'the rest of that reel is still there'); assert.strictEqual(new Set(L.map(p => p.name)).size, L.length, 'each has its own name');
    C.applyPatch(s, { say: 'ok use lime after all', from: 'ui', toAgent: true }); assert.deepStrictEqual(TASTE.words(), []); assert.ok(PAL.list(state()).some(p => PAL.nameOf(p.key) === 'lime'));
    // "no white titles": the big words are never white, and there is still something to choose from, with small words people can read
    C.applyPatch(s, { say: 'no white titles please', from: 'ui', toAgent: true }); const W = PAL.list(state()); assert.ok(W.length >= 2 && W.every(p => PAL.nameOf(p.key) !== 'white'), JSON.stringify(W.map(p => p.name))); C.applyPatch(s, { say: 'use white again', from: 'ui', toAgent: true }); assert.deepStrictEqual(TASTE.words(), []);
  });
  await t('colors from their own footage: the strong ones, and no skin or grey', () => {
    if (!FF) return skip('no ffmpeg'); const clip = (name, c) => { const f = join(work, name); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${c}:s=90x160:d=4`, '-pix_fmt', 'yuv420p', f]); return f; };
    const sky = footageColors([clip('sky.mp4', '0x1f7ae0')]); assert.ok(sky.length === 1 && ['blue', 'sky blue'].includes(PAL.nameOf(sky[0])), sky.join()); assert.deepStrictEqual([footageColors([clip('skin.mp4', '0xc68a6a')]), footageColors([clip('wall.mp4', '0x777777')])], [[], []]);
  });
  await t('their answer: a click on the page, or the number or their own colors with the message that says so', () => {
    const s = state(), say = (id, ms) => ({ id, role: 'user', from: 'ui', text: 'the first', at: new Date(Date.now() + ms).toISOString() }); s.chat = [say(1, -60e3), say(2, 2000)]; assert.throws(() => PAL.answer(s, { pick: 1, message: 2, from: 'agent' }), /show them the swatches first/);
    const a = PAL.ask(s); assert.ok(/1\. Gold, red-orange brush and white \(gold reel\)\n/.test(a.text) && /tell me your own/.test(a.text) && !/#[0-9a-f]{6}/i.test(a.text), 'names, and no codes: ' + a.text); C.applyPatch(s, {});
    for (const message of [undefined, 1]) assert.throws(() => PAL.answer(s, { pick: 1, message, from: 'agent' }), /message/i); assert.throws(() => PAL.answer(s, { pick: 9, message: 2, from: 'agent' }), /no palette 9/); assert.strictEqual(C.needsColorOk(s.reference), true);
    PAL.answer(s, { pick: 2, message: 2, from: 'agent' }); assert.deepStrictEqual([s.reference.colors.key, s.reference.colors.accent, s.reference.colors.message, C.needsColorOk(s.reference)], ['#d1fc00', '#b50004', 2, false]);
    PAL.answer(s, { pick: { key: '#0000ff', small: '#ffffff', accent: '#ff0000', sub: '#a8f0d0' }, message: 2, from: 'agent' }); assert.deepStrictEqual([s.reference.colors.key, s.reference.colors.sub, s.reference.colors.fills], ['#0000ff', '#a8f0d0', undefined]);
  });
  await t('Studio posts the swatches in the chat, and no draft starts before a pick', async () => {
    const job = 'pal-' + process.pid; mkdirSync(SD, { recursive: true }); writeFileSync(join(SD, 'state.json'), JSON.stringify({ ...state(), job, clips: 'clips' }));
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_PREVIEWS: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '' } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
      const req = async (p, body, h = {}) => { const r = await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
      let d = await req('/api/draft', {}); assert.ok(d.status === 409 && /studio_color_pick/.test(d.j.error), JSON.stringify(d.j).slice(0, 300)); d = await req('/api/color-pick', {}); assert.strictEqual(d.status, 200, JSON.stringify(d.j)); const m = C.load().chat.filter(x => x.role === 'assistant').pop(); assert.ok(m.palettes.length >= 2 && /^Anton/.test(m.fonts.fonts) && /Which colors for your titles/.test(m.text), 'the page draws the swatches and the fonts from the one message');
      assert.ok((await req('/api/color-pick', { pick: 2 })).status >= 400, 'an agent needs their message'); d = await req('/api/color-pick', { pick: 2 }, { 'x-studio-page': '1' }); assert.strictEqual(d.status, 200, JSON.stringify(d.j)); assert.strictEqual(C.load().reference.colors.key, '#d1fc00'); d = await req('/api/draft', {}); assert.ok(!/Waiting for the colors/.test(d.j.error || ''), JSON.stringify(d.j).slice(0, 200));
    } finally { srv.kill(); rmSync(join(ROOT, 'jobs', job), { recursive: true, force: true }); }
  });
  console.log(`\n${n} palette tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
