// Script sense on the live path (lap1, 2026-12-05: kit/script-sense decisions did not reach the agent's choices). On a bakery script with the shape of the
// lap's office take, through the planner (studio_plan_video: kit/studio/beat-plan.mjs plan) and the agent's own title edits (set_word_edits:
// kit/studio/memory-tools.mjs placeOnWords), with the agent's choices of the lap:
// - a: the product the line names stays the big word: a brush title the agent moved onto "operating system" takes the name in, as its hero
// - b: a list line gets the list treatment, each item big on its onset, not one big word
// - c: a cluster with one small word round the head is the big words alone; the rest stays in the captions
// - e: the plan's text and every storyboard card say the line's kind, its hero and why
// - h: a reel with a brush word over a bold one gives the plan its pair of fonts, also when it only guides the video (kit/studio/font-match.mjs reels)
// - the first plan with a brush-over-bold style is saved: a brush title on one word takes the next word that says something (lap1's was refused)
// Run: node tests/live-sense.test.mjs   (part of npm run check; needs nothing but Node)
process.env.STUDIO_MODE = 'gated'; // Script-sense guard and repair passes.
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'live-sense-')), JOB = `live-sense-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), LT = await import('../kit/studio/memory-tools.mjs'), SB = await import('../kit/studio/storyboard.mjs'), NOTES = await import('../kit/studio/notes.mjs');
const WE = require('../kit/word-edits.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const LINES = ['They bake our bread, frost our cakes, and box our orders.', 'crumb-os is their operating system.', 'Ana and I just pick the flavours.', 'We teach this in The Crumb Club, so your shop can run while you\'re away.', 'Want two weeks off too?', 'Comment BREAD.'];
const WORDS = []; let at = 0.1; LINES.forEach(l => { for (const w of l.split(' ')) { WORDS.push({ start: +at.toFixed(3), end: +(at + 0.28).toFixed(3), word: w }); at += 0.34; } at += 0.3; });
const beats = LINES.map((said, i) => { const ws = WORDS.filter(w => LINES.slice(0, i).join(' ').split(' ').length <= WORDS.indexOf(w) && WORDS.indexOf(w) < LINES.slice(0, i + 1).join(' ').split(' ').length); return { n: i + 1, start: ws[0].start, end: ws[ws.length - 1].end, said }; });
const dir = join(ROOT, 'jobs', JOB), build = join(dir, 'build');
const s = { ...C.defaultState(), job: JOB, output: { ...(C.defaultState().output || {}), goal: 'organic' } };
// the lap's own choices, on this script: a cluster on part of the list, the gold moved off the name, a brush title on the promise, a cluster on the number
const AGENT = [
  { n: 1, fires: [{ id: 'titleBuild:cluster', say: 'bake our bread', why: 'the jobs pop up round the head' }] },
  { n: 2, fires: [{ id: 'titleStyle:italic-over', say: 'operating system', fields: { hero: 'system' }, why: 'gold SYSTEM with operating in the brush' }] },
  { n: 3, plain: 'a people line' },
  { n: 4, fires: [{ id: 'titleStyle:italic-over', say: 'run while you\'re away', why: 'the promise' }] },
  { n: 5, fires: [{ id: 'titleBuild:cluster', say: 'Want two weeks off too', fields: { hero: 'weeks' }, why: 'the number' }] },
];

try {
  mkdirSync(build, { recursive: true }); writeFileSync(join(dir, 'names.json'), JSON.stringify({ version: 1, names: ['crumb-os', 'The Crumb Club', 'BREAD', 'Ana'] }));
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: +(at + 0.5).toFixed(2) }], tail: 0.3 }));
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': WORDS.map(w => [w.start, w.end, w.word]) }));
  let r;
  await t('the planner reads the script: the list first line is a list of things, the product in small letters is a name, the hero has no comma', () => {
    const b = BP.suggest(s, beats).beats;
    assert.deepStrictEqual(b.map(x => [x.sense.class, x.sense.hero.join(' ')]), [['list', 'bread cakes orders'], ['name', 'crumb-os'], ['plain', 'flavours'], ['name', 'Crumb Club'], ['count', 'two weeks'], ['cta', 'BREAD']]);
    const list = b[0].fires.find(f => f.id === 'titleBuild:built-list'); assert.ok(list, JSON.stringify(b[0].fires));
    // copying a reel's look (lap1), only its own moves and the plain titles fire: with no real logo the name is a plain title, its big word (lap1 put nothing on aigent-os)
    const td = join(work, 'teardown', 'reel1'); mkdirSync(td, { recursive: true }); writeFileSync(join(td, 'Reel.md'), '# reel 1\n');
    const copy = BP.suggest({ ...s, reference: { ...C.defaultState().reference, mode: 'look', status: 'ready', queue: [{ id: 1, out: td, status: 'ready', title: 'reel 1' }], active: 1, out: td } }, beats).beats;
    assert.ok(copy[1].fires.some(f => /^title/.test(f.id) && /crumb-os/.test(f.say)), JSON.stringify(copy[1].fires));
    assert.deepStrictEqual(list.fields, { text: 'bread|cakes|orders' }, 'a stack of the items alone, each on its word (lap3: the whole sentences in three small lines left each item small)');
  });
  await t('a, b, c on the plan: the agent\'s titles keep what each line does, and it is told what changed and why', () => {
    r = BP.plan(s, beats, { beats: AGENT });
    const B = r.plan.beats, fire = (k, id) => B[k].fires.find(f => f.id === id);
    // a: the name is the big word; its brush lies on a word beside it
    assert.deepStrictEqual([fire(1, 'titleStyle:italic-over').say, fire(1, 'titleStyle:italic-over').fields.hero], ['crumb-os is their operating system', 'crumb-os']);
    // b: the list is the stacked list, each item big on its onset
    assert.deepStrictEqual([B[0].fires.map(f => f.id), fire(0, 'titleBuild:built-list').fields.text], [['titleBuild:built-list'], 'bread|cakes|orders']);
    // c: two weeks alone, the rest in the captions
    assert.deepStrictEqual([B[4].fires.map(f => [f.id, f.say, f.fields.hero])], [[['titleBuild:word', 'two weeks', 'two weeks']]]);
    // the promise is another part of its line (after the comma): the name does not pull it in
    assert.strictEqual(fire(3, 'titleStyle:italic-over').say, 'run while you\'re away');
    assert.ok(r.changed.some(x => /^beat 2: CRUMB-OS is what the line is about/.test(x)) && r.changed.some(x => /^beat 1: .* is a list: BREAD, CAKES, ORDERS each come up big/.test(x)) && r.changed.some(x => /^beat 5: Only TWO WEEKS comes up big/.test(x)), r.changed.join('\n'));
    assert.match(r.tellThem, /CRUMB-OS is what the line is about/); assert.ok(!/titleStyle|titleBuild/.test(r.tellThem.split('\n').filter(l => /what the line is about|is a list|comes up big/.test(l)).join(' ')), 'plain words');
    // what the next draft puts on the words
    const E = WE.read(dir).titles, of = say => E.find(x => x.say === say);
    assert.strictEqual(of('crumb-os is their operating system').hero, 'crumb-os'); assert.ok(of('They bake our bread frost our cakes and box our orders').text.includes('|')); assert.ok(of('two weeks') && !E.some(x => x.say === 'Want two weeks off too'));
  });
  await t('a through the agent\'s own edit: the gold moved off the name comes back to it, and the agent hears why', () => {
    const changed = [], E = LT.placeOnWords(s, { titles: [{ say: 'operating system', effect: ['titleStyle:italic-over'], hero: 'system' }] }, { changed });
    const x = E.titles.find(y => /operating system/.test(y.say)); assert.deepStrictEqual([x.say, x.hero], ['crumb-os is their operating system', 'crumb-os']);
    assert.match(changed.join(' '), /CRUMB-OS is what the line is about, so the title on "operating system" takes it in/);
    const c2 = []; LT.placeOnWords(s, { titles: [{ say: 'Want two weeks off too', effect: ['titleBuild:cluster'], words: [{ word: 'two', place: 'above-left' }, { word: 'off', place: 'right' }] }] }, { changed: c2 });
    assert.deepEqual(c2, []);
    const positioned = WE.read(dir).titles.find(y => y.say === 'Want two weeks off too');
    assert.deepEqual(positioned.words.map(w => w.place), ['above-left', 'right']);
    // the person's own ask wins over the line: a title they asked for (asked: their message) stays as they asked it
    const theirs = { ...s, chat: [{ id: 7, role: 'user', from: 'ui', to: 'agent', text: 'make OPERATING SYSTEM the gold word, I want the brush on crumb-os', at: new Date().toISOString() }] }, c3 = [];
    const y = LT.placeOnWords(theirs, { titles: [{ say: 'operating system', effect: ['titleStyle:italic-over'], hero: 'operating system', asked: 7 }] }, { changed: c3 }).titles.find(q => q.say === 'operating system');
    assert.ok(y && y.hero === 'operating system' && !c3.length, JSON.stringify([y, c3]));
  });
  await t('e: every storyboard card says its line\'s kind, hero and why, also after a trim moved the lines', () => {
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [] }) + ';\n');
    const P = NOTES.read(JOB).plan; NOTES.setPlan(JOB, { ...P, beats: P.beats.map(b => ({ ...b, start: b.start + 0.9, end: b.end + 0.9 })) }); // the plan's times are from before a trim
    const B = SB.storyboard(ROOT, s, C.catalog());
    assert.deepStrictEqual(B.cards.map(c => c.sense && [c.sense.kind, c.sense.hero.join(' ')]), [['A list', 'bread cakes orders'], ['A name', 'crumb-os'], ['A plain line', 'flavours'], ['A name', 'Crumb Club'], ['A count', 'two weeks'], ['The call to action', 'BREAD']]);
    assert.ok(B.cards.every(c => c.sense.why.length > 20), 'each says why');
  });
  await t('h: a reel that lays a brush word over a bold one gives the plan its font pair, also when it only guides the video; switched off it gives none', () => {
    const td = join(work, 'teardown', 'reel2'); mkdirSync(td, { recursive: true }); writeFileSync(join(td, 'Reel.md'), '# reel 2\n');
    writeFileSync(join(td, 'fonts.json'), JSON.stringify({ roles: { hero: { font: 'alumni-sans', match: 'matched', fill: ['#f3c45d', '#d19d34'], caps: true, over: true }, accent: { font: 'protest-revolution', match: 'close', fill: ['#ec472c'], caps: true } }, words: [{ t: 1, box: [0.1, 0.1, 0.8, 0.1], text: 'CONTENT', role: 'hero' }, { t: 1, box: [0.1, 0.2, 0.8, 0.1], text: 'CREATION', role: 'accent' }], near: [] }));
    const g = { ...s, fontPair: null, reference: { ...C.defaultState().reference, mode: 'influence', status: 'ready', queue: [{ id: 2, out: td, status: 'ready', title: 'reel 2' }], active: 2, out: td } };
    assert.match(BP.plan(g, beats).tellThem, /Titles in Alumni Sans \+ Protest Revolution\./, 'the reel\'s heavy letters and its brush lead');
    const off = { ...g, fontPair: null, reference: { ...g.reference, mode: 'off' } }; assert.ok(!/Alumni Sans \+ Protest Revolution/.test(BP.plan(off, beats).tellThem), 'a reel switched off gives no fonts');
  });
  await t('lap1: the first plan of a person whose style lays a brush word over a bold one is saved, every brush title with a word to lie on', async () => {
    const MEM = await import('../kit/studio/memory.mjs'); MEM.put('styles', 'brush-over-bold', { title: 'Brush over bold', when: 'any video', tags: ['titles'], on: { effects: ['titleStyle:italic-over'] } });
    const three = ['Bread is easy.', 'Most bakers rush the dough.', 'Feed the starter twice a day.', 'Comment LOAF.'].map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.6, said }));
    const p = BP.plan({ ...s, fontPair: null, myStyle: 'brush-over-bold' }, three), brush = p.plan.beats.flatMap(b => b.fires).filter(f => f.id === 'titleStyle:italic-over');
    assert.ok(brush.length && brush.every(f => f.say.split(' ').length >= 2), JSON.stringify(p.plan.beats.map(b => b.fires.map(f => [f.id, f.say]))));
  });
  console.log(`\nscript sense on the live path: ${n} tests passed`);
} finally { rmSync(dir, { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
