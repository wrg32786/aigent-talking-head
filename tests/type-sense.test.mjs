// Type sense (kit/type-sense) and the Designing with Type skill (video-ai-skills/designing-with-type): ideas from James Craig and Irene Korol Scala's
// Designing with Type, measured on a 9:16 reel at 1080 x 1920. The faces and their jobs, which word leads, the space between letters and between lines,
// how long a line is, and words on a busy picture. It all reaches Studio's agent as a warning in the judge, beside cut sense and edit sense, and none of it
// holds up the storyboard or a render.
// Run: node tests/type-sense.test.mjs   (part of npm run check)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'type-sense-')); process.env.STUDIO_DIR = join(work, 'studio');
const require = createRequire(import.meta.url), TS = require('../kit/type-sense/index.cjs'), R = require('../kit/rules.cjs'), F = R.fontFaces(), EM = String.fromCharCode(0x2014);
const read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const kinds = l => l.map(x => x.kind);
// a word as shown.json has it: px tall, its box given in px of the 1080 x 1920 frame, still and whole from at to at + 1.5 s
const word = (w, x, y, wd, px, o = {}) => { const at = o.at ?? 1; return { w, a: Math.round(at * 24), b: Math.round((at + 1.5) * 24), full: [Math.round(at * 24), Math.round((at + 1.5) * 24)], px, color: '#ffffff', box: [x / 1080, y / 1920, wd / 1080, px / 1920], at, kind: 'title', ...o }; };
const els = l => TS.elementsOf({ fps: 24, words: l });
const P = (roles, lockups, o) => TS.pairing(Object.fromEntries(Object.entries(roles).map(([k, id]) => [k, F[id]])), lockups, o);

