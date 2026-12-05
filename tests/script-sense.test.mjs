// Script sense (kit/script-sense, wired into kit/studio/beat-plan.mjs): what each line is doing, its hero words, the treatment that follows, and the rules across
// the whole edit, each with its reason in plain words, on scripts that are not the Skool ad: a cooking tip and a gym coach's pitch. The agent's own reading of a
// line wins; with no model the rules make the whole plan. The Skool ad is a reference example in the library (library/recipes/aigent/skool-ad-v4.json), and the
// rules agree with what was done there. The reasons reach the storyboard cards.
// Run: node tests/script-sense.test.mjs   (part of npm run check; no network, no model)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'script-sense-')), JOB = `script-sense-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const SS = require('../kit/script-sense/index.cjs'), USE = require('../kit/effect-use.cjs'), C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), SB = await import('../kit/studio/storyboard.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const lines = (l, step = 3) => l.map((said, i) => ({ n: i + 1, start: i * step, end: i * step + step - 0.2, said }));
const COOK = ['Your pasta is soggy because you skip one step.', 'Most people rinse it.', "Don't rinse your pasta.", 'Salt the water until it tastes like the sea.', 'Pull it two minutes early.', 'Finish it in the pan with a splash of pasta water.', 'That one habit changed every dinner I make.', 'Comment PASTA and I will send you my three sauces.'];
const GYM = ['Why do you still look the same after a year in the gym?', "It isn't your effort.", "It's your plan.", "I've coached 400 clients in ten years.", 'Most of them trained hard and stayed stuck.', "Here's how.", 'Squat, push, pull, and rest.', 'Track every set in the app.', 'My program is $49 a month.', 'Strong looks good on everyone.', 'Tap the link and start today.'];
const ID = /\b(?:titleStyle|titleBuild|titleEffect|graphic|effect|transition|line):[a-z]/;

