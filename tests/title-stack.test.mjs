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
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); const j = f => JSON.parse(readFileSync(join(d, f), 'utf8')), W = j('shown.json').words; return { of: w => { const x = W.find(q => q.w === w); return { x: x.box[0] * 1080, y: x.box[1] * 1920, w: x.box[2] * 1080, h: x.box[3] * 1920 }; }, has: w => W.some(q => q.w === w), color: w => W.find(q => q.w === w).color, flags: j('textflags.json').flags }; };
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
  // Loop 4c: NEWSLETTER in heavy gold, under it a tiny plain red "never" and a small white "missed a send". The reel it copied stacks ABSOLUTE / BIGGEST / GAME CHANGER
  await t('three lines with no big word named are a stack: every line in the heavy letters, the middle one in the color of the accent, about as wide', () => {
    assert.deepStrictEqual([S.stacked('newsletter|never|missed a send'), S.stacked('newsletter|never|missed a send', { hero: 'newsletter' }), S.stacked('Starlink Mini|for internet'), S.stacked('a|b|c', { words: [{ word: 'b', size: 90 }] }), S.stacked('a|b|c', { words: [{ word: 'b', color: '#ffffff' }] })], [true, false, false, false, true]);
    const T = { caps: ['hero', 'accent', 'sub'], pair: { key: '#fcc040', over: '#ed4729', sub: '#e1ecdb' } }, toks = text => text.split('|').flatMap((l, li) => l.split(' ').map(txt => ({ li, key: li === 0, txt, e: {} })));
    const st = toks('newsletter|never|missed a send'); st[1].e = { color: '#ff0000' }; const mine = st[1].e; S.dress(st, T, { stack: true, own: k => k.e === mine });
    assert.deepStrictEqual(st.map(k => [k.txt, k.key, k.e.color || null]), [['NEWSLETTER', true, null], ['NEVER', true, '#ff0000'], ['MISSED', true, null], ['A', true, null], ['SEND', true, null]], 'a color somebody gave a word stays');
    const st2 = toks('absolute|biggest|game changer'); S.dress(st2, T, { stack: true }); assert.deepStrictEqual(st2.map(k => k.e.color || 'key'), ['key', '#ed4729', 'key', 'key']);
    // the sizes: letters 50 wide at 100 px. The widest line fills the room, a short one is bigger, up to 1.7 times
    const lines = [0, 1, 2].map(li => st2.filter(k => k.li === li)); S.even(lines, x => x.length * 50, 900, 300); const size = lines.map(r => r[0].e.size), wide = lines.map((r, i) => r.map(k => k.txt).join(' ').length * 50 * size[i] / 100);
    assert.deepStrictEqual(size, [225, 255, 150]); assert.ok(wide.every(w => w <= 901 && w >= 900 * 0.6), wide.join());
    S.even(lines, x => x.length * 10, 900, 300); assert.ok(lines.every(r => r[0].e.size <= 300), 'never bigger than a title may be');
    // the small line beside a big word: the capitals, font and color the look has for it. With no look from a reel, nothing changes
    const two = toks('Starlink Mini|for internet').map(k => ({ ...k, key: k.li === 0 })); S.dress(two, T, { font: 'alumni-sans', color: '#e1ecdb' }); assert.deepStrictEqual(two.map(k => [k.txt, k.e.font || null, k.e.color || null]), [['Starlink', null, null], ['Mini', null, null], ['FOR', 'alumni-sans', '#e1ecdb'], ['INTERNET', 'alumni-sans', '#e1ecdb']]);
    const plain = toks('Starlink Mini|for internet'); S.dress(plain, null, { stack: true }); S.dress(plain, {}, { font: 'x' }); assert.deepStrictEqual(plain.map(k => [k.txt, k.key, k.e]), toks('Starlink Mini|for internet').map(k => [k.txt, k.key, k.e]));
    // the draft marks it (kit/word-edits.cjs)
    const WE = require('../kit/word-edits.cjs'), said = 'and the newsletter never missed a send'.split(' ').map((word, i) => ({ start: i, end: i + 0.8, word })), flip = e => { const caps = { flips: [] }; WE.applyCaptions(caps, { ...WE.EMPTY(), titles: [e] }, said); return caps.flips.find(f => f.mode === 7); };
    assert.strictEqual(flip({ say: 'newsletter never missed a send', effect: ['titleBuild:line'], text: 'newsletter|never|missed a send', words: [{ word: 'never', color: '#ec472c' }] }).lines, 'stack');
    assert.strictEqual(flip({ say: 'newsletter never missed a send', text: 'newsletter|never|missed a send', hero: 'newsletter' }).lines, undefined); assert.strictEqual(flip({ say: 'newsletter never missed a send', text: 'newsletter|never missed a send' }).lines, undefined);
  });
  if (chrome) await t('on the frames: NEVER is as heavy as NEWSLETTER and bigger, in the red of the brush word, and "for internet" is a small line of capitals', () => {
    const look = { titleRoles: { caps: ['hero', 'accent', 'sub'], pair: { key: '#fcc040', over: '#ed4729', sub: '#e1ecdb' } }, fontRoles: { hero: 'alumni-sans', small: 'tiktok-sans', accent: 'protest-revolution', sub: 'alumni-sans' } };
    const r = draw({ text: 'newsletter|never|missed a send', key: 'newsletter', lines: 'stack', wordEdit: true, build: 'line' }, look), a = r.of('NEWSLETTER'), b = r.of('NEVER'), c = r.of('MISSED'), end = r.of('SEND');
    assert.ok(b.h > a.h && b.h <= a.h * 1.75 && c.h >= a.h * 0.55, `the letters: ${[a.h, b.h, c.h].map(Math.round)}`); assert.ok(b.w >= a.w * 0.6 && a.w >= (end.x + end.w - c.x) * 0.8, 'about as wide'); assert.deepStrictEqual([r.color('NEVER'), r.color('MISSED') === r.color('NEWSLETTER')], ['#ed4729', true]); assert.deepStrictEqual(r.flags, []);
    const two = draw({ text: 'Starlink Mini|for internet', key: 'Starlink Mini', wordEdit: true, build: 'line' }, look), f = two.of('FOR'), i = two.of('INTERNET'); assert.ok(f.h >= 40 && Math.abs(f.h - i.h) < 6, 'small capitals, never tiny: ' + f.h); assert.strictEqual(two.color('INTERNET'), '#e1ecdb'); assert.deepStrictEqual(two.flags, []);
    const house = draw({ text: 'Starlink Mini|for internet', key: 'Starlink Mini', wordEdit: true, build: 'line' }, { fontRoles: undefined }); assert.ok(house.has('for') && !house.has('FOR'), 'a reel that copies nobody keeps its small words as they are');
    const theirs = draw({ text: 'Starlink Mini|for internet', key: 'Starlink Mini', build: 'line' }, look); assert.ok(theirs.has('for') && !theirs.has('FOR'), 'and a title a reel brought, as in a remake, stays as the reel has it');
  });
  await t('the big word under a small line is no piece that fell off: "and each one owns a" over JOB', () => {
    const w = (word, x, y, ww, h) => ({ kind: 'title', alpha: 1, el: '7@19.5#0', start: 19.5, w: word, font: 'Alumni Sans', box: { x, y, w: ww, h, px: h } }), run = L => { const c = S.start({ fps: 24 }); for (let f = 0; f < 12; f++) c.frame(f, f / 24, L); return c.end().map(x => x.what); };
    assert.deepStrictEqual(run([w('AND', 300, 1220, 110, 72), w('EACH', 425, 1220, 140, 72), w('ONE', 580, 1220, 110, 72), w('OWNS', 705, 1220, 150, 72), w('A', 870, 1220, 40, 72), w('JOB', 470, 1310, 190, 112)]), []);
    assert.deepStrictEqual(run([w('AI', 480, 400, 110, 110), w('AGENTS', 300, 520, 480, 112)]), ['"AI" over "AGENTS" looks like a piece that fell off'], 'a short line as big as the one under it still is');
  });
  console.log(`\ntitle stack: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
