// Font pairs: the library (kit/fonts/faces.json), which pair a video gets and why (kit/font-pairs.mjs, kit/studio/font-match.mjs), the question in the
// chat with the picture of it, and the rules a draft holds to: two fonts and one accent, sizes by role, three words of script at most.
// Run: node tests/font-pairs.test.mjs   (parts need ffmpeg, Chrome and Python with OpenCV; each says so and skips without them)
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), FONTS = join(KIT, 'fonts'), work = mkdtempSync(join(tmpdir(), 'pairs-')), SD = join(work, 'studio'); Object.assign(process.env, { STUDIO_DIR: SD, STUDIO_TX_SIGNOFF: '1' });
const C = await import('../kit/studio/core.mjs'), FM = await import('../kit/studio/font-match.mjs'), FP = await import('../kit/font-pairs.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), { fetchFont, addFonts } = await import('../kit/font-fetch.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
const require = createRequire(import.meta.url), R = require('../kit/rules.cjs'), WE = require('../kit/word-edits.cjs'), USE = require('../kit/effect-use.cjs'), L = FP.library(), F = L.faces, P = Object.entries(L.pairs);
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0; let CHROME = false; try { CHROME = existsSync(findChrome()); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = w => { console.log('skip: ' + w); return 'skip'; };
const lines = (...said) => said.map((s, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said: s })), JOB = `pairs-${process.pid}`, video = o => Object.assign(C.defaultState(), { job: JOB }, o);

try {
  await t('the library: every font has its roles, moods and license, and the numbers are what its letters measure', () => {
    for (const [id, f] of Object.entries(F)) {
      // a font somebody fetched for a video (kit/fonts/local, never committed) has its file and its license there, its roles, and when and where to use it. It is in no pair of ours
      const slug = f.family.toLowerCase().replace(/ /g, ''), own = /^local\//.test(f.file), lic = join(FONTS, own ? 'local' : '', f.license === 'OFL-1.1' ? `OFL-${slug}.txt` : `LICENSE-${slug}.txt`);
      assert.ok(existsSync(join(FONTS, f.file)) && (f.license === 'OFL-1.1' ? /SIL Open Font License/i : /Apache License/i).test(readFileSync(lic, 'utf8')), `${id}: its file and its license`); if (own) { assert.ok(f.roles.length && f.roles.every(r => R.FONT_ROLES.includes(r)), id); assert.deepStrictEqual(USE.useErrs(USE.useOf('fontFace:' + id)), [], `${id}: when and where to use it`); continue; }
      assert.ok(f.roles.length && f.roles.every(r => R.FONT_ROLES.includes(r)) && f.moods.length && f.pairs.length && f.pairs.every(x => F[x]), id); if (R.SCRIPT.test(f.kind)) assert.deepStrictEqual(f.roles, ['accent'], `${id}: a script is only ever the accent`);
    }
    if (!CV) return skip('no Python with OpenCV to measure the letters'); const T = JSON.parse(execFileSync(PY, [join(KIT, 'title_fonts.py'), '--measure', 'all'], { encoding: 'utf8' }));
    for (const [id, f] of Object.entries(F)) for (const k of ['weight', 'width', 'slant']) assert.ok(Math.abs(T[id][k] - f.traits[k]) < 0.04, `${id} ${k}: ${f.traits[k]} in the library, ${T[id][k]} measured (npm run fonts:library)`);
  });

  await t('with equal topic scores the selected study supplies a companion family', () => {
    const id = FP.forVideo('', { studyFonts: ['Permanent Marker'] })[0];
    assert.ok(Object.values(FP.rolesOf(FP.library().pairs[id])).some(face => F[face].family === 'Permanent Marker'));
  });

  await t('every named pair: two fonts and one accent that differ in two things at least, and the reason in one plain line', () => {
    for (const [id, p] of P) {
      const fam = k => F[p[k]].family; assert.ok(new Set([fam('hero'), fam('sub'), fam('small')]).size <= 2, id); assert.deepStrictEqual(R.fontRules(FP.rolesOf(p)).log, [], id); for (const k of R.FONT_ROLES) assert.ok(F[p[k]].roles.includes(k), `${id}: ${p[k]} is no ${k}`);
      assert.ok(FP.differ(F[p.hero], F[p.accent]).length > 1 || fam('hero') === fam('accent'), `${id}: they look alike`); assert.ok(F[p.accent].traits.weight >= 0.09, `${id}: too thin for a phone`);
      for (const k of ['why', 'when', 'where', 'avoid']) assert.ok(p[k].length > 15 && p[k].length < 190 && !/[–—]/.test(p[k]), `${id} ${k}`);
    }
    // a pair nobody named gets its reason from what the letters measure
    assert.match(FP.whyOf(F.anton, F['kristi']), /^Heavy, straight, clean letters with a light, slanted, handwritten word/); assert.match(FP.whyOf(F.playfair, F['playfair-italic']), /one family/); assert.match(FP.whyOf(F.anton, F.oswald), /close to each other/);
  });

  await t('with no reel the pair comes from what is said, its point and the kind of video', () => {
    const top = (said, o) => FP.forVideo(said, o)[0];
    for (const [said, id, o] of [['Two weeks in the mountains hunting elk with a bow', 'rugged'], ['The best affordable microphone for content creation', 'torn-brush'], ['Most people lose money on taxes', 'loud-and-clear'], ['I used to think creativity is something you are born with', 'hand-drawn'], ['So this is what we did', 'shop-sign', { point: 'get people into my barber shop' }], ['So this is what we did', 'bulletin', { type: 'news' }]]) assert.strictEqual(top(said, o), id, said);
    for (const type of require('../kit/brain.cjs').TYPES) assert.ok(top('', { type }), type);
  });

  process.env.STUDIO_MODE = 'gated'; // The legacy planner automatically chooses the title pair.
  await t('the planner sets it by itself, says why, and never goes over what a person chose', () => {
    const elk = lines('I spent two weeks hunting elk in the mountains.', 'Comment dunes and I will send you the map.'), s = video(); let p = BP.plan(s, elk);
    assert.deepStrictEqual([p.fonts.pair, s.fontPair], ['rugged', { id: 'rugged', by: 'studio' }]); assert.match(p.tellThem, /^Titles in Oswald \+ Protest Revolution\. .*trail sign/); assert.ok(p.read[0].endsWith('font-pairing.md') && existsSync(join(ROOT, p.read[0])), 'the rules are read with every plan');
    const at = (x, k) => { const a = C.compose(x).args, i = a.indexOf(k); return i < 0 ? null : a[i + 1]; }; assert.strictEqual(at(s, '--font-roles'), 'hero=oswald,small=oswald-medium,accent=protest-revolution,sub=oswald-medium'); assert.deepStrictEqual(JSON.parse(at(s, '--title-roles')), { caps: ['hero', 'accent', 'sub'] });
    BP.plan(s, lines('My coffee shop has a new recipe.')); assert.strictEqual(s.fontPair.id, 'rugged', 'another script does not change what they have seen');
    // the agent's own choice, the person's, and a change of mind
    assert.deepStrictEqual(C.applyPatch(s, { fontPair: 'street', from: 'Claude' }).errs, []); assert.match(at(s, '--font-roles'), /league-gothic/); assert.match(C.applyPatch(s, { fontPair: 'comic' }).errs[0], /no pair comic \(.*rugged/); C.applyPatch(s, { fontPair: null }); assert.strictEqual(at(s, '--font-roles'), null);
    const own = video(); C.applyPatch(own, { picks: { 'font:druk': 'allow' }, from: 'ui' }); BP.plan(own, elk); assert.deepStrictEqual([own.fontPair, at(own, '--fonts'), at(own, '--font-roles')], [undefined, 'druk', null], 'fonts they picked'); const look = video(); C.applyPatch(look, { pack: 'magazine', from: 'ui' }); BP.plan(look, elk); assert.strictEqual(look.fontPair, undefined, 'the fonts of a Look they picked');
    const later = video(); BP.plan(later, elk); assert.match(at(later, '--font-roles'), /oswald/); C.applyPatch(later, { pack: 'magazine', from: 'ui' }); assert.strictEqual(at(later, '--font-roles'), null, 'also one they pick after the plan');
  });

  delete process.env.STUDIO_MODE;
  await t('a script is for three words, and a video has two fonts and one accent: put right, and said', () => {
    const s = video(), set = fontRoles => { const r = C.applyPatch(s, { fontRoles }); assert.deepStrictEqual(r.errs, [], 'an older style is never refused'); return [s.fontRoles, r.log.slice(1).join()]; };
    let [roles, say] = set({ hero: 'anton', small: 'caveat-brush' }); assert.deepStrictEqual(roles, { hero: 'anton' }); assert.match(say, /Caveat Brush is a brush, for one to three words/);
    [roles, say] = set({ hero: 'anton', sub: 'oswald', small: 'inter-tight' }); assert.deepStrictEqual(roles, { hero: 'anton', sub: 'inter-tight', small: 'inter-tight' }); assert.match(say, /three fonts, and a video has two and one accent/); assert.strictEqual(set({ hero: 'anton', sub: 'oswald', accent: 'knewave' })[1], '');
    // single words of a title
    const said = 'this is how it really works'.split(' ').map((word, i) => ({ start: i * 0.3, end: i * 0.3 + 0.25, word })), font = (word, id) => { const v = WE.validate({ titles: [{ say: 'this is how it really works', words: [{ word, font: id }] }] }), c = { flips: [] }, log = []; assert.deepStrictEqual(v.errs, []); WE.applyCaptions(c, v.edits, said, log); return [c.flips[0].each[0].font, log.some(x => /^WARNING.*one to three words/.test(x))]; };
    assert.deepStrictEqual([font('this is how it', 'rock-salt'), font('how it', 'rock-salt'), font('this is how it', 'anton')], [[undefined, true], ['rock-salt', false], ['anton', false]]);
    // a font among the effects of a reel stays out of the way of a pair
    Object.assign(s, { fontRoles: { accent: 'kristi', small: 'inter-tight' }, fontPair: { id: 'rugged', by: 'you' } }); s.reference.effects = { fonts: { accent: 'kristi' } }; assert.deepStrictEqual([C.fontsNow(s).accent, C.fontsNow(s).small], ['protest-revolution', 'inter-tight']);
  });

  await t('whatever the words are, the sizes stay in their range, and only the line that lies on another one has no room', () => {
    const LU = require('../kit/brush-title.cjs'), S = R.titleSizes(), word = (w, o) => ({ w, asc: 72, desc: 2, cap: 72, caps: true, ...o });
    // a brush line stays inside the key word (Loop 4d: DOES A ran out past JOB), so one far wider than it is smaller than the range rather than wider
    for (const w of [60, 300, 900, 2400]) for (const tall of [90, 250]) { const z = LU.fit(S, { tall, wide: 700, over: word(w), under: word(w) }), k = (z.over * 74) / 100 / tall, u = (z.under * 74) / 100 / tall, one = LU.fit(S, { tall, wide: 700, over: word(w) }).over, two = (one * 74) / 100 / tall, inside = (one * w) / 100 <= 700 * 1.04 + 1e-6;
      assert.ok(inside && (two >= S.accent[0] || (one * w) / 100 >= 700 * 1.04 - 1e-6) && two <= S.accent[1] + 1e-9 && u <= S.sub[1], `${w} ${tall}: ${two} ${u}`);
      // across the middle only a brush word long enough to span most of the key word there (AFFORDABLE across GOOD): it is thinner, so it covers no more of it
      if (z.mid) assert.ok(k <= S.reach + 0.05 && (z.over * w) / 100 <= 700 * 1.04 + 1e-6, `across the middle it is thinner, so it covers no more of the key word, and stays inside it: ${k}`); else assert.strictEqual(z.over, one, `a short one with a line after it lies on the foot as one alone does: ${w} ${tall}`); }
    const l = (asc, desc = 0) => ({ asc, desc }), at = (ls, key, over, apart = true) => ls.map((_, i) => LU.room(S, ls, key, over, i, apart)); assert.deepStrictEqual(at([l(70), l(200)], [false, true], -1), [null, null], 'a title with no word laid over it');
    const [a] = at([l(200), l(120)], [true, false], 1); assert.ok(a === -200 * S.reach && a <= -60 && a >= -100, 'over the lower part of the key word, as the reels have it, never over its middle'); const three = at([l(200), l(104), l(60)], [true, false, false], 1), same = at([l(200), l(104), l(60)], [true, false, false], 1, false); assert.ok(three[0] < 0 && same[1] > three[1], 'a line in the color of the key word stands clear of it'); assert.deepStrictEqual(at([l(50), l(120), l(200)], [false, false, true], 1), [null, -200 * S.reach, null], 'said before the key word');
  });

  await t('on the video: the accent alone is 50 to 80 percent as tall as the big word and lies on its lower part, with a line under them it crosses the middle and is thinner, it never covers more than the reels do, the line under it is 25 to 35 percent, and no letter is stretched', () => {
    if (!CHROME) return skip('no Chrome to draw the titles'); const T = (start, text, o) => ({ start, end: start + 1.5, mode: 7, phrase: true, text, key: text.split('|')[0], stack: 'italic-over', ...o }), [a0, a1] = L.sizes.accent, [b0, b1] = L.sizes.sub;
    for (const id of ['torn-brush', 'team-shirt', 'magazine']) {
      const d = join(work, id), p = L.pairs[id], texts = ['GOOD|AFFORDABLE|MICROPHONE', 'CONTENT|CREATION', 'YES|UNBELIEVABLE', 'SUCCESS|NOW']; mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
      // the last one: a key of four words asked for in the accent font, and single words in fonts of their own
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ fonts: 'anton', fontRoles: FP.rolesOf(p), titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, flips: [...texts.map((x, i) => T(i * 1.5, x, { each: [{ i: 1, n: 1, size: 'huge' }] })), T(6, 'nobody tells you this|ever', { key: 'nobody tells you this', keyFont: 'accent', stack: undefined, build: 'word', each: [{ i: 4, n: 1, font: 'chewy' }] })] }) + ';\n');
      const log = spawnSync(process.execPath, [join(KIT, 'render.mjs'), '7.5', '1.2,7.2'], { cwd: d, encoding: 'utf8', env: { ...process.env, THEME: 'neutral', FRAMECHECK: '1' } }), W = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words, B = w => W.find(x => x.w === w).box.map((v, i) => v * (i % 2 ? 1920 : 1080));
      for (const x of texts) { const [h, a, s] = x.split('|').map(w => w && B(w)), k = a[3] / h[3], mid = h[1] + h[3] / 2, R0 = L.sizes.reach, cover = (Math.min(h[1] + h[3], a[1] + a[3]) - Math.max(h[1], a[1])) / h[3];
        if (x === 'YES|UNBELIEVABLE') { assert.ok(a[2] <= h[2] * 1.12 + 2, `${id} ${x}: a brush word far longer than the big word stays inside it (${Math.round((a[2] / h[2]) * 100)} percent), the gate says it is too thin if it is`); continue; }
        assert.ok(cover > R0 - 0.12 && cover < R0 + 0.09, `${id} ${x}: it covers ${cover.toFixed(2)} of the big word`);
        if (s) { assert.ok((k > R0 - 0.08 || a[2] >= h[2] * 1.0) && k < R0 + 0.09 && a[1] < mid && a[1] + a[3] > mid, `${id} ${x}: ${k.toFixed(2)}`); assert.ok(s[3] / h[3] > b0 - 0.02 && s[3] / h[3] < b1 + 0.01, `${id} ${x}: ${(s[3] / h[3]).toFixed(2)}`); } else assert.ok(k > a0 - 0.03 && k < a1 + 0.01 && a[1] > mid - 0.06 * h[3], `${id} ${x}: ${k.toFixed(2)}`); }
      // what the brush gate says of a long word over a short one (too thin, so a person gives that title another key word) is its job; nothing else is flagged
      const fl = JSON.parse(readFileSync(join(d, 'textflags.json'), 'utf8')).flags; assert.deepStrictEqual(fl.filter(f => !(f.check === 'brush' && /strokes of the brush word|percent as wide as/.test(f.what))), [], 'nothing stretched, cut off or on the face'); assert.match(log.stderr, /a word in Chewy is in .*two fonts and one accent/, log.stderr.slice(0, 300));
      const font = execFileSync(process.execPath, ['-e', `import('playwright-core').then(async({chromium})=>{const b=await chromium.launch({executablePath:${JSON.stringify(findChrome())},args:['--no-sandbox']}),p=await b.newPage();await p.goto('file://${join(d, 'overlay.html')}');await p.waitForFunction(()=>window.__ready===true);console.log(await p.evaluate(()=>{const l=[],P=CanvasRenderingContext2D.prototype,f=P.fillText;P.fillText=function(s,...a){if(/nobody/i.test(s))l.push(this.font);return f.call(this,s,...a)};window.seek(7.2);return l.join()}));await b.close()})`], { encoding: 'utf8', cwd: ROOT });
      assert.ok(font.includes(F[p.hero].family) && !font.includes(`px "${F[p.accent].family}"`) || F[p.hero].family === F[p.accent].family, `four words are no script: ${font.slice(0, 200)}`);
    }
  });

  // a matched reel: gold letters with a torn red brush over them, and a line under them
  const reel = (id, title, roles, words) => { const out = join(work, title.replace(/ /g, '-')), fonts = join(out, 'fonts'); mkdirSync(fonts, { recursive: true }); writeFileSync(join(out, 'Reel.md'), `---\nname: ${title}\n---\n# ${title}\n\n## Brand kit\n\n- colors: #f0b840, #e8462a\n\n## Style\n\n- title-key-color: #f0b840\n\n## Titles\n\n\`\`\`reel-titles\n#01 0-2 | layer front | text GOOD\n\`\`\`\n`);
    if (FF) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=0x223344:s=540x960', '-frames:v', '1', join(fonts, '0.500.png')]);
    writeFileSync(join(out, 'fonts.json'), JSON.stringify({ roles, words, near: ['torn-brush', 'marker', 'rugged', 'street'], picture: null })); return { id, out, file: join(out, 'x.mp4'), status: 'ready', title }; };
  const W = [['GOOD', 'hero', [0.1, 0.1, 0.8, 0.14]], ['AFFORDABLE', 'accent', [0.08, 0.15, 0.84, 0.06]], ['MICROPHONE', 'sub', [0.3, 0.22, 0.4, 0.03]]].map(([text, role, box]) => ({ t: 0.5, text, role, box })), gold = { hero: { font: 'alumni-sans', match: 'matched', fill: ['#f6c45a', '#caa04a', '#bc9645'], caps: true, over: true }, accent: { font: 'protest-revolution', match: 'close', fill: ['#dc5639'], caps: true }, sub: { font: 'alumni-sans', match: 'matched', fill: ['#e2ecda'], caps: true } };

  process.env.STUDIO_MODE = 'gated'; // The legacy palette question proposes fonts for confirmation.
  await t('the question in the chat: the fonts as a picture with one line of why and the swatches, others to swap them for, and a click changes the next draft', async () => {
    const q = [reel(1, 'wide reel', { hero: { font: 'anybody-wide', match: 'matched', fill: ['#d1fc00'], caps: true }, accent: { font: 'kristi', match: 'close', fill: ['#ffffff'], caps: true } }, W.slice(0, 2)), reel(2, 'gold reel', gold, W)], s = video({ clips: 'clips' });
    Object.assign(s.reference, { mode: 'look', status: 'ready', active: 1, queue: q, out: q[0].out, file: q[0].file, extracted: { colors: [{ hex: '#f0b840', role: 'key words' }, { hex: '#ffffff', role: 'small words' }] } });
    assert.strictEqual(FM.pairOf(s).id, 'reel:gold-reel-x-mp4', 'the reel that lays its brush on the big word shows a pair, also when another one leads'); mkdirSync(SD, { recursive: true }); writeFileSync(join(SD, 'state.json'), JSON.stringify(s));
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_PREVIEWS: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '' } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
      const req = async (body, ui) => { const r = await fetch(url + '/api/color-pick', { method: 'POST', headers: { 'content-type': 'application/json', ...(ui ? { 'x-studio-page': '1' } : {}) }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
      const a = await req({}); assert.strictEqual(a.status, 200, JSON.stringify(a.j)); const msg = () => C.load().chat.find(m => m.fonts), m = msg(), f = m.fonts;
      assert.deepStrictEqual([f.fonts, f.swaps[0].id, f.swaps.length], ['Alumni Sans + Protest Revolution', 'reel:wide-reel-x-mp4', 3]); assert.match(f.why, /torn brush leans/); assert.ok(m.palettes.length && /Keep them or swap them, then pick your colors/.test(m.text.split('\n')[0]) && m.text.includes(f.why), m.text);
      // the pairs to swap for are called what people can say back: the reel one is from, or the name of the pair. Never an id (Loop 4c: "reel:studio-video-...-mp4")
      const or = m.text.split('\n').find(l => l.startsWith('Or: ')), called = [...or.matchAll(/\(([^)]*)\)/g)].map(x => x[1]); assert.deepStrictEqual(called, f.swaps.map(x => (x.from ? `from ${x.from}` : x.name)), or); assert.ok(called[0] === 'from wide reel' && !f.swaps.some(x => called.includes(x.id)) && !/reel:|-mp4/.test(m.text), or);
      // and by that name it is chosen, when they answer in words
      const pick = id => { const x = JSON.parse(JSON.stringify(s)), r = FM.choose(x, id, 'you'); return r.errs.length ? r.errs[0] : x.fontPair.id; };
      assert.deepStrictEqual(['from wide reel', 'Wide Reel', 'Trail map', 'oswald + protest revolution', 'rugged'].map(pick), ['reel:wide-reel-x-mp4', 'reel:wide-reel-x-mp4', 'rugged', 'rugged', 'rugged']); assert.match(pick('comic'), /no pair comic \(.*rugged/);
      if (CV && FF) for (const p of [f.picture, f.swaps[1].picture]) assert.ok(readFileSync(p.startsWith('/') ? p : join(ROOT, p)).length > 5000, p); else left('no ffmpeg or no Python with OpenCV for the pictures of the pairs');
      assert.ok((await req({ fonts: 'marker' })).status >= 400, 'an agent needs their message'); const b = await req({ fonts: 'marker' }, true); assert.strictEqual(b.status, 200, JSON.stringify(b.j)); const now = C.load();
      assert.deepStrictEqual([now.fontPair, msg().fonts.fonts], [{ id: 'marker', by: 'you' }, 'Anton + Permanent Marker + Barlow Condensed']); assert.match(C.fontRolesArg(now), /hero=anton.*accent=permanent-marker/); assert.ok(now.chat.some(x => x.role === 'user' && x.to === 'agent' && /for the titles/.test(x.text)), 'the agent hears it'); assert.ok(f.picture !== msg().fonts.picture || !CV, 'a new picture');
    } finally { srv.kill(); }
  });

  delete process.env.STUDIO_MODE;
  await t('one more open font: only with a license Studio may pass on, and never anything else', async () => {
    const meta = 'name: "Test Face"\ncategory: "SANS_SERIF"\nfonts {\n  style: "normal"\n  weight: 400\n  filename: "TestFace-Regular.ttf"\n}\n', ttf = readFileSync(join(FONTS, 'Anton-Regular.ttf')), ask = [];
    const net = o => async (url, kind) => { ask.push(url); const k = url.split('/').pop(), b = o[k]; if (b === undefined || (o.folder && !url.includes(`/${o.folder}/`))) throw new Error(`404 for ${url}`); return { body: Buffer.from(b) }; }, dir = join(work, 'fetched'), ok = { folder: 'apache', 'METADATA.pb': meta, 'LICENSE.txt': 'Apache License\n Version 2.0, January 2004', 'TestFace-Regular.ttf': ttf };
    await assert.rejects(fetchFont('Test Face', { dir, get: net({}) }), /no open font called Test Face/); await assert.rejects(fetchFont('Test Face', { dir, get: net({ ...ok, 'LICENSE.txt': 'All rights reserved' }) }), /license file is not the one/); await assert.rejects(fetchFont('Test Face', { dir, get: net({ ...ok, 'TestFace-Regular.ttf': 'MZ not a font' }) }), /no font/); for (const x of ['../../etc', 'a/b', '']) await assert.rejects(fetchFont(x, { dir, get: net(ok) }), /the name of one font/);
    assert.ok(!existsSync(dir), 'nothing is kept of what was refused'); assert.ok(ask.every(u => u.startsWith('https://raw.githubusercontent.com/google/fonts/main/')), 'one place to ask');
    if (!CV) return skip('no Python with OpenCV to measure a fetched font'); const x = await fetchFont('Test Face', { dir, get: net(ok) }); assert.deepStrictEqual([x.id, x.face.kind, x.face.license, existsSync(join(dir, 'LICENSE-testface.txt'))], ['test-face', 'condensed', 'Apache-2.0', true]);
    // it is kept with the reel it was fetched for, and the list of picks says when and where to use it from that (kit/effect-use.cjs)
    await addFonts(['Test Face'], { dir, get: net(ok), for: 'DgX1p06g24W' }); const kept = JSON.parse(readFileSync(join(dir, 'faces.json'), 'utf8')).faces['test-face'], use = USE.fetchedUse({ ...kept, file: 'local/TestFace-Regular.ttf' });
    assert.strictEqual(kept.for, 'DgX1p06g24W'); assert.deepStrictEqual(USE.useErrs(use), []); assert.match(use.when, /^As hero or sub, .*Test Face \(condensed\).*Fetched for the reel DgX1p06g24W\.$/);
  });
  console.log(`\n${n} font pair tests passed`);
} finally { for (const d of [work, join(ROOT, 'jobs', JOB)]) rmSync(d, { recursive: true, force: true }); }
