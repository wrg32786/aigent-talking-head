// The design books (video-ai-skills/typography-principle, video-ai-skills/visual-design) and what they add to type sense (kit/type-sense): ideas from
// Majid Nawaz's Typography Principle and Jim Krause's Visual Design, measured on what a 9:16 draft drew, beside the type rules of Designing with Type and
// never twice. One thing leads a moment, and the words keep one key colour and one accent, none that almost match and none of one lightness side by
// side. It all reaches Studio's agent as a warning in the judge's type sense note, and none of it holds up the storyboard or a render.
// Run: node tests/design-books.test.mjs   (part of npm run check)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'design-books-')); process.env.STUDIO_DIR = join(work, 'studio');
const require = createRequire(import.meta.url), TS = require('../kit/type-sense/index.cjs'), R = require('../kit/rules.cjs'), EM = String.fromCharCode(0x2014);
const read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// a word as shown.json has it: px tall, its box given in px of the 1080 x 1920 frame, still and whole from at to at + 1.5 s (or o.long)
const word = (w, x, y, wd, px, o = {}) => { const at = o.at ?? 1, b = at + (o.long ?? 1.5); return { w, a: Math.round(at * 24), b: Math.round(b * 24), full: [Math.round(at * 24), Math.round(b * 24)], px, color: '#ffffff', box: [x / 1080, y / 1920, wd / 1080, px / 1920], at, kind: 'title', ...o }; };
const els = (l, kinds) => TS.elementsOf({ fps: 24, words: l }, kinds);
const ALL = ['title', 'caption', 'graphic'], cap = at => ['a', 'short', 'one'].map((w, i) => word(w, 300 + i * 140, 1400, 120, 45, { kind: 'caption', at }));
// the golds of a real draft (lap5e): the reference's key colour, the same gold measured again from one of its titles, Studio's own yellow, and its red
const GOLD = '#f3c45d', GOLD2 = '#ffc141', YELLOW = '#ffd400', RED = '#ed4729', GREEN = '#43a047';

