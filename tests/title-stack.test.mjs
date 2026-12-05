// Lines of a title that stand over each other (kit/title-stack.cjs): in Loop 4 "AI" sat on top of AGENTS like a piece that fell off, and the red word over a gold one was tiny.
// Run: node tests/title-stack.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'stack-')), S = require('../kit/title-stack.cjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

try {
  await t('a short word that says something is on the line of the big word; "the" and "only a" are not', () => {
    const u = (text, hero) => { const rows = text.split('|').map(l => l.split(' ')), flat = rows.flat(), H = hero.split(' '), a = flat.findIndex((_, i) => H.every((h, k) => flat[i + k] === h)), r = S.unit(rows, a, a + H.length - 1); return [r.rows.map(x => x.join(' ')).join('|'), r.rows.flat().slice(r.a, r.z + 1).join(' ')]; };
    for (const [text, hero, want, big] of [['AI|AGENTS', 'AGENTS', 'AI AGENTS', 'AI AGENTS'], ['we have numerous AI|AGENTS', 'AGENTS', 'we have numerous|AI AGENTS', 'AI AGENTS'], ['in|10|DAYS', 'DAYS', 'in|10 DAYS', '10 DAYS'], ['STEP|2', 'STEP', 'STEP 2', 'STEP 2'], ['with only a|Starlink Mini', 'Starlink Mini', 'with only a|Starlink Mini', 'Starlink Mini'], ['Comment|FREEDOM', 'FREEDOM', 'Comment|FREEDOM', 'FREEDOM'], ['so your|business', 'business', 'so your|business', 'business']]) assert.deepStrictEqual(u(text, hero), [want, big], text);
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  const draw = (title, o = {}) => { const d = join(work, 'd' + Math.random().toString(36).slice(2)), words = title.text.split(/[ |]/).map((w, i) => [+(0.2 + i * 0.15).toFixed(2), +(0.33 + i * 0.15).toFixed(2), w]); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', fontRoles: { hero: 'alumni-sans', accent: 'protest-revolution', small: 'tiktok-sans' }, titleEntrance: 'none', titleFlicker: false, ...o, flips: [{ start: 0.2, end: 2.6, mode: 7, phrase: true, snap: false, build: 'word', words, ...title }] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); const j = f => JSON.parse(readFileSync(join(d, f), 'utf8')), W = j('shown.json').words; return { of: w => { const x = W.find(q => q.w === w); return { x: x.box[0] * 1080, y: x.box[1] * 1920, w: x.box[2] * 1080, h: x.box[3] * 1920 }; }, flags: j('textflags.json').flags }; };
  if (chrome) await t('on the frames: AI AGENTS is one line of one size, also when somebody typed two lines', () => {
    const r = draw({ text: 'AI|AGENTS', key: 'AGENTS', wordEdit: true }), a = r.of('AI'), b = r.of('AGENTS'); assert.ok(Math.abs(a.y - b.y) < 12 && Math.abs(a.h - b.h) < 12 && b.x > a.x + a.w, JSON.stringify([a, b])); assert.deepStrictEqual(r.flags, []);
  });
  if (chrome) await t('the stack of Loop 4 is flagged, one like the references is not, and one off to a side is', () => {
    const pile = (...l) => ({ text: l.map(x => x[0]).join(' '), key: l[l.length - 1][0], build: 'pile', each: l.map(([, size, at], i) => ({ i, n: 1, size, font: 'alumni-sans', color: '#f3c45d', at })) }), what = (...l) => draw(pile(...l)).flags.filter(f => f.check === 'stack').map(f => f.what);
    assert.deepStrictEqual(what(['AI', 160, [0.4, 0.25]], ['AGENTS', 160, [0.4, 0.335]]), ['"AI" over "AGENTS" looks like a piece that fell off']); assert.deepStrictEqual(what(['ABSOLUTE', 200, [0.5, 0.2]], ['BIGGEST', 200, [0.5, 0.3]]), []); assert.match(what(['ABSOLUTE', 170, [0.36, 0.2]], ['BIGGER', 170, [0.62, 0.285]])[0] || '', /does not stand over the middle/);
  });
  if (chrome) await t('the brush word is about as wide as the big word it lies on, and never tiny where it crosses the middle', () => {
    const two = draw({ text: 'content creation', key: 'content', stack: 'italic-over' }, { titleRoles: { caps: ['hero', 'accent', 'sub'] } }), k = two.of('CONTENT'), o = two.of('CREATION'); assert.ok(o.w / k.w > 0.75, `${(o.w / k.w).toFixed(2)} as wide`); assert.deepStrictEqual(two.flags, []);
    // with a line under them the brush word crosses the middle, thinner, so it covers no more of the big word than the reels do (kit/brush-check.cjs)
    const r = draw({ text: 'never missed a send', key: 'never', stack: 'italic-over' }, { titleRoles: { caps: ['hero', 'accent', 'sub'] } }), a = r.of('NEVER'), b = r.of('MISSED'); assert.ok(b.w / a.w > 0.5 && b.h / a.h > 0.33, `${(b.w / a.w).toFixed(2)} as wide, ${(b.h / a.h).toFixed(2)} as tall`); assert.deepStrictEqual(r.flags, []);
  });
  console.log(`\ntitle stack: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
