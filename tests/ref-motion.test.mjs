// The motion of the references is in the plan and in the draft: how their titles come in is measured on their frames (kit/motion-match/manner.mjs), ours get the same share of
// moves and places (kit/title-moves.cjs), what else moves in them is carried into a plan that has none of it (kit/studio/ref-motion.mjs), and titles that all stand still are
// flagged before anybody sees the storyboard. Run: node tests/ref-motion.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRequire } from 'module';

const TMP = mkdtempSync(join(tmpdir(), 'ref-motion-')); process.env.STUDIO_DIR = join(TMP, 'state');
const TM = createRequire(import.meta.url)('../kit/title-moves.cjs'), MM = await import('../kit/motion-match/index.mjs'), MO = await import('../kit/studio/ref-motion.mjs');
let n = 0; const t = (m, f) => { f(); n++; console.log('ok ' + m); };
const W = (text, at) => text.split(/[\s|]+/).map((w, i) => [+(at + i * 0.2).toFixed(2), +(at + i * 0.2 + 0.18).toFixed(2), w]);
const title = (text, at, o = {}) => ({ start: at, end: +(at + 1.6).toFixed(2), mode: 7, text, key: text.split('|').pop(), phrase: true, build: 'word', words: W(text, at), wordEdit: true, ...o }), cap = (text, at) => ({ start: at, end: +(at + 0.9).toFixed(2), mode: 0, text, words: W(text, at) });

