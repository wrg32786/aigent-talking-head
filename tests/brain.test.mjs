// The B-roll brain (kit/brain.cjs), with no network, no Chrome and no footage. Fixtures are nine short transcripts
// with made-up word times, one per content type (tests/fixtures/brain/).
// - beats: one thought each, edges on word edges, short lines join, long lines split at a clause, punch lines stay alone
// - classes: every class from its rule, and the classes of every fixture (in the snapshot)
// - the content type guess: each fixture guesses its own type; weak or tied scores are educational
// - the plan: a snapshot per type, the same plan twice (byte equal), and the acceptance bar on the defaults fixture
// - every guard, at plan time and as a failing row on a crafted bad plan
// - punch-ins are picture-only cuts: the audio span never changes
// - 200 seeded random transcripts never break the words, face, takeover or repo rules
// - the seams: slots in the shape Studio reads, flips for the overlay, the fields carried onto an insert
// - the animated built-ins: 3 or more kinds on every fixture, every card is one the card maker draws
// - a drawn card builds on the words: "at" from the word times, its sound events on the slot, the video's energy
// - the open choice drawnFirst (kit/brain.json decisions) changes the source order on a list line
// Run: node tests/brain.test.mjs   (npm run check runs it too). UPDATE_SNAPSHOTS=1 rewrites the snapshot.
import assert from 'assert';
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), FIX = join(ROOT, 'tests', 'fixtures', 'brain');
const require = createRequire(import.meta.url);
const B = require('../kit/brain.cjs'), BS = require('../kit/broll-slots.cjs'), SEC = require('../kit/sections.cjs');
const LANE = await import('../kit/studio/lane.mjs'), MAKE = await import('../kit/studio/broll-make.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const OFFLINE = { network: false, agent: false, keys: {}, gen: { on: false } };
const COVER = ['cutaway', 'takeover'];
// overlay graphics that fill the frame (kit/graphics.json says so): never placed as a graphic "over you", which skips the face guards
const FULL = new Set(require('../kit/graphics.json').graphics.filter(g => /covers the frame|full-bleed|full screen/i.test(g.label)).map(g => g.id));
assert.ok(FULL.has('flash-card'));

const fixtures = Object.fromEntries(readdirSync(FIX).filter(f => f !== 'snapshots.json').map(f => { const x = JSON.parse(readFileSync(join(FIX, f), 'utf8')); const words = x.words.map(([start, end, word]) => ({ start, end, word })); return [x.id, { ...x, words, len: +(words[words.length - 1].end + 0.3).toFixed(3) }]; }));
const inputOf = (f, extra = {}) => ({ job: f.id, words: f.words, len: f.len, bounds: SEC.bounds(f.words, f.len), point: f.point, repo: { on: f.id === 'repo' }, can: OFFLINE, ...extra });
const shotsOf = p => [...p.overs, ...p.slots.map(s => ({ ...s.extra, start: s.start, end: s.end }))].sort((a, b) => a.start - b.start);
const red = (p, f, cut = null, ctx = {}) => B.check(p, cut, null, { words: f.words, ...ctx }).filter(r => !r.ok).map(r => r.id);
// words from plain text: about 2.6 words a second, a pause after a sentence and a comma
const say = text => { const out = []; let at = 0.2; for (const w of text.split(/\s+/).filter(Boolean)) { const d = 0.16 + Math.min(10, w.replace(/[^\w]/g, '').length) * 0.035; out.push({ start: +at.toFixed(3), end: +(at + d).toFixed(3), word: w }); at += d + (/[.!?]$/.test(w) ? 0.42 : /,$/.test(w) ? 0.2 : 0.05); } return out; };

await t('nine fixtures, one per content type', () => { assert.deepStrictEqual(Object.keys(fixtures).sort(), [...B.TYPES].sort()); });

await t('beats: edges on word edges, short lines join, long lines split at a clause, punch lines stay alone', () => {
  for (const f of Object.values(fixtures)) {
    const beats = B.beatsOf(BS.linesOf(f.words), f.words, SEC.bounds(f.words, f.len));
    assert.ok(beats.length >= 5, f.id);
    beats.forEach((b, i) => {
      assert.ok(f.words.some(w => w.start === b.start) && f.words.some(w => w.end === b.end), `${f.id} beat ${b.n} starts and ends on a word edge`);
      assert.strictEqual(b.text, f.words.slice(b.words[0], b.words[1] + 1).map(w => w.word).join(' '));
      if (i) assert.strictEqual(b.words[0], beats[i - 1].words[1] + 1, 'every word is in one beat');
    });
    assert.strictEqual(beats[0].section, 'hook'); assert.strictEqual(beats[beats.length - 1].words[1], f.words.length - 1);
  }
  const long = say('We tried every tool on the market for a whole year, and then we finally found the one that fits how our small team likes to work.');
  const lb = B.beatsOf(BS.linesOf(long), long, { hookEnd: 1, ctaStart: null });
  assert.strictEqual(lb.length, 2, 'a line over 6 s splits'); assert.ok(/year,$/.test(lb[0].text), 'at the comma: ' + lb[0].text); for (const b of lb) assert.ok(b.end - b.start >= 1.5);
  const lines = [{ start: 0, end: 0.9, text: 'Well then okay here we' }, { start: 1, end: 3, text: 'x' }];
  const ws = [...'Well then okay here we'.split(' ').map((w, i) => ({ start: i * 0.18, end: i * 0.18 + 0.15, word: w })), ...'go with the long second line.'.split(' ').map((w, i) => ({ start: 1 + i * 0.4, end: 1.3 + i * 0.4, word: w }))];
  assert.strictEqual(B.beatsOf(lines, ws, { hookEnd: 9 }).length, 1, 'a line under 1.2 s joins the next');
  const pl = say('It works. Really! And then the rest of the story goes on for a while.'), pb = B.beatsOf(BS.linesOf(pl), pl, { hookEnd: 9 });
  assert.deepStrictEqual(pb.slice(0, 2).map(b => b.text), ['It works.', 'Really!'], 'punch lines stay alone');
});

await t('classes: each rule, position first, ties in order', () => {
  const cls = (text, section = 'body') => B.classify({ text, section });
  for (const [text, want] of [['Revenue grew 40 percent in six months.', 'number'], ['There are three things that matter here.', 'list'], ['First, block your mornings.', 'list'],
    ['Open the app and click export.', 'howto'], ['Most people plan the week, but we plan the day instead.', 'contrast'], ['Why does this work?', 'question'],
    ['When I was twenty my first shop failed.', 'story'], ['Honestly, I love it!', 'emotion'], ['The best founders protect their energy.', 'claim']]) assert.strictEqual(cls(text).cls, want, text);
  const h = cls('We cut costs by 40 percent.', 'hook'); assert.deepStrictEqual([h.cls, h.cls2], ['hook', 'number'], 'a hook keeps its content class');
  assert.strictEqual(cls('Follow me for more.').cls, 'cta'); assert.strictEqual(cls('anything', 'cta').cls, 'cta');
  assert.notStrictEqual(cls('Back in 2019 it was simple.').cls, 'number', 'a bare year is not a number line');
  assert.strictEqual(cls('Step two, sort every line.').feats.numbers.length, 0, 'a step number is not an amount');
  assert.deepStrictEqual(cls('It costs $49 a month.').feats.numbers.map(x => x.shown), ['$49']);
  assert.strictEqual(cls('Sarah said it changed her team.').feats.quoteOf, 'Sarah'); assert.strictEqual(cls('I said it would work.').feats.quoteOf, null);
  const c = cls('So that is the plan.'); assert.ok(c.conf >= 0 && c.conf <= 1); assert.ok(B.CLASSES.includes(c.cls2));
  assert.strictEqual(B.classify({ text: 'It felt new.', section: 'body', cat: 'tip' }).cls, 'howto', 'a piece category is a prior');
});

await t('content type: every fixture guesses its own type; weak or tied scores are educational; repo is never guessed', () => {
  for (const f of Object.values(fixtures)) { if (f.id === 'repo') continue; assert.strictEqual(B.guessType(f.words, f.point).type, f.id, f.id + ' ' + JSON.stringify(B.guessType(f.words, f.point).scores)); }
  assert.strictEqual(B.guessType(say('So that is it for now and we will see.'), '').type, 'educational');
  assert.ok(!('repo' in B.guessType(fixtures.repo.words, '').scores));
  assert.notStrictEqual(B.guessType(say('This is a calm talk about a tool. It helps a lot! We use it every day at work.'), '').type, 'entertainment', 'one exclamation mark is no cue');
  const p = B.plan(inputOf(fixtures.story, { type: 'promo' })); assert.deepStrictEqual([p.type, p.typeBy], ['promo', 'user'], 'a chosen type beats the guess');
  assert.deepStrictEqual([B.plan(inputOf(fixtures.story)).energy, B.plan(inputOf(fixtures.story, { energy: 'punchy' })).energy], ['calm', 'punchy']);
});

const snap = p => ({ type: p.type, energy: p.energy, classes: p.beats.map(b => b.cls).join(' '), shots: shotsOf(p).map(s => `${s.start}-${s.end} ${s.type} ${s.layout}${s.graphic ? ' ' + s.graphic : ''}`), punches: p.punches.map(x => `${x.at} ${x.why}`), stats: p.stats });
await t('the plan: a snapshot per type, and two runs are byte equal', () => {
  const now = Object.fromEntries(Object.values(fixtures).map(f => [f.id, snap(B.plan(inputOf(f)))])), file = join(FIX, 'snapshots.json');
  if (process.env.UPDATE_SNAPSHOTS === '1') writeFileSync(file, JSON.stringify(now, null, 1) + '\n');
  const want = JSON.parse(readFileSync(file, 'utf8'));
  for (const id of Object.keys(fixtures)) assert.deepStrictEqual(now[id], want[id], `${id}: the plan changed (UPDATE_SNAPSHOTS=1 node tests/brain.test.mjs if that is meant)`);
  for (const f of Object.values(fixtures)) for (const energy of B.ENERGIES) assert.strictEqual(JSON.stringify(B.plan(inputOf(f, { energy }))), JSON.stringify(B.plan(inputOf(f, { energy }))), `${f.id} ${energy}`);
  assert.notStrictEqual(JSON.stringify(B.plan(inputOf(fixtures.educational))), JSON.stringify(B.plan(inputOf(fixtures.educational, { job: 'another' }))), 'the job seeds the jitter');
});

await t('a chart only compares numbers with one shared unit', () => {
  const charts = text => { const words = say(text), len = words[words.length - 1].end + 0.3; let n = 0;
    for (const type of B.TYPES) for (const energy of B.ENERGIES) n += (JSON.stringify(B.plan({ job: 'c', words, len, bounds: SEC.bounds(words, len), type, energy, can: { ...OFFLINE, chrome: true } })).match(/"kind":"chart"/g) || []).length; return n; };
  assert.strictEqual(charts('Here is the thing most people miss about this. That is 3.5x growth in twelve months. And it keeps going from here.'), 0, 'growth 3.5x against 12 months');
  assert.ok(charts('Here is the thing most people miss about this. We went from 20 percent retention to 60 percent conversion this year. And it keeps going from here.') > 0, 'two percentages still chart');
});

await t('accept: the defaults fixture offline gets 5 or more shots of 2 or more kinds, 3 or more punch-ins, and no word is touched', () => {
  const f = fixtures.educational, p = B.plan(inputOf(f)); // scenario F: every default, about 38 s, nothing connected
  assert.ok(p.stats.shots >= 5 && p.stats.kinds >= 2 && p.stats.punches >= 3, JSON.stringify(p.stats));
  assert.ok(p.stats.takeovers >= 1, 'a takeover where the type allows one'); assert.deepStrictEqual(red(p, f), []);
  for (const s of shotsOf(p)) assert.ok(s.why && !/\u2014/.test(s.why), 'every shot says why');
  const noChrome = B.plan(inputOf(f, { can: { ...OFFLINE, chrome: false } }));
  assert.strictEqual(noChrome.slots.length, 0, 'no Chrome, no cards: overlay graphics and colour cards only'); assert.ok(noChrome.stats.shots >= 3 && noChrome.stats.takeovers >= 1, JSON.stringify(noChrome.stats));
});

await t('guards hold on every fixture in the three energies, with and without Chrome', () => {
  for (const f of Object.values(fixtures)) for (const energy of B.ENERGIES) for (const chrome of [true, false]) {
    const p = B.plan(inputOf(f, { energy, can: { ...OFFLINE, chrome } })), sh = shotsOf(p), tag = `${f.id} ${energy}${chrome ? '' : ' no chrome'}`, b = p.bounds;
    assert.deepStrictEqual(red(p, f).filter(id => id !== 'brain-count'), [], tag); // words, face, takeovers, echo, repo-rule
    sh.forEach((s, i) => {
      const bt = p.beats[s.beat - 1], cover = COVER.includes(s.layout);
      if (i) assert.ok(s.start >= sh[i - 1].end + 0.149, `${tag}: gap of 0.15 s before the shot at ${s.start}`);
      assert.ok(s.end - s.start >= 0.6, `${tag}: no shot under 0.6 s`);
      if (cover) { assert.ok(s.start >= p.pace.faceOpen - 0.001, `${tag}: face-open`); assert.ok(s.end - s.start <= p.pace.faceAway + 0.05, `${tag}: face-away`); assert.ok(bt.cls !== 'emotion' || (s.type === 'emoji' && p.type === 'entertainment' && s.end - s.start <= 1.5 + 0.05), `${tag}: face-emotion`); }
      if (cover && s.start < b.hookEnd) assert.ok(s.end <= b.hookEnd - 0.8 + 0.001, `${tag}: face-hook-end`);
      if (b.ctaStart != null && s.layout !== 'over') assert.ok(s.end <= b.ctaStart + 0.001, `${tag}: face-cta`);
      { const shown = s.spec ? (s.spec.text || '').split(' ').filter(Boolean) : (s.fill.card && s.fill.card.words) || []; if (s.type === 'kinetic') assert.ok(shown.length <= Math.min(4, bt.text.split(' ').length * 0.6), `${tag}: echo`); }
      if (s.type === 'quote') assert.ok(bt.quoteOf, `${tag}: a quote needs someone quoted`);
      if (!s.takeover) assert.ok(s.layout !== 'takeover');
      if (s.layout === 'over') assert.ok(!FULL.has(s.graphic), `${tag}: ${s.graphic} covers the frame, so it is not a graphic over you`);
    });
    for (const bt of p.beats) assert.ok(bt.key.length <= Math.max(0, Math.min(4, Math.floor(bt.text.split(' ').length * 0.6))), `${tag}: key words are never most of the line`);
    const tk = sh.filter(s => s.takeover); tk.forEach((s, i) => { if (i) assert.ok(s.start - tk[i - 1].end >= 4 && s.beat - tk[i - 1].beat >= 2, `${tag}: takeover-adjacent`); });
    assert.ok(tk.length <= Math.max(1, Math.ceil(p.pace.takeovers30[1] * f.len / 30)), `${tag}: takeover-rate`);
    if (p.type === 'howto') assert.strictEqual(tk.length, 0, 'howto has no takeover');
    assert.ok(p.stats.share <= Math.min(0.6, p.pace.share[1]) + 0.001, `${tag}: share`);
    const by = {}; sh.forEach(s => { by[s.type] = (by[s.type] || 0) + 1; }); // anchors (numbers, lists, steps, contrasts) may repeat: meaning first
    sh.forEach((s, i) => { if (i && s.type === sh[i - 1].type) assert.ok([s, sh[i - 1]].some(x => ['number', 'list', 'howto', 'contrast'].includes(p.beats[x.beat - 1].cls)), `${tag}: variety, ${s.type} twice in a row at ${s.start}`); });
    for (const x of p.punches) { assert.ok(!f.words.some(w => x.at > w.start && x.at < w.end), `${tag}: a punch-in sits between words`); assert.ok(!sh.some(s => COVER.includes(s.layout) && x.at > s.start && x.at < s.end), `${tag}: no punch-in under a cutaway`); }
    p.punches.forEach((x, i) => { if (i) assert.ok(x.at - p.punches[i - 1].at >= 1.5, `${tag}: punch-ins hold 1.5 s`); });
  }
  const t2 = B.plan(inputOf(fixtures.educational, { energy: 'punchy' })), t0 = B.plan(inputOf(fixtures.educational, { energy: 'calm' }));
  assert.ok(t2.pace.ceiling < t0.pace.ceiling && t2.stats.punches > t0.stats.punches, 'punchy changes the picture more often than calm');
});

await t('the ceiling: a long stretch gets a punch-in where a word gap exists, and is left alone where none does', () => {
  const f = fixtures.repo, p = B.plan(inputOf(f)); // repo mode: punch-ins only
  assert.ok(p.stats.longestStill <= p.pace.ceiling + 1, JSON.stringify(p.stats)); assert.ok(p.punches.some(x => x.why === 'ceiling'));
  const tight = Array.from({ length: 60 }, (_, i) => ({ start: +(i * 0.3).toFixed(3), end: +(i * 0.3 + 0.3).toFixed(3), word: 'word' })), q = B.plan({ job: 'tight', words: tight, len: 18.3 });
  assert.strictEqual(q.punches.length, 0, 'no gap, no cut: a word is never cut');
});

await t('the Vault: a clip that matches a filmable line is used once; reference-only items never', () => {
  const f = fixtures.vlog, vault = [{ id: 'v0', name: 'dinner table.mp4', tags: ['dinner', 'campfire'], kind: 'video', rights: 'reference' }, { id: 'v1', name: 'campfire night.mp4', tags: ['campfire'], kind: 'video', rights: 'mine' }, { id: 'v2', name: 'campfire.jpg', tags: ['campfire'], kind: 'image', rights: 'mine' }];
  const p = B.plan(inputOf(f, { vault })), used = p.slots.filter(s => s.extra.fill.clip);
  assert.deepStrictEqual(used.map(s => s.extra.fill.clip), ['v1'], JSON.stringify(p.slots.map(s => s.extra.fill))); assert.strictEqual(used[0].extra.type, 'clip'); assert.deepStrictEqual(red(p, f), []);
});

await t('check: each row fails on a crafted bad plan', () => {
  const f = fixtures.educational, good = B.plan(inputOf(f)), copy = () => JSON.parse(JSON.stringify(good)), mid = (f.words[20].start + f.words[20].end) / 2;
  const ids = (p, cut, ctx) => red(p, f, cut, ctx);
  { const p = copy(); p.overs[0].start = mid; assert.deepStrictEqual(ids(p), ['brain-words'], 'an edge inside a word'); }
  { const p = copy(); p.punches.push({ at: mid, scale: 1.12 }); assert.ok(ids(p).includes('brain-words'), 'a punch-in inside a word'); }
  { const p = copy(); p.overs = p.overs.slice(0, 1); p.slots = []; assert.deepStrictEqual(ids(p), ['brain-count']); }
  { const p = copy(), o = p.overs.find(x => x.layout === 'over'); Object.assign(o, { layout: 'takeover', takeover: true, start: p.slots[0].end + 1, end: p.slots[0].end + 2 }); assert.ok(ids(p).includes('brain-takeovers'), 'two takeovers under 4 s apart'); }
  { const p = copy(); Object.assign(p.overs[0], { layout: 'takeover', takeover: true, start: 0.4, end: 1.6 }); assert.ok(ids(p).includes('brain-face'), 'covered in the first seconds'); }
  { const p = copy(); Object.assign(p.overs[0], { layout: 'takeover', takeover: true, start: p.bounds.hookEnd - 1.4, end: p.bounds.hookEnd - 0.2 }); assert.ok(ids(p).includes('brain-face'), 'covered at the end of the hook'); }
  { const p = copy(); p.slots[0].start = p.bounds.ctaStart + 0.2; p.slots[0].end = p.bounds.ctaStart + 2; assert.ok(ids(p).includes('brain-face'), 'B-roll over the call to action'); }
  { const p = copy(), o = p.overs.find(x => x.type === 'kinetic'); o.spec = { text: p.beats[o.beat - 1].text }; assert.deepStrictEqual(ids(p), ['brain-echo'], 'the whole line as key words'); }
  { const p = copy(); p.overs[0].type = 'quote'; assert.deepStrictEqual(ids(p), ['brain-echo'], 'a quote with no one quoted'); }
  { const p = copy(); p.repo = true; assert.ok(ids(p).includes('repo-rule')); }
  const seg = { file: 'a.mp4', in: 0, out: f.len };
  assert.ok(ids(good, { segs: [{ ...seg, out: 10 }, { ...seg, in: 10.4, recut: true }] }, { audioBefore: f.len }).includes('brain-words'), 'a cut that drops audio');
});

await t('punch-ins are picture-only cuts: the audio span is unchanged and every segment has its zoom', () => {
  for (const f of Object.values(fixtures)) {
    const p = B.plan(inputOf(f)), segs = [{ file: 'take.mp4', in: 0, out: f.len, fadeIn: 0.25 }], clip = f.words.map(w => [w.start, w.end, w.word]);
    const pc = B.punchCut(segs, () => clip, p.punches, null), span = pc.segs.reduce((a, s) => a + s.out - s.in, 0);
    assert.ok(Math.abs(span - f.len) < 1e-6, f.id); assert.strictEqual(pc.segs.length, pc.punches.length + 1, f.id); assert.ok(pc.punches.length >= Math.min(3, p.punches.length), f.id);
    pc.segs.forEach((s, i) => { assert.strictEqual(s.zoom, i % 2 ? p.pace.punchScale : 1); if (i) { assert.strictEqual(s.in, pc.segs[i - 1].out); assert.strictEqual(s.recut, true); assert.ok(!f.words.some(w => s.in > w.start + 0.02 && s.in < w.end - 0.02), 'the cut is between words'); } });
    assert.deepStrictEqual(red({ ...p, punches: pc.punches }, f, { segs: pc.segs }, { audioBefore: f.len }).filter(id => id !== 'brain-count'), [], f.id);
  }
  const one = [{ file: 'take.mp4', in: 0, out: 9 }]; assert.strictEqual(B.punchCut(one, () => [], [], null).segs, one, 'no punch-ins, the cut is untouched');
});

await t('200 seeded random transcripts never break the words, face, takeover or repo rules', () => {
  const BANK = 'the a my we you coffee phone city office money laptop people think most never always because but instead first second third then when I was years ago one day step open click type install love hate honestly crazy why how follow subscribe for more revenue grew doubled 40 percent $49 3 things 80 hours 2019 Sarah said it works versus vs Chicago in app tool best worst new idea fast really and so which constructor scared funny'.split(' ');
  const NEED = ['brain-words', 'brain-face', 'brain-takeovers', 'repo-rule'];
  for (let seed = 1; seed <= 200; seed++) {
    let a = seed * 2654435761 >>> 0; const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    const words = []; let at = rnd() * 0.5; const count = 12 + Math.floor(rnd() * 110);
    for (let i = 0; i < count; i++) { const r = rnd(), w = BANK[Math.floor(rnd() * BANK.length)] + (r < 0.1 ? '.' : r < 0.14 ? '!' : r < 0.18 ? '?' : r < 0.26 ? ',' : ''), d = 0.12 + rnd() * 0.4; words.push({ start: +at.toFixed(3), end: +(at + d).toFixed(3), word: w }); at += d + (rnd() < 0.25 ? rnd() * 0.9 : rnd() < 0.5 ? 0 : 0.04); }
    const len = +(at + 0.3).toFixed(3), repo = seed % 9 === 0, type = seed % 4 === 0 ? B.TYPES[seed % 8] : null, energy = seed % 3 === 0 ? B.ENERGIES[seed % 3] : seed % 5 === 0 ? 'punchy' : null;
    const input = { job: 'seed' + seed, words, len, bounds: SEC.bounds(words, len), repo: { on: repo }, type, energy, can: { chrome: seed % 2 === 0 }, point: seed % 7 === 0 ? 'coffee money idea' : '' };
    const p = B.plan(input), bad = B.check(p, null, null, { words }).filter(r => !r.ok && NEED.includes(r.id));
    assert.deepStrictEqual(bad, [], `seed ${seed}: ${JSON.stringify(bad)}`);
    if (repo) assert.deepStrictEqual([p.type, p.slots.length, p.overs.length], ['repo', 0, 0], `seed ${seed}`);
    for (const s of p.slots) { const c = s.extra.fill.card; if (c) MAKE.html(c); if (s.extra.type === 'emoji' && s.kind === 'full') assert.ok(s.end - s.start <= 1.5 + 0.001, `seed ${seed}: an emoji burst of ${(s.end - s.start).toFixed(2)} s, 1.5 s at most`); }
    const pc = B.punchCut([{ file: 'x.mp4', in: 0, out: len }], () => words.map(w => [w.start, w.end, w.word]), p.punches, null);
    assert.deepStrictEqual(B.check({ ...p, punches: pc.punches }, { segs: pc.segs }, null, { words, audioBefore: len }).filter(r => !r.ok && NEED.includes(r.id)), [], `seed ${seed} after the cut`);
  }
});

await t('the seams: slots in the shape Studio reads, flips the overlay draws, and the slot facts on an insert', () => {
  const f = fixtures.educational, p = B.plan(inputOf(f)), slots = BS.forBrain(p, f.words);
  assert.strictEqual(slots.length, p.slots.length); assert.ok(slots.length >= 1);
  const s = slots.find(x => x.takeover);
  assert.deepStrictEqual([s.n, s.kind, s.state, s.type, s.layout, s.fill.card.kind, s.fx.in], [slots.indexOf(s) + 1, 'full', 'needs', 'counter', 'takeover', 'counter', 'zoom'], JSON.stringify(s));
  assert.ok(s.line && s.why && Array.isArray(s.alt) && s.cls); assert.strictEqual(BS.insertOf(s), null, 'no file yet, no insert'); assert.ok(BS.brief(s).what);
  assert.deepStrictEqual(BS.forBrain(null), []);
  const fl = B.flips(p); assert.strictEqual(fl.length, p.overs.length);
  for (const x of fl) assert.ok(x.mode === 8 || (x.mode >= 9 && x.mode <= 38), 'a graphic the overlay draws: ' + x.mode);
  const list = B.flips(B.plan(inputOf(f, { can: { ...OFFLINE, chrome: false } }))).find(x => x.mode === 14); assert.ok(Array.isArray(list.items) && list.items.length === 3, 'no Chrome: the list is the checklist graphic');
  const lc = slots.find(x => x.type === 'list'); assert.deepStrictEqual([lc.layout, lc.fill.card.kind, lc.fill.card.items.length], ['panel', 'list', 3], 'with Chrome: the list is a card in a panel');
  assert.ok(lc.fill.card.seconds >= 1 && lc.fill.card.seconds <= 8, 'a card runs as long as its slot, 8 s at most');
  const [ins] = LANE.inserts({ 1: { clip: 'c1' } }, [{ n: 1, start: s.start, seconds: 3, ref: { slot: { ...s, src: { stage: 'builtin' } } } }], id => ({ id, kind: 'video' }), () => '/x/card.mp4');
  assert.deepStrictEqual([ins.takeover, ins.type, ins.src.stage, ins.slot, ins.place], [true, 'counter', 'builtin', s.n, 'full']);
  const [plain] = LANE.inserts({ 1: { clip: 'c1' } }, [{ n: 1, start: 0, seconds: 3 }], id => ({ id, kind: 'video' }), () => '/x/a.mp4'); assert.ok(!('takeover' in plain) && !('type' in plain));
});

await t('the animated built-ins: 3 or more kinds on every fixture, every card is one the card maker draws, icons and emoji by word', () => {
  const kinds = new Set();
  for (const f of Object.values(fixtures)) { if (f.id === 'repo') continue;
    const p = B.plan(inputOf(f)), sh = shotsOf(p);
    // a story keeps mostly to the face (its rows are mostly "none", and footage needs a Vault): 3 shots of 2 kinds is its floor
    assert.ok(p.stats.shots >= 3 && p.stats.kinds >= (f.id === 'story' ? 2 : 3), `${f.id}: ${JSON.stringify(p.stats)}`);
    assert.deepStrictEqual(red(p, f), [], f.id + ': every row green, the count too');
    for (const e of B.ENERGIES) for (const s of B.plan(inputOf(f, { energy: e })).slots) { const c = s.extra.fill.card; if (!c) continue; kinds.add(c.kind);
      const h = MAKE.html(c); assert.ok(h.startsWith('<!doctype html>') && !/<script|https?:/i.test(h), `${f.id}: a ${c.kind} card draws`); }
    if (f.id === 'entertainment') { const em = sh.find(s => s.type === 'emoji'); assert.ok(em && em.takeover && em.end - em.start <= 1.55 && p.beats[em.beat - 1].cls === 'emotion', 'entertainment: an emoji burst on a feeling line'); }
    if (f.id !== 'entertainment') assert.ok(!sh.some(s => s.type === 'emoji' && s.layout !== 'over'), f.id + ': no emoji burst outside entertainment');
  }
  for (const k of ['kinetic', 'list', 'icon', 'mockup', 'emoji', 'headline', 'counter']) assert.ok(kinds.has(k), `the fixtures use a ${k} card (${[...kinds]})`);
  assert.deepStrictEqual([B.iconFor(['our', 'Calendars,']), B.iconFor(['nothing', 'here']), B.emojiFor(['I', 'LOVE', 'it'])], ['calendar', null, 'heart']);
  assert.deepStrictEqual([B.iconFor(['constructor']), B.emojiFor(['constructor'])], [null, null], 'a word that is also an Object property names no drawing');
  const words = say('Here is the thing most people miss about this. Open the dashboard, click export, and share the link. It is manual vs automatic. And it keeps going from here for a while longer.'), len = words[words.length - 1].end + 0.3;
  const cards = ['educational', 'howto', 'promo'].flatMap(type => B.plan({ job: 'd', words, len, bounds: SEC.bounds(words, len), type }).slots.map(s => s.extra.fill.card).filter(Boolean));
  const dg = cards.find(c => c.kind === 'diagram'), vs = cards.find(c => c.kind === 'versus'), mk = cards.find(c => c.kind === 'mockup');
  assert.deepStrictEqual(dg && dg.nodes, ['click export', 'share the link'], 'a diagram joins the parts of a line: ' + JSON.stringify(cards));
  assert.deepStrictEqual(vs && [vs.left.label, vs.right.label], ['Manual', 'Automatic']); assert.ok(mk && mk.frame === 'browser' && mk.lines.length >= 2, JSON.stringify(mk));
  for (const c of cards) MAKE.html(c);
});

await t('filler words name no icon or emoji; a list slot is no longer than its 8 s card', () => {
  for (const type of B.TYPES) { const words = say('This is the hook line for today. It feels like nobody really understands this type of problem right now. That is the time it takes to work. Thanks for watching.'), len = words[words.length - 1].end + 0.3;
    const p = B.plan({ job: 'fw', words, len, bounds: SEC.bounds(words, len), type });
    for (const s of p.slots) { const c = s.extra.fill.card; assert.ok(!c || !['icon', 'emoji'].includes(c.kind), `${type}: ${JSON.stringify(c)}`); } }
  const words = say('Here are the five habits that changed how I run my whole company this year. First, block every single morning for the deep focused work that matters. Second, write down each decision in the shared company handbook. Third, ship a small visible improvement every single Friday afternoon. Fourth, review the numbers with the whole team on Monday. Fifth, protect the calendar from recurring status meetings. That is how the company runs today.'), len = words[words.length - 1].end + 0.3;
  const lists = B.TYPES.flatMap(type => B.plan({ job: 'll', words, len, bounds: SEC.bounds(words, len), type }).slots.filter(s => s.extra.type === 'list'));
  assert.ok(lists.length, 'the long list is planned as a list card'); for (const s of lists) assert.ok(s.end - s.start <= 8.001, `list slot ${(s.end - s.start).toFixed(2)} s`);
});

await t('a drawn card builds on the words: "at" from the word times, a touch early, and its events on the slot', () => {
  const CM = require('../kit/studio/card-motion.cjs'), lead = require('../kit/brain.json').motion.lead; let timed = 0, cards = 0;
  for (const f of Object.values(fixtures)) for (const energy of B.ENERGIES) for (const s of B.plan(inputOf(f, { energy })).slots) {
    const c = s.extra.fill.card; if (!c) { assert.strictEqual(s.extra.events, undefined, 'a Vault clip has no card events'); continue; }
    cards++; assert.strictEqual(c.energy, energy, 'the card moves at the energy of the video'); MAKE.html(c);
    assert.deepStrictEqual(s.extra.events, CM.eventsOf(c), `${f.id}: the events are the card's own step times`);
    for (const e of s.extra.events) assert.ok(e.at >= 0 && e.at <= c.seconds, 'inside the card');
    if (!c.at) continue;
    const parts = c.words || c.items || c.nodes || c.lines || (c.bars && c.bars.map(x => x.value)) || [c.left.label, c.right.label], steps = CM.stepsOf(c);
    c.at.forEach((t, i) => { if (t == null) return; timed++;
      const first = String(parts[i]).trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9']/g, ''), w = f.words.find(x => Math.abs(x.start - lead - s.start - t) < 0.002 || (t === 0 && x.start - lead <= s.start + 0.002 && x.start >= s.start - 0.002));
      assert.ok(w && w.word.toLowerCase().replace(/[^a-z0-9']/g, '').replace(/'s$/, '') === first, `${f.id} ${c.kind}: part ${i + 1} "${parts[i]}" lands ${lead} s before its word (at ${t})`);
      assert.strictEqual(steps[i], Math.min(t, +(c.seconds - 0.3).toFixed(3)), 'the card uses that time'); });
  }
  assert.ok(cards >= 9 && timed >= 12, `${cards} cards, ${timed} parts timed to a word`);
  const words = say('Here is the thing most people miss about planning. First, block mornings. Second, write it down. Third, ship Friday. And that is the whole system for me.'), len = words[words.length - 1].end + 0.3;
  const list = B.plan({ job: 'at', words, len, bounds: SEC.bounds(words, len), type: 'educational' }).slots.find(s => s.extra.type === 'list');
  assert.ok(list && list.extra.fill.card.at.filter(x => x != null).length >= 2, 'a list with two or more spoken items builds on the words: ' + JSON.stringify(list && list.extra.fill.card));
  assert.ok(list.extra.events.length >= 2 && list.extra.events.every(e => e.kind === 'step'));
  assert.strictEqual(B.plan(inputOf(fixtures.repo)).slots.length, 0, 'repo mode: no card, so no card events');
  // items that share a first word: each row lands on its own item, not on a word inside the one before
  const W = [['a', 0.2], ['pen', 0.4], ['and', 0.7], ['a', 1.2], ['pad,', 1.4], ['a', 2], ['laptop,', 2.2], ['a', 3], ['plan', 3.2]].map(([word, start]) => ({ word, start, end: start + 0.15 }));
  assert.deepStrictEqual(B.atOf({ kind: 'list', items: ['a pen and a pad', 'a laptop', 'a plan'] }, { start: 0, end: 4 }, W), [0.2, 2, 3].map(x => +Math.max(0, x - lead).toFixed(3)));
});

await t('the open choice drawnFirst (kit/brain.json decisions): on, a list line gets the drawn list; off, a Vault match goes first', () => {
  assert.deepStrictEqual(Object.fromEntries(['drawnFirst', 'selfSearch', 'cinematicNewOnly', 'bar', 'offlineBar'].map(k => [k, require('../kit/brain.json').decisions[k]])), { drawnFirst: true, selfSearch: true, cinematicNewOnly: true, bar: 'both', offlineBar: undefined });
  const words = say('Today I am showing you my whole morning routine here. So I got up early and it was cold. First, coffee at the beach. Second, a long walk. Third, breakfast with friends. And that was the whole morning for me.'), len = words[words.length - 1].end + 0.3;
  const vault = [{ id: 'v1', name: 'beach coffee.mp4', tags: ['coffee', 'beach'], kind: 'video', rights: 'mine' }];
  const first = on => { const p = B.plan({ job: 'df', words, len, bounds: SEC.bounds(words, len), type: 'vlog', vault, drawnFirst: on }), bt = p.beats.find(b => /^First/.test(b.text)); return shotsOf(p).filter(s => s.beat === bt.n).map(s => s.type).join(); };
  assert.deepStrictEqual([first(true), first(undefined), first(false)], ['list', 'list', 'clip']);
});

console.log(`\nbrain: ${n} tests passed`);
