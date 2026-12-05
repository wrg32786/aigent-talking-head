// The list of effects somebody picks from (kit/studio/effect-list.mjs). In Loop 4c it was 56 numbered effects in one message ("thats a lot lol"). Now a long list
// is the 8 the reels do most, in groups, and more of it each time they say "more", with the same numbers all the way.
// Run: node tests/effect-list.test.mjs   (part of npm run check)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'fxlist-')), SD = process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), FX = await import('../kit/studio/ref-effects.mjs'), EL = await import('../kit/studio/effect-list.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

// an effect that is on screen for so many seconds, or so many times for no time at all (a cut)
const fx = (id, kind, seconds, studio_effect, o = {}) => ({ id, kind, times: [{ start: 0, end: seconds }], description: `${id} is what it does.`, studio_effect, status: 'has', ...o });
const nearly = { status: 'partial', missing_detail: 'only a part of it' }, cuts = k => ({ type: 'whip', times: Array.from({ length: k }, (_, i) => ({ start: i, end: i, on: 'no word' })) });
const A = [fx('a1', 'text', 30, 'titleBuild:word'), fx('a2', 'text', 12, 'titleStyle:hero-word'), fx('a3', 'kinetic', 20, 'effect:slow-push', nearly), fx('a4', 'grade', 6, 'finish:mono'), fx('a5', 'text', 40, 'fontFace:alumni-sans', nearly),
  fx('a6', 'sound', 45, 'beatSync:beat-sync'), fx('a7', 'visual', 50, undefined, { status: 'missing', missing_detail: 'Studio cannot draw it' }), fx('a8', 'transition', 0, 'transition:whip', cuts(10)), fx('a9', 'text', 2, 'titleShadow:soft'),
  fx('a10', 'text', 1, 'captionStyle:classic'), fx('a11', 'kinetic', 0.5, 'entrance:blur-rise'), fx('a12', 'visual', 2.5, 'cutaway:phone-page'), fx('a13', 'text', 0.4, 'titleStyle:italic-over'), fx('a14', 'grade', 0.2, 'finish:teal')];
const B = [fx('b1', 'grade', 50, 'finish:teal'), fx('b2', 'text', 33, 'captionStyle:classic'), fx('b3', 'text', 14, 'titleShadow:soft'), fx('b4', 'text', 6, 'titleBuild:word'), fx('b5', 'sound', 52, 'beatSync:beat-sync'), fx('b6', 'text', 51, 'fontFace:alumni-sans', nearly)];
const numbers = l => l.flatMap(x => [...x.matchAll(/^(\d+)\. /gm)].map(m => +m[1])), heads = x => x.split('\n').filter(l => Object.values(EL.GROUPS).includes(l));

