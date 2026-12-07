// Titles on a curve (kit/arc-title.cjs): in Loop 4 "just set the" ran up the left of the picture and DIRECTION hung over one shoulder. A curve is balanced over the head,
// or the title is straight, and the text check finds one that is neither.
// Run: node tests/arc-title.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'arc-')); process.env.STUDIO_DIR = join(work, 'studio');
const A = require('../kit/arc-title.cjs'), C = await import('../kit/studio/core.mjs'), BEATS = await import('../kit/studio/beat-plan.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const safe = { x0: 60, x1: 1020, y0: 110, y1: 1500 }, head = mid => ({ x0: mid - 130, x1: mid + 130, y0: 620, crown: 560 }), letters = (...w) => s => w.map((x, i) => [...x].map(() => s * (i === w.length - 1 ? 0.5 * 1.25 : 0.5)));

try {
  await t('a curve is over the middle of the head, the same on both sides, and no letter is steep', () => {
    const r = A.lay({ letters: letters('set', 'the', 'TONE'), head: head(540), safe }), g = r.words.flat(); assert.ok(r.size * 1.25 >= A.LIMIT.min);
    const first = g[0], last = g[g.length - 1]; assert.ok(Math.abs((first.x + last.x) / 2 - 540) < r.size * 0.35, 'centered'); assert.ok(Math.abs(first.an + last.an) < 0.12 && Math.abs(first.y - last.y) < r.size * 0.35, 'as far down on both sides');
    assert.ok(g.every(q => Math.abs(q.an) * 180 / Math.PI <= A.LIMIT.lean + 0.5)); assert.ok(g.every((q, i) => !i || q.x > g[i - 1].x), 'it reads from left to right'); assert.ok(Math.min(...g.map(q => q.y)) < 560, 'above the head');
    const over = [[300, 600], [420, 520], [540, 470], [660, 520], [780, 600]], hat = A.lay({ letters: letters('set', 'the', 'TONE'), head: head(540), line: over, safe }); assert.ok(Math.min(...hat.words.flat().map(q => q.y)) < Math.min(...g.map(q => q.y)) - 20, 'clear of a hat');
  });

  await t('where it cannot be balanced and big enough, the same words are straight, the key word on its own line', () => {
    assert.strictEqual(A.lay({ letters: letters('just', 'set', 'the', 'DIRECTION'), head: head(800), safe }), null, 'a head near the edge'); assert.strictEqual(A.lay({ letters: letters('what', 'nobody', 'ever', 'tells', 'you', 'about', 'the', 'RENT'), head: head(540), safe }), null, 'a long sentence');
    assert.deepStrictEqual([A.straight('just set the direction', 'direction'), A.straight('SET the tone now', 'the tone'), A.straight('two weeks', '')], ['just set the|direction', 'SET|the tone|now', 'two weeks']);
  });

  await t('the plan never bends words by itself', () => {
    const beats = ['Nobody ever tells you this', 'Then everything changed for us', 'I left my job to film elk', 'Most people buy a camera but I used my radio', 'Comment COD and I send you the guide'].map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said }));
    assert.ok(!BEATS.suggest({ ...C.defaultState(), job: 'x' }, beats).beats.some(b => b.fires.some(f => f.id === 'titleBuild:arc')));
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  if (chrome) await t('on the frames: balanced, or straight, and one turned by hand is flagged', () => {
    const words = (s, a) => s.split(' ').map((w, i) => [+(a + i * 0.2).toFixed(2), +(a + i * 0.2 + 0.18).toFixed(2), w]), draw = (title, x) => { const d = join(work, 'd' + Math.random().toString(36).slice(2)); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', titleEntrance: 'none', titleFlicker: false, faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => [x - 110, 700, x + 110, 1000, 600]) }, flips: [{ start: 0.2, end: 3, mode: 7, phrase: true, snap: false, ...title }] }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3.4'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); const j = f => JSON.parse(readFileSync(join(d, f), 'utf8')); return { w: j('shown.json').words, flags: j('textflags.json').flags.map(f => f.check) }; };
    const arc = { text: 'set the TONE', key: 'TONE', build: 'arc', words: words('set the TONE', 0.2) }, mid = draw(arc, 540), y = q => q.box[1]; assert.deepStrictEqual([mid.flags, mid.w.length], [[], 3]); assert.ok(y(mid.w.find(q => q.w === 'the')) < y(mid.w.find(q => q.w === 'set')) - 0.005, 'it bends');
    const side = draw({ text: 'just set the DIRECTION', key: 'DIRECTION', build: 'arc', words: words('just set the DIRECTION', 0.2) }, 800), small = side.w.filter(q => q.w !== 'DIRECTION').map(y); assert.deepStrictEqual(side.flags, []); assert.ok(Math.max(...small) - Math.min(...small) < 0.02, 'straight: ' + JSON.stringify(side.w.map(q => [q.w, q.box])));
    const each = (text, e) => draw({ text, key: text, build: 'word', words: words(text, 0.2), each: [{ i: 0, n: text.split(' ').length, ...e }] }, 540).flags; assert.ok(each('NEVER MISSED', { angle: 70 }).includes('steep')); assert.ok(each('NEVER MISSED IT', { curve: 90, angle: 38 }).includes('a curve to one side')); assert.deepStrictEqual(each('MISSED', { angle: -6 }), [], 'a brush word may lean a little');
  });
  console.log(`\narc title: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
