// The Made to Stick skill and what it adds to script sense (kit/script-sense/stick.cjs, ideas from Chip Heath and Dan Heath's Made to Stick): a warning
// when the first line is abstract jargon with no concrete noun, number, name or curiosity gap. A question, a concrete image, or a plain line without
// jargon is not. Every finding is a warning on its line in the plan: nothing is blocked, removed or rewritten.
// Run: node tests/made-to-stick.test.mjs   (part of npm run check; no network, no model)
import assert from 'assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'made-to-stick-')), JOB = `made-to-stick-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const SS = require('../kit/script-sense/index.cjs'), ST = require('../kit/script-sense/stick.cjs'), C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), SB = await import('../kit/studio/storyboard.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const lines = (l, step = 3) => l.map((said, i) => ({ n: i + 1, start: i * step, end: i * step + step - 0.2, said }));
const warns = (S, rule) => S.lines.flatMap(L => L.rules.filter(r => r.result === 'warning' && (!rule || r.rule === rule)).map(r => ({ n: L.n, ...r })));
const COOK = ['Your pasta is soggy because you skip one step.', 'Most people rinse it.', "Don't rinse your pasta.", 'Salt the water until it tastes like the sea.', 'That one habit changed every dinner I make.', 'Comment PASTA and I will send you my three sauces.'];
const GYM = ['Why do you still look the same after a year in the gym?', "It isn't your effort.", "I've coached 400 clients in ten years.", 'My program is $49 a month.', 'Strong looks good on everyone.', 'Tap the link and start today.'];
const WARM = ['Hey guys, so today I want to talk about my morning.', 'I wake up at five and write for an hour.', 'Like, comment and subscribe.'];
const ABSTRACT = ['We need to leverage synergy to optimize our mindset.', 'Comment CORE and I will send the list.'];
const GAP = ['Why does synergy fail when you try it at work?', 'Here is the reason.', 'Comment CORE and I will send the list.'];
const THING = ['This bag of popcorn is a day of fat.', 'Comment CORE and I will send the list.'];
const STORY = ['The baby turned blue-black on the monitor.', 'Comment CORE and I will send the list.'];

