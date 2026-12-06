// A short lockup lands as one stamp and holds (brief26 B2; kit/land-together.cjs, used by kit/autocaption.mjs on kinetic lines): every word of "$9 a month" takes
// the hero's onset and stays at least 0.45 s; the next caption waits for it, or joins when it would flash by; every other line stays as spoken.
// Run: node tests/land-together.test.mjs   (part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), LT = require('../kit/land-together.cjs'), work = mkdtempSync(join(tmpdir(), 'land-'));
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const f = (start, text, hero = 0, step = 0.3) => ({ start, end: +(start + text.split(' ').length * step + 0.1).toFixed(3), text, mode: 0, hero: [hero], words: text.split(' ').map((w, i) => [+(start + i * step).toFixed(3), +(start + i * step + 0.25).toFixed(3), w]) });
try {
  await t('"$9 a month" lands at once on its hero and holds 0.45 s at the least; the line after waits for it; order kept', () => {
    const before = [f(1, 'We teach it live', 1), f(2.3, '$9 a month', 0, 0.12), f(2.72, 'then we build together', 2)], { flips, log } = LT.land(before), p = flips[1];
    const s = p.words.map(w => w[0]); assert.ok(Math.max(...s) - Math.min(...s) <= 0.02 && s[0] === before[1].words[0][0], JSON.stringify(p.words)); assert.ok(p.end >= s[0] + 0.45, `held to ${p.end}`);
    assert.deepStrictEqual([p.land, p.holdMin, flips[0].land], ['together', 0.45, 'spoken']); assert.ok(flips[2].start >= p.end && flips[2].words.every(w => w[0] >= p.end), 'no overlap');
    assert.ok(flips.every((x, i) => !i || x.start >= flips[i - 1].start), 'order kept'); assert.ok(log.some(l => /"\$9 a month" lands at once on "\$9"/.test(l)) && log.some(l => /starts at .* after the hold/.test(l)));
  });
  await t('a line that would flash by after the hold joins it instead, and a spoken line is not touched', () => {
    const { flips, log } = LT.land([f(1, 'Comment DOORS', 1, 0.2), f(1.3, 'below', 0, 0.2), f(3, 'It is not about the doors', 2)]);
    assert.deepStrictEqual(flips.map(x => x.text), ['Comment DOORS below', 'It is not about the doors']); assert.ok(log.some(l => /"below" joins it/.test(l)));
    const sp = f(3, 'It is not about the doors', 2); assert.deepStrictEqual(flips[1], { ...sp, land: 'spoken' }, 'spoken: as it was');
    assert.deepStrictEqual(['$9 a month', 'Comment DOORS', '"one line"', 'It is not about the doors', 'two', 'type one line', 'Start for just'].map(LT.together), [true, true, true, false, false, false, false]);
  });
  await t('autocaption lands the price line at once and the rest as spoken', () => {
    const b = join(work, 'build'); mkdirSync(b); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 8 }] }));
    const said = 'Start for just $9 a month. Then build with us every week.'.split(' '); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': said.map((w, i) => [+(0.3 + i * 0.45).toFixed(2), +(0.3 + i * 0.45 + 0.4).toFixed(2), w]) }));
    const out = execFileSync(process.execPath, [join(ROOT, 'kit', 'autocaption.mjs'), '--out', 'captions.js', '--force', '--no-snap', '--words', '3'], { cwd: b }).toString();
    const caps = {}; new Function('window', readFileSync(join(b, 'captions.js'), 'utf8'))(caps); const L = caps.CAPTIONS.flips.filter(x => x.mode === 0), price = L.find(x => /\$9/.test(x.text));
    assert.strictEqual(price.land, 'together', JSON.stringify(L.map(x => [x.text, x.land]))); assert.ok(L.filter(x => x !== price).every(x => x.land === 'spoken')); assert.match(out, /land: ".*\$9.*" lands at once/);
  });
  console.log(`\nlockups that land at once: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
