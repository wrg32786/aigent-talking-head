// A brand named in the script gets its real logo on screen, or nothing that pretends to be one (kit/line-graphics brand-logo, called by the planner,
// kit/studio/beat-plan.mjs). Loop 4e: the plan promised the real Claude icon and the video showed a "C" on a tile, the letter the name label draws when it has
// no logo. Now the plan puts a name label on only with the real mark the video keeps (fetch_logo's, or the person's own brand list), and says plainly when it
// could not get one; the agent's own plan with a name label and no logo is refused with that reason.
// Run: node tests/brand-logo.test.mjs   (part of npm run check; no network: the marks are files the test puts there)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'brand-logo-')), JOB = `brand-logo-${process.pid}`, DIR = join(ROOT, 'jobs', JOB);
process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), LG = require('../kit/line-graphics/index.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex'); // a file is enough: the plan only names it
const lines = ['I spent ten years building apps by hand', 'Now I build them with Claude in an afternoon', 'It writes the boring parts for me', 'Comment BUILD and I send you the prompt']; // a line between the name and the ask: the one right before the end card stays quiet (kit/script-sense)
const plan = (name = 'Claude') => BP.suggest({ ...C.defaultState(), job: JOB }, lines.map((line, i) => ({ said: line.replace('Claude', name), n: i + 1, start: i * 3, end: i * 3 + 2.8 }))).beats;
const logos = P => P.flatMap(b => b.fires).filter(f => /^graphic:(app-label|logo-bug)$/.test(f.id));
try {
  await t('Loop 4e: with no real Beacon logo there is no name label that would draw a "C", and the plan says so plainly', () => {
    const P = plan('Beacon'); assert.deepStrictEqual(logos(P), []); const b = P[1];
    assert.deepStrictEqual(b.notes, ['I could not get the real Beacon logo yet, so no logo shows for it. If you have it, drop it in and I will put it on.']);
    assert.ok((b.tools || []).some(x => x.tool === 'fetch_logo' && x.for === 'Beacon'), 'and the agent is still told to fetch it');
    assert.match(BP.sayPlan({ beats: P, missing: [] }, { ...C.defaultState(), job: JOB }), /I could not get the real Beacon logo yet/);
  });
  await t('their own logo in Studio\'s Words and brands counts: nothing says it is missing, and the agent\'s name label gets it', () => {
    mkdirSync(C.brandsDir(), { recursive: true }); writeFileSync(join(C.brandsDir(), 'claude-mine.png'), PNG);
    const s = { ...C.defaultState(), job: JOB, brands: [{ word: 'Claude', logo: 'claude-mine.png' }] }, P = BP.suggest(s, lines.map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said }))).beats;
    assert.ok(!P.some(b => (b.notes || []).some(x => /could not get/.test(x))), JSON.stringify(P.map(b => b.notes)));
    const Q = { beats: P.map(b => ({ ...b, fires: b.n === 2 ? [{ id: 'graphic:app-label', say: 'Claude', why: 'the name' }] : b.fires })) };
    assert.ok(!BP.check(Q, s).some(e => /real logo/.test(e)), JSON.stringify(BP.check(Q, s))); assert.strictEqual(Q.beats[1].fires[0].fields.icon, join(C.brandsDir(), 'claude-mine.png'));
  });
  await t('with the real mark fetched for this video, the name label carries it, and why says so', () => {
    mkdirSync(join(DIR, 'assets', 'logos'), { recursive: true }); writeFileSync(join(DIR, 'assets', 'logos', 'beacon.png'), PNG);
    writeFileSync(join(DIR, 'assets', 'logos', 'beacon.json'), JSON.stringify({ found: true, name: 'Beacon', slug: 'beacon', source: 'https://beacon.ai/favicon.svg' }));
    const L = logos(plan('Beacon')); assert.ok(L.length >= 1, 'a name label fires'); assert.strictEqual(L[0].fields.icon, join(DIR, 'assets', 'logos', 'beacon.png')); assert.match(L[0].why, /real logo \(from https:\/\/beacon\.ai/);
    assert.strictEqual(L[0].say, 'Beacon');
  });
  await t('their own brand list counts too, "Meta ads" finds the Meta mark, and a name nobody has a mark for stays without', () => {
    writeFileSync(join(DIR, 'meta.png'), PNG); writeFileSync(join(DIR, 'brands.json'), JSON.stringify([{ word: 'Meta', logo: 'meta.png' }]));
    assert.deepStrictEqual([LG.logoFor(JOB, 'Meta ads').icon, LG.logoFor(JOB, 'Meta ads').from], [join(DIR, 'meta.png'), 'your brand list']);
    assert.ok(LG.logoFor(JOB, 'MissingProduct').missing && !LG.logoFor(JOB, 'MissingProduct').icon); assert.ok(LG.logoFor('../etc', 'Beacon').missing, 'a job name that is no job name reads nothing');
  });
  await t('the agent\'s own plan: a name label with no real logo is refused with the reason, one with a mark gets it put on', () => {
    rmSync(join(DIR, 'assets'), { recursive: true, force: true });
    const P = { beats: plan('Beacon').map(b => ({ ...b, fires: b.n === 2 ? [{ id: 'graphic:app-label', say: 'Beacon', why: 'the name' }] : b.fires })) }, s = { ...C.defaultState(), job: JOB };
    assert.ok(BP.check(P, s).some(e => /there is no real logo of "Beacon" yet, and a name label without one draws its first letter/.test(e)), JSON.stringify(BP.check(P, s)));
    mkdirSync(join(DIR, 'assets', 'logos'), { recursive: true }); writeFileSync(join(DIR, 'assets', 'logos', 'beacon.png'), PNG);
    assert.ok(!BP.check(P, s).some(e => /real logo/.test(e))); assert.strictEqual(P.beats[1].fires[0].fields.icon, join(DIR, 'assets', 'logos', 'beacon.png'));
  });
  await t('A4: Studio gets a named product\'s logo by itself, marks where it came from, and the plate lands on "Meta ads"; no fetch leaves the test', async () => {
    const BF = await import('../kit/studio/brand-fetch.mjs'), BR = require('../kit/brands.cjs'), asked = [];
    rmSync(join(DIR, 'brands.json'), { force: true }); rmSync(join(DIR, 'assets'), { recursive: true, force: true }); // no mark for Meta in this video yet
    C.save({ ...C.defaultState(), job: JOB }); const s = C.load();
    const fetch = async ({ name, dir }) => { asked.push(name); mkdirSync(dir, { recursive: true }); const png = join(dir, name.toLowerCase() + '.png'); writeFileSync(png, PNG); return name === 'Meta' ? { found: true, sure: true, png, source: 'https://about.meta.com/brand' } : { found: true, sure: false, png }; };
    const r = await BF.fetchNamed(s, ['Meta', 'Mike', 'PASTA'], { fetch });
    assert.deepStrictEqual(asked, ['Meta', 'Mike'], 'a word only stressed in capitals is no name to fetch'); assert.deepStrictEqual(r.map(x => [x.name, x.added]), [['Meta', true], ['Mike', false]]); assert.match(r[1].why, /left for the agent to check/);
    const st = C.load(), b = st.brands.find(x => x.word === 'Meta'); assert.ok(b && b.logo === 'fetched-meta.png', JSON.stringify(st.brands));
    assert.strictEqual(JSON.parse(readFileSync(join(C.brandsDir(), 'fetched-meta.json'), 'utf8')).from, 'https://about.meta.com/brand', 'where it came from, beside it');
    assert.deepStrictEqual(await BF.fetchNamed(C.load(), ['Meta'], { fetch }), [], 'once: it has it now'); assert.strictEqual(asked.length, 2);
    const said = "I've spent millions on Meta ads, Meta ads again, then MissingProduct".split(' ').map((w, i) => ({ start: 1 + i * 0.35, end: 1.3 + i * 0.35, word: w }));
    const plates = BR.plan(said, [{ word: 'Meta', logo: join(C.brandsDir(), b.logo), heard: [] }]).flips; assert.deepStrictEqual(plates.map(f => [f.brand, f.start]), [['Meta', +said[4].start.toFixed(2)]], 'one plate on the word, none 2 s later, none for an unlisted name');
    assert.ok(C.compose(st).args.join(' ').includes('fetched-meta.png'), 'the render gets it as one of their brands');
    const cred = BP.suggest(st, ['You think AI gives average answers?', "I've spent millions on Meta ads,", 'Comment GROW.'].map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said }))).beats[1].sense;
    assert.strictEqual(cred.class, 'credential', 'a logo Studio fetched is a product named, not their own brand: the line keeps its number, not the brand moment');
    process.env.CI = '1'; assert.strictEqual(BF.off(), true, 'never in CI');
  });
  await t('Claude resolves offline before validation and shares the beat with its own title', async () => {
    const BR = require('../kit/brands.cjs'), BF = await import('../kit/studio/brand-fetch.mjs');
    const mark = LG.logoFor(JOB, 'CLAUDE CODE'), P = plan(), first = logos(P)[0];
    assert.match(mark.icon, /simple-icons[/\\]claude.svg$/);
    assert.strictEqual(first.fields.icon, mark.icon);
    assert.ok(!P.flatMap(b => b.tools || []).some(t => t.tool === 'fetch_logo' && t.for === 'Claude'));
    let calls = 0;
    await BF.fetchNamed({ job: JOB }, ['CLAUDE'], { fetch: () => { calls++; } });
    assert.strictEqual(calls, 0);
    const words = [{ start: -0.1, word: 'Claude' }, { start: 2, word: 'STARLINK' }, { start: 2.3, word: 'MINI' }, { start: 5.1, word: 'GitHub' }];
    const { flips, files } = BR.plan(words, [], { dir: DIR, titles: [{ start: 0, end: 1, mode: 7, text: 'Claude' }], total: 3 });
    assert.deepStrictEqual(flips.map(f => [f.brand, f.start, f.end]), [['Claude', 0, 0.9], ['Starlink', 2, 3]]);
    assert.equal(flips[0].x, undefined, 'the layout places this mark against measured headline ink');
    assert.equal(files[flips[0].logo], mark.icon);
    assert.ok(flips[1].standIn && files[flips[1].logo].endsWith('kubai/satellite.svg'));
    assert.strictEqual(LG.logoFor(JOB, 'STARLINK MINI').standIn, true);
    const Q = { beats: [{ said: 'STARLINK MINI', fires: [{ id: 'graphic:app-label', say: 'STARLINK MINI', why: 'satellite service' }], moments: ['name'] }] };
    assert.deepStrictEqual(BP.check(Q, { ...C.defaultState(), job: JOB }, null), []);
    assert.strictEqual(Q.beats[0].fires[0].fields.icon, files[flips[1].logo]);
  });
  console.log(`\nreal logos only: ${n} tests passed`);
} finally { rmSync(DIR, { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