try {
  await t('a first line of abstract jargon with no thing, number, name or gap is a warning; a question, a concrete image, a real incident or a plain line without jargon is not', () => {
    const w = warns(SS.sense(lines(ABSTRACT)), 'no concrete or gap'); assert.strictEqual(w.length, 1); assert.strictEqual(w[0].n, 1);
    assert.match(w[0].why, /stays abstract/); assert.match(w[0].fix, /Never rewrite their words/);
    assert.deepStrictEqual(ST.stick(ABSTRACT[0]).ok, false);
    assert.deepStrictEqual(warns(SS.sense(lines(GAP)), 'no concrete or gap'), [], 'a question opens a gap, even with jargon');
    assert.deepStrictEqual(warns(SS.sense(lines(THING)), 'no concrete or gap'), [], 'a bag of popcorn is a thing you can picture');
    assert.deepStrictEqual(warns(SS.sense(lines(STORY)), 'no concrete or gap'), [], 'a real incident with no jargon is left alone');
    // Cashvertising's own fixtures must not grow a new warning
    assert.deepStrictEqual(warns(SS.sense(lines(COOK)), 'no concrete or gap'), []);
    assert.deepStrictEqual(warns(SS.sense(lines(GYM)), 'no concrete or gap'), []);
    assert.deepStrictEqual(warns(SS.sense(lines(WARM)), 'no concrete or gap'), []);
    assert.deepStrictEqual(warns(SS.sense(lines(['The thing is, you know, I live here.'])), 'no concrete or gap'), []);
    assert.ok(ST.stick('Finally, unique authentic transformation starts with mindset.').warning);
    assert.ok(ST.stick('Why is transformation so hard?').ok);
  });

  process.env.STUDIO_MODE = 'gated'; // The legacy planner attaches book findings to its suggested beats.
  await t('never a block: the plan is saved and returned with the warning, every fire stays, and the storyboard is ready', () => {
    const s = { ...C.defaultState(), job: JOB }; mkdirSync(join(ROOT, 'jobs', JOB), { recursive: true });
    const r = BP.plan(s, lines(ABSTRACT), {});
    assert.ok(r.warnings && r.warnings.some(w => w.rule === 'no concrete or gap'), JSON.stringify(r.warnings));
    assert.ok(r.warnings.every(w => w.beat && w.why && w.fix));
    assert.ok(r.plan && r.plan.beats && r.plan.beats.length);
    const PITCH = new Set(r.warnings.map(w => w.rule));
    assert.ok(r.plan.beats.every(b => b.sense.rules.filter(x => PITCH.has(x.rule)).every(x => x.result === 'warning')));
    const saved = JSON.parse(readFileSync(join(ROOT, 'jobs', JOB, 'notes.json'), 'utf8')).plan;
    assert.ok(saved.beats[0].sense.rules.some(x => x.rule === 'no concrete or gap'), 'the saved plan has it');
    const build = join(ROOT, 'jobs', JOB, 'build'); mkdirSync(build, { recursive: true });
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 12 }] }));
    writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': ABSTRACT.flatMap((l, k) => l.split(' ').map((w, i, a) => [+(k * 3 + i * (2.6 / a.length)).toFixed(2), +(k * 3 + (i + 1) * (2.6 / a.length) - 0.05).toFixed(2), w])) }));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [] }) + ';\n');
    const SBd = SB.storyboard(ROOT, s, C.catalog()); assert.ok(SBd.ready, JSON.stringify(SBd).slice(0, 300));
    for (const odd of [[], [{}], [{ n: 1, said: null }], [{ n: 1, start: 5, end: 5, said: '?' }], lines(['', 'Comment'])]) assert.doesNotThrow(() => SS.sense(odd, { ad: true }), JSON.stringify(odd));
    assert.deepStrictEqual(ST.stick(''), { ok: true, concrete: false, gap: false, abstract: false });
  });

  delete process.env.STUDIO_MODE;
  await t('the skill: one copy, crediting the book, pointing to Cashvertising for what they share, naming the check, and the guide lists it', () => {
    const skill = readFileSync(join(ROOT, 'video-ai-skills/made-to-stick/SKILL.md'), 'utf8'), guide = readFileSync(join(ROOT, 'skills/aigent-studio/topics/script-sense.md'), 'utf8');
    const index = readFileSync(join(ROOT, 'skills/aigent-studio/SKILL-INDEX.md'), 'utf8'), readme = readFileSync(join(ROOT, 'video-ai-skills/README.md'), 'utf8');
    assert.ok(/Chip Heath/.test(skill) && /Dan Heath/.test(skill) && /Made to Stick/.test(skill) && !skill.includes('\u2014'));
    assert.ok(skill.includes('../cashvertising/SKILL.md') && skill.includes('`no concrete or gap`'));
    assert.ok(/commander'?s intent|Commander's intent/.test(skill) && /gap theory|Gap theory/.test(skill) && /Sinatra/.test(skill));
    assert.ok(/Challenge/.test(skill) && /Connection/.test(skill) && /Creativity/.test(skill));
    assert.ok(guide.includes('**no concrete or gap:**') && guide.includes('made-to-stick/SKILL.md'));
    assert.ok(new RegExp('^- .+: video-ai-skills/made-to-stick/SKILL\\.md: .+then studio_plan_video again$', 'm').test(index));
    assert.ok(readme.includes('[made-to-stick](made-to-stick/SKILL.md)') && readme.includes('Chip Heath and Dan Heath'));
    assert.ok(existsSync(join(ROOT, 'kit/script-sense/stick.cjs')));
    assert.ok(SS.PITCH.some(([r]) => r === 'no concrete or gap'));
  });
  console.log(`\nmade to stick: ${n} tests passed`);
} finally { rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
