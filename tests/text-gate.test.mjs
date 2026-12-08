process.env.STUDIO_MODE = 'gated'; // Legacy legibility sign-off.
import { bookPlan } from './fixtures/book-plan.mjs';
import Timeline from '../kit/book-gates/timeline.mjs';
import Planning from '../kit/book-gates/planning.cjs';
import { read, setPlan } from '../kit/studio/notes.mjs';
// The storyboard is not ready while one word of it cannot be read (kit/text-check.cjs, kit/studio/sb-ready.mjs): nobody can sign it off, and
// nothing renders. Only the person can say it is fine as it is.
// Run: node tests/text-gate.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'textgate-')); Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), STUDIO_TX_SIGNOFF: '1', STUDIO_PREVIEWS: 'off' });
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/board-preview.mjs'), SBR = await import('../kit/studio/sb-ready.mjs'), BEATS = await import('../kit/studio/beat-plan.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const flag = { check: 'text on text', at: 2.2, end: 2.7, words: ['PHONE', 'weeks'], what: 'the title "PHONE" sits on the small caption "weeks"', fix: 'Move one of them.', start: 0 };

await t('a card with text nobody can read is never ready, whoever checked it; the person can keep it as it is', () => {
  const job = 'gate', cards = [{ n: 1, start: 0, end: 3, said: 'a', problems: [flag] }, { n: 2, start: 3, end: 5, said: 'b', problems: [] }]; mkdirSync(join(work, 'jobs', job), { recursive: true });
  for (const c of cards) SBR.setReady(work, job, c, true); const s = SBR.summary(work, job, cards);
  assert.deepStrictEqual([s.allReady, s.readyCount, s.text.length, s.open[0].n], [false, 1, 1, 1]); assert.match(SBR.gateMessage(s), /not ready: one place has text nobody can read\. Card 1, 0:02\.2: the title "PHONE" sits on/);
  // what is wrong is called what it is: a cutaway or titles that stand still are no "text nobody can read"
  const says = l => SBR.textMessage({ text: l.map(check => ({ n: 2, at: 4, check, what: 'x' })) }).split('. ')[0]; assert.deepStrictEqual([says(['still']), says(['motion', 'motion']), says(['stack']), says(['still', 'small'])].map(x => x.replace('The storyboard is not ready: ', '')),
    ['one place has a cutaway with something in it that does not belong there', '2 places have titles that stand still', 'one place has lines of a title that do not hold together', '2 places have something to fix first']);
  SBR.textOk(work, job, [cards[0]], { by: 'page' }); assert.strictEqual(SBR.summary(work, job, cards).allReady, true);
  cards[0].problems = [{ ...flag, words: ['COD', 'fly'] }]; assert.strictEqual(SBR.summary(work, job, cards).allReady, false, 'another word is another thing');
  assert.match(SBR.status(work, job, [{ ...cards[1], unchecked: { why: 'its text is still being checked' } }])[0].why, /still being checked/);
  const no = { unchecked: { why: 'its text could not be checked (no Chrome)', failed: true } }; assert.ok(SBR.status(work, job, [{ ...cards[1], ...no }])[0].ready, 'it cannot run, and the person said it is good'); assert.match(SBR.status(work, job, [{ ...cards[1], n: 9, ...no }])[0].why, /could not be checked/);
});

await t('what a render works out by itself does not take the sign-off back and is no new version: there is no cutout of you, so no title is behind you', async () => {
  const { storyboard } = await import('../kit/studio/storyboard.mjs'), V = await import('../kit/studio/versions.mjs'), CH = createRequire(import.meta.url)('../kit/choices.cjs');
  const s = { ...C.defaultState(), job: 'drawn' }, jd = join(work, 'jobs', s.job), b = join(jd, 'build'), flips = [{ text: 'ONE|thing' }, { text: 'TWO|things', swap: ['a', 'b'] }, { text: 'THREE|things', layer: 'front' }, { text: 'LAST|one' }].map((f, i) => ({ mode: 7, start: 1 + i * 2, end: 2.5 + i * 2, ...f })); mkdirSync(b, { recursive: true });
  const board = caps => { writeFileSync(join(b, 'cut.json'), JSON.stringify({ titleLayer: 'auto', segs: [{ file: 'take.mp4', in: 0, out: 10 }] })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips, ...caps })); writeFileSync(join(jd, 'choices.json'), JSON.stringify(CH.explain(b))); return storyboard(work, s, null); };
  const draft = board({}), layers = x => x.cards.flatMap(c => c.titles.map(q => q.drawn.layer)); for (const c of draft.cards) SBR.setReady(work, s.job, c, true);
  const rendered = board({ personMask: false }); assert.deepStrictEqual(SBR.status(work, s.job, rendered.cards).map(x => x.why), [null]); assert.deepStrictEqual(V.diff(V.facts(s, draft), V.facts(s, rendered)).changed, []);
  assert.deepStrictEqual([layers(draft), layers(rendered)], [['behind', 'front', 'front', 'behind'], ['front', 'front', 'front', 'front']], 'and the board still says what is drawn');
  assert.deepStrictEqual(draft.cards.flatMap(c => c.titles.map(q => [q.effect, q.layer])), flips.map(f => [f.effect, f.layer]), 'what is checked is what each title has itself, as before');
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [null, ...flips] })); assert.deepStrictEqual(storyboard(work, s, null).cards[0].titles, draft.cards[0].titles, 'an empty entry in captions.js does not take the board down');
});

