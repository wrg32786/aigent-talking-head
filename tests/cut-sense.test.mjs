// Cut sense (kit/cut-sense) and the In the Blink of an Eye skill (video-ai-skills/): ideas from Walter Murch's In the Blink of an Eye, measured on a 9:16 talking-head reel. A cut lands
// where a thought ends, a framing changes clearly or not at all, and cuts follow how heated each line is. It all reaches Studio's agent as a warning in
// the judge, and none of it holds up the storyboard or a render. The storyboard's lines, and so the beats of the plan, end where a thought ends.
// Run: node tests/cut-sense.test.mjs   (part of npm run check)
import assert from 'assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'cut-sense-')); process.env.STUDIO_DIR = join(work, 'studio');
const require = createRequire(import.meta.url), CS = require('../kit/cut-sense/index.cjs'), SS = require('../kit/script-sense/index.cjs');
const read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// one word every 0.34 s, each 0.3 s long
const say = (text, from = 0) => text.split(' ').map((word, i) => ({ start: +(from + i * 0.34).toFixed(2), end: +(from + i * 0.34 + 0.3).toFixed(2), word }));
const W = say('So I tried it for a week, and the results were wild. Then I quit my job and went all in on the bakery.');
const inWord = (time, words) => words.some(w => w.start < time && time < w.end);

