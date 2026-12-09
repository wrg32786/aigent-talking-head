// The Cashvertising skill and what it adds to script sense (kit/script-sense/pitch.cjs, ideas from Drew Eric Whitman's Cashvertising): a hook word in the
// first 1.5 s of the first line, the core desires the hook speaks to, one clear ask at the close with a word to comment and what they get, and no claim on
// screen that the person did not say. Every finding is a warning on its line in the plan: nothing is blocked, removed or rewritten.
// Run: node tests/cashvertising.test.mjs   (part of npm run check; no network, no model)
import assert from 'assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'cashvertising-')), JOB = `cashvertising-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const SS = require('../kit/script-sense/index.cjs'), C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), SB = await import('../kit/studio/storyboard.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const lines = (l, step = 3) => l.map((said, i) => ({ n: i + 1, start: i * step, end: i * step + step - 0.2, said }));
const warns = (S, rule) => S.lines.flatMap(L => L.rules.filter(r => r.result === 'warning' && (!rule || r.rule === rule)).map(r => ({ n: L.n, ...r })));
const COOK = ['Your pasta is soggy because you skip one step.', 'Most people rinse it.', "Don't rinse your pasta.", 'Salt the water until it tastes like the sea.', 'That one habit changed every dinner I make.', 'Comment PASTA and I will send you my three sauces.'];
const GYM = ['Why do you still look the same after a year in the gym?', "It isn't your effort.", "I've coached 400 clients in ten years.", 'My program is $49 a month.', 'Strong looks good on everyone.', 'Tap the link and start today.'];
const WARM = ['Hey guys, so today I want to talk about my morning.', 'I wake up at five and write for an hour.', 'Like, comment and subscribe.'];
const ID = /\b(?:titleStyle|titleBuild|titleEffect|graphic|effect|transition|line):[a-z]/;