await t('the planner leaves an effect out where two would touch', () => {
  const f = (id, say) => ({ id, say, why: 'x' }), beats = [{ n: 1, fires: [f('titleBuild:pile', 'two weeks'), f('graphic:app-label', 'Claude'), f('effect:lean-in', 'two')] }, { n: 2, fires: [f('titleBuild:word', 'hello'), f('graphic:app-label', 'Claude')] }];
  assert.deepStrictEqual(BEATS.tidy(beats), [{ beat: 1, id: 'graphic:app-label' }]); assert.deepStrictEqual(beats.map(b => b.fires.map(x => x.id)), [['titleBuild:pile', 'effect:lean-in'], ['titleBuild:word', 'graphic:app-label']]);
});

await t('Studio: the board says what is wrong and where, refuses the sign-off and the render, and lets go when it is fixed; what the reference asks for and they decline, their sign-off answers (lap3g)', async () => {
  const job = `text-gate-${process.pid}`, jd = join(ROOT, 'jobs', job), b = join(jd, 'build'); mkdirSync(join(b, 'storyboard'), { recursive: true }); mkdirSync(join(work, 'studio'), { recursive: true });
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 5 }], tail: 0 })); writeFileSync(join(b, 'take.mp4'), 'x'); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};'); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': [[0.2, 0.6, 'Why'], [0.7, 2.4, 'phone.'], [3.2, 4, 'Success']] }));
  setPlan(job, bookPlan([{n:1,start:0.2,end:2.4,said:'Why phone?',fires:[]},{n:2,start:3.2,end:4,said:'Success',fires:[]}]));
  writeFileSync(join(b,'captions.js'),'window.CAPTIONS={"flips":[{"mode":7,"start":1,"end":3,"text":"PHONE"}]};');
  writeFileSync(join(work, 'studio', 'state.json'), JSON.stringify({ ...C.defaultState(), job }));
  const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome') } });
  try {
    let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
    const req = async (p, body) => { const r = await fetch(url + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
    await req('/api/storyboard'); // Studio keeps what the next render does beside the draft
    const p = read(job).plan; p.timeline = Timeline.locations(jd,p.beats); Planning.compose(p,{}); setPlan(job,p);
    const pictures = flags => { writeFileSync(join(b, 'storyboard', 'previews.json'), JSON.stringify({ sig: BP.sigOf(b), shots: [] })); writeFileSync(join(b, 'storyboard', 'textflags.json'), JSON.stringify({ flags })); }; pictures([flag]);
    let d = (await req('/api/storyboard')).j; assert.strictEqual(d.cards.length, 2, JSON.stringify(d).slice(0, 400)); assert.deepStrictEqual([d.signoff.allReady, d.cards[0].problems[0].what, d.cards[1].problems.length], [false, flag.what, 0]); assert.match(d.signoff.fixFirst, /PHONE.*one draft for each go\. Nothing renders until it is fixed/);
    let r = await req('/api/storyboard/ready', { n: 1, ready: true }); assert.strictEqual(r.status, 409); assert.match(r.j.error, /PHONE.*Your agent is asked to fix it/); assert.strictEqual((await req('/api/storyboard/ready', { n: 2, ready: true })).status, 200);
    await req('/api/chat', { text: 'looks good' }); const m = C.load().chat.filter(x => x.role === 'user').pop(); assert.ok(m, JSON.stringify(C.load().chat));
    r = await req('/api/storyboard/approve', { message: m.id, cards: 'all' }); assert.strictEqual(r.status, 409, JSON.stringify(r.j)); assert.match(r.j.error, /text nobody can read/);
    r = await req('/api/render', {}); assert.ok(r.status === 409 && /text nobody can read/.test(r.j.error), JSON.stringify(r));
    pictures([]); r = await req('/api/storyboard/approve', { message: m.id, cards: 'all' }); assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.strictEqual(r.j.signoff.allReady, true);
    // lap3g: what the reference asks for and they decline (its word clusters on a second line) is answered by their "looks good"; the plan stops asking for it too
    const few = { check: 'motion', at: 0.2, end: 2.4, words: [], what: 'only one title is a cluster of words round the head and shoulders, and the first reel has them all through it (12 in 40 s): 2 lines should have one', fix: 'Plan again.', start: 0.2 };
    const CL = await import('../kit/studio/ref-clusters.mjs'), reel = { job, times: 12, seconds: 40, title: 'the first reel' }, lines = ['so here is the thing', 'we bake it slow every night', 'the crust gets dark and loud', 'and the crumb stays soft inside', 'comment BREAD'].map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said, fires: [] }));
    assert.match(CL.short(lines, reel) || '', /the first reel is kinetic/, 'before their answer the plan asks for them');
    pictures([few]); await req('/api/chat', { text: 'looks good, render it' }); const m2 = C.load().chat.filter(x => x.role === 'user').pop();
    r = await req('/api/storyboard/approve', { message: m2.id, cards: 'all' }); assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.strictEqual(r.j.signoff.allReady, true, 'their sign-off answers it');
    assert.strictEqual(CL.short(lines, reel), null, 'and the plan stops asking');
    pictures([few, flag]); assert.strictEqual((await req('/api/storyboard/approve', { message: m2.id, cards: 'all' })).status, 409, 'text nobody can read is still fixed first');
  } finally { srv.kill(); rmSync(jd, { recursive: true, force: true }); }
});
rmSync(work, { recursive: true, force: true }); console.log(`\n${n} text gate tests passed`);
