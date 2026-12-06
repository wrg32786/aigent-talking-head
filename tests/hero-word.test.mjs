// The bold word of a caption line (brief26 B4; kit/script-sense caption-hero, used by kit/autocaption.mjs). In the two-doors reel the bold word was often "It's",
// "it.", "Then", "Before" or "while", and a lone filler got a big line. Now: a number or price, the word they should write, a name, the question word of a
// question, a negation, the action, else the longest word that is no filler; a line of only small words joins its neighbour; the person's own hero wins.
// Run: node tests/hero-word.test.mjs   (part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SS = require('../kit/script-sense/index.cjs'), work = mkdtempSync(join(tmpdir(), 'hero-'));
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// lines in the style of the two-doors take, and the word that should be bold
const TABLE = [["It's not about the doors", 'not'], ['Then we build it together', 'build'], ['Before you pay', 'pay'], ["I've spent two years on this", 'two'], ['What does it cost?', 'What'],
  ['Most people pick the wrong door', 'pick'], ['Door number one is $9', '$9'], ['And then it just works', 'works'], ['While you sleep', 'sleep'], ["Because it's yours", null],
  ['Then', null], ['We made $40,000 in May', '$40,000'], ['Skool runs the whole community', 'Skool'], ['Why does nobody tell you this?', 'Why'], ['You keep the money', 'keep'],
  ['No contracts, no catch', 'No'], ['Just type one line', 'type'], ['Join us this week', 'Join'], ['It changed everything for me', 'changed'], ['Comment DOORS below', 'DOORS']];
const STOP = new Set('a an the and or but of to in on at for with is are was it this that you your i we my our be as by so if do just then before after while when where because still also really very about from it\'s'.split(' '));
try {
  await t('twenty lines of the two-doors take: the bold word is the number, the ask, the name, the question, the negation or the action, never a filler', () => {
    for (const [line, want] of TABLE) { const ws = line.split(' '), h = SS.captionHero(ws, { question: /\?$/.test(line), names: ['Skool'] }), got = h ? ws[h.i].replace(/[,.?]$/, '') : null;
      assert.strictEqual(got, want, `"${line}": ${got}`); if (got) { assert.ok(!STOP.has(got.toLowerCase()), `${got} is a small word`); assert.ok(h.why && !/[A-Z]{3,}:/.test(h.why)); } }
  });
  await t('a lone filler never gets a line of its own: it joins the line before; the person\'s own hero stays', () => {
    const f = (start, end, text, more = {}) => ({ start, end, text, mode: 0, words: text.split(' ').map((w, i) => [start + i * 0.3, start + i * 0.3 + 0.25, w]), ...more });
    const out = SS.captionHeroes([f(1, 2, 'So we build it'), f(2.1, 2.5, 'Then'), f(3, 4, 'Before you pay'), f(5, 6, 'the doors are open', { hero: [3] })]);
    assert.deepStrictEqual(out.map(x => x.text), ['So we build it Then', 'Before you pay', 'the doors are open']); assert.deepStrictEqual(out.map(x => x.hero), [[2], [2], [3]]);
    const src = readFileSync(join(ROOT, 'kit/overlay-files.mjs'), 'utf8'); assert.ok(/lockoverDoc = C => \(\{ hero: C\.hero/.test(src), 'a hero set by hand in cut.json still goes over the line\'s');
  });
  await t('autocaption gives every kinetic line its bold word by these rules and joins a lone filler', () => {
    const b = join(work, 'build'); mkdirSync(b); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 9 }] }));
    const said = "It's not about the doors. Then. Before you pay, ask what it costs.".split(' '), W = said.map((w, i) => [+(0.3 + i * 0.5).toFixed(2), +(0.3 + i * 0.5 + 0.4).toFixed(2), w]);
    writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': W }));
    execFileSync(process.execPath, [join(ROOT, 'kit', 'autocaption.mjs'), '--out', 'captions.js', '--force', '--no-snap'], { cwd: b, stdio: 'pipe' });
    const caps = {}; new Function('window', readFileSync(join(b, 'captions.js'), 'utf8'))(caps); const lines = caps.CAPTIONS.flips.filter(x => x.mode === 0);
    const bold = lines.map(l => l.words[l.hero[0]][2].replace(/[.,]$/, '')); assert.ok(bold.includes('not') && bold.includes('pay'), JSON.stringify(lines.map(l => [l.text, l.hero])));
    assert.ok(!lines.some(l => /^Then\.?$/.test(l.text)), 'no line that is "Then" alone'); assert.ok(lines.every(l => !STOP.has(String(l.words[l.hero[0]][2]).toLowerCase().replace(/[.,]$/, ''))));
  });
  console.log(`\nthe bold word: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