try {
  await t('the hook: a number, a question, a name, a strong opener or a core desire in the first 1.5 s, and a warning that says where the first one comes when none does', () => {
    assert.deepStrictEqual(warns(SS.sense(lines(COOK))), [], 'a cooking tip with soggy pasta up front and one clear ask');
    assert.deepStrictEqual(warns(SS.sense(lines(GYM))), [], 'a gym pitch that opens on a question');
    const w = warns(SS.sense(lines(WARM)), 'hook word'); assert.strictEqual(w.length, 1); assert.strictEqual(w[0].n, 1);
    assert.match(w[0].why, /^the first 1\.5 s of the hook, "Hey guys, so today I want", hold no number, question, name/); assert.match(w[0].fix, /Never rewrite their words/);
    const late = SS.sense(lines(['So the other day I was sitting there and lost ten pounds.', 'Comment LOSE for the plan.']), {}).pitch;
    assert.ok(late.hook.strong.length === 0 && /comes at about \d/.test(late.warnings[0].why), late.warnings[0].why);
    for (const [said, kind] of [['Three tools I use every day.', 'number'], ['Stop rinsing your pasta.', 'opener'], ['Did you know your phone listens?', 'question'], ['Claude Code saved my week.', 'name']]) {
      const P = SS.sense(lines([said]), { names: ['Claude Code'] }).pitch; assert.ok(P.hook.strong.some(x => x.kind === kind), `${said}: ${JSON.stringify(P.hook.strong)}`);
    }
    assert.deepStrictEqual(SS.sense(lines(['The thing is, you know, I live here.']), { brand: ['The AIgent Academy'] }).pitch.warnings.map(w => w.rule), ['hook word'], 'a brand is known by its first word that says something, never by The, and filler is no desire');
    // word times win over a spread: the strong word said at 2 s is outside the first 1.5 s
    const timed = SS.sense([{ n: 1, start: 0, end: 3, said: 'Well this is three tools' }], { words: [['Well', 0], ['this', 1.6], ['is', 1.8], ['three', 2], ['tools', 2.4]].map(([word, start]) => ({ word, start })) }).pitch;
    assert.deepStrictEqual([timed.hook.said, timed.warnings.map(x => x.rule)], ['Well', ['hook word']]);
  });

  await t('the core desires: the first line is classified by the book\'s list (eight people are born with, nine they learn), for the agent to state, never a warning', () => {
    assert.strictEqual(SS.DESIRES.length, 17); assert.strictEqual(SS.DESIRES.filter(d => d.born).length, 8); assert.ok(SS.DESIRES.every(d => d.label && !/\u2014/.test(d.label)));
    const S = SS.sense(lines(GYM)); assert.deepStrictEqual(S.lines[0].desires.map(d => d.id), ['live', 'looks']); assert.deepStrictEqual(S.lines[0].desires[1].words, ['look']);
    assert.deepStrictEqual(SS.desiresOf('Your pasta is soggy').map(d => d.id), ['food', 'safe'], 'a bad outcome speaks to the fear of it');
    assert.deepStrictEqual(SS.desiresOf('I made $5,000 in a weekend').map(d => d.id), ['comfort', 'money']);
    assert.deepStrictEqual(SS.sense(lines(['Here is my desk setup.'])).lines[0].desires, [], 'none found: the agent names it');
    assert.ok(!S.lines.slice(1).some(L => L.desires), 'only the hook carries them');
  });

  await t('the ask: one action they can take now, a word to send with comment or DM, and what they get; an ad that asks nothing is told so', () => {
    const ask = l => SS.sense(lines(l)).pitch;
    assert.deepStrictEqual(ask(COOK).ask, { n: 6, actions: ['comment'], keyword: 'PASTA' }); assert.deepStrictEqual(ask(GYM).ask.actions, ['go']);
    const W = ask(WARM).warnings.map(w => w.rule); assert.ok(W.includes('two asks') && W.includes('comment what'), W.join());
    assert.match(ask(WARM).warnings.find(w => w.rule === 'two asks').why, /asks for 2 things \(comment, subscribe\)/);
    assert.deepStrictEqual(ask(['Three tools I use every day.', 'Check it out.']).warnings.map(w => w.rule), ['vague ask', 'no benefit']);
    assert.deepStrictEqual(ask(['Three tools I use every day.', 'Comment TOOLS for the list.']).warnings, [], 'a word to send and what they get');
    assert.deepStrictEqual(ask(['Three tools I use every day.', 'DM me GUIDE and I will send you all three.']).warnings, []);
    assert.deepStrictEqual(ask(['Three tools I use every day.', 'Follow me.']).warnings.map(w => w.rule), ['no benefit']);
    assert.ok(!ask(['Three tools I use every day.', 'My comment got likes.']).warnings.length, 'a comment somebody made is no ask');
    const organic = ['Three tools I use every day.', 'The last one is my favourite.'];
    assert.deepStrictEqual(ask(organic).warnings, [], 'an organic reel may end on a loop'); assert.deepStrictEqual(SS.sense(lines(organic), { ad: true }).pitch.warnings.map(w => [w.n, w.rule]), [[2, 'no ask']]);
  });

  await t('claims on screen: scarcity, a deadline, a guarantee, a result, praise or a number the person did not say is a warning on its beat; what they said holds it', () => {
    const beat = (k, said, fires) => ({ n: k, said, sense: { rules: [] }, fires });
    const B = [beat(1, 'I have coached four hundred clients.', [{ id: 'graphic:stat-callout', fields: { text: '400', sub: 'clients' } }]),
      beat(2, 'There are only three spots in the group.', [{ id: 'graphic:release-pill', fields: { text: 'Only 3 spots', tag: 'NEW' } }]),
      beat(3, 'My program is $49 a month.', [{ id: 'graphic:price-tag', fields: { text: '$49', sub: '$99' } }, { id: 'graphic:cta-card', fields: { text: 'Ends tonight', sub: '@coach' } }]),
      beat(4, 'People like it.', [{ id: 'graphic:quote-card', fields: { text: 'Rated 4.9 stars, money-back guarantee' } }, { id: 'titleBuild:word', say: 'like it', fields: { text: 'Results in 7 days' } }])];
    const W = SS.claims(B), by = k => W.filter(w => w.n === k);
    assert.deepStrictEqual([by(1).length, by(2).length], [0, 0], 'four hundred holds 400, and only three spots holds Only 3 spots');
    assert.deepStrictEqual(by(3).map(w => w.why), ['the price tag on line 3 says "$99": a number that nothing the person said holds', 'the cta card on line 3 says "Ends tonight": a deadline that nothing the person said holds']);
    assert.deepStrictEqual(by(4).map(w => w.why.split(': ')[1]), ['a guarantee, praise that nothing the person said holds', 'a result that nothing the person said holds']);
    assert.ok(W.every(w => w.rule === 'unbacked claim' && !ID.test(w.why) && /never adds scarcity, a deadline, a guarantee, a result, praise or a number/.test(w.fix)));
    assert.deepStrictEqual(B[2].sense.rules.map(r => r.result), ['warning', 'warning'], 'on the beat, as warnings'); assert.strictEqual(B[2].fires.length, 2, 'nothing is taken off');
    SS.claims(B); assert.strictEqual(B[2].sense.rules.length, 2, 'a second pass replaces its own warnings, never adds them twice');
    assert.deepStrictEqual([...SS.numbers('ten thousand, $5,000, 5k and four hundred')].sort((a, b) => a - b), [400, 5000, 10000]);
  });

  process.env.STUDIO_MODE = 'gated'; // The legacy planner attaches pitch advice while saving beats.
  await t('never a block: the plan is saved and returned with its warnings, every fire stays, the storyboard is ready, and a script that cannot be read gives no warning and no error', () => {
    const s = { ...C.defaultState(), job: JOB }; mkdirSync(join(ROOT, 'jobs', JOB), { recursive: true });
    const said = ['Hey guys, so today I want to show you my program.', "I've coached 400 clients in ten years.", 'My program is $49 a month.', 'Like, comment and subscribe.'];
    const r = BP.plan(s, lines(said), { beats: [{ n: 3, fires: [{ id: 'graphic:price-tag', say: '$49 a month', why: 'the price', fields: { text: '$49', sub: '$99' } }] }] });
    assert.deepStrictEqual([...new Set(r.warnings.map(w => w.rule))].sort(), ['comment what', 'hook word', 'two asks', 'unbacked claim']); assert.ok(r.warnings.every(w => w.beat && w.why && w.fix));
    assert.ok(r.plan.beats[2].fires.some(f => f.id === 'graphic:price-tag' && f.fields.sub === '$99'), 'the agent\'s graphic stays as it was sent');
    const PITCH = new Set(r.warnings.map(w => w.rule)); assert.ok(r.plan.beats.every(b => b.sense.rules.filter(x => PITCH.has(x.rule)).every(x => x.result === 'warning')) && /never change what they said/.test(r.next));
    assert.ok(r.plan.beats.every(b => b.sense.why && !/hook word|unbacked/.test(b.sense.why)), 'a warning never becomes the reason of a line');
    const saved = JSON.parse(readFileSync(join(ROOT, 'jobs', JOB, 'notes.json'), 'utf8')).plan; assert.ok(saved.beats[2].sense.rules.some(x => x.rule === 'unbacked claim'), 'the saved plan has them');
    // the storyboard reads the same plan and is ready: the warnings are no flag of plan fidelity
    const build = join(ROOT, 'jobs', JOB, 'build'); mkdirSync(build, { recursive: true }); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 12 }] }));
    writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': said.flatMap((l, k) => l.split(' ').map((w, i, a) => [+(k * 3 + i * (2.6 / a.length)).toFixed(2), +(k * 3 + (i + 1) * (2.6 / a.length) - 0.05).toFixed(2), w])) }));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [] }) + ';\n');
    const SBd = SB.storyboard(ROOT, s, C.catalog()); assert.ok(SBd.ready, JSON.stringify(SBd).slice(0, 300));
    for (const odd of [[], [{}], [{ n: 1, said: null }], [{ n: 1, start: 5, end: 5, said: '?' }], lines(['', 'Comment'])]) assert.doesNotThrow(() => SS.sense(odd, { ad: true }), JSON.stringify(odd));
    assert.deepStrictEqual(SS.claims([{ n: 1 }, null].filter(Boolean)), []);
  });

  delete process.env.STUDIO_MODE;
  await t('the skill: one copy, crediting the book, honest about claims, pointing to script-craft for what they share; the guide lists the warnings', () => {
    const skill = readFileSync(join(ROOT, 'video-ai-skills/cashvertising/SKILL.md'), 'utf8'), guide = readFileSync(join(ROOT, 'skills/aigent-studio/topics/script-sense.md'), 'utf8');
    assert.ok(/Drew Eric Whitman/.test(skill) && /Cashvertising/.test(skill) && /script-craft/.test(skill) && !skill.includes('\u2014'));
    for (const w of ['scarcity', 'urgency', 'guarantee', 'testimonial', 'number']) assert.ok(new RegExp(`never[^.]*${w}|${w}[^.]*never`, 'i').test(skill), `the skill says Studio never invents ${w}`);
    for (const rule of ['hook word', 'two asks', 'vague ask', 'comment what', 'no benefit', 'no ask', 'unbacked claim']) assert.ok(skill.includes(`\`${rule}\``), `the skill names ${rule}`);
    for (const d of SS.DESIRES) assert.ok(skill.includes(d.label), `the skill lists the desire ${d.label}`);
    for (const [rule] of SS.PITCH) assert.ok(guide.includes(`**${rule}:**`), `the guide has ${rule}`);
    assert.ok(existsSync(join(ROOT, 'kit/script-sense/pitch.cjs')) && /pitch\.cjs/.test(JSON.parse(readFileSync(join(ROOT, 'kit/modules.json'), 'utf8')).modules['kit/script-sense/index.cjs']));
  });
  console.log(`\ncashvertising: ${n} tests passed`);
} finally { rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
