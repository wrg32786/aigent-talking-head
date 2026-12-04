// Where captions break and where they are (kit/caption-breaks.cjs, kit/caption-look.cjs). In Loop 4 they broke on "in the woods with" and "each one owns", sat on the
// chest, and the agent put commas in the transcript to move the breaks, so the person had to sign it off three times.
// Run: node tests/caption-breaks.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'breaks-')); process.env.STUDIO_DIR = join(work, 'studio');
const CB = require('../kit/caption-breaks.cjs'), CL = require('../kit/caption-look.cjs'), WE = require('../kit/word-edits.cjs'), TXR = await import('../kit/studio/tx-review.mjs'), J = await import('../kit/studio/judge.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); }, text = g => g.map(p => p.map(w => w.word).join(' '));
// the words of Loop 4 with their own times: [start, end, word], as they were signed off first, with no comma in them for a break
const said = l => l.split(' ').reduce((a, x) => { const [word, gap] = x.split('~'), s = a.length ? a[a.length - 1].end + a.gap : 0.2; a.push({ start: +s.toFixed(2), end: +(s + 0.08 + word.length * 0.035).toFixed(2), word }); a.gap = +(gap || 0); return a; }, Object.assign([], { gap: 0 }));
const FOREST = said('I spent two weeks in the woods with just my phone~0.28 and our business kept running the whole time.~0.58 I was out bow hunting elk~0.11 with only a Starlink Mini for internet back at camp.'), OFFICE = said("Back here,~0.26 we have numerous~0.15 AI agents,~0.32 and each one owns a job.~0.48 They write our content,~0.2 build our courses,~0.2 and post our reels.~0.5 aigent-os is their operating system.~0.6 Mike and I just set the direction.~0.58 We teach this and more in The AIgent Academy on Skool,~0.27 so your business can run while you're away.~0.36 Want two weeks away, too?~0.4 Comment FREEDOM.");

try {
  await t('captions end where you pause or a thought ends: the places the owner named, and eight other scripts', () => {
    assert.deepStrictEqual(text(CB.group(FOREST)), ['I spent two weeks', 'in the woods', 'with just my phone', 'and our business', 'kept running the whole time.', 'I was out bow hunting elk', 'with only a Starlink Mini', 'for internet back at camp.']);
    const office = text(CB.group(OFFICE)); for (const p of ['we have numerous AI agents,', 'and each one owns a job.', 'in The AIgent Academy', "can run while you're away."]) assert.ok(office.includes(p), `${p} in ${office.join(' | ')}`);
    for (const f of ['educational', 'promo', 'story', 'opinion', 'vlog', 'howto', 'news', 'repo']) {
      const W = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'brain', f + '.json'), 'utf8')).words.map(w => (Array.isArray(w) ? { start: w[0], end: w[1], word: w[2] } : w)), g = CB.group(W), T = W.map(w => w.word);
      assert.deepStrictEqual(g.flat(), W, f + ': every word, once, in order');
      for (const p of g) { const i = W.indexOf(p[p.length - 1]); assert.ok(!W[i + 1] || W[i + 1].start - W[i].end >= 0.45 || CB.leans(T, i) < 5, `${f}: "${text([p])[0]}" ends on a word that leans on the next one`); assert.ok(p.length <= CB.MAX.words && (p.length === 1 || text([p])[0].length <= CB.MAX.chars), text([p])[0]); }
    }
    assert.ok(text(CB.group(OFFICE, { together: [[OFFICE.findIndex(w => w.word === 'Mike'), OFFICE.findIndex(w => w.word === 'direction.')]] })).includes('Mike and I just set the direction.'), 'what the person wants in one caption is in one');
  });

  await t('a title takes the words along that would be left hanging, and what it says leaves the captions', () => {
    const caps = { captionStyle: 'classic', flips: CB.group(FOREST).map(p => ({ start: p[0].start, end: p[p.length - 1].end, mode: 0, text: text([p])[0], words: p.map(w => [w.start, w.end, w.word]) })) }, e = WE.EMPTY(); e.titles = [{ say: 'Starlink Mini', effect: ['titleStyle:hero-word'] }, { say: 'two weeks', effect: ['titleStyle:hero-word'], text: '2|WEEKS' }, { say: 'running', effect: ['titleStyle:hero-word'] }];
    WE.applyCaptions(caps, e, FOREST); const flips = CB.regroup(caps.flips, { style: 'classic', said: FOREST }).flips, titles = flips.filter(f => f.mode === 7).map(f => f.text), cap = flips.filter(f => f.mode === 0).map(f => f.text);
    assert.deepStrictEqual(titles, ['2|WEEKS', 'kept|running', 'with only a|Starlink Mini'], 'one with its own lines stays as it was typed'); assert.deepStrictEqual(cap.slice(1, 5), ['in the woods', 'with just my phone', 'and our business', 'the whole time.']); assert.ok(!cap.some(x => /Starlink|running|with only/.test(x)) && cap.includes('for internet back at camp.'), cap.join(' | '));
    assert.deepStrictEqual(CB.along(OFFICE, OFFICE.findIndex(w => w.word === 'owns'), 3), { lead: 3, tail: 0 }, 'and each one | owns a job'); assert.deepStrictEqual(WE.merge({ ...WE.EMPTY(), together: ['a b'] }, { together: ['numerous AI agents'] }).together, ['a b', 'numerous AI agents']);
  });

  await t('no comma has to go into the transcript: a fix that is only commas is refused, with what to do instead', () => {
    const f = join(work, 'x.tx.json'), T = { words: [[0, 0.3, 'in'], [0.3, 0.5, 'the'], [0.5, 0.9, 'woods'], [0.9, 1.1, 'wiht']] }; writeFileSync(f, JSON.stringify(T)); const fix = (start, end, text) => ({ start, end, text, why: 'x' });
    assert.throws(() => TXR.correct(T, f, [fix(0.5, 0.9, 'woods,')]), e => e.code === 400 && /break by themselves/.test(e.message) && /together/.test(e.message)); assert.strictEqual(TXR.read(f), null, 'nothing was saved, so nobody has to sign off again');
    assert.deepStrictEqual(TXR.correct(T, f, [fix(0.5, 0.9, 'woods.'), fix(0.9, 1.1, 'with')]).words.map(w => w[2]), ['in', 'the', 'woods.', 'with']);
  });

  await t('captions are where the reference has them, in its plain size, and the judge holds them to it', () => {
    const F = (y, h = 2, every = 2) => ({ version: 1, fps: 24, frames: 240, seconds: 10, events: [], texts: [...Array.from({ length: 10 / every }, (_, i) => ({ size: 'small', box: [30, y - h / 2, 40, h], f0: i * 24 * every, f1: i * 24 * every + 20 })), { size: 'big', box: [10, 14, 80, 10], f0: 0, f1: 60 }] });
    assert.deepStrictEqual(CL.band(F(80)).at, 0.8); assert.deepStrictEqual([CL.band({ ...F(80), texts: F(80).texts.slice(-1) }), CL.band(F(80, 2, 10))], [null, null], 'a few small words are no captions');
    const d = join(work, 'ref'); mkdirSync(d); writeFileSync(join(d, 'frames.json'), JSON.stringify(F(80))); assert.deepStrictEqual(CL.lines(d), { captions: 'classic', 'caption-at': '0.80', 'caption-size': 'small', 'caption-case': 'as-said' }); assert.deepStrictEqual([CL.lines(d, { 'caption-at': '0.65' }), CL.lines(null)], [{}, {}], 'a place somebody measured or wrote stays');
    const row = y => J.check({ seconds: 10, words: [], cuts: [], m: J.measures(F(y)) }, [{ lead: true, seconds: 10, m: J.measures(F(80)), cuts: [] }]).find(r => r.id === 'caption place'); assert.deepStrictEqual([row(66).ok, row(78).ok], [false, true]); assert.ok(/66% of the way down/.test(row(66).ours));
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  if (chrome) await t('on the frames: a plain caption is there whole, never letter by letter', () => {
    const d = join(work, 'draw'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', flips: [{ start: 0.5, end: 2, mode: 0, text: 'with just my phone', words: [[0.5, 0.8, 'with'], [0.8, 1, 'just'], [1, 1.2, 'my'], [1.2, 1.6, 'phone']] }] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
    const w = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words; assert.deepStrictEqual(w.map(x => x.w).sort(), ['just', 'my', 'phone', 'with']); assert.ok(Math.max(...w.map(x => x.full[0])) - Math.min(...w.map(x => x.a)) <= 3, JSON.stringify(w.map(x => [x.w, x.a, x.full])));
  });
  console.log(`\ncaption breaks: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