try {
  await t('snap: a time inside a thought moves to the nearest end in reach, a sentence end first, never into a word, never leaving a stub, and says why', () => {
    assert.deepStrictEqual(CS.ends(W).map(e => [e.after, e.kind]), [[6, 'phrase'], [11, 'sentence']]);
    let r = CS.snap([3.1], W); const m = r.moves[0];
    assert.ok(m && m.kind === 'sentence' && m.after === 11 && r.times[0] > W[11].end - 0.001 && r.times[0] < W[12].start, JSON.stringify(r));
    assert.match(m.why, /^inside the word "results": 1\.0 s later, to the end of the sentence \("wild\. \| Then"\)$/);
    r = CS.snap([3.1], W, { maxShift: 0.8 }); assert.ok(r.moves[0].kind === 'phrase' && r.moves[0].after === 6 && r.times[0] < 3.1, 'the sentence end out of reach: the phrase end before it');
    r = CS.snap([CS.ends(W)[0].at, 0, 9], W); assert.deepStrictEqual([r.moves, r.stuck], [[], []], 'on an end, or before or after the words, a time stays');
    r = CS.snap([3.1, 4.5], W); assert.deepStrictEqual(r.moves.map(x => x.after), [6, 11], 'the sentence end would leave a 0.4 s shot before the next cut, so the first takes the phrase end');
    assert.ok(r.times.every(x => !inWord(x, W)) && r.times[1] - r.times[0] >= 1, r.times.join());
    r = CS.snap([3.1], W, { minStub: 4.2 }); assert.ok(!r.moves.length && /no end of one within 1 s that leaves each part 4\.2 s/.test(r.stuck[0].why), JSON.stringify(r));
    const lean = [...say('I went to the'), ...say('store and we baked bread.', 1.8)]; assert.deepStrictEqual(CS.ends(lean), [], 'a pause after "the" is no end of a thought');
    assert.match(CS.snap([1.5], lean).stuck[0].why, /^between "the" and "store", in the middle of a thought/);
  });

  await t('scaleJumps: a cut between two framings of almost the same size is a warning with the change measured; a clear change and none are fine', () => {
    const J = CS.scaleJumps([{ at: 0, zoom: 1 }, { at: 2, zoom: 1.08 }, { at: 4, zoom: 1.08 }, { at: 6, zoom: 1.5 }, { at: 8, zoom: 1, out: 1.07 }, { at: 10, zoom: 1 }, { at: 12, zoom: 1.02 }, { at: 14, zoom: 1.3 }]);
    assert.deepStrictEqual(J.map(j => [j.at, j.change]), [[2, 8], [10, 7]], 'a push-in counts where it ends; 2% is the same framing, 27% and more a new shot');
    const seg = (o = {}) => ({ file: 'take.mp4', in: 0, out: 2, ...o }), cut = segs => ({ segs: segs.map((s, i) => ({ ...s, in: i * 2, out: i * 2 + 2 })) });
    // the look's punch: every other cut 10% closer, as kit/assemble.cjs draws it; a match cut keeps the framing; a big punch ends 12% closer
    assert.deepStrictEqual(CS.scaleJumps(CS.shotsOf(cut([seg(), seg(), seg()]), { punch: 0.1 })).map(j => [j.at, j.change]), [[2, 10], [4, 10]]);
    assert.deepStrictEqual(CS.scaleJumps(CS.shotsOf(cut([seg(), seg({ look: { transition: 'match-cut' } })]), { punch: 0.1 })), []);
    assert.deepStrictEqual(CS.scaleJumps(CS.shotsOf(cut([seg({ zoom: 1.3, look: { bigPunch: true } }), seg({ zoom: 1.3 })]))).map(j => j.change), [12]);
    assert.strictEqual(CS.shotsOf(cut([seg({ zoom: 1.2, look: { push: 0.06 } })]))[0].out.toFixed(3), '1.272');
  });

  await t('density: a calm line that is busy and a heated line where nothing moves are warnings; a steady line, a short heated one and a calm one that holds are not; nor a reel under one change a second', () => {
    for (const c of Object.keys(CS.HEAT)) assert.ok(SS.classes.includes(c), `${c} is a class of kit/script-sense`);
    const lines = [{ n: 1, a: 0, b: 3, cls: 'plain', said: 'calm' }, { n: 2, a: 3, b: 7, cls: 'hook', said: 'heated' }, { n: 3, a: 7, b: 10, cls: 'credential', said: 'steady' }, { n: 4, a: 10, b: 12, cls: 'turn', said: 'short' }, { n: 5, a: 12, b: 16, start: 0, cls: 'cta', said: 'holds' }];
    const D = CS.density([0.5, 1, 1.6, 2.2, 7.2, 7.4, 7.6, 7.8, 8, 8.2, { at: 13 }], lines, { seconds: 16 });
    assert.deepStrictEqual(D.map(d => [d.kind, d.n, d.count]), [['busy', 1, 4], ['flat', 2, 0]]);
    const many = CS.density(Array.from({ length: 40 }, (_, i) => i * 0.75), [], { seconds: 30 });
    assert.deepStrictEqual(many.map(d => [d.kind, d.count, d.perSecond]), [['more with less', 40, 1.33]]);
    assert.deepStrictEqual(CS.density(Array.from({ length: 30 }, (_, i) => i), [], { seconds: 30 }), [], 'one a second is not over the ceiling');
  });

  // a draft's folder: a hook, a calm line and the ask, cut from one take. The edit cuts in at 2.0 s while the take runs on (from 100% to 110%, between
  // "for" and "ten"), a full frame B-roll shot covers a second cut, the cut at 6.9 s takes a pause out between "secret" and "is" and frames clearly closer
  const take = [...say('Most bakers knead their dough, for ten whole minutes every single morning.'), ...say('That is fine, but the real secret', 4.5), ...say('is time.', 7.5), ...say('Comment BREAD.', 8.6)];
  const jd = join(work, 'job'), b = join(jd, 'build'); mkdirSync(join(b, 'fx'), { recursive: true });
  writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': take.map(w => [w.start, w.end, w.word]) }));
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'clips/take.mp4', in: 0, out: 2, zoom: 1 }, { file: 'clips/take.mp4', in: 2, out: 5.5, zoom: 1.1 }, { file: 'clips/take.mp4', in: 5.5, out: 6.9, zoom: 1.2 }, { file: 'clips/take.mp4', in: 7.45, out: 9.6, zoom: 1.6 }], inserts: [{ file: 'broll.mp4', at: 5, dur: 1, place: 'full' }] }));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', flips: [{ mode: 13, start: 6.6, end: 7.4, text: '3 DAYS' }] }) + ';\n');
  writeFileSync(join(b, 'fx', 'plan.resolved.json'), JSON.stringify({ effects: [{ fx: 'slow-push', start: 7, end: 8 }] }));
  const beat = (n, said, cls) => ({ n, said, start: 0, end: 0, fires: [], sense: { class: cls, hero: [] } });
  writeFileSync(join(jd, 'notes.json'), JSON.stringify({ version: 1, notes: [], plan: { beats: [beat(1, 'Most bakers knead their dough, for ten whole minutes every single morning.', 'hook'), beat(2, 'That is fine, but the real secret is time.', 'plain'), beat(3, 'Comment BREAD.', 'cta')] } }));

  await t('flags(dir): a draft read from its folder gives each warning in the plan check\'s shape, with what and fix in plain words', () => {
    const F = CS.flags(b);
    assert.deepStrictEqual(F.map(f => [f.drift, f.at]), [['mid-thought', 2], ['scale', 2], ['flat', 0], ['busy', 4.5]], JSON.stringify(F, null, 1));
    for (const f of F) assert.ok(f.check === 'cut-sense' && Array.isArray(f.words) && f.start === f.at && f.end >= f.at && f.what.length > 20 && f.fix.length > 20 && !/\u2014/.test(f.what + f.fix), JSON.stringify(f));
    assert.match(F[0].what, /^the cut at 2\.0 s lands between "for" and "ten", in the middle of a thought/);
    assert.match(F[0].fix, /^Move it to 1\.7 s, where the phrase ends \("dough, \| for"\): set_word_edits cuts on "for"\./);
    assert.match(F[1].what, /changes by only 10% \(100% to 110%\)/);
    assert.match(F[2].what, /is a heated line \(hook\), and the picture changes only once in 4\.0 s/);
    assert.match(F[3].what, /is a calm line, and the picture changes 6 times in 3\.1 s/);
    assert.deepStrictEqual(CS.flags(join(work, 'none')), [], 'no draft, nothing to say');
  });

  await t('the judge passes them on as a note, never a flag: its verdict, the storyboard and the render do not wait on them', async () => {
    const rows = CS.row(b), J = await import('../kit/studio/judge.mjs');
    assert.ok(rows.length === 1 && rows[0].id === 'cut sense' && rows[0].ok === null && rows[0].ours === '4 warnings: mid-thought, scale, flat, busy' && /video-ai-skills\/in-the-blink-of-an-eye\/SKILL\.md/.test(rows[0].note), JSON.stringify(rows));
    const f = J.forAgent({ video: 'quick.mp4', job: 'x', kind: 'quick', verdict: 'pass', open: 0, checks: [{ id: 'pace', ok: true, ours: 'fine' }, ...rows], against: [] });
    assert.ok(f.flags.length === 0 && f.notes.length === 1 && f.notes[0].at.length === 4 && f.notes[0].at.every(a => a.what && a.fix), JSON.stringify(f.notes));
    assert.ok(/\.\.\.CS\.row\(v\.dir, \{ words: spoken \}\)[^\]]*\], flags = checks\.filter\(c => c\.ok === false\)/.test(read('kit/studio/judge.mjs')), 'the judge adds the row to its checks, and only ok false counts as a flag');
    assert.deepStrictEqual(CS.row(join(work, 'none')), []); assert.deepStrictEqual(CS.row(null), [], 'a folder it cannot read: no row, and the judge goes on');
    // the storyboard is held only by textflags.json, which the render writes (kit/render.mjs, kit/studio/sb-ready.mjs): cut sense is never in it
    for (const x of ['kit/render.mjs', 'kit/word-checks.mjs', 'kit/studio/sb-ready.mjs']) assert.ok(!/cut-sense/.test(read(x)), x);
  });

  await t('the storyboard ends a long line where a thought ends, so the plan\'s beats do too; with no end near, the line is cut at 6 s as before', async () => {
    const { linesOf } = await import('../kit/studio/storyboard.mjs'), text = L => L.map(l => l.words.map(w => w.word).join(' '));
    const long = say('so what I did was I took every single loaf we baked that week, and I gave it away to the people on our street for free');
    assert.deepStrictEqual(text(linesOf(long)), ['so what I did was I took every single loaf we baked that week,', 'and I gave it away to the people on our street for free']);
    const flat = say('so what I did was I took every single loaf we baked that whole week and I gave it away to the people on our street for free');
    assert.deepStrictEqual(text(linesOf(flat)).map(s => s.split(' ').length), [18, 10]);
    assert.deepStrictEqual(text(linesOf(say('Short line one. Short line two.'))), ['Short line one.', 'Short line two.'], 'a sentence end still ends a line');
  });

  await t('the In the Blink of an Eye skill ships in video-ai-skills/ with each rule, its why and its check, and Studio\'s agent is pointed at it', () => {
    const s = read('video-ai-skills/in-the-blink-of-an-eye/SKILL.md');
    assert.ok(/^---\nname: in-the-blink-of-an-eye\ndescription: "[^"]+"\n---\n/.test(s) && !s.includes('\u2014') && /Walter Murch/.test(s) && /In the Blink of an Eye/.test(s), 'frontmatter, the book credited, no em dash');
    assert.ok(/1\. \*\*Emotion\*\*[\s\S]*2\. \*\*Story\*\*[\s\S]*3\. \*\*Rhythm\*\*[\s\S]*4\. \*\*Eye trace\*\*[\s\S]*5\. \*\*Planarity\*\*[\s\S]*6\. \*\*Space\*\*/.test(s), 'what a cut gives up first, in order');
    for (const d of ['mid-thought', 'scale', 'more with less', 'busy', 'flat']) assert.ok(s.includes(`\`cut sense\` ${d}`) || new RegExp(`\`cut sense\`[^|]*\\b${d}\\b`).test(s), `the skill names the check ${d}`);
    assert.ok(s.split('\n').filter(l => /^\| [A-Z]/.test(l) && !/^\| Rule/.test(l)).every(l => l.split(' | ').length === 3), 'each rule has its why and its check');
    for (const f of ['skills/aigent-studio/chat-agent-prompt.md', 'skills/aigent-studio/SKILL.md', 'AGENTS.md', 'README.md']) assert.ok(read(f).includes('video-ai-skills/'), `${f} points at video-ai-skills/`);
    for (const f of ['skills/aigent-studio/SKILL-INDEX.md', 'skills/aigent-studio/topics/cutting.md', 'skills/aigent-studio/topics/judge.md']) assert.ok(read(f).includes('video-ai-skills/in-the-blink-of-an-eye/SKILL.md'), `${f} points at the skill`);
    assert.ok(!existsSync(join(ROOT, 'skills/edit-craft')), 'one copy of the skill: the old folder is gone');
    assert.ok(existsSync(join(ROOT, 'kit/cut-sense/index.cjs')) && JSON.parse(read('kit/modules.json')).modules['kit/cut-sense/index.cjs']);
  });
  console.log(`\ncut sense: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
