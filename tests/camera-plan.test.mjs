// The camera plan (kit/camera-plan), its first rule: a shot under a planned big word above the head leaves it room (lap3b: the first shot was pushed in to
// match the reference's framing, the head rose to a thin strip under the app's top bar and the planned titles shrank). Replayed on the framing of that lap.
// Run: node tests/camera-plan.test.mjs   (part of npm run check)
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { createRequire } from 'module';
const CP = createRequire(import.meta.url)('../kit/camera-plan/index.cjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const cut = () => ({ segs: [{ in: 0, out: 6, zoom: 1.26, punchY: 1, head: [0.517, 0.699] }, { in: 6, out: 12.5, zoom: 1.38, punchY: 1, head: [0.502, 0.691] }, { in: 12.5, out: 14, zoom: 1.38, punchY: 1, head: [0.519, 0.694] }] });
const lines = [{ n: 1, a: 0, b: 3, said: 'Flour, water, salt and time.', titled: true, where: 'any' }, { n: 2, a: 7, b: 11, said: 'We bake it slow every single night', titled: true, where: 'above' }, { n: 3, a: 13, b: 14, said: 'Comment BREAD.', titled: true, where: 'any' }];
t('a push-in under a big word above the head is held back until the head is low enough for it; the others keep their framing', () => {
  const r = CP.room(cut(), lines); assert.deepStrictEqual(r.cut.segs.map(s => s.zoom), [1.26, 1.305, 1.38]);
  assert.ok(CP.move(0.502, 1.305, 1) >= CP.SAFE_TOP + CP.ROOM - 0.001); assert.match(r.log[0], /^camera: less push-in from 6\.0 s \(138% to 131%\), so the big word of "We bake it slow every single" has its room above the head/);
});
t('never zoomed out past the take itself, and a shot with room is left as it is', () => {
  const c = { segs: [{ in: 0, out: 5, zoom: 1.5, punchY: 0.6, head: [0.3, 0.45] }] }, r = CP.room(c, [{ a: 0, b: 4, said: 'x', titled: true, where: 'above' }]); assert.strictEqual(r.cut.segs[0].zoom, 1);
  const ok = { segs: [{ in: 0, out: 5, zoom: 1.2, punchY: 0.5, head: [0.42, 0.6] }] }; assert.deepStrictEqual(CP.room(ok, [{ a: 0, b: 4, said: 'x', titled: true, where: 'above' }]).log, []);
});
t('camera cuts precede caption measurement on a draft and picture tracking on a render', () => {
  const src=readFileSync(new URL('../kit/reel.cjs', import.meta.url),'utf8');
  const draft=src.indexOf('CAMP.into(build)'),render=src.indexOf('CAMP.into(build, cut)');
  assert(draft>0 && draft<src.indexOf('...CC.into(build)'));
  assert(render>draft && render<src.indexOf('const ensureBase ='));
  assert(src.indexOf('...PFI.fix(build, cut)')>render);
});
// lap5c: the effects pass pushed the take in (slow-push, 7.16 to 10.16 s) under the page on the split, which stayed where it was placed, and the panel came
// down over his eyes; in the storyboard the same push zoomed the panel itself to its byline. A camera effect keeps off every page on the split
t('no camera move while a page is on the split: a camera effect keeps the longer part of its window off the page, or goes; other effects stay', () => {
  const inserts = [{ file: 'pages/page-harbor.jpg', at: 4, dur: 2.5, place: 'top', card: true, page: { name: 'Harbor Pottery Studio' } }, { file: 'clip.mp4', at: 9, dur: 2, place: 'full' }];
  const fx = [{ fx: 'lean-in', start: 1, end: 2 }, { fx: 'slow-push', start: 2, end: 5 }, { fx: 'checklist', start: 4.5, end: 6, text: 'a|b' }, { fx: 'slow-push', start: 4, end: 7 }, { fx: 'slow-push', start: 8.5, end: 10.5 }];
  const r = CP.offSplits(fx, inserts);
  assert.deepStrictEqual(r.effects.map(e => [e.fx, e.start, e.end]), [['lean-in', 1, 2], ['slow-push', 2, 4], ['checklist', 4.5, 6], ['slow-push', 8.5, 10.5]]);
  assert.strictEqual(r.log.length, 2); assert.match(r.log[0], /slow-push at 2\.0 s keeps off the page on the split \(now 2\.0 to 4\.0 s\)/); assert.match(r.log[1], /slow-push at 4\.0 s is left out/);
});
t('the effects pass of a render and the preview of the storyboard both keep camera effects off the page (the cut of the build)', () => {
  const b = mkdtempSync(join(tmpdir(), 'camera-plan-')); try {
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ in: 0, out: 9 }], inserts: [{ file: 'p.jpg', at: 4, dur: 2.5, place: 'top', card: true }] }));
    const r = CP.effectsFor(b, [{ fx: 'slow-push', start: 4, end: 7 }, { fx: 'lean-in', start: 1, end: 2 }]); assert.deepStrictEqual(r.effects.map(e => e.fx), ['lean-in']); assert.strictEqual(r.log.length, 1);
    assert.deepStrictEqual(CP.effectsFor(join(b, 'none'), [{ fx: 'slow-push', start: 4, end: 7 }]).effects.length, 1, 'no cut: nothing to keep off');
  } finally { rmSync(b, { recursive: true, force: true }); }
  const src = f => readFileSync(new URL('../kit/' + f, import.meta.url), 'utf8');
  assert.match(src('fx.cjs'), /camera-plan\/index\.cjs'\)\.effectsFor\(/, 'the effects pass (kit/fx.cjs) runs it on its plan');
  assert.match(src('studio/quick-render.mjs'), /CAMP\.(offSplits|effectsFor)\(/, 'the quick preview and the storyboard run it on the effects they draw');
});
// lap5c d8: the plan's slow-push on "is their operating system" ran on into "Mike and I just set the direction", and the take pushed in under DIRECTION,
// which was placed for the head as it was: it crossed his eyes. (Draft 9 was right only because the agent cut the push short by hand.) Replayed on a bakery
const lines5 = [{ n: 1, a: 0, b: 3.02, said: 'We bake it slow every single night', titled: true, where: 'above' }, { n: 2, a: 3.52, b: 5, said: 'Crumbly is their best seller', titled: true, where: 'above' },
  { n: 3, a: 5.6, b: 6.68, said: 'Rosa and I just set the recipe', titled: true, where: 'above' }, { n: 4, a: 7.26, b: 11.7, said: 'and the rest is just the oven', titled: true, where: 'any' }];