try {
  await t('two leads: a title and a graphic, or two titles, up together for half a second with big words a small step apart are a warning; a clear step, a hand-over, captions and small labels are not', () => {
    const L = l => TS.leads(els(l, ALL), TS.capPx(els(l)));
    const app = [word('APP', 300, 300, 400, 124, { at: 11 }), word('C', 100, 900, 110, 110, { kind: 'graphic', at: 10.9, long: 2 }), word('Claude', 230, 920, 300, 71, { kind: 'graphic', at: 10.9, long: 2 }), ...cap(10)];
    assert.deepStrictEqual(L(app).map(x => [x.kind, x.a, x.b, x.kinds, x.share, x.at, +(x.end - x.at).toFixed(2)]), [['two leads', 'APP', 'C Claude', ['title', 'graphic'], 89, 11, 1.5]], 'the app label of a real draft, as big as the title over it');
    assert.deepStrictEqual(L([word('BIG', 300, 300, 400, 150), word('label', 100, 900, 200, 90, { kind: 'graphic', at: 1.2 }), ...cap(1)]), [], 'a label at 60% of the title: one clear lead');
    assert.deepStrictEqual(L([word('ONE', 300, 300, 400, 150, { at: 1 }), word('TWO', 300, 700, 400, 150, { at: 2.2 }), ...cap(1)]), [], 'one title going as the next lands, together 0.3 s: a hand-over');
    assert.deepStrictEqual(L([word('BIG', 300, 300, 400, 150), word('as', 300, 1200, 100, 150, { kind: 'caption' }), word('small', 100, 900, 200, 60, { kind: 'graphic' }), word('label', 400, 900, 200, 60, { kind: 'graphic', at: 1.1 }), ...cap(1)]), [], 'a caption never leads, and two small labels under the title-size bar neither');
    assert.deepStrictEqual(L([word('NO', 300, 300, 400, 60), word('CAPTIONS', 100, 900, 400, 50, { kind: 'graphic' })]).map(x => x.share), [83], 'with no captions the bar is the least a caption stands, 36 px');
    assert.deepStrictEqual(TS.leads(null), []); assert.strictEqual(TS.LIMITS.hierarchy.near, 2 / 3, 'the same step that tells a word from the big word of its title');
    assert.deepStrictEqual(els([word('BIG', 300, 300, 400, 150), word('C', 100, 900, 110, 110, { kind: 'graphic' })]).map(e => e.kind), ['title'], 'the other checks still read titles and captions only');
  });

  await t('the colours: two that almost match, more with a hue than a key colour and one accent, and two of one lightness side by side in a title are warnings; one colour, clearly other colours and plain ones are not', async () => {
    const P = l => TS.palette(els(l)), kinds = l => P(l).map(x => x.kind);
    const near = P([word('CONTENT', 300, 300, 400, 150, { color: GOLD }), word('REELS', 300, 470, 400, 150, { color: GOLD }), word('TWO', 300, 300, 300, 130, { color: GOLD2, at: 5 }), word('WEEKS', 300, 450, 400, 130, { color: GOLD2, at: 5, long: 2 }), word('AWAY', 300, 600, 400, 130, { color: RED, at: 5 }), ...cap(9)]);
    assert.deepStrictEqual(near.map(x => [x.kind, x.a, x.b, x.d, x.wa, x.wb, x.at, x.end]), [['near colours', GOLD, GOLD2, 13, ['CONTENT', 'REELS'], ['TWO', 'WEEKS'], 1, 7]], 'the colour more words have first; the red is another colour');
    assert.deepStrictEqual(kinds([word('GOLD', 300, 300, 400, 150, { color: GOLD }), word('gold', 300, 1400, 300, 45, { kind: 'caption', color: '#e8be5a', at: 3 })]), [], '4 apart: nobody sees it');
    const many = P([word('CONTENT', 300, 300, 400, 150, { color: GOLD }), word('TWO', 300, 300, 400, 150, { color: GOLD2, at: 3 }), word('RUN', 300, 300, 400, 150, { color: YELLOW, at: 5 }), word('AWAY', 300, 300, 400, 150, { color: RED, at: 7 })]);
    assert.deepStrictEqual(many.filter(x => x.kind === 'many colours').map(x => x.colors), [[{ c: GOLD, words: ['CONTENT', 'TWO'] }, { c: YELLOW, words: ['RUN'] }, { c: RED, words: ['AWAY'] }]], 'gold, the gold measured twice as one, yellow and red: three');
    assert.deepStrictEqual(kinds([word('KEY', 300, 300, 400, 150, { color: GOLD }), word('ACCENT', 300, 500, 400, 150, { color: RED, at: 3 }), word('plain', 300, 300, 400, 60, { color: '#789194', at: 5 }), ...cap(7)]), [], 'a key colour, one accent, white and a grey');
    const two = (a, b, gap = 20) => P([word('STOP', 100, 300, 400, 150, { color: a }), word('GO', 500 + gap - 20, 300, 300, 150, { color: b })]);
    assert.deepStrictEqual(two(RED, GREEN).filter(x => x.kind === 'same lightness').map(x => [x.a, x.b, x.ca, x.cb, x.ratio]), [['STOP', 'GO', RED, GREEN, 1.15]], 'red next to green');
    assert.deepStrictEqual(two(RED, GREEN, 200).filter(x => x.kind === 'same lightness'), [], 'apart by more than half their height: they do not touch');
    assert.deepStrictEqual(two(GOLD, RED), [], 'Studio\'s gold next to its red: 2.3 to 1'); assert.deepStrictEqual(two('#ffffff', '#cfcfcf'), [], 'white next to grey: no hue');
    assert.deepStrictEqual(TS.palette(null), []);
    // one scale with the judge's colour row, and one rule for a colour with no hue
    const J = await import('../kit/studio/judge.mjs');
    for (const [a, b] of [[GOLD, GOLD2], ['#ffffff', '#e1ecdb'], [YELLOW, GOLD2], [RED, GREEN]]) assert.strictEqual(TS.distance(a, b), J.colorDistance(a, b), `${a} and ${b}`);
    assert.strictEqual(TS.LIMITS.palette.same, J.LIMITS.color, 'over 14 is another colour, for the judge and for this');
    const { plain } = require('../kit/caption-look.cjs'); assert.ok(plain('#e1ecdb') && plain('#789194') && !plain(GOLD) && !plain('#ffe9a8'), 'white, grey and black have no hue; a pale gold does');
  });

  // a draft's folder where each new warning has something to say, and nothing of Designing with Type does
  const b = join(work, 'job', 'build'); mkdirSync(b, { recursive: true });
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'clips/take.mp4', in: 0, out: 12 }] }));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', flips: [] }) + ';\n');
  writeFileSync(join(b, 'shown.json'), JSON.stringify({ fps: 24, frames: 288, words: [
    word('GOLD', 300, 300, 400, 150, { color: GOLD }), word('LABEL', 300, 900, 400, 130, { kind: 'graphic', at: 1.5 }), ...cap(3),
    word('SAME', 300, 300, 400, 150, { color: GOLD2, at: 4 }), word('MORE', 300, 300, 400, 150, { color: GOLD, at: 6 }),
    word('STOP', 100, 300, 400, 150, { color: RED, at: 8 }), word('GO', 500, 300, 300, 150, { color: GREEN, at: 8 }),
  ] }));
  const NEW = ['two leads', 'near colours', 'many colours', 'same lightness'];

  await t('flags(dir): the new warnings come from a draft\'s folder in the shape of every type sense flag, with what and fix in plain words', () => {
    const L = TS.flags(b);
    assert.deepStrictEqual(L.map(f => [f.drift, f.at, f.end]), [['two leads', 1.5, 2.5], ['near colours', 1, 7.5], ['many colours', 1, 9.5], ['same lightness', 8, 9.5]], JSON.stringify(L, null, 1));
    for (const f of L) assert.ok(f.check === 'type-sense' && Array.isArray(f.words) && !f.words.length && f.start === f.at && f.end >= f.at && f.what.length > 20 && f.fix.length > 20 && !(f.what + f.fix).includes(EM), JSON.stringify(f));
    const by = d => L.find(f => f.drift === d).what;
    assert.match(by('two leads'), /^1 moment has two things up at once that both lead, .*: the title "GOLD" and the graphic "LABEL" at 1\.5 s \(the second at 87% of the first's height, together for 1\.0 s\)$/);
    assert.match(by('near colours'), /^the words are drawn in 1 pair of colours that almost match, .*: #ffc141 on "SAME" next to #f3c45d on "GOLD MORE" \(13 apart, where over 14 is another colour\)$/);
    assert.match(by('many colours'), /#f3c45d on "GOLD MORE SAME", #ed4729 on "STOP", #43a047 on "GO"$/);
    assert.match(by('same lightness'), /"STOP" in #ed4729 next to "GO" in #43a047 at 8\.0 s \(1\.15:1 apart\)$/);
  });

  await t('the judge passes them on in its type sense note, never a flag: its verdict, the storyboard and the render do not wait on them', async () => {
    const rows = TS.row(b), J = await import('../kit/studio/judge.mjs');
    assert.ok(rows.length === 1 && rows[0].id === 'type sense' && rows[0].ok === null && rows[0].ours === `4 warnings: ${NEW.join(', ')}`, JSON.stringify(rows));
    for (const s of ['designing-with-type', 'visual-design', 'typography-principle']) assert.ok(rows[0].note.includes(`video-ai-skills/${s}/SKILL.md`), `the note names ${s}`);
    const f = J.forAgent({ video: 'quick.mp4', job: 'x', kind: 'quick', verdict: 'pass', open: 0, checks: [{ id: 'pace', ok: true, ours: 'fine' }, ...rows], against: [] });
    assert.ok(f.flags.length === 0 && f.notes.length === 1 && f.notes[0].at.length === 4 && f.notes[0].at.every(a => a.what && a.fix), JSON.stringify(f.notes));
    for (const x of ['kit/render.mjs', 'kit/word-checks.mjs', 'kit/studio/sb-ready.mjs']) assert.ok(!/type-sense/.test(read(x)), `${x} holds the storyboard; type sense is not in it`);
    assert.deepStrictEqual(TS.row(join(work, 'none')), []);
  });

  // every check type sense has: the thirteen of Designing with Type and the four these books add
  const KINDS = ['role', 'near twins', 'close accent', 'too many faces', 'flat title', 'small title', 'two leads', 'tight letters', 'open letters', 'tight small caps', 'loose lines', 'crowded lines', 'long line', 'hard to read', ...NEW.slice(1)];
  await t('the Typography Principle and Visual Design skills ship in video-ai-skills/ with each rule, its why and its check, credit their books, point to Designing with Type for what they share, and name only checks that exist', () => {
    const tp = read('video-ai-skills/typography-principle/SKILL.md'), vd = read('video-ai-skills/visual-design/SKILL.md'), dwt = read('video-ai-skills/designing-with-type/SKILL.md'), readme = read('video-ai-skills/README.md');
    for (const [s, name, book, who] of [[tp, 'typography-principle', 'Typography Principle', 'Majid Nawaz'], [vd, 'visual-design', 'Visual Design', 'Jim Krause']]) {
      assert.ok(new RegExp(`^---\\nname: ${name}\\ndescription: "[^"\\n]+"\\n---\\n`).test(s) && s.includes(`${who}, ${book}`) && !s.includes(EM), `${name}: its frontmatter, the book and its author, no em dash`);
      const rows = s.split('\n').filter(l => /^\| [A-Z]/.test(l) && !/^\| Rule/.test(l)); assert.ok(rows.length >= 15 && rows.every(l => l.split(' | ').length === 3), `${name}: each rule has its why and its check`);
      for (const m of s.matchAll(/`type sense` ([a-z ]+)/g)) assert.ok(KINDS.some(k => m[1].startsWith(k)), `${name} names a check type sense does not have: ${m[1]}`);
      assert.ok(s.includes('](../designing-with-type/SKILL.md)'), `${name} points to Designing with Type for the rules they share`);
      assert.ok(readme.includes(`| [${name}](${name}/SKILL.md) | ${book}`) && readme.includes(`| ${who} |`), `the README lists ${name} with its book and author`);
    }
    for (const d of NEW) assert.ok(vd.includes(`\`type sense\` ${d}`), `Visual Design names the check ${d}`);
    for (const d of ['two leads', 'many colours']) assert.ok(tp.includes(`\`type sense\` ${d}`), `Typography Principle names the check ${d}`);
    assert.ok(tp.includes('](../visual-design/SKILL.md)') && vd.includes('](../typography-principle/SKILL.md)') && vd.includes('](../edit-better/SKILL.md)'), 'each points to the others for what is theirs');
    assert.ok(dwt.includes('](../typography-principle/SKILL.md)') && dwt.includes('](../visual-design/SKILL.md)') && /never two colours of the same lightness side by side, nor red against green\. \| [^|]+ \| `type sense` same lightness/i.test(dwt), 'Designing with Type sends its colour rule to the check that now measures it');
    assert.ok(/print/.test(vd) && /left out what belongs to print/.test(vd) && /left out/.test(tp), 'what was left out is said');
  });

  await t('Studio\'s agent is pointed at both: the judge topic names the four checks, the skill index sends what people say to each skill, and the agent guides name the books', () => {
    const judge = read('skills/aigent-studio/topics/judge.md'), index = read('skills/aigent-studio/SKILL-INDEX.md'), prompt = read('skills/aigent-studio/chat-agent-prompt.md');
    for (const d of NEW) assert.ok(judge.includes(`\`${d}\``), `topics/judge.md names ${d}`);
    for (const s of ['typography-principle', 'visual-design']) {
      assert.ok(judge.includes(`video-ai-skills/${s}/SKILL.md`) && read('skills/aigent-studio/topics/font-pairing.md').includes(`video-ai-skills/${s}/SKILL.md`), `the judge and font-pairing topics point at ${s}`);
      assert.ok(new RegExp(`^- .+: video-ai-skills/${s}/SKILL\\.md: .+then studio_plan_video again$`, 'm').test(index), `SKILL-INDEX.md sends what people say to ${s}`);
    }
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(read(f).includes("Majid Nawaz's Typography Principle") && read(f).includes("Jim Krause's Visual Design") && read(f).includes("James Craig and Irene Korol Scala's Designing with Type"), `${f} names the books`);
    assert.ok(/titles, captions, fonts, colours, the layout of the frame, transitions/.test(prompt) && /never a flag, and so is a type sense note\./.test(prompt), 'the chat agent follows the skills for colours and the layout too, and a type sense note is still a warning');
    assert.ok(JSON.parse(read('kit/modules.json')).modules['kit/type-sense/index.cjs'].includes('Visual Design'), 'the module line names what it now checks');
  });
  console.log(`\ndesign books: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
