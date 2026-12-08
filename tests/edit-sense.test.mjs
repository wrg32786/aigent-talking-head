// Edit sense (kit/edit-sense) and the Edit Better skill (video-ai-skills/edit-better): ideas from Jeff Bartsch's Edit Better, measured on a 9:16
// talking-head reel. The rhythm and the opening, cuts on the beat, the music under the voice, titles against the cuts and the speech, captions over two
// lines, transitions and the grade. It all reaches Studio's agent as a warning in the judge, beside cut sense, and none of it holds up the storyboard or a render.
// Run: node tests/edit-sense.test.mjs   (part of npm run check)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'edit-sense-')); process.env.STUDIO_DIR = join(work, 'studio');
const require = createRequire(import.meta.url), ES = require('../kit/edit-sense/index.cjs'), EM = String.fromCharCode(0x2014);
const read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// one word every 0.34 s, each 0.3 s long
const say = (text, from = 0) => text.split(' ').map((word, i) => ({ start: +(from + i * 0.34).toFixed(2), end: +(from + i * 0.34 + 0.3).toFixed(2), word }));
const kinds = l => l.map(x => x.kind);

try {
  await t('pace: shots that all run as long are a warning, a varied rhythm and a short reel are not; a reel that opens on quiet or a warm-up is one', () => {
    assert.deepStrictEqual(ES.even([2, 4, 6, 8, 10, 12], 14).map(e => [e.kind, e.count, e.spread]), [['even', 7, 0]]);
    assert.deepStrictEqual(ES.even([1, 4, 5, 9, 10, 12], 14), [], 'shots of 1 to 4 s: a rhythm that changes');
    assert.deepStrictEqual(ES.even([2, 4, 6], 8), [], 'under 6 shots says nothing');
    for (const s of ['Hey guys, so today I want to show you', 'Um, so I tried it', 'Welcome back to the channel', 'Today I want to talk about bread', 'So, um, I tried it']) assert.deepStrictEqual(kinds(ES.opening(say(s))), ['warm-up'], s);
    for (const s of ['So I tried it for a week', 'Most bakers knead their dough', 'Okay so I tried it']) assert.deepStrictEqual(ES.opening(say(s)), [], s);
    const late = ES.opening(say('Most bakers knead', 0.9)); assert.deepStrictEqual(late, [{ kind: 'late start', at: 0, end: 0.9, said: 'Most' }]);
    assert.deepStrictEqual(ES.opening(say('Most bakers knead', 0.5)), [], 'the first word at 0.5 s is in time'); assert.deepStrictEqual(ES.opening([]), []);
  });

  await t('sound: cuts that march on the beat are a warning, cuts on it by chance are not; music louder than Studio\'s punchiest pace is one', () => {
    const beats = Array.from({ length: 60 }, (_, i) => +(i * 0.5).toFixed(2));
    assert.deepStrictEqual(ES.onBeat([2, 4, 6, 8, 10, 12, 14], beats, 30).map(e => [e.kind, e.count, e.of, e.chance]), [['on the beat', 7, 7, 0.24]]);
    assert.deepStrictEqual(ES.onBeat([2.2, 4.3, 6, 8.2, 10.3, 12.2, 14.4], beats, 30), [], 'one of seven on a beat: chance');
    assert.deepStrictEqual(ES.onBeat([2, 4, 6], beats, 30), [], 'too few cuts to tell'); assert.deepStrictEqual(ES.onBeat([2, 4, 6, 8, 10, 12], [], 30), [], 'no music, no beat');
    const S = require('../kit/edit-sense/sound.cjs'); assert.strictEqual(S.LOUDEST, 14, 'the punchiest pace keeps the music 14 dB under the voice (kit/brain.cjs)');
    assert.deepStrictEqual(ES.musicLevel({ bed: 'awaken-freedom', bedVol: 0.3 }).map(e => [e.kind, e.under]), [['music level', 10.4]], 'a bed at 0.3, 0.1 dB over the -13 LUFS of the library');
    for (const v of [0.16, 0.2, 0.1]) assert.deepStrictEqual(ES.musicLevel({ bed: 'awaken-freedom', bedVol: v }), [], `${v} is in Studio's range`);
    assert.deepStrictEqual(ES.musicLevel({ bed: 'my-song.wav' }).map(e => e.under), [13.2], 'no bedVol: the 0.22 kit/assemble.cjs mixes at'); assert.deepStrictEqual(ES.musicLevel({}), [], 'no music');
  });

  await t('text: a title that goes out a moment before or after a cut, words on screen nobody says while they talk, and a caption over two lines are warnings', () => {
    const T = (start, end, text, o = {}) => ({ mode: 7, start, end, text, ...o });
    const ac = ES.atCut([T(1, 4.1, 'TEN|MINUTES'), T(5, 7.7, 'EVERY MORNING'), T(9, 10.03, 'ON IT'), T(11, 11.3, 'EARLY'), T(13, 14.1, 'TIED')], [4, 8, 10, 12, 14], { tied: [14] });
    assert.deepStrictEqual(ac.map(e => [e.text, e.side, e.off, e.cut]), [['TEN MINUTES', 'after', 0.1, 4], ['EVERY MORNING', 'before', -0.3, 8]], 'within a frame of the cut, 0.7 s before it, and a title whose exit is the transition there are fine');
    assert.deepStrictEqual(ES.atCut([{ mode: 15, start: 1, end: 4.2, text: 'a quote', sub: 'someone' }], [4], { graphics: new Set([15]) }).length, 1, 'a graphic is a visual event too');
    assert.deepStrictEqual(ES.atCut([{ mode: 0, start: 1, end: 4.1, text: 'a caption' }], [4]), [], 'running captions follow the words and are not titles');
    const W = say('I let time do the work instead of my hands every day', 10);
    const ro = ES.readOver([T(10, 11.5, 'Slow dough rises overnight without any yeast added'), T(11.5, 12.5, 'TIME DOES THE WORK'), T(20, 21, 'Slow dough rises overnight without any yeast')], W);
    assert.deepStrictEqual(ro.map(e => [e.kind, e.at, e.unsaid.length, e.talk]), [['read over talk', 10, 8, 5]], 'words they say are fine, and so is text when nobody talks');
    assert.deepStrictEqual(ES.lines([{ mode: 0, start: 1, end: 2, text: 'Comment|BREAD|for the recipe' }, { mode: 0, start: 2, end: 3, text: 'two|lines' }, { mode: 7, start: 3, end: 4, text: 'a|title|of|four' }]).map(e => [e.kind, e.lines, e.text]), [['caption lines', 3, 'Comment BREAD for the recipe']]);
  });

  await t('picture: a transition on more than one cut in ten, one in the middle of a line, and a finish that changes mid-line are warnings; at a turn they are not', () => {
    const shot = (at, o = {}) => ({ at, name: null, blend: false, exit: false, finish: 'cool', ...o });
    const S = [shot(0), shot(2, { blend: true, name: 'flash' }), shot(4), shot(6, { blend: true, name: 'dissolve' }), shot(8, { blend: true, name: 'polaroid', exit: true }), shot(10, { finish: 'teal' }), shot(12, { finish: 'warm' })];
    assert.deepStrictEqual(ES.transitions(S, [5.8, 11.9]).map(e => [e.kind, e.count ?? e.at, e.of ?? e.name]), [['transitions', 3, 6], ['no reason', 2, 'flash']], 'the one at a turn and a title exit have their reason');
    assert.deepStrictEqual(ES.transitions([shot(0), shot(2, { blend: true, name: 'flash' }), ...[4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map(a => shot(a))], [2]), [], 'one in eleven, at a turn');
    assert.deepStrictEqual(ES.grade(S, [5.8, 11.9]).map(e => [e.at, e.from, e.to]), [[10, 'cool', 'teal']], 'the change at 12 s is where a line starts');
  });

  // a draft's folder where every rule has something to say: a reel that opens late on a warm-up, seven shots of 2 s, every cut on the beat, a loud bed,
  // a title that runs into the next shot, one with words nobody says, a caption of three lines, two transitions (one mid-line) and a finish that
  // changes mid-line
  const take = [...say('Hey guys, so today I want to show you how I bake bread.', 0.8), ...say('Most bakers knead the dough for ten whole minutes every single morning before work.', 4.88), ...say('I let time do the work instead.', 9.64), ...say('Comment BREAD for the recipe.', 12.02)];
  const jd = join(work, 'job'), b = join(jd, 'build'); mkdirSync(b, { recursive: true });
  writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': take.map(w => [w.start, w.end, w.word]) }));
  const seg = (i, o = {}) => ({ file: 'clips/take.mp4', in: i * 2, out: i * 2 + 2, finish: i < 3 ? 'cool' : 'teal', ...o });
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [seg(0), seg(1), seg(2, { transition: 'flash' }), seg(3), seg(4), seg(5, { transition: 'dissolve' }), seg(6)], bed: 'awaken-freedom', bedVol: 0.3 }));
  writeFileSync(join(b, 'beat-grid.json'), JSON.stringify({ beats: Array.from({ length: 29 }, (_, i) => i * 0.5) }));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', flips: [{ mode: 7, start: 6.9, end: 8.1, text: 'TEN WHOLE MINUTES' }, { mode: 7, start: 10, end: 11.4, text: 'Slow dough rises overnight without any yeast added' }, { mode: 0, start: 12, end: 13.7, text: 'Comment|BREAD|for the recipe', words: [] }] }) + ';\n');
  const beat = (k, said, cls) => ({ n: k, said, start: 0, end: 0, fires: [], sense: { class: cls, hero: [] } });
  writeFileSync(join(jd, 'notes.json'), JSON.stringify({ version: 1, notes: [], plan: { beats: [beat(1, 'Hey guys, so today I want to show you how I bake bread.', 'hook'), beat(2, 'Most bakers knead the dough for ten whole minutes every single morning before work.', 'plain'), beat(3, 'I let time do the work instead.', 'turn'), beat(4, 'Comment BREAD for the recipe.', 'cta')] } }));
  const DRIFTS = ['even', 'late start', 'warm-up', 'on the beat', 'music level', 'title at cut', 'read over talk', 'caption lines', 'transitions', 'no reason', 'grade'];

  await t('flags(dir): a draft read from its folder gives each warning in the shape of the cut sense flags, with what and fix in plain words', () => {
    const F = ES.flags(b);
    assert.deepStrictEqual(F.map(f => [f.drift, f.at]), [['even', 0], ['late start', 0], ['warm-up', 0.79], ['on the beat', 0], ['music level', 0], ['title at cut', 6.9], ['read over talk', 10], ['caption lines', 12], ['transitions', 0], ['no reason', 4], ['grade', 6]], JSON.stringify(F, null, 1));
    assert.deepStrictEqual(F.map(f => f.drift), DRIFTS, 'every check, each once (0.79: the first word on the reel\'s frame grid)');
    for (const f of F) assert.ok(f.check === 'edit-sense' && Array.isArray(f.words) && !f.words.length && f.start === f.at && f.end >= f.at && f.what.length > 20 && f.fix.length > 20 && !(f.what + f.fix).includes(EM), JSON.stringify(f));
    assert.match(F[2].what, /^the reel opens on a warm-up, "Hey guys, so today I want", before it says anything$/);
    assert.match(F[5].what, /^1 title goes out a moment before or after a cut, two changes at once: "TEN WHOLE MINUTES" 0\.1 s into the next shot at 8\.0 s$/);
    assert.match(F[6].what, /puts 8 words on screen that are not said, while 5 words are/);
    assert.match(F[9].what, /^the flash at 4\.0 s comes in the middle of a line/);
    assert.deepStrictEqual(ES.flags(join(work, 'none')), [], 'no draft, nothing to say');
  });

  await t('the judge reports measured book failures with locations and revision instructions', async () => {
    const rows = ES.row(b), J = await import('../kit/studio/judge.mjs');
    assert.ok(rows.length === 1 && rows[0].id === 'edit sense' && rows[0].ok === false && rows[0].ours === `11 warnings: ${DRIFTS.join(', ')}` && /video-ai-skills\/edit-better\/SKILL\.md/.test(rows[0].note) && rows[0].at.length === 11, JSON.stringify(rows));
    const f = J.forAgent({ video: 'quick.mp4', job: 'x', kind: 'quick', verdict: 'fail', open: 1, checks: [{ id: 'pace', ok: true, ours: 'fine' }, ...rows], against: [] });
    assert.ok(f.flags.length === 1 && f.notes.length === 0 && f.flags[0].id === 'edit sense' && f.flags[0].at.every(a => a.what && a.fix), JSON.stringify(f.flags));
    assert.ok(/\.\.\.ES\.row\(v\.dir, \{ words: spoken \}\)(, \.\.\.\w+\.row\([^)]*\))*\], flags = checks\.filter\(c => c\.ok === false\)/.test(read('kit/studio/judge.mjs')), 'the judge adds the row to its checks, and only ok false counts as a flag');
    assert.deepStrictEqual(ES.row(join(work, 'none')), []); assert.deepStrictEqual(ES.row(null), [], 'a folder it cannot read: no row, and the judge goes on');
    // the storyboard is held only by textflags.json, which the render writes (kit/render.mjs, kit/studio/sb-ready.mjs): edit sense is never in it
    for (const x of ['kit/render.mjs', 'kit/word-checks.mjs', 'kit/studio/sb-ready.mjs']) assert.ok(!/edit-sense/.test(read(x)), x);
  });

  await t('the Edit Better skill ships in video-ai-skills/ with each rule, its why and its check, credits the book, never splices words, and Studio\'s agent is pointed at it', () => {
    const s = read('video-ai-skills/edit-better/SKILL.md'), more = read('video-ai-skills/edit-better/mix-and-grade.md');
    assert.ok(/^---\nname: edit-better\ndescription: "[^"]+"\n---\n/.test(s) && /Jeff Bartsch/.test(s) && /Edit Better/.test(s) && !(s + more).includes(EM), 'frontmatter, the book credited, no em dash');
    const rows = s.split('\n').filter(l => /^\| [A-Z]/.test(l) && !/^\| Rule/.test(l)); assert.ok(rows.length >= 25 && rows.every(l => l.split(' | ').length === 3), 'each rule has its why and its check');
    for (const d of DRIFTS) assert.ok(new RegExp(`\`edit sense\`[^|]*\\b${d}\\b`).test(s), `the skill names the check ${d}`);
    assert.ok(/Studio never reorders or splices spoken words to change what the speaker said/.test(s) && !/franken/i.test(s + more), 'the meaning stays theirs, and the splicing trick is left out');
    assert.ok(s.includes('[mix-and-grade.md](mix-and-grade.md)') && /^# Edit Better: the mix and the grade/.test(more) && s.includes('](../in-the-blink-of-an-eye/SKILL.md)'), 'its other file and the Murch skill are linked');
    for (const f of ['skills/aigent-studio/SKILL-INDEX.md', 'skills/aigent-studio/topics/judge.md', 'video-ai-skills/README.md']) assert.ok(read(f).includes('edit-better/SKILL.md'), `${f} points at the skill`);
    assert.ok(/edit sense note from studio_judge/.test(read('skills/aigent-studio/chat-agent-prompt.md')) && /`edit sense`/.test(read('skills/aigent-studio/topics/judge.md')));
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(read(f).includes("Jeff Bartsch's Edit Better"), `${f} names the book`);
    assert.ok(JSON.parse(read('kit/modules.json')).modules['kit/edit-sense/index.cjs'], 'edit sense is a module of the kit');
  });
  console.log(`\nedit sense: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }

const custom = {teal:{strength:0.5,dark:0.2}};
assert.deepStrictEqual(ES.grade([{finish:custom},{at:2,finish:{teal:{dark:0.2,strength:0.5}}}],[]),[]);
assert.deepStrictEqual(ES.grade([{finish:custom},{at:2,finish:'mono'}],[])[0].from,'teal (strength 0.5, dark 0.2)');
const build = mkdtempSync(join(tmpdir(),'finish-roundtrip-'));
try {
  const cut = {finish:custom,segs:[{file:'take.mp4',in:0,out:1},{file:'take.mp4',in:1,out:2,finish:structuredClone(custom)}]};
  const R = require('../kit/rules.cjs'), choices = require('../kit/choices.cjs');
  assert.equal(require('../kit/joins.cjs').declared(cut,{},1,R.timeline(cut)),null);
  writeFileSync(join(build,'cut.json'),JSON.stringify(cut));
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS={flips:[]}');
  assert.deepEqual(choices.apply(build,{beats:[{n:2,finish:{teal:{dark:0.2,strength:0.5}}}]}),[]);
  const {bookPlan} = await import('./fixtures/book-plan.mjs');
  const book = require('../kit/book-gates/index.cjs').load().find(b => b.id === 'edit-better');
  const findings = ES.flags(build);
  assert.ok(!findings.some(f => f.drift === 'grade'));
  const scored = require('../kit/book-gates/score.cjs').scoreBook(book, {
    stage:'pre',plan:bookPlan(),storyboard:{findings,readers:['edit-sense']},
    render:{judge:{checks:ES.row(build)}}
  });
  assert.equal(scored.rules.find(r => r.rule === 'pace').score,10);
  const change = {teal:{strength:0.6,dark:0.2}};
  assert.match(choices.apply(build,{beats:[{n:2,finish:change}]})[0],/strength 0.6/);
  assert.deepEqual(JSON.parse(readFileSync(join(build,'cut.json'))).segs[1].finish,change);
} finally { rmSync(build,{recursive:true,force:true}); }
