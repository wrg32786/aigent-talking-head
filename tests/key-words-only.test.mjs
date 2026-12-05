// Key words only (brief26 B3; kit/key-words-only.cjs, used by kit/autocaption.mjs): fast speech in a kinetic reel shows the main words of each caption line.
// Run: node tests/key-words-only.test.mjs   (part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KW = require('../kit/key-words-only.cjs'), PG = require('../kit/phrase-group.cjs'), work = mkdtempSync(join(tmpdir(), 'keywords-'));
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const f = (start, text, dur, hero) => ({ start, end: start + dur, text, mode: 0, ...(hero != null ? { hero: [hero] } : {}), words: text.split(' ').map((w, i) => [+(start + i * 0.2).toFixed(2), +(start + i * 0.2 + 0.18).toFixed(2), w]) });
try {
  await t('the main words stay: the question word, the numbers, the names, the bold word; "I\'ve spent" is never nothing; a line of small words keeps its longest; what went is said', () => {
    const { flips, log } = KW.keyWords([f(0, 'what is the cost of two doors', 1.4, 5), f(2, "I've spent", 0.5, 1), f(3, 'I built Skool', 0.8, 2), f(4, 'it is the', 0.5)], { names: ['Skool'] });
    assert.deepStrictEqual(flips.map(x => x.text), ['what cost two doors', 'spent', 'built Skool', 'the']); assert.deepStrictEqual(flips.map(x => x.full), ['what is the cost of two doors', "I've spent", 'I built Skool', 'it is the']);
    assert.deepStrictEqual(flips[0].hero, [2], 'the bold word moves with its line'); assert.deepStrictEqual(flips[0].words.map(w => w[2]), ['what', 'cost', 'two', 'doors']);
    assert.ok(log[0] === 'dropped: is the of (from "what is the cost of two doors")' && log.length === 4, JSON.stringify(log));
    const slow = KW.keyWords([f(0, 'you will need the oven and the tray', 3.2, 3)]).flips[0]; assert.ok(slow.words.length >= Math.floor(3.2 / 0.6), `one word every 0.6 s at the least: ${slow.text}`);
  });
  await t('the .srt keeps every word: it is made from what is said', () => {
    const said = 'what is the cost of two doors'.split(' ').map((w, i) => ({ start: i * 0.2, end: i * 0.2 + 0.18, word: w })), caps = { flips: KW.keyWords([f(0, 'what is the cost of two doors', 1.4, 5)]).flips };
    assert.match(PG.toSrt(caps, 10, said), /what is the cost of two doors/);
  });
  await t('autocaption: fast speech on a kinetic reel gets key words only, slow speech and "all" keep every word', () => {
    const run = (rate, more = []) => { const b = join(work, `b${rate}${more.length}`); mkdirSync(b); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 12 }] }));
      const said = 'So what is the real cost of the two doors in this deal and why does it matter for you today'.split(' '); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': said.map((w, i) => [+(0.2 + i / rate).toFixed(2), +(0.2 + i / rate + 0.8 / rate).toFixed(2), w]) }));
      const out = execFileSync(process.execPath, [join(ROOT, 'kit', 'autocaption.mjs'), '--out', 'captions.js', '--force', '--no-snap', ...more], { cwd: b }).toString(), caps = {}; new Function('window', readFileSync(join(b, 'captions.js'), 'utf8'))(caps);
      return { out, n: caps.CAPTIONS.flips.filter(x => x.mode === 0).reduce((a, x) => a + x.words.length, 0) }; };
    const fast = run(4.5), slow = run(2.2), all = run(4.5, ['--caption-words', 'all']);
    assert.match(fast.out, /key words only: 4\.\d words a second/); assert.ok(fast.n < 21, `fast: ${fast.n} words shown of 21`); assert.match(fast.out, /dropped: /);
    assert.strictEqual(slow.n, 21, 'slow speech keeps every word'); assert.strictEqual(all.n, 21, '"all" keeps every word');
  });
  await t('a look says it: "caption-words: all" or "key" in a Reel.md is a caption-words value next to the pill\'s number of words at once, and only a number reaches autocaption as --words', () => {
    const RM = require('../kit/reelmd.cjs'), md = v => `---\nname: x\n---\n# x\n\n## Style\n- captions: kinetic\n- caption-words: ${v}\n`, bad = r => RM.validate(r).errs.filter(e => /caption-words/.test(e));
    for (const v of ['all', 'key', '3']) { const r = RM.parse(md(v)); assert.deepStrictEqual(bad(r), [], v); assert.strictEqual(RM.toPreset(r).captionWords, v); } assert.strictEqual(bad(RM.parse(md('nine'))).length, 1);
    assert.match(readFileSync(join(ROOT, 'kit/reel.cjs'), 'utf8'), /\.\.\.\(\+CAPWORDS > 0 \? \['--words', CAPWORDS\] : \[\]\)/, 'key or all is no number of words a caption (it was --words key: no word limit at all)');
  });
  console.log(`\nkey words only: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
