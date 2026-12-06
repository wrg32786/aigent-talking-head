// The camera plan (kit/camera-plan), its first rule: a shot under a planned big word above the head leaves it room (lap3b: the first shot was pushed in to
// match the reference's framing, the head rose to a thin strip under the app's top bar and the planned titles shrank). Replayed on the framing of that lap.
// Run: node tests/camera-plan.test.mjs   (part of npm run check)
import assert from 'assert';
import { readFileSync } from 'fs';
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
t('it runs after every draft and before every render, with the plan check', () => { assert.strictEqual((readFileSync(new URL('../kit/reel.cjs', import.meta.url), 'utf8').match(/\.\.\.CAMP\.into\(build(, cut)?\), \.\.\.PFI\.fix\(build(, cut)?\)/g) || []).length, 2); assert.ok(readFileSync(new URL('../kit/reel.cjs', import.meta.url), 'utf8').includes('...CAMP.into(build, cut), ...PFI.fix(build, cut)'), 'a render: on the cut it holds'); });
console.log(`\ncamera plan: ${n} tests passed`);
