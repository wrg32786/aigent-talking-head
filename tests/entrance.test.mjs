// How a big word comes on (kit/entrance.cjs, Higgsfield section 9 and the table of what went wrong in 16): a slam is fully there on its first frame and only
// settles in scale from 1.16, so its first frame is never wider than the screen (1.3 and 1.7 were); every bounce is the gentle 1.22 curve, and a script word
// has none. The overlay's page uses it for the slam and for every entrance that bounced.
// Run: node tests/entrance.test.mjs   (part of npm run check)
import assert from 'assert';
import { readFileSync } from 'fs';
import { createRequire } from 'module';
const E = createRequire(import.meta.url)('../kit/entrance.cjs'), OV = readFileSync(new URL('../kit/overlay.html', import.meta.url), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
t('a slam starts at 1.16, opaque from its first frame, and has settled after 6 frames, on the arrival curve', () => {
  assert.deepStrictEqual([E.slam(0).scale, E.slam(0).alpha], [1.16, 1]); assert.strictEqual(E.slam(6 / 24).scale, 1); assert.ok(E.slam(1 / 24).scale < 1.08, 'most of the way on the next frame: the arrival is the hit');
  for (let f = 0; f < 12; f++) assert.ok(E.slam(f / 24).scale <= 1.16 && E.slam(f / 24).scale >= 1, `frame ${f}`);
  assert.ok(!/1\.7-\.7\*overshoot/.test(OV) && OV.includes('Entrance.move(ctx,e,dt,li,h.size,') && OV.includes('heroEnter(c.entr,{txt,size:fs0'), 'solo and lockup titles share the slam');
});
t('the overshoot is the gentle (0.22, 1.22, 0.36, 1) curve, and none on a script word', () => {
  const peak = Math.max(...Array.from({ length: 201 }, (_, i) => E.over(i / 200))); assert.ok(peak > 1.005 && peak < 1.03, `it overshoots a little: ${peak}`);
  assert.ok(Array.from({ length: 201 }, (_, i) => E.over(i / 200, true)).every(v => v <= 1), 'a script word does not'); assert.deepStrictEqual([E.over(0), E.over(1)], [0, 1]);
  assert.ok(OV.includes('const overshoot=(x,o)=>Entrance.over(cl(x));'), 'every entrance that bounced on its own uses it');
});
console.log(`\nentrance: ${n} tests passed`);