t('lap5c d8: a camera effect keeps off every line whose planned big word stands above the head, as off a page on the split', () => {
  const r = CP.keepOff([{ fx: 'slow-push', start: 3.92, end: 6.42 }, { fx: 'slow-push', start: 6.9, end: 10 }, { fx: 'checklist', start: 4, end: 6, text: 'a|b' }], { lines: lines5 });
  assert.deepStrictEqual(r.effects.map(e => [e.fx, e.start, e.end]), [['slow-push', 6.9, 10], ['checklist', 4, 6]], JSON.stringify(r.effects));
  assert.strictEqual(r.log.length, 1); assert.match(r.log[0], /slow-push at 3\.9 s is left out: .*big word stands above the head/);
  const both = CP.keepOff([{ fx: 'lean-in', start: 4.5, end: 9.5 }], { lines: lines5, inserts: [{ at: 8, dur: 2, place: 'top', card: true }] });
  assert.deepStrictEqual(both.effects.map(e => [e.start, e.end]), [[6.68, 8]], 'the longer part between the big word and the page');
  assert.match(readFileSync(new URL('../kit/camera-plan/index.cjs', import.meta.url), 'utf8'), /linesFor\(build\)/, 'the effects pass and the preview read the plan\'s lines');
});
t('lap5c: a push-in that is held back is held back for real, never rounded up to what it was', () => {
  const c = { segs: [{ in: 6.06, out: 7.06, zoom: 1.327, punchY: 1, head: [0.51, 0.698] }] }, r = CP.room(c, [{ a: 0, b: 1, said: 'Rosa and I just set the recipe', titled: true, where: 'above' }]);
  assert.ok(r.cut.segs[0].zoom < 1.327 && CP.move(0.51, r.cut.segs[0].zoom, 1) >= CP.SAFE_TOP + CP.ROOM, JSON.stringify(r.cut.segs[0]));
});
console.log(`\ncamera plan: ${n} tests passed`);