try {
  await t('a list that fits is shown whole, reel by reel, as it was listed', () => {
    const L = EL.listOf([{ key: 'a', title: 'One', effects: A.slice(0, 7) }, { key: 'b', title: 'Two', effects: B.slice(0, 3) }]);
    assert.deepStrictEqual(L.items.map(x => [x.n, x.ref, x.id]), [...A.slice(0, 7).map((e, i) => [i + 1, 'a', e.id]), ...B.slice(0, 3).map((e, i) => [i + 8, 'b', e.id])]); assert.deepStrictEqual(L.more, []);
    assert.ok(/^Here is what your reels do\. Which of these do you want in yours\? Say "all you can do", or the numbers\.\n\nReel 1: One\n1\. a1 is what it does\n/.test(L.text) && /\n\nReel 2: Two\n8\. b1 is what it does\n/.test(L.text) && /3\. a3 is what it does \(nearly\)/.test(L.text) && /7\. a7 is what it does \(not yet, I can try to build it\)/.test(L.text) && !/more/.test(L.text), L.text);
  });

  await t('a long list is the 8 the reels do most, in groups, each reel in turn; the fonts, the music and what cannot be made yet come later', () => {
    const L = EL.listOf([{ key: 'a', title: 'One', effects: A }, { key: 'b', title: 'Two', effects: B }]), first = L.items.slice(0, 8).map(x => x.id);
    assert.deepStrictEqual(first, ['a1', 'a2', 'b2', 'b3', 'b4', 'a3', 'a4', 'b1'], 'on screen longest, four of each reel, in groups and as they were listed');
    assert.deepStrictEqual(L.items.slice(8).map(x => x.id), ['a5', 'a9', 'a10', 'a13', 'b6', 'a11', 'a8', 'a7', 'a12', 'a14', 'a6', 'b5']); assert.deepStrictEqual(L.items.map(x => x.n), [...Array(20).keys()].map(i => i + 1));
    assert.ok(L.text.startsWith('Here is what your reels do most. Which of these do you want in yours? Say "all you can do", or the numbers. Say "more" to see the other 12.\n\nReel 1 is One, reel 2 is Two.\n\nWords on screen\n1. a1 is what it does (reel 1)\n'), L.text);
    assert.deepStrictEqual(heads(L.text), ['Words on screen', 'How things move', 'Color and light']); assert.ok(/\n6\. a3 is what it does \(reel 1, nearly\)\n/.test(L.text) && /\n8\. b1 is what it does \(reel 2\)$/.test(L.text), L.text);
    assert.deepStrictEqual(numbers([L.text]), [1, 2, 3, 4, 5, 6, 7, 8]); assert.ok(L.text.length < 900 && !/titleBuild|fontFace|transition:|effect:/.test(L.text + L.more.join()), 'short, and no name of a setting');
    assert.strictEqual(L.more.length, 1); assert.ok(L.more[0].startsWith('More of what your reels do, with the same numbers. Say "all you can do", or the numbers.\n\nWords on screen\n9. a5 is what it does (reel 1, nearly)\n') && !/Say "more"/.test(L.more[0]), L.more[0]);
    assert.deepStrictEqual(heads(L.more[0]), Object.values(EL.GROUPS)); assert.deepStrictEqual(numbers([L.text, ...L.more]), L.items.map(x => x.n), 'every effect has one number, in one of the messages');
    assert.deepStrictEqual(Object.keys(EL.GROUPS), FX.KINDS, 'every kind of effect has a group'); assert.match(L.more[0], /16\. a7 is what it does \(reel 1, not yet, I can try to build it\)/);
  });

  await t('more of it comes 24 at a time, and one reel has no reel named', () => {
    const many = Array.from({ length: 40 }, (_, i) => fx('e' + i, ['text', 'kinetic', 'visual'][i % 3], 40 - i, 'titleBuild:word')), L = EL.listOf([{ key: 'a', title: 'One', effects: many }]);
    assert.ok(/^Here is what your reel does most\..* Say "more" to see the next 24 of the other 32\.\n\nWords on screen\n1\. e0 is what it does\n/.test(L.text) && !/reel 1/i.test(L.text), L.text); assert.deepStrictEqual(L.more.map(x => numbers([x]).length), [24, 8]);
    assert.ok(/Say "more" to see the other 8\./.test(L.more[0]) && !/Say "more"/.test(L.more[1])); assert.deepStrictEqual(numbers([L.text, ...L.more]), [...Array(40).keys()].map(i => i + 1));
    for (const w of ['more', 'More!', 'show me more', 'see the rest', 'the rest please', 'more?']) assert.ok(EL.MORE.test(w), w); for (const w of ['more punchy', 'show more of reel 2', 'all you can do', 'no more titles', '2, 8 and more like them']) assert.ok(!EL.MORE.test(w), w);
  });

  // two references, as the queue has them (tests/effect-inventory.test.mjs)
  const ref = (id, name) => { const out = join(work, name); mkdirSync(out); writeFileSync(join(out, 'Reel.md'), '# x\n'); return { id, out, file: join(work, name + '.mp4'), status: 'ready', title: name }; }, q = [ref(1, 'one'), ref(2, 'two')];
  const fresh = job => { const s = C.defaultState(); Object.assign(s, { job }); Object.assign(s.reference, { mode: 'look', status: 'ready', active: 1, queue: q, out: q[0].out, file: q[0].file, extracted: { colors: [] } }); return s; };
  const s = fresh('x'), said = text => { C.applyPatch(s, { say: text, from: 'ui', toAgent: true }); FX.saidMore(s); return s.chat[s.chat.length - 1]; }, mine = () => s.chat.filter(m => m.role === 'user').pop();

  await t('"more" under the list: Studio shows the next part itself, once, and the numbers they answer with are the ones they saw', () => {
    FX.save(FX.target(s), A); FX.save(FX.target(s, 2), B); const L = FX.asked(s); C.applyPatch(s, { reply: L.text, from: 'assistant' }); s.reference.effectAsk.at -= 5; assert.strictEqual(L.items.length, 20);
    assert.strictEqual(said('more punchy please').role, 'user', 'not about the list: the agent gets it'); assert.strictEqual(mine().status, 'queued');
    const m = said('more'); assert.ok(m.role === 'assistant' && m.text === L.more[0], m.text); assert.strictEqual(mine().status, 'answered', 'Studio answered it');
    assert.strictEqual(said('more').role, 'user', 'nothing more to show: the agent answers'); assert.strictEqual(mine().status, 'queued'); assert.strictEqual(FX.more(s), null);
    FX.answer(s, { use: [1, 15, 20], message: mine().id }); assert.deepStrictEqual(FX.chosen(s).use.map(e => [e.ref === FX.target(s).key, e.id]), [[true, 'a1'], [true, 'a8'], [false, 'b5']]);
    assert.strictEqual(said('more').role, 'user', 'they picked: "more" means something else now');
    // asked again, it starts from the top; and with another list than the one they saw, nothing is shown
    FX.asked(s); delete s.reference.effectPick; assert.strictEqual(FX.more(s), L.more[0]); FX.asked(s); delete s.reference.effectAsk.parts; assert.strictEqual(FX.more(s), null, 'a list an older Studio posted was shown whole, with its own numbers'); FX.asked(s); FX.save(FX.target(s), A.map(e => (e.id === 'a9' ? { ...e, times: [{ start: 0, end: 60 }] } : e))); assert.throws(() => FX.more(s), /show them the list first/, 'timed again: other numbers than they saw');
    FX.save(FX.target(s), A); FX.asked(s); FX.save(FX.target(s, 2), B.slice(0, 5)); delete s.reference.effectPick; assert.throws(() => FX.more(s), /show them the list first/); assert.strictEqual(said('more').role, 'user');
  });

  await t('Studio: the short list is posted, "more" in the chat brings the next part at once, and the agent can ask for it too', async () => {
    const job = 'fxlist-' + process.pid; FX.save(FX.target(s, 2), B); mkdirSync(SD, { recursive: true }); writeFileSync(join(SD, 'state.json'), JSON.stringify(fresh(job)));
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_PREVIEWS: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome') } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
      const req = async (p, body) => { const r = await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; }, last = () => C.load().chat.slice(-1)[0];
      let d = await req('/api/effect-pick', {}); assert.ok(d.status === 200 && d.j.items.length === 20 && /each time they say "more"/.test(d.j.next), JSON.stringify(d.j).slice(0, 400)); assert.ok(/^Here is what your reels do most\./.test(last().text) && numbers([last().text]).length === 8, last().text);
      await req('/api/chat', { text: 'More' }); const c = C.load().chat.slice(-2); assert.ok(c[0].role === 'user' && c[0].status === 'answered' && /^More of what your reels do, with the same numbers\./.test(c[1].text) && numbers([c[1].text]).length === 12, JSON.stringify(c).slice(0, 400));
      d = await req('/api/effect-pick', { more: true }); assert.ok(d.status === 200 && d.j.posted === false && /already/.test(d.j.next), JSON.stringify(d.j)); assert.strictEqual(C.load().chat.length, 3);
      await req('/api/chat', { text: '2 and 15' }); d = await req('/api/effect-pick', { use: [2, 15], message: last().id }); assert.deepStrictEqual([d.status, d.j.picked.map(x => x.id)], [200, ['a2', 'a8']], JSON.stringify(d.j).slice(0, 300));
    } finally { srv.kill(); rmSync(join(ROOT, 'jobs', job), { recursive: true, force: true }); } // the notes of the video it made up
  });
  console.log(`\neffect list: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
