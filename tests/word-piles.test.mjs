// Word piles never scatter small words (lap5e item 3: the person picked the first reel's word piles "but only 2 or 3 words at a time"; Studio dropped what
// they said, refused the plan until two lines had piles, and the draft's piles on "set the direction" and "business can run" put each small word in a spot of
// its own, far apart round the head). On two scripts that are no ad, a pottery class and a bakery:
//   1. what they say after a number of the list goes with that pick, and the words it allows at a time are read out of it
//   2. the plan asks for what they picked and no more: one line for a pile of a few words at a time, of that many words, leading up to its big word;
//      and no floor of two lines for a short video
//   3. a pile Studio builds is a tight group with one big word: the words before it one line right on top of it, the words after it stacked together,
//      never one small word alone in a spot of its own
// Run: node tests/word-piles.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), KIT = join(import.meta.dirname, '..', 'kit'), work = mkdtempSync(join(tmpdir(), 'word-piles-'));
process.env.STUDIO_DIR = join(work, 'studio'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs'), RFX = await import('../kit/studio/ref-effects.mjs'), RC = await import('../kit/studio/ref-clusters.mjs'), PS = await import('../kit/studio/pick-said.mjs');
const { slugOf } = await import('../kit/studio/td-bank.mjs'), SAFE = require('../kit/safe-fit.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const beat = (k, start, end, said, moments = ['story']) => ({ n: k, start, end, said, moments, fires: [] });
const POTTERY = () => [beat(1, 0, 3.2, 'I spent ten years at the wheel before I made a bowl I liked.', ['hook']), beat(2, 3.2, 6.4, 'First you wedge the clay until it feels like soft butter.'),
  beat(3, 6.4, 9.6, 'Then you center it, and you have to trust the process.'), beat(4, 9.6, 12.8, 'Open it slowly, pull the walls up, and let it dry a day.'), beat(5, 12.8, 14.6, 'Book a class at the link.', ['cta'])];
const BAKERY = () => [beat(1, 0, 3, 'Our sourdough takes three days and nobody believes me.', ['hook']), beat(2, 3, 6, 'We feed the starter every morning at six.'),
  beat(3, 6, 9.2, 'Then we fold the dough by hand every hour.'), beat(4, 9.2, 12.4, 'It bakes on stone so the crust cracks when it cools.'), beat(5, 12.4, 14, 'Come by before ten.', ['cta'])];
const has = b => b.fires.some(f => /^titleBuild:(pile|cluster)$/.test(f.id));

try {
  // a kinetic reel of a pottery studio whose word piles they pick from a numbered list, as in lap5e
  const dir = join(work, 'wheel'); mkdirSync(dir); writeFileSync(join(dir, 'Reel.md'), '---\nvideomd: 1\nname: wheel\n---\n\n# Teardown\n');
  const it = { id: 1, out: dir, file: 'wheel.mp4', status: 'ready', title: 'the wheel reel' }, key = slugOf('', `${basename(dir)}-wheel.mp4`), times = Array.from({ length: 11 }, (_, i) => ({ start: i * 3.5, end: i * 3.5 + 2 }));
  const fx = [{ id: 'word-pile', ref: key, kind: 'text', status: 'has', studio_effect: 'titleBuild:pile', times, description: 'Many words of mixed sizes build one by one round the head and shoulders' },
    { id: 'clay-grade', ref: key, kind: 'grade', status: 'has', studio_effect: 'finish:warm', times: [{ start: 0, end: 40 }], description: 'Warm clay tones' }];
  writeFileSync(join(process.env.STUDIO_DIR, 'effects-library.json'), JSON.stringify({ [key]: { ref: key, savedAt: 1, effects: fx } }));
  const s = { ...C.defaultState(), job: 'pottery', reference: { mode: 'look', queue: [it], active: 1, out: dir, file: 'wheel.mp4', status: 'ready' } };
  let picks;
  await t('what they say after a number goes with that pick: "only 2 or 3 words at a time" allows three', () => {
    assert.deepStrictEqual(PS.saidOf('1 but only 2 or 3 words at a time and never lime, 3, 4, 5, 8. then draft it', [1, 3, 4, 5, 8]), { 1: { said: 'but only 2 or 3 words at a time and never lime', words: 3 } }, 'the 2 and the 3 of "2 or 3 words" are no picks');
    assert.deepStrictEqual(PS.saidOf('2, 5 with one word at a time', [2, 5]), { 5: { said: 'with one word at a time', words: 1 } });
    assert.deepStrictEqual(PS.saidOf('all of them', []), {});
    RFX.asked(s); const q = s.reference.effectAsk, pile = q.items.find(x => x.id === 'word-pile'), warm = q.items.find(x => x.id === 'clay-grade');
    s.chat.push({ id: 7, role: 'user', from: 'ui', at: new Date(Date.now() + 1000).toISOString(), text: `${pile.n} but only 2 or 3 words at a time, ${warm.n}. then draft it` });
    const r = RFX.answer(s, { use: [pile.n, warm.n], message: 7 }); assert.deepStrictEqual(r.errs, []);
    const use = s.reference.effects.use; assert.deepStrictEqual(use.find(e => e.id === 'word-pile').words, 3); assert.strictEqual(use.find(e => e.id === 'clay-grade').words, undefined);
    picks = use.filter(e => e.ref === key);
  });
  await t('the plan asks for one line of three words at most, leading up to its big word; a pottery and a bakery script', () => {
    const k = RC.kinetic([{ title: 'the wheel reel', moves: 0.8, picked: picks, all: fx }]); assert.strictEqual(k.words, 3);
    for (const [plan, say, hero] of [[POTTERY(), 'trust the process', 'process'], [BAKERY(), 'fold the dough', 'dough']]) {
      assert.strictEqual(RC.need(k, plan).n, 1, 'one line, as they asked for a few words at a time');
      assert.match(RC.short(plan, k), /put titleBuild:cluster on one line at least, a short phrase each of 3 words at most, as they asked/);
      const added = RC.carry(plan, k); assert.strictEqual(added.length, 1); const f = plan.find(has).fires.find(x => x.id === 'titleBuild:cluster');
      assert.deepStrictEqual([f.say, f.fields.hero], [say, hero], 'the words that lead up to the big word');
      assert.strictEqual(RC.short(plan, k), null, 'saved with one');
    }
    // picked with nothing said: a third of the reel's rate, one line at least (it was two at least)
    const busy = RC.kinetic([{ title: 'the wheel reel', moves: 0.8, picked: picks.map(({ words, said, ...e }) => e), all: fx }]);
    assert.strictEqual(busy.words, undefined); assert.strictEqual(RC.need(busy, POTTERY()).n, 1);
  });
  let chrome = true; try { (await import('../kit/chrome.mjs')).findChrome(); } catch { chrome = false; }
  if (!chrome) console.log('note: no Chrome to draw frames with: the piles on the frame are not checked');
  else await t('on the frame: the words before the big word are one line right on top of it, the words after it stand together, one big word', () => {
    const ZONE = [506, 760, 913, 1100, 690]; // the head of a talking head, as the face track gives it: x0 y0 x1 y1 and the crown
    const draw = (text, key, build = 'cluster', edits = {}) => { const x = join(work, 'd-' + build + '-' + text.replace(/\W+/g, '-')), words = text.split(/[ |]+/).map((w, i) => [+(0.2 + i * 0.25).toFixed(2), +(0.4 + i * 0.25).toFixed(2), w]); mkdirSync(x); writeFileSync(join(x, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(x, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', titleEntrance: 'none', titleRoles: { caps: ['hero'], pair: { sub: '#cd9876' } }, lockup: { heroColor: '#dfad64', partnerColor: '#a1cfdd' }, captionColor: '#e57392', safeFrame: SAFE.frame(), faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => ZONE) }, flips: [{ mode: 7, start: 0.2, end: 3, text, key, phrase: true, words, build, ...edits }] }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3.5'], { cwd: x, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
      return JSON.parse(readFileSync(join(x, 'shown.json'), 'utf8')).words.filter(w => w.kind === 'title').map(w => ({ w: w.w, color: w.color, px: w.px, x0: w.box[0] * 1080, y0: w.box[1] * 1920, x1: (w.box[0] + w.box[2]) * 1080, y1: (w.box[1] + w.box[3]) * 1920 })); };
    const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
    for (const [text, key, before, after] of [['trust the process', 'process', ['trust', 'the'], []], ['fold the dough', 'dough', ['fold', 'the'], []], ['set the direction', 'direction', ['set', 'the'], []], ['we fold the dough by hand', 'dough', ['we', 'fold', 'the'], ['by', 'hand']]]) {
      const W = draw(text, key), big = W.find(w => w.w === key.toUpperCase()), small = W.filter(w => w !== big), at = l => l.map(x => W.find(w => w.w === x));
      assert.ok(big && small.length === before.length + after.length, `${text}: ${JSON.stringify(W.map(w => w.w))}`);
      assert.ok(small.every(w => big.px >= 2 * w.px), `${text}: one big word (${big.px} px) over small ones (${small.map(w => w.px)})`);
      const pre = at(before), mid = y => (y.y0 + y.y1) / 2;
      for (let i = 1; i < pre.length; i++) assert.ok(Math.abs(mid(pre[i]) - mid(pre[i - 1])) < 0.5 * Math.max(pre[i].px, pre[i - 1].px) && gap(pre[i], pre[i - 1]) <= 60, `${text}: "${pre[i - 1].w} ${pre[i].w}" one line: ${JSON.stringify(pre)}`);
      for (const w of pre) assert.ok(w.y1 <= big.y0 + 4 && big.y0 - w.y1 <= 40, `${text}: "${w.w}" right on top of ${big.w} (${Math.round(big.y0 - w.y1)} px)`);
      const post = at(after); for (let i = 1; i < post.length; i++) assert.ok(gap(post[i], post[i - 1]) <= 40, `${text}: "${post[i - 1].w}" and "${post[i].w}" stand together (${Math.round(gap(post[i], post[i - 1]))} px apart)`);
    }
    for (const build of ['pile', 'cluster']) {
      const W = draw('Mae and I just shape the|clay', 'clay', build, { wordEdit: true, each: [{i:5, color:'#976182'}, {i:6, size:'big'}] });
      const big = W.find(w => w.w === 'CLAY'), small = W.filter(w => w !== big);
      assert.equal(small.length, 6);
      assert.equal(big.color, '#dfad64');
      for (const w of small) assert.equal(w.color, w.w === 'the' ? '#976182' : '#a1cfdd', w.w);
      const first = W.find(w => w.w === 'Mae'), second = W.find(w => w.w === 'and');
      const center = (big.x0 + big.x1)/2, lead = (first.x0 + second.x1)/2;
      assert.ok(Math.abs(lead-center) < 108, `${build} opening pair and hero centers: ${lead}, ${center}`);
      assert.ok(small.every(w => gap(w, big) < big.px), 'the supporting rows sit beside the hero');
    }

  });
  console.log(`\nword piles: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