try {
  t('how titles come in is measured on their frames: one slides in, one is there at once, and one stands below the face', () => {
    // 60 frames of 100 x 100: a white block that grows over 8 frames from frame 10, and one that is whole on frame 35
    const frames = Array.from({ length: 60 }, (_, f) => { const a = new Uint8Array(10000); for (let y = 10; y < 30; y++) for (let x = 10; x < 90; x++) if (f >= 10 && f < 30 && x < 10 + 10 * (f - 9)) a[y * 100 + x] = 255; for (let y = 60; y < 80; y++) for (let x = 10; x < 90; x++) if (f >= 35) a[y * 100 + x] = 255; return a; });
    const T = (f0, f1, y, place) => ({ f0, f1, box: [10, y, 80, 20], size: 'big', place }), F = { fps: 25, texts: [T(10, 29, 10, 'above the head'), T(35, 58, 60, 'below the shoulders')] };
    assert.deepStrictEqual(MM.manner(F, { w: 100, h: 100, n: 60, fps: 25, frames }), { titles: 2, moves: 0.5, low: 0.5 });
  });
  const reel = () => ({ titleEntrance: 'none', flips: [title('I spent|two weeks', 0.2), title('kept|running', 3), cap('the whole time.', 3.5), title('never missed', 6, { stack: 'italic-over' }), title('we have|AI agents', 9), title('each|does a job', 12), title('aigent-os', 15), cap('is their operating system.', 15.4), title('just the|direction', 18), title('Comment|SUCCESS', 21, { hold: true, end: 25 })] });
  t('ours get the same share of moves, spread over the video, in two ways and no more', () => {
    const c = reel(); TM.give(c, { moves: 0.5, low: 0 }); const T = c.flips.filter(f => f.mode === 7), on = T.filter(f => f.entrance); assert.deepStrictEqual([on.length, T[0].entrance, T[7].entrance, new Set(on.map(f => f.entrance)).size], [4, 'stagger-rise', undefined, 2]);
    const d = reel(); TM.give(d, { moves: 0.5, low: 0, ways: ['drop'] }); assert.ok(d.flips.some(f => f.entrance === 'drop') && !d.flips.some(f => f.entrance === 'slide-left'), 'one they picked'); const z = reel(); TM.give(z, { moves: 0, low: 0 }); assert.ok(!z.flips.some(f => f.entrance || f.place), 'a reel whose titles stand still');
    const own = reel(); TM.give(own, { moves: 0.5, low: 0 }, { all: 'pop-zoom' }); assert.ok(!own.flips.some(f => f.entrance), 'one entrance they picked for every title is not changed on half of them');
    const b = join(TMP, 'own', 'build'); mkdirSync(b, { recursive: true }); writeFileSync(join(b, 'cut.json'), '{"segs":[]}'); writeFileSync(join(TMP, 'own', 'motion.json'), '{"moves":0.5,"low":0}'); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ ...reel(), titleEntrance: 'pop-zoom' }) + ';\n');
    assert.deepStrictEqual(TM.into(b), [], 'in a draft too: the look says which one they picked (kit/look.cjs)');
  });
  t('some stand across the chest: the short caption goes along as a line of the title, never two in a row, a brush word stays above the head', () => {
    const c = reel(); TM.give(c, { moves: 0, low: 0.6 }); const low = c.flips.filter(f => f.place === 'chest'); assert.deepStrictEqual(low.map(f => f.text), ['kept|running|the whole time', 'we have|AI agents']); assert.ok(!c.flips.some(f => f.text === 'the whole time.') && low[0].words.length === 5 && low[0].end >= 4.4);
    const hid = reel(); TM.give(hid, { moves: 0, low: 0.6 }, { inserts: [{ at: 2.8, dur: 2 }] }); assert.ok(!hid.flips.find(f => /running/.test(f.text)).place, 'not over B-roll');
    const own = reel(); own.flips.forEach(f => { if (f.mode === 7) f.lock = { at: [0.5, 0.2] }; }); TM.give(own, { moves: 0, low: 0.6 }); assert.ok(!own.flips.some(f => f.place), 'a title somebody locked stays there');
  });
  t('a draft gets it once, and titles that all stand still are one flag', () => {
    const job = join(TMP, 'job'), b = join(job, 'build'), put = c => writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(c) + ';\n'), file = () => readFileSync(join(b, 'captions.js'), 'utf8'); mkdirSync(join(b, 'quick'), { recursive: true }); writeFileSync(join(b, 'cut.json'), '{"segs":[]}'); put(reel());
    assert.deepStrictEqual([TM.into(b), TM.flags(b)], [[], []], 'no reference, nothing to do'); writeFileSync(join(job, 'motion.json'), JSON.stringify({ moves: 0.5, low: 0.3, from: 'the references' }));
    const f = TM.flags(b); assert.deepStrictEqual([f.length, f[0].check], [1, 'motion']); assert.match(f[0].what, /none of the 8 titles moves, and in the references 50% do/); assert.match(f[0].fix, /entrance:/);
    writeFileSync(join(b, 'quick', 'captions.js'), file()); writeFileSync(join(b, 'quick', 'cut.json'), '{"segs":[]}'); assert.strictEqual(TM.flags(join(b, 'quick')).length, 1, 'the quick preview is held to the same');
    assert.match(TM.into(b)[0], /4 come in with a move, 2 stand across the chest/); const once = file(); assert.deepStrictEqual([TM.into(b), file() === once, TM.flags(b)], [[], true, []]);
  });
  t('what moves in the references is carried into a plan that has none of it: once each, apart, one title a line, not on the opening or the ask', () => {
    const beat = (n, said, fires = [], moments = ['story']) => ({ n, start: n * 5, end: n * 5 + 4, said, moments, fires }), hero = say => ({ id: 'titleStyle:hero-word', say, why: 'x' });
    const refs = [{ name: 'reference 1', effects: [['titleBuild:ring', 1], ['graphic:iris', 2], ['transition:flash', 3], ['titleBuild:arc', 5], ['titleBuild:card', 1], ['titleBuild:letter', 1]].map(([studio_effect, k]) => ({ studio_effect, status: 'has', times: Array(k).fill({ start: 1 }) })) }], fits = id => (id === 'titleBuild:card' ? null : ['reveal']), say = x => x.split(' ').slice(0, 2).join(' ');
    const B = () => [beat(1, 'I spent two weeks in the dunes', [hero('two weeks')], ['hook']), beat(2, 'every night I check in', [], ['reveal']), beat(3, 'we have many agents', [hero('many agents')]), beat(4, 'they write our reports', [{ id: 'titleStyle:italic-over', say: 'our reports', why: 'x' }]), beat(5, 'it runs while I am away'), beat(6, 'comment SUCCESS now please', [hero('comment SUCCESS')], ['cta'])];
    const b = B(), got = MO.carry(b, refs, fits, say); assert.deepStrictEqual(got.map(g => [g.id, g.beat]), [['titleBuild:ring', 2], ['graphic:iris', 4]]); assert.ok(!b[0].fires.some(f => /ring|iris/.test(f.id)) && b[5].fires.length === 1);
    assert.ok(b.every(x => x.fires.filter(f => /^title/.test(f.id)).length < 2), 'one title a line'); assert.deepStrictEqual(MO.carry(b, refs, fits, say).filter(g => got.some(q => q.id === g.id)), [], 'what is there is not added again'); assert.deepStrictEqual(MO.carry(B(), [], fits, say), []);
  });
  console.log(`reference motion: ${n} ok`);
} finally { rmSync(TMP, { recursive: true, force: true }); }