try {
  await t('the table: every kind of line has its treatment, when, where, avoid and why, and fires only what Studio has or is building', () => {
    const shelf = new Set(Object.entries(require('../kit/effect-use.json').use || require('../kit/effect-use.json')).flatMap(([k, v]) => Object.keys(v).map(x => `${k}:${x}`)));
    const fx = new Set(require('../effects/catalog.json').effects.map(e => `effect:${e.name}`));
    for (const c of SS.TABLE) {
      assert.ok(String(c.label || '').length >= 4, `${c.id}.label`); for (const k of ['does', 'when', 'where', 'avoid', 'why']) assert.ok(String(c[k] || '').length > 8, `${c.id}.${k}`);
      for (const f of c.fires) assert.ok(shelf.has(f) || fx.has(f) || /^line:|^broll$/.test(f), `${c.id} fires ${f}, which Studio does not have`);
    }
    assert.deepStrictEqual(SS.classes.slice(0, 3), ['hook', 'contrast-pair', 'screen-action']); assert.ok(SS.RULES.length >= 5); assert.ok(USE.useOf('titleStyle:hero-word'));
    const guide = readFileSync(join(ROOT, 'skills/aigent-studio/topics/script-sense.md'), 'utf8'); for (const c of SS.TABLE) assert.ok(guide.includes(`\`${c.id}\``) && guide.includes(c.avoid), `the guide has ${c.id}`);
  });
  await t('a cooking tip: each line read by what it is doing, with its hero word', () => {
    const S = SS.sense(lines(COOK));
    assert.deepStrictEqual(S.lines.map(L => L.class), ['hook', 'contrast-pair', 'contrast-pair', 'plain', 'count', 'plain', 'tagline', 'cta']);
    assert.deepStrictEqual(S.lines.map(L => L.hero.words.join(' ').replace(/[.,]$/, '')), ['soggy', 'rinse', "Don't", 'Salt', 'two minutes', 'Finish', 'changed', 'PASTA']);
    assert.deepStrictEqual(S.lines[0].hero.roles.slice(0, 4), ['lead', 'lead', 'lead', 'hero'], 'the words before the hero lead in'); assert.strictEqual(S.lines[0].hero.roles.at(-1), 'tail');
    assert.ok(S.lines.every(L => L.why && !ID.test(L.why) && /[a-z]/.test(L.why)), 'every reason in plain words, no ids'); assert.match(S.log[0], /^0:00 "Your pasta is soggy/);
  });
  await t('a gym coach pitch: the "not this, that" pair, the credential, the consequence, the turn, the list, the price, the tagline and the ask', () => {
    const S = SS.sense(lines(GYM));
    assert.deepStrictEqual(S.lines.map(L => L.class), ['hook', 'contrast-pair', 'contrast-pair', 'credential', 'bad-consequence', 'turn', 'list', 'plain', 'price', 'tagline', 'cta']);
    const h = k => S.lines[k].hero.words.join(' ').replace(/[.,]/g, '');
    assert.deepStrictEqual([h(1), h(3), h(4), h(5), h(6), h(8)], ["isn't", '400 clients', 'stuck', 'how', 'Squat push pull rest', '$49']);
    assert.deepStrictEqual(S.lines[6].hero.kind, 'list'); assert.strictEqual(S.lines[3].tone, 'number'); assert.strictEqual(S.lines[4].tone, 'charged');
    assert.ok(S.lines.every((L, i) => !i || !L.tone || L.tone !== S.lines[i - 1].tone), 'never the same color twice in a row');
  });
  await t('a list is items between commas, the last with "and" or "or"; commas after a word that leads in make none, and the real list keeps its panels', () => {
    const S = SS.sense(lines(['Why do you still look the same?', 'So, honestly, I tried it and it worked.', 'Then, after a year, I quit and started over.', 'Squat, push, pull, and rest.', 'Flour, water, salt and time.', 'Comment GYM.']));
    assert.deepStrictEqual(S.lines.map(L => L.class === 'list'), [false, false, false, true, true, false]); assert.strictEqual(S.lines[3].size, 'set-piece', 'the first real list has the panels');
  });
  await t('a line of one word that is no content word ("No.", "One.") has that word as its hero, never a word that is not there', () => {
    const S = SS.sense(lines(['Why is your bread flat?', 'No.', 'One.', 'Um, so.']));
    assert.deepStrictEqual(S.lines.slice(1).map(L => [L.hero.words, L.hero.kind]), [[['No'], 'negation'], [['One'], 'number'], [[], 'none']]); assert.ok(S.lines.every(L => !/undefined/i.test(L.why)), S.log.join('\n'));
  });
  await t('the rules across the edit: each set piece once, quiet before loud, focus zoom only on the strongest four, a graphic every 6 s at most', () => {
    const S = SS.sense(lines(['Why is your bread always flat?', 'I have baked for 20 years.', 'Flour, water, salt, and time.', 'Most people knead it too much.', "Don't knead it.", 'Butter, eggs, sugar, and milk.', 'It looks fine.', 'Every loaf I bake rises now.', 'That changed my whole kitchen.', 'This one trick works every time.', 'Comment BREAD for the recipe.'], 2.5));
    const by = k => S.lines[k], blocked = (k, rule) => by(k).rules.some(r => r.rule === rule && r.result === 'blocked');
    assert.ok(blocked(5, 'each set piece once') && /used once, at 0:05/.test(by(5).rules.find(r => r.rule === 'each set piece once').why), 'the second list is no second set of panels');
    const lists = S.lines.filter(L => L.class === 'list'); assert.strictEqual(lists.filter(L => L.size === 'set-piece').length, 1);
    const fx = S.lines.filter(L => L.fx.includes('focus-zoom')); assert.ok(fx.length <= 4, `${fx.length} focus zooms`); assert.ok(S.lines[0].fx.includes('focus-zoom'), 'the hook keeps its focus zoom');
    assert.strictEqual(S.lines.at(-1).size, 'set-piece', 'the ask is the end card'); assert.ok(S.lines.every(L => L.rules.every(r => r.why && !ID.test(r.why))));
    const quiet = SS.sense(lines(['Stop guessing your macros.', 'I eat the same breakfast.', 'Eggs, oats, berries, and coffee.', 'Comment MEAL for my plan.']));
    assert.deepStrictEqual([quiet.lines[1].size, quiet.lines[1].quiet], ['plain', 'kept plain so the panels after it lands'], 'the line before the panels stays plain');
  });
  await t('the planner: every beat carries its sense, the treatment of its class fires first, and a quiet line stays plain with its reason', () => {
    const s = { ...C.defaultState(), job: JOB }, P = BP.suggest(s, lines(GYM)).beats;
    assert.ok(P.every(b => b.sense && b.sense.class && b.sense.why), 'every beat');
    assert.ok(P[0].fires.some(f => f.id === 'titleStyle:hero-word' && f.fields && f.fields.layer === 'behind' && /look/i.test(f.say)), JSON.stringify(P[0].fires)); assert.ok(P[0].fires.some(f => f.id === 'effect:slow-push'), 'the hook\'s focus zoom is the push-in');
    assert.ok(P[3].fires.some(f => f.id === 'titleEffect:count-up' && f.say === '400 clients'), JSON.stringify(P[3].fires)); assert.ok(P[5].fires.some(f => f.id === 'effect:lean-in'), 'the turn punches in');
    assert.ok(P.flatMap(b => b.fires).every(f => !ID.test(f.why)), 'every why in plain words');
    const text = BP.sayPlan({ beats: P, missing: [] }, s); assert.match(text, /^Hook question, 0:00, "Why do you still look the same after a": .*\. LOOK: the biggest word goes behind the head, with a flicker on it and a focus zoom\. Why: the first seconds decide if people stay/m); assert.ok(!/\.\.|Why: [^\n]*Why:/.test(text), 'one reason each, said once'); assert.match(text, /A credential with a number, 0:09/);
  });
  await t('the agent reads the script better: its class and hero win, and a class that is none is refused', () => {
    const s = { ...C.defaultState(), job: JOB }; mkdirSync(join(ROOT, 'jobs', JOB), { recursive: true });
    const r = BP.plan(s, lines(GYM), { beats: [{ n: 8, class: 'screen-action', hero: 'Track' }, { n: 10, hero: 'Strong' }] }), b = n => r.plan.beats.find(x => x.n === n);
    assert.deepStrictEqual([b(8).sense.class, b(8).sense.how, b(8).sense.hero], ['screen-action', 'the agent read it so', ['Track']]); assert.deepStrictEqual(b(10).sense.hero, ['Strong']);
    assert.ok(r.read.includes('skills/aigent-studio/topics/script-sense.md') && /send your own class and hero/.test(r.next));
    assert.throws(() => BP.plan(s, lines(GYM), { beats: [{ n: 2, class: 'meme' }] }), /class "meme" is none of hook, contrast-pair/);
  });
  await t('through the tool, a reading sent after the plan is made reaches it, a hero of two words in one string too, and the earlier reading stays', async () => {
    const s = { ...C.defaultState(), job: JOB }, tool = (await import('../kit/studio/memory-tools.mjs')).tools({ seen() {}, agentName: () => 'test', studioPost: async (a, p, body) => BP.plan(s, lines(GYM), body) }).find(x => x.name === 'studio_plan_video');
    const item = tool.inputSchema.properties.beats.items; assert.ok(item.properties.class.enum.includes('screen-action') && item.properties.hero, 'the tool takes class and hero on a beat');
    const r = await tool.direct({ beats: [{ n: 2, hero: 'your effort' }, { n: 9, class: 'plain' }] }), b = n => r.plan.beats.find(x => x.n === n);
    assert.deepStrictEqual([b(2).sense.hero, b(2).sense.kind], [['your', 'effort'], 'agent']); assert.deepStrictEqual([b(9).sense.class, b(9).sense.how], ['plain', 'the agent read it so']);
    assert.deepStrictEqual([b(8).sense.class, b(8).sense.hero, b(10).sense.hero], ['screen-action', ['Track'], ['Strong']], 'the reading sent with the first plan stays');
  });
  await t('the storyboard cards say what each line is doing and why', () => {
    const build = join(ROOT, 'jobs', JOB, 'build'); mkdirSync(build, { recursive: true }); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 33 }] }));
    writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': GYM.flatMap((l, k) => l.split(' ').map((w, i, a) => [+(k * 3 + i * (2.6 / a.length)).toFixed(2), +(k * 3 + (i + 1) * (2.6 / a.length) - 0.05).toFixed(2), w])) }));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [] }) + ';\n');
    const B = SB.storyboard(ROOT, { ...C.defaultState(), job: JOB }, C.catalog()); assert.ok(B.ready, JSON.stringify(B).slice(0, 200));
    const card = B.cards.find(c => /coached 400/.test(c.said)); assert.ok(card && card.sense, JSON.stringify(B.cards.map(c => [c.said, !!c.sense])).slice(0, 400));
    assert.strictEqual(card.sense.kind, 'A credential with a number'); assert.deepStrictEqual(card.sense.hero, ['400', 'clients']); assert.match(card.sense.why, /^400 CLIENTS: a focus zoom on the number\. Why: the proof is the number/);
    const page = readFileSync(join(ROOT, 'kit/studio/web/static/chat.html'), 'utf8'); assert.ok(page.includes('c.sense.kind') && page.includes('c.sense.why'), 'the page shows them on the card');
  });
  await t('the Skool ad is a reference example in the library, and the rules read it as it was cut', () => {
    const R = require('../library/recipes/aigent/skool-ad-v4.json'), S = SS.sense(R.sentence_classes.map(x => ({ n: x.n, start: x.t0, end: x.t1, said: x.said })), { brand: ['AIgent Academy'] });
    const same = S.lines.filter((L, i) => L.class === R.sentence_classes[i].class).length; assert.ok(same >= 21, `${same} of 25 lines read as they were cut`);
    assert.deepStrictEqual(S.lines.filter(L => L.fx.includes('focus-zoom')).map(L => L.n), [1, 13, 19, 23], 'the four focus zooms of the cut: AVERAGE, MILLIONS, the brand, EXISTED');
    const code = ['index.cjs', 'classes.cjs', 'heroes.cjs', 'rules.cjs', 'words.cjs'].map(f => readFileSync(join(ROOT, 'kit/script-sense', f), 'utf8')).join('\n'); assert.ok(!/skool|aigent academy|meta ads/i.test(code.replace(/^\s*\/\/.*$/gm, '')), 'nothing of the ad in the rules');
  });
  console.log(`\nscript sense: ${n} tests passed`);
} finally { rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
