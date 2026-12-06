// Plan fidelity (kit/plan-fidelity): the storyboard and the render follow what script sense planned for each line, and a drift fails (owner, 2026-12-05 13:49).
// The drifts of lap2 and lap3 are replayed on a script that is no ad (a bakery), each must fail, and the faithful board must pass: the hero small and low on
// the chest, the list small in a corner with a lead-in over it, the captions gone, the name hero in small letters with a second copy, "BREAD." with its full
// stop, a page on the split shown as a slice of its middle, a push-in nobody asked for, a planned element no still shows, and a redraft nobody saw.
// The last two tests draw the planner's own plan and a drifted one with the render's page (Chrome), so the check is held to what Studio really draws.
// Run: node tests/plan-fidelity.test.mjs   (part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), require = createRequire(import.meta.url);
const PF = require('../kit/plan-fidelity/index.cjs'), DR = require('../kit/plan-fidelity/drawn.cjs'), N = require('../kit/names.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const work = mkdtempSync(join(tmpdir(), 'plan-fidelity-'));
const face = { x0: 380, y0: 760, x1: 700, y1: 1140 };
// the planned lines of the bakery script, as place() puts them on the reel clock
const L = [
  { n: 1, a: 0.3, b: 2.9, said: 'Most bakers knead their dough for ten minutes.', cls: 'hook', hero: ['ten', 'minutes'], titled: true, where: 'above', captions: true, want: ['most', 'bakers', 'knead', 'dough', 'ten', 'minutes'], capsHero: true },
  { n: 2, a: 3.3, b: 5.2, said: 'Flour, water, salt and time.', cls: 'list', hero: ['Flour', 'water', 'salt'], items: ['Flour', 'water', 'time'], titled: true, where: 'any', captions: true, want: ['flour', 'water', 'salt', 'time'], capsHero: true },
  { n: 3, a: 5.6, b: 7.6, said: 'Crustly is our sourdough starter kit.', cls: 'name', hero: ['Crustly'], titled: true, where: 'above', captions: true, want: ['crustly', 'sourdough', 'starter', 'kit'], capsHero: true },
  { n: 4, a: 8.0, b: 9.0, said: 'Comment BREAD.', cls: 'cta', hero: ['BREAD'], titled: true, where: 'any', captions: false, want: ['comment', 'bread'], capsHero: true },
];
const q = (w, x, y, w0, h, o = {}) => ({ w, box: { x, y, w: w0, h }, kind: 'title', el: o.el || 'e-' + w, alpha: 1, ...o });
// what the frames show, frame by frame: [t, [words]]
const run = (frames, lines = L) => { const ob = DR.observe(lines); for (const [t0, words] of frames) ob.frame(Math.round(t0 * 24), t0, words, face); return DR.judge(lines, ob.obs); };
const faithful = [
  [2.6, [q('for', 470, 240, 120, 50, { el: 'h' }), q('TEN', 200, 320, 260, 190, { el: 'h' }), q('MINUTES', 480, 320, 400, 190, { el: 'h' }), q('Most', 100, 1500, 90, 40, { kind: 'caption' }), q('bakers', 200, 1500, 120, 40, { kind: 'caption' }), q('knead', 330, 1500, 120, 40, { kind: 'caption' }), q('dough', 460, 1500, 120, 40, { kind: 'caption' })]],
  [5.0, [q('FLOUR', 200, 120, 680, 220, { el: 'l' }), q('WATER', 170, 360, 740, 220, { el: 'l' }), q('SALT', 120, 600, 300, 130, { el: 'l' }), q('AND', 430, 600, 260, 130, { el: 'l' }), q('TIME', 700, 600, 300, 130, { el: 'l' })]],
  [7.3, [q('CRUSTLY', 220, 420, 640, 170, { el: 'c' }), q('is', 300, 610, 40, 50, { el: 'c' }), q('sourdough', 350, 610, 200, 50, { el: 'c' }), q('starter', 560, 610, 140, 50, { el: 'c' }), q('kit', 710, 610, 60, 50, { el: 'c' })]],
  [8.8, [q('Comment', 340, 260, 400, 70, { el: 'k' }), q('BREAD', 220, 340, 640, 190, { el: 'k' })]],
];

try {
  await t('the faithful board passes: the hero big above the head, the list a list that fills its area, every line with its words', () => assert.deepStrictEqual(run(faithful), []));
  await t('lap2: the hero small and low on the chest, with the lead-in as big as it, fails', () => {
    const f = run([[2.6, [q('Most', 100, 300, 300, 120, { el: 'h' }), q('bakers', 420, 300, 400, 120, { el: 'h' }), q('TEN', 300, 1250, 150, 70, { el: 'h' }), q('MINUTES', 470, 1250, 260, 70, { el: 'h' }), q('knead', 100, 1500, 120, 40, { kind: 'caption' }), q('dough', 260, 1500, 120, 40, { kind: 'caption' })]]], [L[0]]);
    assert.deepStrictEqual(f.map(x => x.drift), ['hero-small', 'hero-low']); assert.match(f[0].what, /^"TEN MINUTES" is drawn 3\.6% of the frame high, no bigger than the words round it/); assert.match(f[1].what, /sits low on the chest/);
  });
  await t('lap2 and lap3: the list small in a corner with a lead-in over it, and a list drawn as one word, fail', () => {
    const corner = run([[5.0, [q('FLOUR', 60, 300, 200, 50, { el: 'l' }), q('WATER', 60, 360, 200, 50, { el: 'l' }), q('TIME', 60, 420, 150, 50, { el: 'l' }), q('salt', 70, 380, 120, 40, { el: 'lead' }), q('and', 300, 1500, 100, 40, { kind: 'caption' })]]], [L[1]]);
    assert.deepStrictEqual(corner.map(x => x.drift), ['list-corner', 'list-overlap']); assert.match(corner[0].what, /small in a corner/); assert.match(corner[1].what, /^"salt" lies over the list/);
    const one = run([[5.0, [q('SALT', 200, 300, 600, 200, { el: 'l' }), q('flour', 100, 1500, 100, 40, { kind: 'caption' }), q('water', 220, 1500, 100, 40, { kind: 'caption' }), q('time', 340, 1500, 100, 40, { kind: 'caption' })]]], [L[1]]);
    assert.deepStrictEqual(one.map(x => x.drift), ['list-not-list']); assert.match(one[0].what, /none of them is on screen as a list/);
  });
  await t('lap2: a line with its words missing from the screen fails; one with them in its title passes', () => {
    assert.deepStrictEqual(run([[7.3, [q('CRUSTLY', 220, 420, 640, 170, { el: 'c' })]]], [L[2]]).map(x => x.drift), ['captions-missing']);
    assert.deepStrictEqual(run([faithful[2]], [L[2]]), []);
  });
  await t('lap3: the name hero in small letters under a caps style, with a second copy above it, and "BREAD." with its full stop, fail', () => {
    const f = run([[7.3, [q('crustly', 380, 300, 300, 60, { el: 'kick' }), q('CRUSTLY', 220, 420, 640, 170, { el: 'c' }), q('sourdough', 350, 610, 200, 50, { el: 'c' }), q('starter', 560, 610, 140, 50, { el: 'c' }), q('kit', 710, 610, 60, 50, { el: 'c' })]]], [L[2]]);
    assert.deepStrictEqual(f.map(x => x.drift), ['hero-case', 'hero-twice']); assert.match(f[0].what, /^"crustly" is drawn in small letters: the hero style of this reel is capitals, so the big word reads "CRUSTLY"/);
    assert.deepStrictEqual(run([[8.8, [q('Comment', 340, 260, 400, 70, { el: 'k' }), q('BREAD.', 220, 340, 640, 190, { el: 'k' })]]], [L[3]]).map(x => x.drift), ['hero-punct']);
  });
  await t('lap4a: a brush word laid over the big word (ref2: about as tall as the gold word) is no word round it, so TWO WEEKS is not "no bigger" than AWAY; a word of the title face that tall still is', () => {
    const L5 = [{ n: 5, a: 11.8, b: 13.1, said: 'Want two weeks away, too?', cls: 'hook', hero: ['two', 'weeks'], titled: true, where: 'above', captions: false, want: [], capsHero: true }];
    const words = font => [[12.9, [q('Want', 460, 360, 120, 44, { el: 'w' }), q('TWO', 160, 400, 300, 132, { el: 'w' }), q('WEEKS', 480, 400, 440, 130, { el: 'w' }), q('AWAY', 380, 450, 330, 128, { el: 'w', font }), q('TOO', 500, 600, 80, 44, { el: 'w' })]]];
    const drift = (frames, accent) => { const o = DR.observe(L5, accent); for (const [t0, ws] of frames) o.frame(Math.round(t0 * 24), t0, ws, face); return DR.judge(L5, o.obs).map(x => x.drift); };
    assert.deepStrictEqual(drift(words('"Protest Revolution"'), 'Protest Revolution'), []); assert.deepStrictEqual(drift(words('"Alumni Sans"'), 'Protest Revolution'), ['hero-small']);
    // while it comes in letter by letter the page sees part of a word ("WEEK", its letters still rising, so taller than WEEKS): that is no other word
    const rising = [[12.3, [q('TWO', 160, 400, 300, 132, { el: 'w' }), q('WEEK', 480, 380, 360, 162, { el: 'w', part: true })]], ...words('"Protest Revolution"')];
    assert.deepStrictEqual(drift(rising, 'Protest Revolution'), []);
    assert.ok(readFileSync(join(KIT, 'plan-fidelity', 'drawn.cjs'), 'utf8').includes('observe(lines, o.accent)'), 'the check of every frame knows the brush face');
  });
  await t('item 9: a big word is set without the full stop of its sentence wherever its title is made: the ask built on a title that has it ("Comment FREEDOM."), and a title of the agent\'s with it in its text; a question mark stays', () => {
    const R = require('../kit/rules.cjs'), WE = require('../kit/word-edits.cjs'), W = [['Comment', 13.17], ['FREEDOM.', 13.58]].map(([word, start]) => ({ word, start, end: start + 0.3 }));
    const caps = { flips: [{ mode: 7, start: 13.1, end: 14.4, text: 'Comment FREEDOM.', hero: [1] }] }, f = R.heroCta(caps, W); assert.deepStrictEqual([f.text, f.key || null, f.hero], ['Comment FREEDOM', null, [1]], 'an autocaption title (lap3 render 1 drew "FREEDOM.")');
    const p = { flips: [{ mode: 7, start: 13.1, end: 14.4, text: 'Comment FREEDOM.', phrase: true, build: 'word' }] }, g = R.heroCta(p, W); assert.deepStrictEqual([g.text, g.key], ['Comment|FREEDOM', 'FREEDOM']);
    const own = { flips: [] }; WE.applyCaptions(own, { ...WE.EMPTY(), titles: [{ say: 'Comment FREEDOM', text: 'Comment FREEDOM.', hero: 'FREEDOM.' }, { say: 'Want two weeks away too', text: 'Want TWO WEEKS?', hero: 'TWO WEEKS?' }] }, [...['Want', 'two', 'weeks', 'away', 'too'].map((word, i) => ({ word, start: 11.8 + i * 0.25, end: 12 + i * 0.25 })), ...W]);
    assert.deepStrictEqual(own.flips.map(x => [x.text, x.key]).sort(), [['Comment|FREEDOM', 'FREEDOM'], ['Want|TWO WEEKS?', 'TWO WEEKS?']]);
  });
  await t('lap2: a push-in nobody asked for fails, and most of all under a page on the split; the reference\'s framing and a planned move pass; Studio takes it out', () => {
    const lines = [{ n: 1, a: 0, b: 3, said: 'Flour, water, salt and time.', moves: false }, { n: 2, a: 3, b: 6, said: 'Try this.', moves: true }, { n: 3, a: 6, b: 9, said: 'Crustly is our kit.', moves: false }];
    const cut = { segs: [{ in: 0, out: 3, zoom: 1.3 }, { in: 3, out: 6, zoom: 1.3 }, { in: 6, out: 9, zoom: 1.25 }, { in: 9, out: 10, zoom: 1.1 }], refShots: [{ start: 9, end: 10, zoom: 1.1 }], inserts: [{ file: 'pages/page-crustly-1.jpg', place: 'top', at: 6.2, dur: 2.4, card: true, page: { name: 'Crustly' } }] };
    const d = PF.camera.drift(lines, cut); assert.deepStrictEqual(d.map(x => [x.seg, x.n]), [[0, 1], [2, 3]]); assert.match(d[1].why, /a page fills the top half then/);
    const F = PF.flags(work, { lines, cut, note: () => ({ card: 'page' }) }); assert.deepStrictEqual(F.map(x => x.drift), ['camera', 'camera']); assert.match(F[0].what, /^the camera pushes in on the face at 0\.0 s \("Flour, water, salt and time\."\): the camera pushes in to 130% there, and nothing in the plan asks for a move on that line/);
    const fixed = PF.camera.fix(cut, d); assert.deepStrictEqual(fixed.cut.segs.map(s => s.zoom), [1, 1.3, 1, 1.1]); assert.strictEqual(fixed.log.length, 2);
  });
  await t('lap2 and lap3b: a page on the split shown as the capture itself or zoomed, or cut two ways on one span, fails; the head of the page passes', () => {
    const note = f => (/card-a/.test(f) ? { card: 'page' } : /card-b/.test(f) ? { card: 'page' } : null);
    assert.deepStrictEqual(PF.pages.drift([{ file: 'pages/page-crustly-card-a.jpg', place: 'top', at: 1, dur: 2, card: true, page: { name: 'Crustly' } }], note), []);
    assert.match(PF.pages.drift([{ file: 'vault/crustly-phone.jpg', place: 'top', at: 1, dur: 2, page: { name: 'Crustly' } }], note)[0].why, /a slice cut out of its middle, not the head of the page/);
    assert.match(PF.pages.drift([{ file: 'pages/page-crustly-card-a.jpg', place: 'top', at: 1, dur: 2, card: true, zoom: 1.6, page: { name: 'Crustly' } }], note)[0].why, /zoomed in on a part of it/);
    const two = PF.pages.drift([{ file: 'pages/page-crustly-card-a.jpg', place: 'top', at: 1, dur: 2, card: true, page: { name: 'Crustly' } }, { file: 'pages/page-crustly-card-b.jpg', place: 'top', at: 3.2, dur: 2, card: true, page: { name: 'Crustly' } }], note);
    assert.deepStrictEqual(two.map(x => x.why), ['the same page comes back with another part of it cut out: it keeps one crop for the whole span']);
  });
  await t('lap3c: a planned page panel and a word cluster that fall between the stills are missing; the storyboard adds a still for each', async () => {
    const flips = [{ mode: 7, start: 1, end: 3.6, text: 'We|TEACH|this', words: [[1, 1.3, 'We'], [1.4, 1.8, 'TEACH'], [1.9, 2.2, 'this']] }, { mode: 0, start: 0, end: 4, text: 'we teach this' }];
    const inserts = [{ file: 'pages/page-crustly-a.jpg', place: 'top', at: 4.2, dur: 1.6, card: true, page: { name: 'Crustly' } }];
    assert.deepStrictEqual(PF.stillsMissing(flips, inserts, [0.5, 3.9, 6.5]).map(e => e.what), ['title', 'page']);
    const BP = await import('../kit/studio/board-preview.mjs'), card = { start: 0, end: 7 }, times = BP.momentsOf(card, flips, inserts);
    assert.deepStrictEqual(PF.stillsMissing(flips, inserts, times), [], `stills at ${times.join(', ')}`);
  });
  await t('lap2: a redraft nobody saw waits, and so does a second draft for one go; their word lets one through', () => {
    const at = m => Date.UTC(2026, 11, 5, 13, m), chat = [{ role: 'user', at: at(1), text: 'go' }];
    assert.strictEqual(PF.silent(chat, []), null, 'the first draft');
    assert.match(PF.silent(chat, [at(2)]).why, /^You have not shown them the draft you just made/);
    chat.push({ role: 'assistant', kind: 'reply', at: at(3), text: 'Here it is.' }); assert.match(PF.silent(chat, [at(2)]).why, /^They have not answered/);
    chat.push({ role: 'user', at: at(4), text: 'make the list bigger' }); assert.strictEqual(PF.silent(chat, [at(2)]), null);
    assert.match(PF.silent(chat, [at(2), at(5), at(6)]).why, /not shown them/, 'seven drafts in eight minutes: the second already waits');
  });
  await t('lap3f: a name that is the big word of a caps hero style is set in capitals, and so is one written in capitals in their own title; elsewhere it keeps its letters', () => {
    const f = [{ mode: 7, start: 1, end: 3, text: 'crustly|is our kit', key: 'crustly' }, { mode: 7, start: 4, end: 5, text: 'CRUSTLY rocks', key: 'rocks', wordEdit: true }, { mode: 0, start: 1, end: 2, text: 'crustly is great' }];
    N.write(f, ['crustly'], [], { capsHero: true }); assert.deepStrictEqual(f.map(x => [x.upper || null, x.keep || null]), [[['crustly'], null], [['crustly'], null], [null, ['crustly']]]);
    const g = [{ mode: 7, start: 1, end: 3, text: 'crustly|is our kit', key: 'crustly' }]; N.write(g, ['crustly'], []); assert.deepStrictEqual(g[0].keep, ['crustly'], 'with no caps hero style the name keeps its letters');
  });

  // a job folder: the plan in notes.json, a cut of a still take with a tone, captions.js. The words of the take come from build/words.json, as in a draft
  const job = (name, said) => {
    const jd = join(work, name), b = join(jd, 'build'); mkdirSync(join(b, 'clips'), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x553322:s=1080x1920:d=12', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=12', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(b, 'clips', 'take.mp4')]);
    let t0 = 0.3; const words = [], beats = said.map((s, i) => { const a = t0; for (const w of s.split(' ')) { words.push({ start: +t0.toFixed(2), end: +(t0 + 0.3).toFixed(2), word: w }); t0 += 0.34; } const x = { n: i + 1, start: +a.toFixed(2), end: +(t0 - 0.04).toFixed(2), said: s }; t0 += 0.4; return x; });
    writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': words.map(w => [w.start, w.end, w.word]) }));
    return { jd, b, words, beats, len: t0 };
  };
  await t('Studio puts right what it can after a draft: the full stop off the big word, the push-in nobody asked for, the words of a line with nothing on screen', () => {
    const { jd, b, beats } = job('fix', ['Flour, water, salt and time.', 'Comment BREAD.']);
    const plan = { beats: [{ ...beats[0], fires: [{ id: 'titleBuild:line' }], sense: { class: 'list', hero: ['Flour', 'water', 'salt'], size: 'set-piece' } }, { ...beats[1], fires: [{ id: 'titleStyle:hero-word' }], sense: { class: 'cta', hero: ['BREAD'], size: 'set-piece', piece: 'end-card' } }] };
    writeFileSync(join(jd, 'notes.json'), JSON.stringify({ version: 1, notes: [], plan }));
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'clips/take.mp4', in: 0, out: 3.0, zoom: 1.3 }, { file: 'clips/take.mp4', in: 3.0, out: 5.5 }] }));
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', runningCaptions: false, everyWord: false, flips: [{ mode: 7, start: beats[1].start, end: beats[1].end, text: 'Comment|BREAD.', key: 'BREAD', words: [] }] }) + ';\n');
    const log = PF.fix(b), caps = require('../kit/rules.cjs').readCaptions(join(b, 'captions.js')), cut = JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8'));
    assert.deepStrictEqual([caps.flips.find(f => f.mode === 7).text, cut.segs[0].zoom], ['Comment|BREAD', 1], log.join(' / '));
    assert.ok(caps.flips.some(f => f.mode === 0 && f.fill && /Flour/.test(f.text)), 'the list line gets its words'); assert.ok(log.some(l => /^captions: /.test(l)) && log.some(l => /^camera: /.test(l)) && log.some(l => /^titles: /.test(l)), log.join(' / '));
    assert.deepStrictEqual(PF.fix(b), [], 'a second pass has nothing left to do');
  });
  await t('it is wired in: every frame check, the render flags, the draft and render passes, the storyboard stills, the gate and its words', () => {
    const src = f => readFileSync(join(KIT, f), 'utf8');
    assert.ok(src('word-checks.mjs').includes("PlanFidelity: 'plan-fidelity/drawn.cjs'") && src('render.mjs').includes('PFI.flags(ROOT, { lines: plan })'), 'the checks');
    assert.strictEqual((src('reel.cjs').match(/\.\.\.PFI\.fix\(build(, cut)?\)/g) || []).length, 2, 'after a draft and before a render (on the cut a render holds)');
    assert.ok(src('studio/board-preview.mjs').includes('PFI.stillTimes(') && src('studio/draft-loop.mjs').includes('PFI.silent(') && src('studio/sb-ready.mjs').includes("plan: 'something drawn another way than the plan they said yes to'"));
  });

  let chrome = true; try { (await import('../kit/chrome.mjs')).findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  // the bakery script planned by Studio's own planner, put on its words as a draft does, drawn by the render's page; drift: the same with lap2's and lap3's drawing
  const draw = async (name, edit) => {
    const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), WE = require('../kit/word-edits.cjs');
    const { jd, b, words, beats, len } = job(name, ['Most bakers knead their dough for ten minutes.', 'Flour, water, salt and time.', 'Crustly is our sourdough starter kit.', 'It does the slow part for you.', 'Comment BREAD.']);
    const P = BP.suggest({ ...C.defaultState(), job: 'plan-fidelity-test', names: ['Crustly'] }, beats); writeFileSync(join(jd, 'notes.json'), JSON.stringify({ version: 1, notes: [], plan: { beats: P.beats } }));
    const caps = { captionStyle: 'classic', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, names: ['Crustly'],
      faceTrack: { fps: 24, zones: Array.from({ length: Math.ceil(len * 24) + 24 }, () => [380, 760, 700, 1140, 700]) }, flips: beats.map(x => ({ start: x.start, end: x.end, mode: 0, text: x.said, words: words.filter(w => w.start >= x.start && w.start < x.end).map(w => [w.start, w.end, w.word]) })) };
    WE.applyCaptions(caps, BP.editsOf({ beats: P.beats }), words, []); if (edit) edit(caps, beats);
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'clips/take.mp4', in: 0, out: +len.toFixed(2) }] }));
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), (len + 0.3).toFixed(2)], { cwd: b, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0' } });
    return JSON.parse(readFileSync(join(b, 'textflags.json'), 'utf8')).flags.filter(f => f.check === 'plan');
  };
  if (chrome) await t('on the frames: the planner\'s own plan for the bakery script, drawn as Studio draws it, has no drift', async () => assert.deepStrictEqual((await draw('faithful')).map(f => f.what), []));
  if (chrome) await t('on the frames: lap2 and lap3 drawn on the bakery script (the list as one line of a sentence, the hero on the chest, a line with no words and no title, the name in small letters, "BREAD.") all fail', async () => {
    const f = await draw('drift', (caps, beats) => {
      const T = caps.flips.filter(x => x.mode === 7), hook = T.find(x => x.key === 'ten minutes'), list = T.find(x => x.build === 'built-list');
      Object.assign(hook, { text: 'Most bakers knead their dough for ten minutes', key: 'bakers', place: 'chest', layer: 'front' });
      Object.assign(list, { text: 'Flour water salt and time', key: 'salt', build: 'word', lines: undefined });
      caps.flips = caps.flips.filter(x => !(x.mode === 0 && x.start === beats[3].start)); // the captions of "It does the slow part for you." gone, its title too
      caps.flips = caps.flips.filter(x => !(x.mode === 7 && x.key === 'part'));
      caps.flips.push({ mode: 7, start: beats[2].start, end: beats[2].end, text: 'Crustly|is our sourdough starter kit', key: 'Crustly', keep: ['Crustly'], phrase: true, snap: false, build: 'word', words: [] }, { mode: 7, start: beats[4].start, end: beats[4].end + 1, text: 'Comment|BREAD.', key: 'BREAD.', phrase: true, snap: false, build: 'word', words: [] });
    });
    assert.deepStrictEqual([...new Set(f.map(x => x.drift))].sort(), ['captions-missing', 'hero-case', 'hero-low', 'hero-missing', 'hero-punct', 'hero-small', 'list-not-list'], f.map(x => x.what).join('\n'));
  });
  console.log(`\nplan fidelity: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