try {
  await t('faces: two families that differ in nothing, an accent too close to the big word, a face set for a job it is not drawn for and more than two fonts and one accent are warnings; every pair Studio ships passes', () => {
    assert.deepStrictEqual(P({ hero: 'anton', sub: 'oswald', small: 'tiktok-sans' }).map(p => [p.kind, p.a, p.b]), [['near twins', 'Anton', 'Oswald']], 'Anton and Oswald differ in none of weight, width, slant and edge; TikTok Sans is wider');
    assert.deepStrictEqual(P({ hero: 'anton', accent: 'barlow-condensed-italic', small: 'tiktok-sans' }).map(p => [p.kind, p.ways]), [['close accent', ['posture']]], 'only the slant tells this accent from the big word');
    assert.deepStrictEqual(P({ hero: 'playfair', accent: 'playfair-italic', small: 'inter-tight-medium' }), [], 'one family with its own italic belongs together');
    assert.deepStrictEqual(P({ hero: 'anton', small: 'anton' }).map(p => [p.kind, p.face, p.role, p.jobs]), [['role', 'Anton', 'small', ['hero']]], 'a display face for the words you read');
    assert.deepStrictEqual(P({}, [{ faces: ['Anton', 'Inter Tight'] }, { faces: ['Bebas Neue', 'TikTok Sans'] }]).map(p => [p.kind, p.families.length]), [['too many faces', 4]]);
    assert.deepStrictEqual(P({}, [{ faces: ['Anton', 'Inter Tight'] }, { faces: ['Anton', 'Permanent Marker'] }, { faces: ['Anton'] }]), [], 'two fonts and one accent');
    // three of the pairs Studio ships set the big word and the words you read in near twins, and let size and colour tell them apart (their reason)
    const shipped = Object.entries(JSON.parse(read('kit/fonts/faces.json')).pairs).map(([id, p]) => [id, Object.fromEntries(['hero', 'sub', 'small', 'accent'].filter(k => p[k]).map(k => [k, p[k]]))]);
    for (const [id, roles] of shipped) assert.deepStrictEqual(P(roles, [], { shipped: true }), [], `the pair ${id} Studio ships`);
    assert.deepStrictEqual(shipped.filter(([, r]) => P(r).length).map(([id]) => id), ['marker', 'team-shirt', 'paint'], 'held to the book alone, these three would be near twins');
    assert.deepStrictEqual(TS.pairing(), []); assert.deepStrictEqual(P({}, null), []);
    const FC = require('../kit/face-contrast.cjs'); assert.deepStrictEqual(FC.differ(F.anton, F.oswald), []);
  });

  await t('which word leads: a word almost as big as the big one in its colour, and a title hardly bigger than the captions, are warnings; a clear step, another colour or words as big on purpose are not', () => {
    const gold = '#f3c45d', H = TS.hierarchy;
    const flat = els([word('5.0', 600, 300, 200, 100, { color: gold }), word('Academy', 100, 420, 300, 80, { color: '#f5c35b' }), word('Skool', 450, 420, 200, 80, { color: '#e1ecdb' }), word('on', 700, 420, 80, 55, { color: gold })]);
    assert.deepStrictEqual(H(flat).map(x => [x.kind, x.hero, x.near]), [['flat title', '5.0', [{ w: 'Academy', share: 80 }]]], 'Skool is in another colour, "on" is a clear step down');
    assert.deepStrictEqual(H(els([word('TWO', 100, 300, 300, 133, { color: gold }), word('WEEKS', 420, 300, 400, 130, { color: gold }), word('AWAY', 300, 380, 400, 128, { color: '#ed4729' }), word('Want', 100, 200, 150, 45)])), [], 'a second line of the big word, an accent as tall in another colour, a small lead-in');
    assert.deepStrictEqual(H(els([word('BIG', 100, 300, 600, 200, { color: gold }), word('LINE UNDER IT', 100, 520, 600, 60, { color: gold })])), [], 'a line under the big word at 30% of it');
    const titled = l => els([...l, word('a', 100, 1500, 40, 45, { kind: 'caption', at: 5 }), word('caption', 160, 1500, 200, 45, { kind: 'caption', at: 5 })]);
    assert.deepStrictEqual(H(titled([word('We', 100, 300, 100, 40), word('teach', 220, 300, 160, 40)]), TS.capPx(titled([]))).map(x => [x.kind, x.times]), [['small title', 0.9]]);
    assert.deepStrictEqual(H(titled([word('GOOD', 100, 300, 600, 70)]), 45), [], '1.56 times the captions');
    assert.deepStrictEqual(H(titled([word('We', 100, 300, 100, 40)]), null), [], 'no captions, nothing to compare'); assert.strictEqual(TS.capPx(els([word('x', 0, 0, 10, 40)])), null);
  });

  await t('the space between letters: big letters set tight or spread, spread lowercase and small capitals that run together are warnings; Studio\'s own pairings and themes are inside the lines', () => {
    const L = (hero, heroTrack, partners = []) => ({ kind: 'title', start: 2, end: 4, faces: ['Anton'], hero, heroSize: 300, heroTrack, partners });
    assert.deepStrictEqual(TS.tracking([L('GOOD', -0.06), L('WIDE', 0.12), L('wide', 0.06), L('GOOD', -0.03), L('ELEGANT', 0.06)]).map(x => [x.kind, x.text, x.em]), [['tight letters', 'GOOD', -0.06], ['open letters', 'WIDE', 0.12], ['open letters', 'wide', 0.06]], 'from -0.04 to +0.08 em for capitals, to +0.05 for lowercase');
    const parts = TS.tracking([L('GOOD', 0, [{ txt: 'MICROPHONE', size: 90, track: 0, script: false }, { txt: 'TRACKED', size: 90, track: 0.16, script: false }, { txt: 'spread out', size: 90, track: 0.1, script: false }, { txt: 'free', size: 200, track: 0, script: true }, { txt: 'BIG LINE', size: 200, track: 0, script: false }])]);
    assert.deepStrictEqual(parts.map(x => [x.kind, x.text, x.share ?? null]), [['tight small caps', 'MICROPHONE', 30], ['open letters', 'spread out', null]], 'a script keeps its own spacing, and a line of capitals two thirds as big is no small line');
    assert.deepStrictEqual(TS.tracking([{ kind: 'title', start: 1, hero: 'OLD', heroSize: 200, partners: [{ txt: 'NO TRACK', size: 60 }] }, { kind: 'kinetic', hero: 'X', heroSize: 80, heroTrack: -0.2 }]), [], 'a render from before the overlay recorded tracking, and kinetic captions, say nothing');
    assert.deepStrictEqual(TS.tracking(null), []);
    const S = TS.LIMITS.spacing, pairings = Object.entries(JSON.parse(read('kit/fonts/pairings.json')).pairings).filter(([, p]) => p);
    for (const [id, p] of pairings) {
      const d = p.display.tracking ?? -0.01; assert.ok(d >= S.tight && d <= (p.display.upper ? S.open : S.lower), `${id}: display tracking ${d}`);
      const l = p.lockup || {}; if (l.partnerUpper && l.partner !== 'script') assert.ok(l.partnerTracking >= S.smallCaps, `${id}: its line in capitals is open`);
    }
    for (const th of ['aigent', 'neutral', 'magazine']) { const m = /tracking:\s*(-?[\d.]+)/.exec(read(`kit/themes/${th}.js`)); assert.ok(m && +m[1] >= S.tight && +m[1] <= S.lower, th); }
  });

  await t('the space between lines: the lines of a title that drift more than a line apart or nearly touch are warnings; a close block, an accent laid over the big word and lines of two sizes are not', () => {
    const at = (l, o) => l.map(w => ({ ...w, ...o }));
    const loose = at([word('ONE', 300, 300, 400, 120), word('TWO', 300, 570, 400, 120)], { at: 3 }), crowded = at([word('just', 300, 300, 300, 100), word('Mike', 300, 405, 300, 100)], { at: 5 });
    const block = at([word('TEN', 300, 300, 400, 120), word('DAYS', 300, 450, 400, 120)], { at: 7 }), accent = at([word('TWO WEEKS', 200, 300, 600, 133, { color: '#ffc140' }), word('AWAY', 300, 380, 400, 128, { color: '#ed472a' })], { at: 9 });
    const sizes = at([word('BIG', 300, 300, 400, 200), word('small', 300, 510, 300, 60)], { at: 11 }), beside = at([word('LEFT', 100, 300, 200, 120), word('RIGHT', 700, 700, 200, 120)], { at: 13 });
    assert.deepStrictEqual(TS.leading(els([...loose, ...crowded, ...block, ...accent, ...sizes, ...beside])).map(x => [x.kind, x.a, x.b, x.gap]), [['loose lines', 'ONE', 'TWO', 1.3], ['crowded lines', 'just', 'Mike', 0.05]]);
    assert.deepStrictEqual(TS.leading(els(at([word('SAME', 300, 300, 400, 120), word('OVER', 300, 380, 400, 120)], { at: 1 }))), [], 'laid over by more than a quarter: on purpose, and letters that touch are the text check\'s');
  });

  await t('line length: a line of big letters over four words or 18 characters, and any line over what Studio keeps a caption to, are warnings; a word drawn in stages is one word', () => {
    const cap = (l, at) => l.split(' ').map((w, i) => word(w, 60 + i * 130, 1400, 120, 45, { kind: 'caption', at }));
    const big = 'SEVEN EIGHT NINE TEN ELEVEN'.split(' ').map((w, i) => word(w, 40 + i * 200, 900, 190, 120, { at: 4 })), small = ['Mike', 'and', 'I', 'just', 'set', 'the'].map((w, i) => word(w, 40 + i * 150, 600, 140, 50, { at: 6 }));
    const L = TS.lineLength(els([...cap('one two three four five six seven', 1), ...cap('six words in a short line', 2), ...big, ...small, word('DIRECTION', 100, 700, 800, 160, { at: 6 })]));
    assert.deepStrictEqual(L.map(x => [x.of, x.big, x.words, x.chars]), [['caption', false, 7, 33], ['title', true, 5, 27]], 'six small words of a title read like a caption, and DIRECTION alone is one big word');
    assert.deepStrictEqual(TS.LIMITS.measure.any, require('../kit/caption-breaks.cjs').MAX, 'any line holds what Studio keeps a caption to');
    const staged = els(['WHILE', 'HILE', 'ILE', 'LE'].map((w, i) => word(w, 300 + i * 30, 500, 400 - i * 30, 150, { at: 8 })));
    assert.deepStrictEqual(staged[0].rows.map(r => r.text), ['WHILE'], 'letters that go one at a time from one spot are the word once');
  });

  await t('words on a busy picture: a moment still under 3:1 after the legibility pass is a warning with the words then and a light face named; one reading alone and a moment that reads are not', () => {
    const E = els([word('UP', 300, 300, 300, 120, { at: 13 }), word('a', 100, 1500, 40, 45, { kind: 'caption', at: 20 })]);
    const L = TS.legible([[13, 13.5, 2.1], [16, 16, 1.5], [13.2, 13.4, 3.2]], E, { title: F['bebas-neue'], caption: F['tiktok-sans'] });
    assert.deepStrictEqual(L, [{ kind: 'hard to read', at: 13, end: 13.5, ratio: 2.1, text: 'UP', light: ['Bebas Neue'] }]);
    assert.strictEqual(require('../kit/caption-contrast.cjs').LIMIT.floor, 3, 'the floor Studio holds a render to');
    assert.deepStrictEqual(TS.legible([[1, 2, 2]], E, {}).map(x => x.light), [[]], 'no face known, none named'); assert.deepStrictEqual(TS.legible(null, E), []);
  });

  // a draft's folder where every check has something to say: its fonts by role, what the overlay drew (shown.json, lockups.json) and a render's contrast
  const b = join(work, 'job', 'build'); mkdirSync(b, { recursive: true });
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'clips/take.mp4', in: 0, out: 20 }] }));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', fontRoles: { hero: 'anton', sub: 'oswald', small: 'anton', accent: 'barlow-condensed-italic' }, flips: [] }) + ';\n');
  writeFileSync(join(b, 'lockups.json'), JSON.stringify([
    { start: 1, end: 3, kind: 'title', faces: ['Anton', 'Oswald'], hero: 'GOOD', heroSize: 300, heroTrack: -0.06, partners: [{ txt: 'MICROPHONE', size: 90, track: 0, w: 500, script: false }] },
    { start: 5, end: 7, kind: 'title', faces: ['Bebas Neue', 'Inter Tight'], hero: 'WIDE', heroSize: 280, heroTrack: 0.12, partners: [] },
  ]));
  const gold = '#f3c45d', cap = (l, at) => l.split(' ').map((w, i) => word(w, 60 + i * 130, 1400, 120, 45, { kind: 'caption', at }));
  writeFileSync(join(b, 'shown.json'), JSON.stringify({ fps: 24, frames: 480, words: [
    word('GOOD', 200, 200, 600, 200, { color: gold }), word('MIC', 300, 420, 300, 150, { color: gold }),
    ...cap('one two three four five six seven', 2), ...cap('a short one', 4), word('tiny', 400, 300, 200, 50, { at: 9 }),
    word('ONE', 300, 300, 400, 120, { at: 11 }), word('TWO', 300, 570, 400, 120, { at: 11 }), word('UP', 300, 300, 400, 120, { at: 13 }), word('DOWN', 300, 426, 400, 120, { at: 13 }),
    ...'SEVEN EIGHT NINE TEN ELEVEN'.split(' ').map((w, i) => word(w, 40 + i * 200, 900, 190, 120, { at: 15 })),
  ] }));
  writeFileSync(join(b, 'legibility.json'), JSON.stringify({ checked: 100, under: 5, min: 3, spans: [[13, 13.5, 2.1], [16, 16, 1.5]] }));
  const DRIFTS = ['role', 'near twins', 'close accent', 'too many faces', 'flat title', 'small title', 'tight letters', 'open letters', 'tight small caps', 'loose lines', 'crowded lines', 'long line', 'hard to read'];

  await t('flags(dir): a draft read from its folder gives each warning once, in the shape of the cut sense flags, with what and fix in plain words', () => {
    const L = TS.flags(b), all = +R.timeline(JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8'))).total.toFixed(2); // the whole reel
    assert.deepStrictEqual(L.map(f => [f.drift, f.at, f.end]), [['role', 0, all], ['near twins', 0, all], ['close accent', 0, all], ['too many faces', 0, all], ['flat title', 1, 2.5], ['small title', 9, 10.5], ['tight letters', 1, 3], ['open letters', 5, 7], ['tight small caps', 1, 3], ['loose lines', 11, 12.5], ['crowded lines', 13, 14.5], ['long line', 2, 16.5], ['hard to read', 13, 13.5]], JSON.stringify(L, null, 1));
    for (const f of L) assert.ok(f.check === 'type-sense' && Array.isArray(f.words) && !f.words.length && f.start === f.at && f.end >= f.at && f.what.length > 20 && f.fix.length > 20 && !(f.what + f.fix).includes(EM), JSON.stringify(f));
    const by = d => L.find(f => f.drift === d).what;
    assert.match(by('near twins'), /^the big word is in Anton and the line under it in Oswald: two families that differ in none of weight, width, slant and edge/);
    assert.match(by('close accent'), /differ only in slant/); assert.match(by('role'), /^Anton is set for the words you read, a job it is not drawn for \(it is drawn for the big word\)/);
    assert.match(by('too many faces'), /set in 4 faces \(Anton, Oswald, Bebas Neue, Inter Tight\)/);
    assert.match(by('flat title'), /"GOOD MIC" at 1\.0 s \(MIC at 75% of GOOD\)$/); assert.match(by('small title'), /"tiny" at 9\.0 s \(1\.1 times as tall\)/);
    assert.match(by('long line'), /^2 lines of words on screen are too long .*the caption line "one two three four five six seven" at 2\.0 s \(7 words, 33 characters\); the big letters of the title line "SEVEN EIGHT NINE TEN ELEVEN" at 15\.0 s \(5 words, 27 characters\)$/);
    assert.match(by('hard to read'), /^1 moment reads under 3:1 .*: 13\.0 to 13\.5 s "UP DOWN" \(2\.1:1\)$/, 'one reading alone at 16 s is no moment');
    // a contrast read before the words were drawn again is not of these words
    utimesSync(join(b, 'legibility.json'), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
    assert.ok(!TS.flags(b).some(f => f.drift === 'hard to read'), 'an old legibility.json says nothing'); writeFileSync(join(b, 'legibility.json'), JSON.stringify({ spans: [[13, 13.5, 2.1]] }));
    // the faces of a pair Studio ships are its own choice
    const shipped = { hero: 'anton', accent: 'permanent-marker', sub: 'barlow-condensed', small: 'barlow-condensed' }, p = JSON.parse(read('kit/fonts/faces.json')).pairs.marker;
    assert.deepStrictEqual(Object.fromEntries(['hero', 'accent', 'sub', 'small'].map(k => [k, p[k]])), shipped, 'the marker pair');
    const c = join(work, 'shipped'); mkdirSync(c); writeFileSync(join(c, 'cut.json'), readFileSync(join(b, 'cut.json'), 'utf8'));
    writeFileSync(join(c, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ fontRoles: shipped, flips: [] }) + ';\n');
    assert.deepStrictEqual(TS.flags(c), [], 'a pair Studio ships, nothing drawn yet');
    assert.deepStrictEqual(TS.flags(join(work, 'none')), [], 'no draft, nothing to say');
  });

  await t('the judge passes them on as a note beside cut sense and edit sense, never a flag: its verdict, the storyboard and the render do not wait on them', async () => {
    const rows = TS.row(b), J = await import('../kit/studio/judge.mjs');
    assert.ok(rows.length === 1 && rows[0].id === 'type sense' && rows[0].ok === null && rows[0].ours === `13 warnings: ${DRIFTS.join(', ')}` && /video-ai-skills\/designing-with-type\/SKILL\.md/.test(rows[0].note) && rows[0].at.length === 12, JSON.stringify(rows));
    const f = J.forAgent({ video: 'quick.mp4', job: 'x', kind: 'quick', verdict: 'pass', open: 0, checks: [{ id: 'pace', ok: true, ours: 'fine' }, ...rows], against: [] });
    assert.ok(f.flags.length === 0 && f.notes.length === 1 && f.notes[0].id === 'type sense' && f.notes[0].at.every(a => a.what && a.fix), JSON.stringify(f.notes));
    assert.ok(/\.\.\.TS\.row\(v\.dir\)[^\]]*\], flags = checks\.filter\(c => c\.ok === false\)/.test(read('kit/studio/judge.mjs')), 'the judge adds the row to its checks, and only ok false counts as a flag');
    assert.deepStrictEqual(TS.row(join(work, 'none')), []); assert.deepStrictEqual(TS.row(null), [], 'a folder it cannot read: no row, and the judge goes on');
    // the storyboard is held only by textflags.json, which the render writes (kit/render.mjs, kit/studio/sb-ready.mjs): type sense is never in it
    for (const x of ['kit/render.mjs', 'kit/word-checks.mjs', 'kit/studio/sb-ready.mjs']) assert.ok(!/type-sense/.test(read(x)), x);
    // the overlay records the tracking it draws each title with, in em, for lockups.json
    assert.ok(/heroTrack:\+\(\(R\.heroes\[0\]\.track\|\|0\)\/R\.heroes\[0\]\.size\)/.test(read('kit/overlay.html')) && /track:\+\(\(p\.track\|\|0\)\/p\.size\)/.test(read('kit/overlay.html')));
  });

  await t('the Designing with Type skill ships in video-ai-skills/ with each rule, its why and its check, credits the book, and Studio\'s agent is pointed at it', async () => {
    const s = read('video-ai-skills/designing-with-type/SKILL.md'), more = read('video-ai-skills/designing-with-type/on-a-phone.md');
    assert.ok(/^---\nname: designing-with-type\ndescription: "[^"]+"\n---\n/.test(s) && /James Craig and Irene Korol Scala/.test(s) && /Designing with Type/.test(s) && !(s + more).includes(EM), 'frontmatter, the book credited, no em dash');
    const rows = s.split('\n').filter(l => /^\| [A-Z]/.test(l) && !/^\| Rule/.test(l)); assert.ok(rows.length >= 20 && rows.every(l => l.split(' | ').length === 3), 'each rule has its why and its check');
    for (const d of DRIFTS) assert.ok(new RegExp(`\`type sense\`[^|]*\\b${d}\\b`).test(s), `the skill names the check ${d}`);
    assert.ok(s.includes('[on-a-phone.md](on-a-phone.md)') && /^# Designing with Type: the numbers on a phone/.test(more) && /1080 x 1920/.test(more), 'its other file is linked');
    for (const f of ['skills/aigent-studio/SKILL-INDEX.md', 'skills/aigent-studio/topics/judge.md', 'skills/aigent-studio/topics/font-pairing.md', 'video-ai-skills/README.md']) assert.ok(read(f).includes('designing-with-type/SKILL.md'), `${f} points at the skill`);
    assert.ok(/edit sense note from studio_judge is their warning, never a flag, and so is a type sense note\./.test(read('skills/aigent-studio/chat-agent-prompt.md')) && /`type sense`/.test(read('skills/aigent-studio/topics/judge.md')));
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(read(f).includes("James Craig and Irene Korol Scala's Designing with Type"), `${f} names the book`);
    const M = JSON.parse(read('kit/modules.json')).modules; assert.ok(M['kit/type-sense/index.cjs'] && M['kit/face-contrast.cjs'], 'type sense and the face rule are modules of the kit');
    const FP = await import('../kit/font-pairs.mjs'), FC = require('../kit/face-contrast.cjs'); assert.ok(FP.differ === FC.differ && FP.whyOf === FC.whyOf, 'one rule for picking a pair and for checking one');
  });
  console.log(`\ntype sense: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
